<p align="center">
  <img src="assets/banner.jpg" alt="FB Friend Offline Analyzer Banner" width="100%" />
</p>

<h1 align="center">FB Friend Offline Analyzer</h1>

<p align="center">
  <strong>純本地離線 Facebook 好友互動與關聯權重分析工具</strong><br/>
  貼上或上傳網頁原始碼・SQLite 歷史紀錄保存・多次查詢趨勢與排名變化追蹤
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Python-3.9%2B-3776AB?logo=python&logoColor=white" alt="Python 3.9+" />
  <img src="https://img.shields.io/badge/FastAPI-Local_Web-009688?logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/SQLite-Local_DB-003B57?logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/Privacy-100%25_Offline-10B981" alt="100% Offline" />
</p>

---

## ✨ 專案簡介

**FB Friend Offline Analyzer** 是一個運行在本機端的輕量 Web 工具，透過**純離線解析**你從瀏覽器複製的 Facebook 首頁 HTML 原始碼，自動整理出系統內嵌的互動關聯名單、朋友／非朋友關係、頭像、右側聯絡人順位、近期搜尋紀錄與最後活躍時間，並存入本地 SQLite 資料庫以追蹤長期的排名變化。

> 🔒 **隱私與安全保證**：本工具**不會**連上 Facebook、**不會**讀取瀏覽器 Cookie 或既有已登入的 Facebook Session，也不會將任何資料上傳到外部伺服器，所有解析與資料庫皆在你的本機完成。

---

## 🚀 核心功能（Phase 1）

### 1. 原始碼離線分析（頁籤 1）
- **雙輸入模式**：支援直接貼上（`Ctrl+V` 處理 5MB+ 超大 HTML 不卡頓）或拖曳／選擇 `.txt` / `.html` 檔案上傳。
- **右側固定輸入欄 + 固定表頭**：左側分析表格往下捲動時，表頭與右側輸入面板皆維持固定位置。
- **多維度訊號整合**：
  - `bootstrap_keywords`：擷取搜尋預載名單與內部關聯權重分數（**互動關聯分**，特徵編號 `16173`）。
  - `direct_nav_result` / `high_confidence_result`：精準區分 **朋友**（`type: "FRIEND"`）與 **非朋友（追蹤中的創作者／公開帳號）**，並自動排除帳號本人。
  - `messenger_inbox_tray_contacts`：整合首頁右側聯絡人互動排序與上線狀態（`ACTIVE` / `OFFLINE`）。
  - `AvailableListInitialData`：整合最後活躍時間戳記（`lastActiveTimes`）。
  - `recent_searches`：標註是否出現在近期搜尋紀錄中。
- **直覺排序與篩選**：支援 `僅朋友 / 僅非朋友 / 全部` 篩選、點擊表頭即可針對「互動關聯分」、「最後活躍時間」、「總排名」、「對象」即時升降冪排序、關鍵字搜尋。
- **流暢分頁載入**：預設顯示 **150 筆**，底部點擊「往下顯示更多」每次追加 **100 筆**。

### 2. 歷史查詢紀錄（頁籤 2）
- 每次分析自動寫入本地 SQLite（`data/fb_friend.db`），僅存結構化分析結果，輕巧不佔空間。
- 可隨時回看任意歷史紀錄的完整名單、篩選與排序，支援重新命名備註與刪除紀錄。

### 3. 多次歷史趨勢分析（頁籤 3）
- 跨多次歷史紀錄自動彙整每位對象的：
  - **出現次數**與**出現率（%）**
  - **平均排名 / 最佳排名 / 最差排名 / 最新排名**
  - **排名變化幅度（▲ 上升 / ▼ 下降）**
  - **平均與最新互動關聯分**
  - **展開歷次排名軌跡**
- 支援依出現次數、平均排名、最佳排名、最新排名、升／降幅度與關聯分數自由排序。

---

## 🛠️ 快速開始（Windows）

### 一鍵啟動（無需任何開發工具）
直接雙擊專案根目錄的 **`start.bat`**：
1. 自動使用內建虛擬環境 `.venv` 啟動本機伺服器。
2. 預設使用 Port `8787`；若連接埠已被佔用，會**自動往後順移**（`8788 → 8789 → ...` 最多檢測 100 個）。
3. 啟動後 1.5 秒自動開啟預設瀏覽器進入操作介面。

### 手動安裝與啟動
若首次在新環境部署，請執行：
```powershell
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
.\.venv\Scripts\python.exe run.py
```

---

## 📋 如何取得 Facebook 首頁原始碼？

1. 用電腦版瀏覽器開啟並登入 `https://www.facebook.com/` 首頁。
2. 在頁面空白處按右鍵選擇「檢視網頁原始碼」（或直接按快捷鍵 **`Ctrl + U`**）。
3. 按 **`Ctrl + A`** 全選 → **`Ctrl + C`** 複製（或 **`Ctrl + S`** 存成 `.html` / `.txt`）。
4. 回到本工具貼上或拖曳檔案，即可完成離線解析。

---

## 📁 專案結構

```text
d:\project\fb-friend\
├── app.py              # FastAPI 後端 API 與靜態資源服務
├── fb_parser.py        # 離線 Facebook HTML 原始碼解析引擎
├── database.py         # SQLite 資料庫結構、分頁查詢與趨勢彙整
├── run.py              # 啟動器（自動偵測可用 Port + 自動開啟瀏覽器）
├── start.bat           # Windows 一鍵啟動腳本
├── requirements.txt    # Python 相依套件清單
├── assets/
│   └── banner.jpg      # Repo 介紹橫幅圖片
├── data/
│   └── fb_friend.db    # 本地 SQLite 資料庫（自動建立）
└── static/
    ├── index.html      # 三頁籤 SPA 介面
    ├── styles.css      # 深色主題樣式（右側固定面板 + 固定表頭）
    └── app.js          # 前端互動、大檔貼上優化、排序與分頁邏輯
```

---

## ℹ️ 說明與注意事項

- **互動關聯分（特徵 `16173`）** 代表 Facebook 搜尋與互動關聯模型預測你最可能搜尋／互動對象的權重，並非「誰偷看你個人檔案」的訪客紀錄。
- 頭像直接引用原始碼中內嵌的公開 CDN 網址（並加上 `referrerpolicy="no-referrer"`）；Facebook CDN 簽章網址經過一段時間後可能會過期，屆時介面會自動切換為文字縮寫頭像。
