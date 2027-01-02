// api/lib/queries.js

/**
 * =========================================================================
 * 2. 主儀表板相關查詢 (DASHBOARD_QUERIES)
 *    重點：市場別主檔為 stock_market，標的物 market_id 存在於 stock_comp。
 *    所有出入金與股票交易一律透過 INNER JOIN stock_comp 嚴格限定 c.market_id = $2，
 *    徹底杜絕台美股幣別混算。
 * =========================================================================
 */
const DASHBOARD_QUERIES = {
  /**
   * [2026-10-20] 重構說明
   * 目的：改由市場別維度主檔 (stock_market) 取得完整的市場清單，避免依賴 stock_comp 進行掃描
   * 參數：
   *   $1: userId (使用者識別碼)
   */
  GET_DISTINCT_MARKETS_BY_STOCK: `
    SELECT 
      market_id,
      market_name
    FROM public.stock_market
    WHERE user_id = $1
    ORDER BY market_id ASC;
  `,

  /**
   * 儀表板 KPI 指標彙總 (入金合計、利息合計、現金餘額、交易淨損益)
   * 參數：
   *   $1: userId (使用者識別碼)
   *   $2: market_id ('TW' 或 'US')
   * 
   * 業務說明：
   * 1. 透過 INNER JOIN stock_comp，只挑選屬於當前市場 (TW/US) 的所有交易與出入金紀錄。
   * 2. 避免台幣與美金在帳面金額上被混在一起加總。
   */
  GET_SUMMARY_METRICS: `
    SELECT 
      -- 1. 當前市場資金淨入金：SUM(INPUT) - SUM(OUTPUT)
      COALESCE(SUM(
        CASE 
          WHEN t.trade_type = 'INPUT' THEN t.net_total 
          WHEN t.trade_type = 'OUTPUT' THEN -t.net_total 
          ELSE 0 
        END
      ), 0) AS total_deposit,

      -- 2. 當前市場收益利息合計 (配息與利息收入)
      COALESCE(SUM(
        CASE 
          WHEN t.trade_type IN ('REVENUE', 'INTEREST') THEN t.net_total 
          ELSE 0 
        END
      ), 0) AS total_interest,
      
      -- 3. 當前市場可用現金餘額：(入金 + 賣出 + 利息) - (出金 + 買進)
      COALESCE(SUM(
        CASE 
          WHEN t.trade_type IN ('INPUT', 'SELL', 'REVENUE', 'INTEREST') THEN t.net_total
          WHEN t.trade_type IN ('OUTPUT', 'BUY') THEN -t.net_total
          ELSE 0 
        END
      ), 0) AS current_cash,
      
      -- 4. 當前市場交易淨損益：賣出收付淨額 - 買進收付淨額
      COALESCE(SUM(
        CASE 
          WHEN t.trade_type = 'SELL' THEN t.net_total 
          WHEN t.trade_type = 'BUY' THEN -t.net_total 
          ELSE 0 
        END
      ), 0) AS trade_net_pnl
    FROM public.trade_store t
    INNER JOIN public.stock_comp c 
      ON t.stock_id = c.stock_id AND t.user_id = c.user_id
    WHERE t.user_id = $1 AND c.market_id = $2;
  `,

  /**
   * 儀表板近期交易流水帳
   * 參數：
   *   $1: userId (使用者識別碼)
   *   $2: market_id ('TW' 或 'US')
   * 
   * [2026-10-09] 異動說明：
   * 目的：配合前端新增分頁功能 (全部/10/20/50/100)，移除 LIMIT 10 限制
   * 
   * [2026-10-13] 異動說明：
   * 目的：增加搜尋功能，允許前端依據交易類別、標的代碼、標的名稱、起訖日期及備註進行篩選(改WHERE子句)
   * 
  
   * [2026-10-22] 異動說明：移除所有 TO_CHAR，一律直接讀取原始欄位名稱 trade_date 與 mtdt，由前端依使用者所在地時區動態轉換
   */
  GET_RECENT_LOGS: `
    SELECT 
      t.trade_id,
      t.trade_date,
      t.stock_id,
      c.stock_name,
      t.round,
      t.trade_type,
      t.price,
      t.shares,
      t.fee,
      t.tax,
      t.net_total,
      t.note,
      t.crtdt,
      t.mtdt
    FROM public.trade_store t
    INNER JOIN public.stock_comp c 
    ON t.stock_id = c.stock_id AND t.user_id = c.user_id
    WHERE   t.user_id = $1 
        AND c.market_id = $2
        AND ($3::text IS NULL OR t.trade_type::text = $3) --列舉轉TXT否則不能用
        AND ($4::text IS NULL OR t.stock_id = $4)
        AND ($5::text IS NULL OR c.stock_name ILIKE '%' || $5 || '%')
        AND ($6::date IS NULL OR t.trade_date >= $6)
        AND ($7::date IS NULL OR t.trade_date <= $7)
        AND ($8::text IS NULL OR t.note ILIKE '%' || $8 || '%')
    ORDER BY t.trade_date DESC, t.crtdt DESC
    /* LIMIT 10 */; --限制最多查詢筆數(暫時不用)
  `
};

