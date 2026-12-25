<p align="center">
  <img src="assets/banner.jpg" alt="FB Friend Offline Analyzer Banner" width="100%" />
</p>

<h1 align="center">FB Friend Offline Analyzer v1.1.1</h1>

<p align="center">
  <strong>純本地離線 Facebook 好友互動與關聯權重分析工具</strong><br/>
  貼上或上傳網頁原始碼・SQLite 歷史紀錄保存・多次查詢趨勢與排名變化追蹤
</p>

<div align="center">
<table>
<tr>
<td><img src="https://img.shields.io/badge/Version-v1.1.1-c56343" /></td>
<td><img src="https://img.shields.io/badge/Python-3.10%2B_(Rec.)-3776AB?logo=python&logoColor=white" /></td>
<td><img src="https://img.shields.io/badge/FastAPI-Local_Web-009688?logo=fastapi&logoColor=white" /></td>
<td><img src="https://img.shields.io/badge/SQLite-Local_DB-003B57?logo=sqlite&logoColor=white" /></td>
<td><img src="https://img.shields.io/badge/i18n-TW_%7C_JP_%7C_KR_%7C_EN_%7C_FR-ec4899" /></td>
<td><img src="https://img.shields.io/badge/License-MIT-10B981" /></td>
</tr>
</table>
</div>

<p align="center">
  <a href="#-專案簡介">繁體中文</a> •
  <a href="#-日本語-japanese">日本語</a> •
  <a href="#-한국어-korean">한국어</a> •
  <a href="#-english">English</a> •
  <a href="#-français-french">Français</a>
</p>

---

## ✨ 專案簡介

**FB Friend Offline Analyzer (v1.0)** 是一個運行在本機端的輕量 Web 工具，透過**純離線解析**你從瀏覽器複製的 Facebook 首頁 HTML 原始碼，自動整理出系統內嵌的互動關聯名單、朋友／非朋友關係、頭像、右側聯絡人順位、近期搜尋紀錄與最後活躍時間，並存入本地 SQLite 資料庫以追蹤長期的排名變化。

> 🔒 **隱私與安全保證**：本工具**不會**連上 Facebook、**不會**讀取瀏覽器 Cookie 或既有已登入的 Facebook Session，也不會將任何資料上傳到外部伺服器，所有解析與資料庫皆在你的本機完成。

---

## 🚀 核心功能（v1.0）

### 1. 原始碼離線分析（頁籤 1）
- **雙輸入模式**：支援直接貼上（`Ctrl+V` 處理 5MB+ 超大 HTML 不卡頓）或拖曳／選擇 `.txt` / `.html` 檔案上傳。
- **右側固定輸入欄 + 固定表頭**：左側分析表格往下捲動時，表頭與右側 300px 輸入面板皆維持固定位置。
- **多維度訊號整合**：
  - `bootstrap_keywords`：擷取搜尋預載名單與內部關聯權重分數（**互動關聯分**，特徵編號 `16173`）。
  - `direct_nav_result` / `high_confidence_result`：精準區分 **朋友**（`type: "FRIEND"`）與 **非朋友（追蹤中的創作者／公開帳號）**，自動排除帳號本人，並於排名欄優先顯示 `朋友 #N`。
  - `messenger_inbox_tray_contacts`：整合首頁右側聯絡人互動排序與上線狀態（`ACTIVE` / `OFFLINE`）。
  - `AvailableListInitialData`：整合最後活躍時間戳記（`lastActiveTimes`）。
  - `recent_searches`：標註是否出現在近期搜尋紀錄中。
- **直覺排序與篩選**：預設 `僅朋友`（依序為 `僅朋友`｜`僅非朋友`｜`全部`），支援直接**點擊表頭即時升降冪排序**（互動關聯分、最後活躍時間、總排名、對象）與關鍵字搜尋。
- **流暢分頁載入**：預設顯示 **150 筆**，底部點擊「往下顯示更多」每次追加 **100 筆**。

### 2. 歷史查詢紀錄（頁籤 2）
- 每次分析自動寫入本地 SQLite（`data/fb_friend.db`），僅存結構化分析結果，輕巧不佔空間。
- 可隨時回看任意歷史紀錄的完整名單、篩選與排序，支援重新命名備註與刪除紀錄。

