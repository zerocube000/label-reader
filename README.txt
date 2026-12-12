讀配料｜開發指南

主要開發分支：development。使用 Cloudflare Workers 靜態資源部署。一般訪客不提供網站內容維護、原始碼 ZIP 匯出及下載入口；公開 GitHub repository 與瀏覽器端靜態資源仍可被查閱。

用手機開啟網站。選「拍照」「從相簿選圖」或「用範例照片試掃」，直接拖曳裁切框四角或邊線調整範圍，拖動框內移動，按「辨識文字」，對照原圖校正文字，再按「確認並分析」。範例照片是製作的測試標籤。網頁使用 PaddleOCR.js（PP-OCRv5），在瀏覽器內辨識，無須申請 API 金鑰。首次辨識需連網下載 SDK、執行資源及模型；未保證離線辨識。拍攝和系統分享請使用 HTTPS 網址。


index.html / style.css：頁面內容和外觀。
app.js：上傳、OCR、警示、法規對照、比較、餐盤和分享。
labels.js：CSV 解析、原文標記及配料拆分。
data/alerts.csv：共用特殊族群提醒；四欄依序為名稱、關鍵詞、提醒文字、來源網址。別名用 | 分隔。已有的兩條規則分別涵蓋花生及阿斯巴甜／苯酮尿症。
data/aliases.csv：依原有臺灣食品添加物整理表製成。依官方品名連結別名和白話說明。新增別名後以標示原文測試，避免把單純子字串誤判為另一添加物。
data/official.json：食藥署「食品添加物使用範圍及限量暨規格標準資料集」（政府資料開放授權條款第 1 版），此次擷取 2026/12/09。https://data.gov.tw/dataset/9640
更新法規：進入上述資料集下載 JSON，以原欄位覆蓋 data/official.json，在 data/version.txt 寫入擷取日期，核對全國法規資料庫的施行日後發佈。同一物質可能有多個類別；保留全部紀錄。官方規格連結由食藥署提供。法規有效日期與限量適用條件須查核，包裝文字無法證明實際添加量。
OCR：使用 jsDelivr 的 @paddleocr/paddleocr-js@0.4.2/+esm，模型依 SDK 內建來源下載。舊 ocr/ 資料夾保留於 Git 歷史分支作為回復用途，現版不載入也不匯出。官方文件：https://www.paddleocr.ai/latest/en/version3.x/inference_deployment/cross_platform/browser.html

本機開發：在 GitHub development 分支用 VS Code 開發，可執行 python -m http.server 8000 開啟本機靜態網站。

兩包比較：在本頁依序收錄商品 A 與 B，支援重新掃描、直接校正已收錄文字與單獨清除。只比較成分表，保留不確定片段與原文。
營養評估：本頁內收錄成分表及營養標示；核對數值後評估濃度及實際攝取量，非健康總分。
PWA：網頁頁首、favicon、Android 一般及 maskable 圖示、iOS Apple Touch Icon 採相同橘色配料表圖形。已安裝裝置的圖示更新由作業系統管理。

拍照優先使用 HTTPS 下的 getUserMedia 即時後置相機預覽、拍照後裁切。相機不支援或權限不足時可選系統拍照（可能開啟相簿）或使用手機相機拍攝後從相簿選圖。取消、拍攝完成或頁面進入背景時釋放相機。仍須進行各手機瀏覽器實機測試。

iOS 穩定性：辨識長邊2200、最大300萬像素，檢測長邊1600、WASM單執行緒與單批次，辨識後釋放模型。一般裝置維持原參數。暫存分頁文字及操作進度2小時（不存照片），重新載入後恢復頁面、比較資料及營養草稿，營養數值須重新核對。可從頁尾清除本次資料。尚未完成 iOS 實機重複掃描驗證。

拍照只保留網頁授權即時相機；不支援時取消並用手機相機拍攝後從相簿選圖。頁尾問題回報／除錯資訊顯示最近12筆操作代碼、裝置及辨識尺寸、錯誤類型等摘要，暫存在分頁（2小時），不含照片、辨識原文或警示詞，可截圖、複製或清除。

OCR 初始化：保留固定 PaddleOCR.js 0.4.2 與 PP-OCRv5。SDK 匯入先使用 jsDelivr，失敗時嘗試 esm.sh 同版本。模型 auto 初始化失敗時嘗試 WASM 單執行緒、單批次；iOS 保留既有 WASM 模式。若兩種初始化均失敗，下次明確重試優先另一 SDK 來源。除錯紀錄增至24筆，區分圖片前處理、SDK 匯入、模型初始化、辨識與後處理，僅保存分類及已知錯誤片段，不保存任意錯誤內容或 URL。備援 CDN 及手機實機連線仍需驗證。

模型同源中繼：Cloudflare Worker 的 /ocr-assets/v5/det.tar 與 rec.tar 對應官方 PP-OCRv5 ONNX tar，固定路徑、僅 GET/HEAD，串流回傳並嘗試使用邊緣與瀏覽器 HTTP 快取7天。原始照片不傳送。若同源模型失敗，嘗試原始 SDK 模型來源；WASM 與 SDK 仍依原始來源，非完整離線自託管。Cloudflare 部署及上游連線尚需確認。

模型本地部署：wrangler build.command 執行 node scripts/prepare-ocr.mjs，從 PaddlePaddle 官方 Hugging Face pinned revisions 取得 ONNX/YAML、驗證權重 SHA-256 及 model_name、封裝為未壓縮 USTAR；失敗時使用 pinned TAR 鏡像且檢查整檔與內部權重雜湊。兩檔部署為 /ocr-assets/v5/det.tar 與 rec.tar；任何驗證失敗均阻止建置。執行時不再轉送外部模型，首次載入由本站下載，HTTP cache max-age 7天。SDK、OpenCC、WASM 仍使用原 CDN，非完全離線自託管。若本機測試請先 node scripts/prepare-ocr.mjs。

直接輸入：比較 A/B、營養成分表/營養標示卡片提供拍照、相簿、貼上文字。即時相機直接開啟；相簿選定照片才切換共用掃描器，取消不清除原草稿。貼上文字直接聚焦校正欄，照片區暫隱藏；再次拍照/選圖恢復照片區。保留辨識及收錄確認、營養逐項驗證；其他版本各自保留相機與 OCR 實作。

內建警示（20261213-allergen1）：data/alerts.csv 依衛授食字第1071302165號增為11類食品過敏原＋原苯酮尿症，保留花生/PKU 名稱與 localStorage 停用設定；新增規則預設啟用。labels.js 的 alertRanges/alertPhrases/alertContext 供掃描與營養評估共用，減少蛋白質等常見誤命中，保留否定、可能含有及製程文字並提示核對；不檢測實際過敏原、濃度或法規合規。法規例外寫在提醒文字，不自動判定豁免。

成分擷取修正：接受 OCR 圓點、半形句點、逗號及頓號後的成分標題；共用配料切詞保留小數點。DL-蘋果酸正式別名補充；維生素通用名稱另列類別與可能形式示例，非確切品名。分享包含疑似添加物及維生素類別；除錯 ADD-ANALYSIS 僅列擷取長度、斷詞及命中數量。保留原 OCR 模型與相機。

OCR 操作提示：共用掃描照片區、辨識完成訊息、掃描標示／兩包比較／營養評估操作說明及內嵌掃描提示，提醒文字效果不佳時重拍或重新裁切再辨識；不改模型、參數或資料比對。