/**
 * =========================================================================
 * 3. [2026-11-05] 新聞看板相關查詢 (NEWSBOARD_QUERIES)
 * =========================================================================
 */
const NEWSBOARD_QUERIES = {
  /**
   * 1. 查詢使用者在指定市場開啟追蹤(news_flag='Y')的標的
   * 參數：
   *   $1: userId (使用者識別碼)
   *   $2: market_id ('TW' 或 'US')
   */
  GET_TRACKED_STOCKS: `
    SELECT stock_id, stock_name 
    FROM STOCK_COMP 
    WHERE user_id = $1 
      AND market_id = $2 
      AND news_flag = 'Y'
  `,

  /**
   * 2. 檢查指定市場與日期是否已有快取資料 (含無資料標記列)
   * 參數：
   *   $1: market_id ('TW' 或 'US')
   *   $2: fetch_date (YYYY-MM-DD)
   */
  CHECK_CACHE_EXISTS: `
    SELECT 1
    FROM stock_news
    WHERE market_id = $1
      AND fetch_date = $2
    LIMIT 1
  `,

  /**
   * 2. [2026-11-08] feat: 取得當日快取標記列的建立時間 (用以準確顯示畫面的最新取得時間)
   * 參數：
   *   $1: market_id ('TW' 或 'US')
   *   $2: fetch_date (YYYY-MM-DD)
   */
  GET_CACHE_MARKER_TIME: `
    SELECT crtdt
    FROM stock_news
    WHERE market_id = $1
      AND fetch_date = $2
      AND ex_date IS NULL
    LIMIT 1
  `,

  /**
   * 3. 批次寫入指定市場當日快取資料
   * 參數：
   *   $1: market_id ('TW' 或 'US')
   *   $2: fetch_date (YYYY-MM-DD)
   *   $3: jsonb 陣列資料
   */
  INSERT_CACHE_ROWS: `
    INSERT INTO stock_news (
      market_id, fetch_date, stock_id, stock_name, ex_date, pay_date, cash_dividend, stock_dividend, crtdt
    )
    SELECT
      $1, $2, src.stock_id, src.stock_name, src.ex_date, src.pay_date, src.cash_dividend, src.stock_dividend, NOW()
    FROM jsonb_to_recordset($3::jsonb) AS src(
      stock_id TEXT,
      stock_name TEXT,
      ex_date DATE,
      pay_date DATE,
      cash_dividend TEXT,
      stock_dividend TEXT
    )
    ON CONFLICT (market_id, fetch_date, stock_id, ex_date)
    WHERE ex_date IS NOT NULL
    DO NOTHING
  `,

  /**
   * 4. 新增當日快取完成標記列 (ex_date 為 NULL)
   * 參數：
   *   $1: market_id ('TW' 或 'US')
   *   $2: fetch_date (YYYY-MM-DD)
   */
  INSERT_CACHE_MARKER: `
    INSERT INTO stock_news (
      market_id, fetch_date, stock_id, stock_name, ex_date, pay_date, cash_dividend, stock_dividend, crtdt
    )
    VALUES ($1, $2, NULL, NULL, NULL, NULL, NULL, NULL, NOW())
    ON CONFLICT (market_id, fetch_date)
    WHERE ex_date IS NULL
    DO NOTHING
  `,

  /**
   * 5. 讀取指定市場與日期的快取資料列 (排除標記列)
   * 參數：
   *   $1: market_id ('TW' 或 'US')
   *   $2: fetch_date (YYYY-MM-DD)
   *   $3: userId (使用者識別碼)
   * 
   * [2026-11-05] 作廢：以 TO_CHAR 直接取出格式化時間字串 (YYYY-MM-DD HH24:MI:SS)
   * [2026-11-06] 異動說明：改為直接取出 crtdt 原始時間戳，前端再轉換為使用者本地時區
   * [2026-11-06] 原僅支援 ex_date >= 今天，改為支援除息後至發放日期間仍可查詢，並以 DISTINCT ON 排除跨日重複資料
   */
  GET_CACHED_NEWS_ROWS: `
    SELECT DISTINCT ON (n.stock_id, n.ex_date)
      n.stock_id,
      COALESCE(NULLIF(TRIM(c.stock_name), ''), NULLIF(TRIM(n.stock_name), ''), n.stock_id) AS stock_name,
      n.ex_date,
      COALESCE(n.pay_date::text, '-') AS pay_date,
      COALESCE(NULLIF(TRIM(n.cash_dividend), ''), '待公告') AS cash_dividend,
      COALESCE(NULLIF(TRIM(n.stock_dividend), ''), '-') AS stock_dividend,
      n.crtdt
    FROM stock_news n
    INNER JOIN stock_comp c
      ON c.stock_id = n.stock_id
     AND c.user_id = $3
     AND c.market_id = $1
     AND c.news_flag = 'Y'
    WHERE n.market_id = $1
      AND n.ex_date IS NOT NULL
      AND COALESCE(n.pay_date, n.ex_date) >= $2
    ORDER BY n.stock_id ASC, n.ex_date ASC, n.fetch_date DESC
  `
};