### 3. 多次歷史趨勢分析（頁籤 3）
- 跨多次歷史紀錄自動彙整每位對象的 **出現次數／出現率（%）**、**平均／最佳／最差／最新排名**、**排名變化幅度（▲／▼）**、**平均與最新互動關聯分**，並可展開歷次排名軌跡。

### 4. 多語系、多主題與安全加固（v1.1）
- **5 語系即時切換**：右上角提供 **`TW` / `JP` / `KR` / `EN` / `FR`** 一鍵切換，免重整頁面即刻套用全介面並自動記憶偏好。
- **3 種介面主題**：提供 **大地色（預設）**、**科技藍**、**粉紅少女** 三套主題自由切換。
- **真 100% 離線開關**：右上角可一鍵關閉外部頭像載入（全部改用純文字縮寫頭像，零任何外部 CDN 連線）。
- **本機資安防護**：內建 URL 協定／網域白名單防 Stored XSS、一次性隨機 `X-App-Token` + `Origin` 驗證阻擋 CSRF、`TrustedHostMiddleware` 阻擋 DNS Rebinding、嚴格 CSP 與 30 MB 上傳上限、`json.JSONDecoder().raw_decode()` 穩定解析器與 SQLite WAL 模式。

---

## 🛠️ 快速開始（首次執行自動 Bootstrap）

### Windows 一鍵啟動
直接雙擊專案根目錄的 **`start.bat`**：
1. **首次執行自動 Bootstrap**：若偵測不到 `.venv`，會自動建立獨立虛擬環境並安裝 `requirements.txt`（第二次以後直接秒開）。
2. **自動初始化本地 SQLite**：首次啟動自動建立空白的 `data/fb_friend.db`（此資料庫已加入 `.gitignore`，不會上傳至 Git）。
3. **自動偵測 Port 並開啟瀏覽器**：預設使用 Port `8787`；若已被佔用會自動順移（`8788 → 8789 → ...` 最多 100 個），並在 1.5 秒後自動開啟預設瀏覽器。

### macOS / Linux 一鍵啟動
```bash
chmod +x start.sh
./start.sh
```
同樣內建自動 Bootstrap（建立 `.venv`、安裝套件、初始化空白 SQLite 並啟動網頁）。

---

## 📋 如何取得 Facebook 首頁原始碼？

1. 用電腦版瀏覽器開啟並登入 `https://www.facebook.com/` 首頁。
2. 在頁面空白處按右鍵選擇「檢視網頁原始碼」（或直接按快捷鍵 **`Ctrl + U`**）。
3. 按 **`Ctrl + A`** 全選 → **`Ctrl + C`** 複製（或 **`Ctrl + S`** 存成 `.html` / `.txt`）。
4. 回到本工具貼上或拖曳檔案，即可完成離線解析。

---

## 📁 專案結構

```text
fb-friend/
├── LICENSE             # MIT 開源授權條款
├── app.py              # FastAPI 後端 API、安全中介層與靜態資源服務
├── fb_parser.py        # 離線 Facebook HTML 解析引擎（raw_decode + URL 白名單）
├── database.py         # SQLite（WAL）資料庫結構、分頁查詢與多帳號趨勢彙整
├── run.py              # 啟動器（自動偵測可用 Port + 自動開啟瀏覽器）
├── start.bat           # Windows 一鍵啟動腳本（含首次自動 Bootstrap）
├── start.sh            # macOS / Linux 一鍵啟動腳本（含首次自動 Bootstrap）
├── requirements.txt    # Python 相依套件清單
├── tests/
│   └── test_app.py     # pytest 單元與資安防護測試套件
├── assets/
│   └── banner.jpg      # Repo 介紹橫幅圖片
├── data/
│   └── fb_friend.db    # 本地 SQLite 資料庫（自動建立，已加入 .gitignore）
└── static/
    ├── index.html      # 三頁籤 SPA 介面
    ├── styles.css      # 三套主題樣式（大地色 / 科技藍 / 粉紅少女）與固定表頭
    ├── i18n.js         # TW / JP / KR / EN / FR 五語系翻譯字典
    └── app.js          # 前端互動、大檔貼上優化、排序、分頁與多語邏輯
```

---

## ℹ️ 說明與安全／個資警語

