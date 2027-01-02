# release note: v 2.2.2 
1. 交易記錄及標的提供連續新增功能
2. DB時間欄位改為CRTDT
3. US的STOCK沒有NAME所以改為選填

# release note: V 2.3.0
1. Dashboard增加搜尋功能

# release note: V 2.3.1
1. TradingLog連續新增成功時出現提示

# release note: V 2.3.2
1. 增加區間損益合計功能(含息/不含息)
2. 收入: SELL+REVERNUE+INTEREST
3. 支出: BUY
4. 不計INPUT跟OUPUT避免重覆計算

# release note: V 2.3.3
1. TradingLog警示訊息由msgbox改為toast
2. 修改Tradinglog標的下拉選單無法載入問題
3. 登入的帳號欄位顏色修正
4. 修正連續新增時, 已進下一回合, 回合數不正確

# release note: V 3.0.0
1. 架設CLI開發環境
2. 建立市場別新增功能
3. 重構DB(拆三個TABLE)

# release note: V 3.1.0
1. 移除GEMINI CLI設定
2. Dashboard增加編輯備註功能
3. Dashboard標的顯示中文名稱

# release note: V 3.1.1
1. 加強新增及編輯時的XSS安全性

# release note: V 3.1.2
1. 新增最後修改時間 (UI/DB)
2. 時間呈現全部使用CLINET SIDE

# release note: V 3.2.0
1. 修改在外層選標的, 新增交易記錄回合數不正確的問題
2. 新增在交易記錄可直接選標的, 不再限制只允許由外層帶入

# release note: V 5.0.0
1. 新增最新除權息消息功能 (UI/DB)

# release note: V 5.1.0
1. 改每日只至網站抓取一次資料, 取得後直接由網站DB取得今日新聞, 防止不斷呼叫API
2. 顯示資料最新取得時間 (以前端轉成CLINET時間)
3. 新增標的時可選擇是否要顯示除權息消息

# release note: V 5.2.0
1. 台股新聞改由MoneyDJ取得
2. 發放日未到之前的新聞都不刪除且一律只取最後一次取得的新聞(每天可能重覆取)

# release note: V 5.3.0
1. 美股新聞改由ALPHA_VANTAGE取得
2. 即時沒有最新消息, 也會顯示取得消息時間, 避免誤解無執行

# release note: V 5.5.0
1. 新聞頁可直接切換台美

# release note: V 5.6.0
1. 修改新增交易記錄或標的連點重覆新增的問題
2. 增加開窗寫入時提示, 避免誤解沒有在執行

# release note: V 5.7.0
1. 修正美股時間與台灣時間差造成抓不到新聞

# release note: V 6.0.0
1. 匯出EXCEL
2. 修改TRADINGLOG可以載入全部記錄

# release note: V 6.0.1
1. 修正買入賣出計算公式錯誤
2. 新增超賣規則(編輯時不扣到已扣數量)
3. net_total一律重新計算
4. 註解避免前端攻擊

# release note: V 6.0.2
1. 修正手續費及稅可輸入負數
2. 修正市場別切換異常
3. 儀表版修改時若有查詢條件仍保留

# release note: V 6.0.3
1. 儀表板新增出入金合計

# release note: V 6.1.0
1. 進行中的標的在交易頁下拉選單顯示
2. 合計的數字顏色修改
3. 日期元件年份限制4碼

# release note: V 6.2.0
1. 新增年報功能