/**
 * =========================================================================
 * 4. 個股交易明細與波段查詢 (TRADING_QUERIES)
 * =========================================================================
 */
const TRADING_QUERIES = {
  /**
   * 1. 取得使用者在當前市場的標的清單 (下拉選單來源)
   * 參數：
   *   $1: userId
   *   $2: market_id ('TW' 或 'US')
   */
  GET_STOCKS_FROM_COMP: `
    SELECT 
      stock_id, 
      stock_name
    FROM public.stock_comp
    WHERE user_id = $1 AND market_id = $2
    GROUP BY stock_id, stock_name
    ORDER BY stock_id ASC;
  `,

  /**
   * [2026-12-31] 新增：取得當前市場各標的目前剩餘股數 (買入 - 賣出，即時計算，非資料表欄位)
   * 目的：前端依剩餘股數 > 0 在標的選單顯示 (進行中)；沒有交易的標的不會出現在結果中
   * 參數：
   *   $1: userId
   *   $2: market_id ('TW' 或 'US')
   */
  GET_STOCK_REMAINING_SHARES: `
    SELECT 
      t.stock_id,
      SUM(
        CASE 
          WHEN t.trade_type = 'BUY' THEN t.shares 
          WHEN t.trade_type = 'SELL' THEN -t.shares 
          ELSE 0 
        END
      ) AS remaining_shares
    FROM public.trade_store t
    WHERE t.user_id = $1
      AND t.stock_id IN (
        SELECT stock_id FROM public.stock_comp WHERE user_id = $1 AND market_id = $2
      )
    GROUP BY t.stock_id;
  `,

  /**
   * 2. 取得該標的所有回合清單與各回合持股剩餘量 (供回合下拉選單呈現進行狀態)
   * 參數：
   *   $1: userId
   *   $2: stockId (標的代碼)
   */
  GET_AVAILABLE_ROUNDS: `
    SELECT 
      round,
      COALESCE(SUM(
        CASE 
          WHEN trade_type = 'BUY' THEN shares 
          WHEN trade_type = 'SELL' THEN -shares 
          ELSE 0 
        END
      ), 0) AS remaining_shares
    FROM public.trade_store
    WHERE user_id = $1 AND stock_id = $2
    GROUP BY round
    ORDER BY round DESC;
  `,

  /**
   * 3. 查詢指定回合可賣股數，排除目前編輯之交易以避免重複扣減
   * 參數：
   *   $1: userId
   *   $2: stockId
   *   $3: round
   *   $4: excludedTradeId (新增時為 NULL)
   */
  GET_AVAILABLE_SHARES_EXCLUDING_TRADE: `
    SELECT
      COALESCE(SUM(
        CASE
          WHEN trade_type = 'BUY' THEN shares
          WHEN trade_type = 'SELL' THEN -shares
          ELSE 0
        END
      ), 0) AS available_shares
    FROM public.trade_store
    WHERE user_id = $1
      AND stock_id = $2
      AND round = $3
      AND ($4::text IS NULL OR trade_id::text <> $4::text);
  `,

  /**
   * 4. 查詢標的「最新回合」持股餘額 (用於判斷是否需要自動建議開立下一回合)
   * 參數：
   *   $1: userId
   *   $2: stockId (標的代碼)
   */
  GET_LATEST_ROUND_STATUS: `
    WITH latest_r AS (
      SELECT round
      FROM public.trade_store
      WHERE user_id = $1 AND stock_id = $2
      GROUP BY round
      ORDER BY round DESC
      LIMIT 1
    )
    SELECT 
      l.round,
      COALESCE(SUM(
        CASE 
          WHEN t.trade_type = 'BUY' THEN t.shares 
          WHEN t.trade_type = 'SELL' THEN -t.shares 
          ELSE 0 
        END
      ), 0) AS remaining_shares
    FROM latest_r l
    JOIN public.trade_store t 
      ON t.user_id = $1 AND t.stock_id = $2 AND t.round = l.round
    GROUP BY l.round;
  `,

  /**
   * 5. 查詢該標的「全歷史」累計部位與 5 大指標 (未選擇特定回合時使用)
   * 參數：
   *   $1: userId
   *   $2: stockId (標的代碼)
   */
  GET_STOCK_ALL_SUMMARY: `
    SELECT 
      -- 1. 目前總持股餘額 (股數)
      COALESCE(SUM(
        CASE 
          WHEN trade_type = 'BUY' THEN shares 
          WHEN trade_type = 'SELL' THEN -shares 
          ELSE 0 
        END
      ), 0) AS remaining_shares,

      -- 累計買進總股數 (計算平均持有成本的分母)
      COALESCE(SUM(CASE WHEN trade_type = 'BUY' THEN shares ELSE 0 END), 0) AS total_bought_shares,

      -- 2. 累計投入本金 (買進 net_total 總額)
      COALESCE(SUM(CASE WHEN trade_type = 'BUY' THEN net_total ELSE 0 END), 0) AS total_buy_cost,

      -- 3. 已實現收入 (賣出 net_total 總額)
      COALESCE(SUM(CASE WHEN trade_type = 'SELL' THEN net_total ELSE 0 END), 0) AS total_sell_revenue,

      -- 4. 累計配息與利息收入
      COALESCE(SUM(CASE WHEN trade_type IN ('REVENUE', 'INTEREST') THEN net_total ELSE 0 END), 0) AS total_dividends,

      -- 5. 全歷史總損益：(賣出收入 + 配息利息) - 買進總成本
      COALESCE(SUM(
        CASE 
          WHEN trade_type IN ('SELL', 'REVENUE', 'INTEREST') THEN net_total
          WHEN trade_type = 'BUY' THEN -net_total
          ELSE 0 
        END
      ), 0) AS total_pnl
    FROM public.trade_store
    WHERE user_id = $1 AND stock_id = $2;
  `,

  /**
   * 6. 彙總「指定回合」波段部位與指標 (下拉選單選定特定 round 時使用)
   * 參數：
   *   $1: userId
   *   $2: stockId (標的代碼)
   *   $3: rounds 陣列 ($3::int[])，支援整數 0, 1, 2...
   */
  GET_POSITION_BY_ROUNDS: `
    SELECT 
      COALESCE(SUM(
        CASE 
          WHEN trade_type = 'BUY' THEN shares 
          WHEN trade_type = 'SELL' THEN -shares 
          ELSE 0 
        END
      ), 0) AS remaining_shares,
      COALESCE(SUM(CASE WHEN trade_type = 'BUY' THEN shares ELSE 0 END), 0) AS total_bought_shares,
      COALESCE(SUM(CASE WHEN trade_type = 'BUY' THEN net_total ELSE 0 END), 0) AS total_buy_cost,
      COALESCE(SUM(CASE WHEN trade_type = 'SELL' THEN net_total ELSE 0 END), 0) AS total_sell_revenue,
      COALESCE(SUM(CASE WHEN trade_type IN ('REVENUE', 'INTEREST') THEN net_total ELSE 0 END), 0) AS total_dividends,
      COALESCE(SUM(
        CASE 
          WHEN trade_type IN ('SELL', 'REVENUE', 'INTEREST') THEN net_total
          WHEN trade_type = 'BUY' THEN -net_total
          ELSE 0 
        END
      ), 0) AS total_pnl
    FROM public.trade_store
    WHERE user_id = $1 AND stock_id = $2 AND round = ANY($3::int[]);
  `,

  /**
   * 7. 依回合集合查詢交易流水帳明細 (選取特定回合時載入表格清單)
   * 參數：
   *   $1: userId
   *   $2: stockId (標的代碼)
   *   $3: rounds 陣列 ($3::int[])

   * [2026-10-22] 移除所有 TO_CHAR，一律直接讀取原始欄位名稱 trade_date 與 mtdt
   */
  GET_TRADE_LOGS_BY_ROUNDS: `
    SELECT 
      trade_id,
      user_id,
      stock_id,
      round,
      trade_date,
      trade_type, 
      price,
      shares,
      fee,
      tax,
      net_total,
      note,
      crtdt,
      mtdt
    FROM public.trade_store
    WHERE user_id = $1 AND stock_id = $2 AND round = ANY($3::int[])
    ORDER BY trade_date DESC, crtdt DESC;
  `,

  /**
   * 8. 新增單筆交易流水明細 (維持原生 trade_store 11 欄結構，無 market_type 欄位)
   * 參數：
   *   $1: user_id, $2: stock_id, $3: round, $4: trade_date, $5: trade_type,
   *   $6: price, $7: shares, $8: fee, $9: tax, $10: net_total, $11: note
   * [2026-10-22] 異動說明：新增時 crtdt 與 mtdt 一併設定為 NOW()
   */
  INSERT_TRADE_LOG: `
    INSERT INTO public.trade_store (
      user_id, stock_id, round, trade_date, trade_type, 
      price, shares, fee, tax, net_total, note, crtdt, mtdt
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW(), NOW())
    RETURNING *;
  `,

  /**
   * 9. 更新單筆交易流水明細 (依據 trade_id 與 user_id 雙重條件驗證保護)
   * 參數：
   *   $1: stock_id, $2: round, $3: trade_date, $4: trade_type,
   *   $5: price, $6: shares, $7: fee, $8: tax, $9: net_total, $10: note,
   *   $11: trade_id, $12: user_id
   * [2026-10-22] 異動說明：更新時設定 mtdt 為 NOW()
   */
  UPDATE_TRADE_LOG: `
    UPDATE public.trade_store
    SET 
      stock_id = $1,
      round = $2,
      trade_date = $3,
      trade_type = $4,
      price = $5,
      shares = $6,
      fee = $7,
      tax = $8,
      net_total = $9,
      note = $10,
      mtdt = NOW()
    WHERE trade_id = $11 AND user_id = $12
    RETURNING *;
  `,

  /**
   * 10. 刪除單筆交易流水明細 (限制只能刪除所屬使用者的紀錄)
   * 參數：
   *   $1: trade_id, $2: user_id
   */
  DELETE_TRADE_LOG: `
    DELETE FROM public.trade_store
    WHERE trade_id = $1 AND user_id = $2
    RETURNING trade_id;
  `
};