- **互動關聯分（特徵 `16173`）** 代表 Facebook 搜尋與互動關聯模型預測你最可能搜尋／互動對象的權重，並非「誰偷看你個人檔案」的訪客紀錄。
- **原始碼敏感參數提醒**：已登入的 Facebook 首頁 HTML 原始碼內含 `fb_dtsg` 等當次工作階段參數。本工具**不會**將原始 HTML 寫入資料庫，但仍強烈建議你在解析完成後**立即刪除本機暫存的 `.html` / `.txt` 檔並清空剪貼簿**，避免經由雲端硬碟或剪貼簿工具意外外洩。
- **個人自用與個資合規**：本工具僅供個人私下檢視與研究使用，請勿將他人的分析名單、最後活躍時間等個資公開散布或用於商業用途。
- **頭像載入與真離線模式**：預設會載入原始碼內嵌的 `https://*.fbcdn.net` 頭像（帶 `referrerpolicy="no-referrer"`）；若希望完全零外部連線，請點擊右上角切為 **「真 100% 離線（不載入頭像）」** 模式。
- **Python 版本建議**：建議使用 **Python 3.11 / 3.12+**（Python 3.9 已於 2025-10 EOL，無法安裝最新修補版 `starlette >= 1.0.1`、`python-multipart >= 0.0.22` 與 `fastapi >= 0.129.0`）。升級 Python 後刪除 `.venv` 再重新執行 `start.bat` / `start.sh` 即可自動取得最新安全相依版本。

---

## 📜 Release History / 更新紀錄

### v1.1.1 (2026-12-26)
- **修復 Windows MIME 類型相容性**：於 `app.py` 明確註冊 `.js` (`application/javascript`) 與 `.css` (`text/css`)，解決部分 Windows 機碼將 `.js` 設為 `text/plain` 導致 `X-Content-Type-Options: nosniff` 阻擋腳本執行的問題，並補上 `pytest` 回歸測試。
- **修復 `start.bat` 啟動穩定性**：改寫為標準 Windows CRLF + 純 ASCII `goto` 結構，徹底避免 `cmd.exe` 解析 UTF-8 LF 多行區塊時閃退。
- **防瀏覽器舊快取**：靜態資源加上版本參數與 `Cache-Control: no-store`。
- **UI 體驗強化**：新增緊貼左欄右下角的「回到最上面（`↑`）」浮動按鈕（支援三主題配色與五語系提示）。

### v1.1 (2026-12-26)
- **本機資安加固**：
  - `profile_url`（僅允許 `https://*.facebook.com`）與 `avatar_url`（僅允許 `https://*.fbcdn.net`）前後端雙層白名單驗證，修復 Stored XSS 與外部圖片探測風險。
  - 新增一次性隨機 `X-App-Token` + `Origin` 驗證阻擋 CSRF、`TrustedHostMiddleware` 阻擋 DNS Rebinding、嚴格 CSP（`script-src 'self'`）與 30 MB 上傳／貼上上限。
  - 新增右上角 **「真 100% 離線（不載入頭像）」** 切換開關。
- **解析器與資料庫升級**：`fb_parser.py` 改用 `json.JSONDecoder().raw_decode()` 取代非貪婪 Regex；SQLite 啟用 `WAL` 模式與 `busy_timeout`；趨勢查詢支援 `account_id` 多帳號隔離；移除硬編碼中文並將內部主題代碼改為 `earth`。
- **工程與合規補齊**：新增 MIT `LICENSE`、`tests/test_app.py`（`pytest` 單元與資安測試）、安全／個資警語與 Python 3.10+ 升級建議。

### v1.0 (2026-12-26)
- **初版發佈（Phase 1）**：純離線解析 Facebook 首頁 HTML（支援 5MB+ 貼上與拖曳上傳），整合互動關聯分（特徵 `16173`）、朋友／非朋友判定、右側聯絡人順位、近期搜尋與最後活躍時間。
- **三頁籤工作流**：原始碼分析（150 + 100 分頁、固定表頭點擊排序、右側固定輸入欄）、SQLite 歷史查詢紀錄、多次歷史趨勢分析（出現次數、平均／最佳／最新排名與變化幅度）。
- **多語、多主題與一鍵部署**：內建 `TW / JP / KR / EN / FR` 五語系即時切換、大地色（預設）／科技藍／粉紅少女三套主題、`start.bat` / `start.sh` 首次自動 Bootstrap 與自動 Port Shift（`8787 → 8788...`）。

