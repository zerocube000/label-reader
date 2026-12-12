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

OpenCV 實驗分支（不合併 dev/main）：固定 @techstark/opencv-js 4.10.0-release.1 由 Cloudflare 建置階段 npm pack 並部署。原圖為預設；使用者可展開前處理實驗選擇 CLAHE（灰階、2.0/8x8）、光照正規化、RGB 單通道、輕度銳化、光照+CLAHE。每次僅處理一次裁切圖，原尺寸及 OCR 參數不變。專用 Worker 45 秒超時並終止，Mat/CLAHE 於 finally 釋放；失敗用原圖，除錯記錄 CV-START/OK/FAIL 及方法、耗時、尺寸。尚未驗證實際 OpenCV WASM 建置或手機辨識效果；建置失敗不影響原分支。

直接輸入：比較 A/B、營養成分表及營養標示卡片直接提供拍照、相簿、貼上文字；保留 OpenCV 實驗及原圖預設。相簿選定照片才切換掃描器，取消不清除原草稿；貼上文字直達校正欄。
