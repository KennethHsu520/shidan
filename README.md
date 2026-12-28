# 搞錢

加密貨幣模擬交易：邊交易邊學習，加上自己的交易團隊（訊號、時光機、風控）。

網站：https://kennethhsu520.github.io/shidan/

## 檔案

純靜態網頁，不用建置。`index.html` 依序載入下面的檔案，全部共用同一個全域範圍，順序不能亂。

- `css/app.css`：全部樣式
- `js/core/`：不碰畫面的核心
  - `engine.js` 帳戶、下單、段位
  - `team-signals.js` 訊號偵測、出場計畫、回測
  - `team-learn.js` 團隊學習、守則、資金控制
  - `lessons.js` 課程與名詞解釋
- `js/app/`：交易畫面
  - `base.js` 常數、格式化、狀態
  - `sync.js` GitHub Gist 雲端同步
  - `market.js` 幣安行情、練習行情、幣種清單
  - `trading.js` 下單輔助
  - `pro.js` 下單設定、訂單簿、成交、指標、價格提醒、自選
  - `chart.js` 走勢圖
  - `trade-view.js` 交易頁
  - `pages.js` 學習、成績、彈窗、課程
  - `actions.js` 按鈕動作
- `js/team/`：交易團隊
  - `state.js` 團隊資料存取
  - `market-data.js` 大盤資料、新聞、數據日曆
  - `sectors-thesis.js` 板塊輪動、論點追蹤
  - `whale.js` 巨鯨觀察員（大單、爆倉、大戶多空比）
  - `shadow.js` 否決紀錄、影子單、團隊動態、冷場練習單
  - `risk.js` 週報、稽核、防守規則、反方審查
  - `strategy.js` 策略淘汰制、每日筆數上限（一般 16、大膽學習 40）、交易計畫、週報計算
  - `replay.js` 離線補跑
  - `runtime.js` 掃描、下單、管單、大膽學習
  - `delegation.js` 請團隊判斷、委託
  - `kronos.js` 讀取 Kronos 預測（交易頁預測線、團隊影子學習條件、團隊頁說明）
  - `panels.js`、`analysis.js`、`view.js` 團隊頁
- `js/app/home.js`：首頁「今天該不該交易」（放在團隊檔案後面載入）
- `js/main.js`：啟動
- `icons/`：網頁與主畫面圖示

## 台股版

`tw.html` 是獨立一頁，跟加密貨幣共用 `css/app.css`、`js/core/engine.js`、`js/app/chart.js`、`js/app/sync.js`、`js/app/lesson-ui.js`；頁首的切換在 `js/core/market-switch.js`。

- `js/tw/rules.js` 交易規則（漲跌停、手續費、證交稅、融資融券、升降單位）、`universe.js` 股票名單與行事曆、`engine.js` 帳戶與撮合
- `js/tw/brain.js` 團隊大腦（10 種短線策略、動能排名、時光機）、`team.js` 團隊執行、`team-view.js` 團隊頁
- `js/tw/data.js` 行情（鉅亨網、富果、FinMind、證交所）、`trade.js` 交易頁、`pages.js` 其他頁、`learn.js` 課程、`main.js` 啟動
- `tools/tw-data.mjs` 證交所每日資料，由 `tw-data.yml` 放到 `tw-data` 分支；`tools/tw-runner.mjs` 雲端團隊，由 `tw-team.yml` 執行
- 額度分配在 `brain.js` 的 `SLEEVE`、動能設定在 `MOM`
- 測試：`python3 tests/tw_all.py <名稱>` 可以只跑一段，名稱在檔案最上面的 `NAMES`
- 每年 12 月要更新 `universe.js` 的休市日與行事曆

## 雲端團隊

- `.github/workflows/team.yml`：每小時執行一次，用無頭瀏覽器打開這個網站，讓團隊用真實行情工作 50 分鐘，資料經由 Gist 同步
- `.github/workflows/keepalive.yml`：每月兩次重新啟用排程，避免 60 天沒更新被停用
- `tools/runner.mjs`：雲端執行程式；需要在 Settings → Secrets → Actions 新增 `GAOQIAN_TOKEN`（只要 Gists 讀寫權限）
- 手機打開網頁時會每分鐘留一次心跳，雲端團隊看到就暫停；手機離開約 2～3 分鐘後雲端接手

## 測試

`python3 tests/run_all.py`：引擎、手機與電腦版全部按鈕、下單、團隊、模擬即時行情、雲端同步，全部通過才上線。

## Kronos 預測（雲端）

`.github/workflows/kronos.yml` 每小時在 GitHub Actions 用 CPU 跑開源模型 Kronos-small（`tools/kronos/`），預測成交額前 20 大幣未來 24 根 1 小時 K，結果推到 `kronos-data` 分支的 `kronos.json`，網站從 raw.githubusercontent.com 讀。每天 05:35（UTC）加跑一批歷史回測，累積在 `bt-raw.json`。