---

## 🌍 Multilingual Overview / 多言語ガイド

### 🇯🇵 日本語 (Japanese)
**FB Friend Offline Analyzer v1.0** は、Facebook ホーム画面の HTML ソースコードを**完全オフライン**で解析するローカル Web ツールです。ログインセッションや Cookie は一切使用せず、外部サーバーにもデータを送信しません。
- **主な機能**：HTML ソースの貼り付け／ファイルアップロード解析、友達／友達以外の自動判定、関連スコア・最終アクティブ時間でのクリックソート、150件初期表示＋100件ずつ追加読み込み、ローカル SQLite 履歴保存、複数回の出現回数・順位トレンド分析。
- **UI カスタマイズ**：5言語即時切替（`TW / JP / KR / EN / FR`）、3テーマ（アース / テックブルー / ピンク）、ポート競合時の自動シフト（`8787 → 8788...`）。
- **起動方法**：Windows では `start.bat` をダブルクリック、または `.\.venv\Scripts\python.exe run.py` を実行してください。

### 🇰🇷 한국어 (Korean)
**FB Friend Offline Analyzer v1.0**은 브라우저에서 복사한 Facebook 홈 HTML 소스를 **100% 오프라인**으로 분석하는 로컬 웹 도구입니다. Facebook 로그인 세션이나 쿠키에 접근하지 않으며, 모든 데이터는 로컬 SQLite에만 저장됩니다.
- **주요 기능**: 대용량 HTML 붙여넣기 및 파일 업로드 지원, 친구/비친구 자동 구분, 연관 점수 및 최근 활동 시간 헤더 클릭 정렬, 기본 150건 표시 + 100건씩 더 보기, SQLite 조회 기록 관리, 다회 분석 출현 빈도 및 순위 변동 추세 분석.
- **UI 지원**: 5개 언어 실시간 전환(`TW / JP / KR / EN / FR`), 3가지 테마(어스 톤 / 테크 블루 / 핑크), 포트 충돌 시 자동 이동(`8787 → 8788...`).
- **실행 방법**: Windows에서 `start.bat`을 더블 클릭하거나 `.\.venv\Scripts\python.exe run.py`를 실행하세요.

### 🇺🇸 English
**FB Friend Offline Analyzer v1.0** is a 100% local, offline web application that parses your saved Facebook home page HTML source—without touching any active Facebook login session, cookies, or external servers.
- **Key Features**: Paste (5MB+ smooth handling) or drag-and-drop `.txt`/`.html` upload; automatic Friend vs. Non-Friend classification; clickable sticky-header sorting by Affinity Score (`16173`) and Last Active Time; progressive loading (150 items initially, +100 per click); local SQLite history management; multi-run frequency and rank-delta trend analytics.
- **UI & Convenience**: Instant 5-language switcher (`TW / JP / KR / EN / FR`), 3 built-in themes (Earth default / Tech Blue / Sakura Pink), and automatic port shifting (`8787 → 8788...`) with auto browser launch.
- **Quick Start**: Double-click `start.bat` on Windows, or run `.\.venv\Scripts\python.exe run.py`.

### 🇫🇷 Français (French)
**FB Friend Offline Analyzer v1.0** est une application web locale fonctionnant **100 % hors ligne** pour analyser le code source HTML de votre page d'accueil Facebook, sans utiliser votre session Facebook ni envoyer de données vers un serveur externe.
- **Fonctionnalités clés** : Collage rapide (fichiers 5 Mo+) ou import `.txt`/`.html`, distinction automatique Amis / Non-amis, tri par clic sur les en-têtes figés (Score d'affinité & Dernière activité), affichage progressif (150 entrées par défaut, puis +100), historique local SQLite et analyse des tendances multi-exécutions.
- **Interface & Confort** : Changement instantané entre 5 langues (`TW / JP / KR / EN / FR`), 3 thèmes (Terre par défaut / Bleu Tech / Rose Sakura) et décalage automatique du port en cas de conflit (`8787 → 8788...`).
- **Démarrage rapide** : Double-cliquez sur `start.bat` sous Windows, ou exécutez `.\.venv\Scripts\python.exe run.py`.
