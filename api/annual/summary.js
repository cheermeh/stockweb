// api/annual/summary.js
// [2027-01-02] 年度報表查詢與 IUD API（支援 GET / POST / DELETE，市場清單沿用 DASHBOARD_QUERIES.GET_DISTINCT_MARKETS_BY_STOCK）

// 變數用途說明：query 提供參數化 PostgreSQL 查詢函式，防止 SQL Injection
const { query } = require('../lib/db');
// 變數用途說明：getAuthenticatedUser 驗證 Clerk Bearer JWT 並回傳 { userId } | null
const { getAuthenticatedUser } = require('../lib/server-auth');
// 變數用途說明：DASHBOARD_QUERIES 含既有市場主檔查詢；ANNUAL_QUERIES 含年報查詢、UPSERT 與刪除 SQL
const { DASHBOARD_QUERIES, ANNUAL_QUERIES } = require('../lib/queries');

/**
 * [2027-01-02] 將輸入值轉為有限數值或 null（空字串、null、undefined 或非數值皆回傳 null）
 * 變數用途說明：
 *   value: 傳入的原始值
 *   num:   轉換後的數字結果
 */
function toNullableNumber(value) {
  if (value === '' || value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

module.exports = async (req, res) => {
  try {
    // 變數用途說明：authUser 驗證通過後的 Clerk 使用者資訊物件
    const authUser = await getAuthenticatedUser(req);
    // 未通過 JWT 驗證時直接回傳 401
    if (!authUser || !authUser.userId) {
      return res.status(401).json({ success: false, message: '未授權或登入已過期' });
    }
    // 變數用途說明：userId 當前登入使用者識別碼，用於多租戶資料隔離
    const userId = authUser.userId;

    // 1. GET：查詢年報清單與完整市場別清單
    if (req.method === 'GET') {
      // 變數用途說明：marketId 選填市場代碼（轉大寫；未指定為 null）
      const marketId = req.query.market_id
        ? String(req.query.market_id).trim().toUpperCase()
        : null;
      // 變數用途說明：year 選填年度整數（未指定為 null）
      const year = req.query.year ? parseInt(req.query.year, 10) : null;

      // 驗證年度參數範圍，避免無效查詢進入資料庫
      if (year !== null && (Number.isNaN(year) || year < 2000 || year > 2100)) {
        return res.status(400).json({ success: false, message: '年度格式不正確' });
      }

      // 變數用途說明：annualRes 年報彙算查詢結果；marketsRes 使用者完整市場主檔查詢結果
      const [annualRes, marketsRes] = await Promise.all([
        query(ANNUAL_QUERIES.GET_ANNUAL_LIST, [userId, marketId, year]),
        query(DASHBOARD_QUERIES.GET_DISTINCT_MARKETS_BY_STOCK, [userId])
      ]);

      return res.status(200).json({
        success: true,
        data: annualRes.rows,
        markets: marketsRes.rows
      });
    }

    // 2. POST：新增或覆蓋年度基準（I / U via UPSERT）
    if (req.method === 'POST') {
      // 變數用途說明：body 前端送出的 JSON 請求主體
      const body = req.body || {};
      // 變數用途說明：postMarketId 必填市場代碼（轉大寫）
      const postMarketId = String(body.market_id || '').trim().toUpperCase();
      // 變數用途說明：postYear 必填年度整數
      const postYear = parseInt(body.year, 10);

      // 驗證複合主鍵必填欄位
      if (!postMarketId || Number.isNaN(postYear) || postYear < 2000 || postYear > 2100) {
        return res.status(400).json({ success: false, message: '請提供正確的市場別與年度' });
      }

      // 變數用途說明：mktVal 年初股票市值；cashVal 年初現金總額；startPnl 年初未實現損益；endUnrlPnl 年末未實現損益
      const mktVal = toNullableNumber(body.mkt_val);
      const cashVal = toNullableNumber(body.cash_val);
      const startPnl = toNullableNumber(body.start_pnl);
      const endUnrlPnl = toNullableNumber(body.end_unrl_pnl);

      // 變數用途說明：upsertRes UPSERT 執行後回傳的資料列
      const upsertRes = await query(ANNUAL_QUERIES.UPSERT_ANNUAL, [
        userId,
        postMarketId,
        postYear,
        mktVal,
        cashVal,
        startPnl,
        endUnrlPnl
      ]);

      return res.status(200).json({ success: true, data: upsertRes.rows[0] });
    }

    // 3. DELETE：刪除指定年度基準（D，嚴格綁定 userId 防越權）
    if (req.method === 'DELETE') {
      // 變數用途說明：deleteMarketId 欲刪除之市場代碼
      const deleteMarketId = req.query.market_id
        ? String(req.query.market_id).trim().toUpperCase()
        : '';
      // 變數用途說明：deleteYear 欲刪除之年度整數
      const deleteYear = parseInt(req.query.year, 10);

      // 驗證刪除主鍵參數
      if (!deleteMarketId || Number.isNaN(deleteYear)) {
        return res.status(400).json({ success: false, message: '缺少市場別或年度參數' });
      }

      // 變數用途說明：deleteRes DELETE 執行結果
      const deleteRes = await query(ANNUAL_QUERIES.DELETE_ANNUAL, [userId, deleteMarketId, deleteYear]);
      // 查無資料或非本人資料時回傳 404
      if (deleteRes.rowCount === 0) {
        return res.status(404).json({ success: false, message: '找不到該筆資料或無權刪除' });
      }

      return res.status(200).json({ success: true, data: deleteRes.rows[0] });
    }

    // 不支援的 HTTP 方法統一回傳 405
    res.setHeader('Allow', ['GET', 'POST', 'DELETE']);
    return res.status(405).json({ success: false, message: '不支援的請求方法' });
  } catch (err) {
    console.error('[API /api/annual/summary Error]:', err);
    return res.status(500).json({ success: false, message: err.message || '伺服器內部錯誤' });
  }
};