/**
 * =========================================================================
 * 5. [2027-01-02] 年度報表基準查詢與 IUD (ANNUAL_QUERIES)
 * =========================================================================
 */
const ANNUAL_QUERIES = {
  /**
   * 查詢使用者年報清單（含 trade_store 自動彙算之已實現損益、股息利息、總損益、報酬率）
   * 規則：年末未實現損益 (end_unrl_pnl) 為 NULL 時，年度總損益與年度報酬率皆回傳 NULL
   * 參數：
   *   $1: userId (Clerk 使用者識別碼)
   *   $2: marketId (市場代碼，例如 'TW'、'US'；NULL 代表全部市場)
   *   $3: year (年度整數；NULL 代表全部年度)
   */
  GET_ANNUAL_LIST: `
    WITH annual_trades AS (
      SELECT
        t.user_id,
        c.market_id,
        EXTRACT(YEAR FROM t.trade_date)::int AS year,
        -- realized_pnl: 已實現損益（SELL - BUY，沿用既有 net_total 口徑）
        COALESCE(SUM(
          CASE
            WHEN t.trade_type = 'SELL' THEN t.net_total
            WHEN t.trade_type = 'BUY'  THEN -t.net_total
            ELSE 0
          END
        ), 0) AS realized_pnl,
        -- div_int_total: 已獲得股息及利息（REVENUE + INTEREST）
        COALESCE(SUM(
          CASE
            WHEN t.trade_type IN ('REVENUE', 'INTEREST') THEN t.net_total
            ELSE 0
          END
        ), 0) AS div_int_total
      FROM public.trade_store t
      INNER JOIN public.stock_comp c
        ON t.stock_id = c.stock_id AND t.user_id = c.user_id
      WHERE t.user_id = $1
        AND ($2::text IS NULL OR c.market_id = $2)
        AND ($3::int IS NULL OR EXTRACT(YEAR FROM t.trade_date)::int = $3)
      GROUP BY t.user_id, c.market_id, EXTRACT(YEAR FROM t.trade_date)::int
    )
    SELECT
      a.user_id,
      a.market_id,
      COALESCE(m.market_name, a.market_id) AS market_name,
      a.year,
      a.mkt_val,
      a.cash_val,
      a.start_pnl,
      a.end_unrl_pnl,
      COALESCE(tr.realized_pnl, 0)  AS realized_pnl,
      COALESCE(tr.div_int_total, 0) AS div_int_total,
      -- [2027-01-02] 年末未實現損益未填時不硬算總損益，避免年初負值被誤算成正收益
      CASE
        WHEN a.end_unrl_pnl IS NOT NULL THEN
          COALESCE(tr.realized_pnl, 0)
          + (a.end_unrl_pnl - COALESCE(a.start_pnl, 0))
          + COALESCE(tr.div_int_total, 0)
        ELSE NULL
      END AS annual_total_pnl,
      -- [2027-01-02] 年末未實現損益未填或分母 <= 0 時，年度報酬率回傳 NULL
      CASE
        WHEN a.end_unrl_pnl IS NOT NULL
         AND (COALESCE(a.mkt_val, 0) + COALESCE(a.cash_val, 0)) > 0 THEN
          ROUND((
            (
              COALESCE(tr.realized_pnl, 0)
              + (a.end_unrl_pnl - COALESCE(a.start_pnl, 0))
              + COALESCE(tr.div_int_total, 0)
            ) / (COALESCE(a.mkt_val, 0) + COALESCE(a.cash_val, 0)) * 100
          )::numeric, 2)
        ELSE NULL
      END AS annual_return_rate,
      a.mtdt
    FROM public.stock_annual a
    LEFT JOIN public.stock_market m
      ON m.user_id = a.user_id AND m.market_id = a.market_id
    LEFT JOIN annual_trades tr
      ON tr.user_id = a.user_id
     AND tr.market_id = a.market_id
     AND tr.year = a.year
    WHERE a.user_id = $1
      AND ($2::text IS NULL OR a.market_id = $2)
      AND ($3::int IS NULL OR a.year = $3)
    ORDER BY a.year DESC, a.market_id ASC;
  `,

  /**
   * 新增或覆蓋指定使用者、市場、年度的基準資料（I / U）
   * 參數：
   *   $1: user_id, $2: market_id, $3: year,
   *   $4: mkt_val, $5: cash_val, $6: start_pnl, $7: end_unrl_pnl
   */
  UPSERT_ANNUAL: `
    INSERT INTO public.stock_annual (
      user_id, market_id, year, mkt_val, cash_val, start_pnl, end_unrl_pnl, crtdt, mtdt
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT (user_id, market_id, year)
    DO UPDATE SET
      mkt_val      = EXCLUDED.mkt_val,
      cash_val     = EXCLUDED.cash_val,
      start_pnl    = EXCLUDED.start_pnl,
      end_unrl_pnl = EXCLUDED.end_unrl_pnl,
      mtdt         = CURRENT_TIMESTAMP
    RETURNING *;
  `,

  /**
   * 刪除指定使用者、市場、年度的基準資料（D，嚴格綁定 user_id 防越權）
   * 參數：
   *   $1: user_id, $2: market_id, $3: year
   */
  DELETE_ANNUAL: `
    DELETE FROM public.stock_annual
    WHERE user_id = $1
      AND market_id = $2
      AND year = $3
    RETURNING market_id, year;
  `
};


module.exports = {
  DASHBOARD_QUERIES,
  NEWSBOARD_QUERIES,
  TRADING_QUERIES,
  ANNUAL_QUERIES
};
