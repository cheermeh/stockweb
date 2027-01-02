// src/js/annual.js
// [2027-01-02] 年度報表頁前端邏輯（查詢 / 新增編輯 UPSERT / 刪除，市場與年度下拉選單維持完整快取）

document.addEventListener('DOMContentLoaded', async () => {
    // 登入權限檢查：未登入則阻斷並導回登入頁
    if (window.ClientAuth && !window.ClientAuth.requireAuth()) return;

    // 變數用途說明：filterMarket 頂部市場篩選下拉選單 DOM 元素
    const filterMarket = document.getElementById('filter-market');
    // 變數用途說明：filterYear 頂部年度篩選下拉選單 DOM 元素
    const filterYear = document.getElementById('filter-year');
    // 變數用途說明：annualBody 年報表格 tbody DOM 元素
    const annualBody = document.getElementById('annual-body');
    // 變數用途說明：annualCount 顯示目前查詢筆數的文字標籤
    const annualCount = document.getElementById('annual-count');
    // 變數用途說明：modalAnnual 新增/編輯年度基準彈窗容器
    const modalAnnual = document.getElementById('modal-annual');
    // 變數用途說明：modalTitle 彈窗標題文字元素
    const modalTitle = document.getElementById('annual-modal-title');
    // 變數用途說明：toastEl 彈窗內操作結果提示列
    const toastEl = document.getElementById('annual-toast');
    // 變數用途說明：formAnnual 年度基準表單 DOM 元素
    const formAnnual = document.getElementById('form-annual');

    // 變數用途說明：inputMarket 彈窗內市場下拉選單（對應 stock_annual.market_id）
    const inputMarket = document.getElementById('input-annual-market');
    // 變數用途說明：inputYear 彈窗內年度輸入框（對應 stock_annual.year）
    const inputYear = document.getElementById('input-annual-year');
    // 變數用途說明：inputMktVal 彈窗內年初股票市值輸入框
    const inputMktVal = document.getElementById('input-mkt-val');
    // 變數用途說明：inputCashVal 彈窗內年初現金總額輸入框
    const inputCashVal = document.getElementById('input-cash-val');
    // 變數用途說明：inputStartPnl 彈窗內年初未實現損益輸入框
    const inputStartPnl = document.getElementById('input-start-pnl');
    // 變數用途說明：inputEndUnrlPnl 彈窗內年末未實現損益輸入框
    const inputEndUnrlPnl = document.getElementById('input-end-unrl-pnl');

    // 變數用途說明：btnOpenModal 開啟新增彈窗按鈕
    const btnOpenModal = document.getElementById('btn-open-annual-modal');
    // 變數用途說明：btnCloseModal 關閉彈窗按鈕
    const btnCloseModal = document.getElementById('btn-close-annual-modal');
    // 變數用途說明：btnCancel 彈窗取消按鈕
    const btnCancel = document.getElementById('btn-cancel-annual');
    // 變數用途說明：btnLogout 登出按鈕 DOM 元素
    const btnLogout = document.getElementById('btn-logout');

    // 變數用途說明：rowsCache 暫存目前查詢回傳的年報列陣列，供編輯帶入使用
    let rowsCache = [];
    // 變數用途說明：[2027-01-02] availableMarketsCache 快取使用者完整市場清單，避免篩選後縮水
    let availableMarketsCache = [];
    // 變數用途說明：[2027-01-02] allYearsCache 快取曾出現過的年度集合，避免篩選後縮水
    let allYearsCache = new Set();

    // 變數用途說明：[2027-01-02] sessionInfo 讀取目前登入工作階段資訊（比照 tradinglog.js）
    const sessionInfo = window.ClientAuth && typeof window.ClientAuth.getSessionInfo === 'function'
        ? window.ClientAuth.getSessionInfo()
        : {};
    // 變數用途說明：[2027-01-02] defaultMarketFromSession 儀表板/Session 帶入的預設市場代碼
    const defaultMarketFromSession = String(sessionInfo.market || '').trim().toUpperCase();
    // 變數用途說明：[2027-01-02] hasAppliedDefaultMarket 標記是否已套用過初始預設市場，避免覆蓋手動切換
    let hasAppliedDefaultMarket = false;

    /**
     * 切換新增/編輯彈窗顯示狀態
     * 變數用途說明：show 為 true 顯示彈窗、false 隱藏彈窗
     */
    const toggleModal = (show) => {
        if (!modalAnnual) return;
        modalAnnual.classList.toggle('hidden', !show);
        modalAnnual.classList.toggle('flex', show);
    };

    /**
     * 顯示彈窗內操作提示列
     * 變數用途說明：message 提示文字；isSuccess 決定成功或失敗樣式
     */
    const showToast = (message, isSuccess = true) => {
        if (!toastEl) return;
        toastEl.textContent = message;
        toastEl.classList.remove(
            'hidden',
            'bg-emerald-950/95', 'border-emerald-500/70', 'text-emerald-300',
            'bg-red-950/95', 'border-red-500/70', 'text-red-300'
        );
        toastEl.classList.add(
            ...(isSuccess
                ? ['bg-emerald-950/95', 'border-emerald-500/70', 'text-emerald-300']
                : ['bg-red-950/95', 'border-red-500/70', 'text-red-300'])
        );
        setTimeout(() => {
            toastEl.classList.add('hidden');
        }, 1500);
    };

    /**
     * 將輸入值轉為有限數值或 null
     * 變數用途說明：value 原始輸入字串；num 轉型後數值
     */
    const toNullableNumber = (value) => {
        if (value === '' || value === null || value === undefined) return null;
        const num = Number(value);
        return Number.isFinite(num) ? num : null;
    };

    /**
     * 格式化金額顯示，缺值統一顯示 '-'
     * 變數用途說明：value 待格式化數值；showSign 正數是否補 '+' 號
     */
    const formatMoney = (value, showSign = false) => {
        if (value === null || value === undefined || value === '') return '-';
        const num = Number(value);
        if (!Number.isFinite(num)) return '-';
        const prefix = showSign && num > 0 ? '+' : '';
        return `${prefix}${num.toLocaleString()}`;
    };

    /**
     * [2027-01-02] 依完整市場快取渲染頂部篩選與彈窗市場下拉選單（保留原選取值）
     * 變數用途說明：targetMarketId 彈窗編輯時可指定鎖定之市場代碼
     */
    const renderMarketOptions = (targetMarketId = '') => {
        // 變數用途說明：prevFilterMarket 篩選前頂部市場選單已選值
        const prevFilterMarket = filterMarket ? filterMarket.value : '';
        // 變數用途說明：marketMap 以 market_id 去重，優先採用後端 stock_market 主檔資料
        const marketMap = new Map();

        availableMarketsCache.forEach((m) => {
            if (!m || !m.market_id) return;
            const id = String(m.market_id).trim().toUpperCase();
            marketMap.set(id, m.market_name ? `${m.market_name} (${id})` : id);
        });

        // 若主檔尚未有資料，退回由目前 rowsCache 補充，避免選單全空
        if (marketMap.size === 0) {
            rowsCache.forEach((r) => {
                if (!r || !r.market_id) return;
                const id = String(r.market_id).trim().toUpperCase();
                marketMap.set(id, r.market_name ? `${r.market_name} (${id})` : id);
            });
        }

        // 變數用途說明：sortedMarkets 依市場代碼排序後的陣列
        const sortedMarkets = [...marketMap.entries()].sort((a, b) => a[0].localeCompare(b[0]));
        // 變數用途說明：optionsHtml 共用之 <option> 字串片段
        const optionsHtml = sortedMarkets
            .map(([id, label]) => `<option value="${window.ClientAuth.escapeHtml(id)}">${window.ClientAuth.escapeHtml(label)}</option>`)
            .join('');

        if (filterMarket) {
            filterMarket.innerHTML = '<option value="">全部市場</option>' + optionsHtml;
            if (marketMap.has(prevFilterMarket)) filterMarket.value = prevFilterMarket;
        }

        if (inputMarket) {
            inputMarket.innerHTML = '<option value="">-- 請選擇市場 --</option>' + optionsHtml;
            if (targetMarketId && marketMap.has(targetMarketId)) {
                inputMarket.value = targetMarketId;
            } else if (prevFilterMarket && marketMap.has(prevFilterMarket)) {
                inputMarket.value = prevFilterMarket;
            }
        }
    };

    /**
     * [2027-01-02] 依累積年度快取渲染頂部年度下拉選單（保留原選取值，不因篩選縮水）
     */
    const renderYearOptions = () => {
        if (!filterYear) return;
        // 變數用途說明：prevYear 篩選前年度選單已選值
        const prevYear = filterYear.value;
        // 變數用途說明：sortedYears 依年度由新到舊排序之陣列
        const sortedYears = [...allYearsCache].sort((a, b) => Number(b) - Number(a));

        filterYear.innerHTML = '<option value="">全部年度</option>' +
            sortedYears.map((y) => `<option value="${y}">${y}</option>`).join('');

        if (allYearsCache.has(prevYear)) {
            filterYear.value = prevYear;
        }
    };

    /**
     * 查詢年度報表清單與市場主檔（R）
     */
    async function loadAnnualReport() {
        try {
            // 變數用途說明：params 組合 GET 查詢字串（market_id、year 為選填）
            const params = new URLSearchParams();
            if (filterMarket && filterMarket.value) params.set('market_id', filterMarket.value);
            if (filterYear && filterYear.value) params.set('year', filterYear.value);

            // 變數用途說明：queryString 帶上問號的查詢字串
            const queryString = params.toString() ? `?${params.toString()}` : '';
            // 變數用途說明：res 呼叫後端 /api/annual/summary 的 fetch 回應
            const res = await window.ClientAuth.authFetch(`/api/annual/summary${queryString}`);
            if (res.status === 401) {
                if (window.ClientAuth && typeof window.ClientAuth.logout === 'function') {
                    await window.ClientAuth.logout();
                }
                return;
            }

            // 變數用途說明：rawText 原始回應文字，避免伺服器吐純文字錯誤頁時 JSON.parse 直接噴錯
            const rawText = await res.text();
            // 變數用途說明：result 解析後的 JSON 回傳物件
            let result = null;
            try {
                result = JSON.parse(rawText);
            } catch {
                throw new Error(rawText || `HTTP ${res.status}`);
            }

            if (!res.ok || !result.success) {
                throw new Error(result.message || `HTTP ${res.status}`);
            }

            rowsCache = Array.isArray(result.data) ? result.data : [];

            // 僅在後端有回傳 markets 陣列時更新完整市場快取
            if (Array.isArray(result.markets)) {
                availableMarketsCache = result.markets;
            }

            // [2027-01-02] 若初始帶入的市場不在後端 markets 主檔，退回全部市場並重查一次
            if (filterMarket && filterMarket.value && Array.isArray(result.markets) && result.markets.length > 0) {
                // 變數用途說明：existsInDb 判斷目前選取的市場是否存在於 stock_market 主檔
                const existsInDb = result.markets.some(
                    (m) => String(m.market_id || '').trim().toUpperCase() === filterMarket.value
                );
                if (!existsInDb) {
                    filterMarket.value = '';
                    renderMarketOptions();
                    await loadAnnualReport();
                    return;
                }
            }

            // 累積曾出現的年度，避免篩選單一市場或查無資料時把其他年度清掉
            rowsCache.forEach((row) => {
                if (row && row.year !== null && row.year !== undefined) {
                    allYearsCache.add(String(row.year));
                }
            });

            renderMarketOptions();
            renderYearOptions();
            renderTable(rowsCache);
        } catch (err) {
            // 變數用途說明：safeMsg 經 HTML 跳脫後的錯誤訊息，避免 XSS
            const safeMsg = window.ClientAuth && window.ClientAuth.escapeHtml
                ? window.ClientAuth.escapeHtml(err.message || '載入失敗')
                : (err.message || '載入失敗');
            if (annualBody) {
                annualBody.innerHTML = `<tr><td colspan="11" class="text-center py-8 text-red-400">載入失敗: ${safeMsg}</td></tr>`;
            }
            if (annualCount) annualCount.textContent = '共 0 筆';
        }
    }

    /**
     * 渲染 10 欄 Grid + 操作欄（共 11 欄）
     * 變數用途說明：rows 後端回傳的年報列陣列
     */
    function renderTable(rows) {
        if (!annualBody) return;
        if (annualCount) annualCount.textContent = `共 ${rows.length} 筆`;

        // [2027-01-02] stock_annual 無資料時顯示「沒有值」
        if (!rows.length) {
            annualBody.innerHTML = '<tr><td colspan="11" class="text-center py-8 text-gray-500">沒有值</td></tr>';
            return;
        }

        annualBody.innerHTML = rows.map((row) => {
            // 變數用途說明：hasEndPnl 判斷年末未實現損益是否已填入（未填則總損益與報酬率皆顯示 '-'）
            const hasEndPnl = row.end_unrl_pnl !== null && row.end_unrl_pnl !== undefined && row.end_unrl_pnl !== '';
            // 變數用途說明：totalPnl 已結算時的年度總損益數值；未結算為 null
            const totalPnl = hasEndPnl && row.annual_total_pnl !== null && row.annual_total_pnl !== undefined
                ? Number(row.annual_total_pnl)
                : null;
            // 變數用途說明：pnlClass 未結算用中性灰，其餘沿用既有損益樣式
            const pnlClass = totalPnl === null ? 'text-gray-400' : (totalPnl >= 0 ? 'text-profit' : 'text-loss');
            // 變數用途說明：rateText 年度報酬率百分比字串；未結算時顯示 '-'
            const rateText = hasEndPnl && row.annual_return_rate !== null && row.annual_return_rate !== undefined
                ? `${Number(row.annual_return_rate).toFixed(2)}%`
                : '-';
            // 變數用途說明：marketLabel 市場顯示文字（名稱 + 代碼）
            const marketLabel = row.market_name ? `${row.market_name} (${row.market_id})` : row.market_id;

            return `
        <tr>
          <td class="px-4 py-3">${window.ClientAuth.escapeHtml(marketLabel)}</td>
          <td class="px-4 py-3 font-mono">${row.year}</td>
          <td class="px-4 py-3 text-right">${formatMoney(row.mkt_val)}</td>
          <td class="px-4 py-3 text-right">${formatMoney(row.cash_val)}</td>
          <td class="px-4 py-3 text-right">${formatMoney(row.start_pnl, true)}</td>
          <td class="px-4 py-3 text-right">${formatMoney(row.realized_pnl, true)}</td>
          <td class="px-4 py-3 text-right">${formatMoney(row.div_int_total, true)}</td>
          <td class="px-4 py-3 text-right">${formatMoney(row.end_unrl_pnl, true)}</td>
          <td class="px-4 py-3 text-right ${pnlClass}">${formatMoney(totalPnl, true)}</td>
          <td class="px-4 py-3 text-right ${pnlClass}">${rateText}</td>
          <td class="px-4 py-3 text-center">
            <button type="button" class="btn-edit text-blue-400 hover:text-blue-300 mr-2.5 text-xs font-medium"
              data-market="${window.ClientAuth.escapeHtml(row.market_id)}" data-year="${row.year}">編輯</button>
            <button type="button" class="btn-delete text-gray-500 hover:text-red-400 text-xs font-medium"
              data-market="${window.ClientAuth.escapeHtml(row.market_id)}" data-year="${row.year}">刪除</button>
          </td>
        </tr>
      `;
        }).join('');

        bindRowEvents();
    }

    /**
     * 綁定每列的編輯與刪除按鈕
     */
    function bindRowEvents() {
        annualBody.querySelectorAll('.btn-edit').forEach((btn) => {
            btn.onclick = () => {
                // 變數用途說明：target 對應目前點擊列的年報資料物件
                const target = rowsCache.find(
                    (r) => r.market_id === btn.dataset.market && String(r.year) === btn.dataset.year
                );
                if (!target) return;

                if (modalTitle) modalTitle.textContent = '編輯年度基準';
                // 編輯時重建完整市場清單並鎖定複合主鍵
                renderMarketOptions(String(target.market_id || '').toUpperCase());
                if (inputMarket) inputMarket.disabled = true;
                if (inputYear) {
                    inputYear.value = target.year;
                    inputYear.disabled = true;
                }
                if (inputMktVal) inputMktVal.value = target.mkt_val ?? '';
                if (inputCashVal) inputCashVal.value = target.cash_val ?? '';
                if (inputStartPnl) inputStartPnl.value = target.start_pnl ?? '';
                if (inputEndUnrlPnl) inputEndUnrlPnl.value = target.end_unrl_pnl ?? '';
                if (toastEl) toastEl.classList.add('hidden');
                toggleModal(true);
            };
        });

        annualBody.querySelectorAll('.btn-delete').forEach((btn) => {
            btn.onclick = async () => {
                // 變數用途說明：marketId 刪除目標市場代碼；year 刪除目標年度
                const marketId = btn.dataset.market;
                const year = btn.dataset.year;
                if (!confirm(`確定要刪除 ${marketId} / ${year} 的年度基準嗎？`)) return;

                try {
                    // 變數用途說明：qs 刪除請求查詢字串
                    const qs = `market_id=${encodeURIComponent(marketId)}&year=${encodeURIComponent(year)}`;
                    const res = await window.ClientAuth.authFetch(`/api/annual/summary?${qs}`, { method: 'DELETE' });
                    const result = await res.json();
                    if (!result.success) throw new Error(result.message || '刪除失敗');
                    await loadAnnualReport();
                } catch (err) {
                    alert(`刪除失敗: ${err.message}`);
                }
            };
        });
    }

    // 新增／編輯送出（I / U via UPSERT）
    if (formAnnual) {
        formAnnual.onsubmit = async (e) => {
            e.preventDefault();

            // 變數用途說明：payload 送往後端 UPSERT 的主鍵與手填基準資料
            const payload = {
                market_id: inputMarket ? inputMarket.value.trim().toUpperCase() : '',
                year: inputYear ? Number(inputYear.value) : NaN,
                mkt_val: toNullableNumber(inputMktVal ? inputMktVal.value : ''),
                cash_val: toNullableNumber(inputCashVal ? inputCashVal.value : ''),
                start_pnl: toNullableNumber(inputStartPnl ? inputStartPnl.value : ''),
                end_unrl_pnl: toNullableNumber(inputEndUnrlPnl ? inputEndUnrlPnl.value : '')
            };

            try {
                const res = await window.ClientAuth.authFetch('/api/annual/summary', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const result = await res.json();
                if (!result.success) throw new Error(result.message || '儲存失敗');

                showToast('✓ 儲存成功', true);
                setTimeout(async () => {
                    toggleModal(false);
                    await loadAnnualReport();
                }, 600);
            } catch (err) {
                showToast(`✕ ${err.message}`, false);
            }
        };
    }

    if (btnOpenModal) {
        btnOpenModal.onclick = () => {
            if (formAnnual) formAnnual.reset();
            if (modalTitle) modalTitle.textContent = '新增年度基準';
            renderMarketOptions();
            if (inputMarket) inputMarket.disabled = false;
            if (inputYear) {
                inputYear.disabled = false;
                inputYear.value = (filterYear && filterYear.value) || String(new Date().getFullYear());
            }
            if (toastEl) toastEl.classList.add('hidden');
            toggleModal(true);
        };
    }

    if (btnCloseModal) btnCloseModal.onclick = () => toggleModal(false);
    if (btnCancel) btnCancel.onclick = () => toggleModal(false);
    if (filterMarket) filterMarket.onchange = loadAnnualReport;
    if (filterYear) filterYear.onchange = loadAnnualReport;

    if (btnLogout) {
        btnLogout.onclick = () => {
            if (window.ClientAuth && typeof window.ClientAuth.logout === 'function') {
                window.ClientAuth.logout();
            } else {
                sessionStorage.clear();
                localStorage.clear();
                window.location.replace('index.html');
            }
        };
    }

    // [2027-01-02] 首次載入前先帶入 Session 市場作為初始查詢條件
    if (!hasAppliedDefaultMarket && filterMarket && defaultMarketFromSession) {
        // 變數用途說明：initOpt 初始市場選項，確保首次 GET 就帶 market_id 查詢
        const initOpt = document.createElement('option');
        initOpt.value = defaultMarketFromSession;
        initOpt.textContent = defaultMarketFromSession;
        filterMarket.innerHTML = '';
        filterMarket.appendChild(initOpt);
        filterMarket.value = defaultMarketFromSession;
        hasAppliedDefaultMarket = true;
    }

    await loadAnnualReport();
});
