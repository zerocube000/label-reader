讀配料｜網站交接指南

第一次試用
用手機開啟網站。選「拍照」「從相簿選圖」或「用範例照片試掃」，直接拖曳裁切框四角或邊線調整範圍，拖動框內移動，按「辨識文字」，對照原圖校正文字，再按「確認並分析」。範例照片是製作的測試標籤。網頁使用 PaddleOCR.js（PP-OCRv5），在瀏覽器內辨識，無須申請 API 金鑰。首次辨識需連網下載 SDK、執行資源及模型；未保證離線辨識。拍攝和系統分享請使用 HTTPS 網址。

沒有程式經驗的協作者
1. 在頁尾選「修改內容與取得原始碼」。在表單修改名稱、關鍵詞、提醒、來源網址，按「存入本頁草稿」。也可下載 CSV 用 Excel 或 Google 試算表編輯，再匯回。
2. 在同一頁面按「下載可編輯網站 ZIP」。這是包含本次資料修改的完整副本。這一頁的草稿在重整後會清除。把 ZIP 交給負責發佈的人即可。
3. 獨立發佈一份副本：解壓 ZIP，確認資料夾第一層可見 index.html。登入 Cloudflare Pages，在 Workers & Pages 建立 Pages 專案，選 Drag and drop your files，上傳整個資料夾並按 Deploy site。拿到網址後，先用兩支手機測相機、辨識、分享及繁體中文顯示。
4. 修改所有人看到的版本：用同一專案再次部署，或由有權限的維護者合併修改。訪客在「我的警示庫」新增的詞只存在該瀏覽器。維護頁匯出的是共用資料，各訪客的成分、照片和個人警示不會寫進 ZIP。

多人協作方式
由負責人將解壓後的檔案放進團隊的 GitHub repository；可把連結給協作者，邀請編輯或收取 pull request。非工程成員可交回 CSV，或在 GitHub 網頁上上傳新版 CSV 並開啟變更提案。程式成員可用 VS Code 修改並比較差異。若要每次合併就發佈，可在 Cloudflare Pages 建立連接該 GitHub repository 的專案，框架選 None、無建置指令，輸出目錄選網站所在的根目錄。部署指南 https://developers.cloudflare.com/pages/get-started/

檔案位置
index.html / style.css：頁面內容和外觀。
app.js：上傳、OCR、警示、法規對照、比較、餐盤和分享。
labels.js：CSV 解析、原文標記及配料拆分。
maintain.html / maintain.js：表單、匯入及匯出。
data/alerts.csv：共用特殊族群提醒；四欄依序為名稱、關鍵詞、提醒文字、來源網址。別名用 | 分隔。已有的兩條規則分別涵蓋花生及阿斯巴甜／苯酮尿症。
data/aliases.csv：依原有臺灣食品添加物整理表製成。依官方品名連結別名和白話說明。新增別名後以標示原文測試，避免把單純子字串誤判為另一添加物。
data/official.json：食藥署「食品添加物使用範圍及限量暨規格標準資料集」（政府資料開放授權條款第 1 版），此次擷取 2026/12/09。https://data.gov.tw/dataset/9640
更新法規：進入上述資料集下載 JSON，以原欄位覆蓋 data/official.json，在 data/version.txt 寫入擷取日期，核對全國法規資料庫的施行日後發佈。同一物質可能有多個類別；保留全部紀錄。官方規格連結由食藥署提供。法規有效日期與限量適用條件須查核，包裝文字無法證明實際添加量。
files.json：匯出 ZIP 的檔案清單。如新增程式或資料檔，將相對路徑列入此清單。
OCR：使用 jsDelivr 的 @paddleocr/paddleocr-js@0.4.2/+esm，模型依 SDK 內建來源下載。舊 ocr/ 資料夾保留於 Git 歷史分支作為回復用途，現版不載入也不匯出。官方文件：https://www.paddleocr.ai/latest/en/version3.x/inference_deployment/cross_platform/browser.html
vendor/：fflate，授權與程式一同附上。
本機開發：VS Code 開啟解壓目錄。如果已安裝 Python 3，在該目錄執行 python -m http.server 8000，再瀏覽 http://localhost:8000 。也可使用 VS Code 的本機靜態網站預覽。直接雙擊 HTML 可能無法讀取資料檔。
測試修改：加「香菜」後試掃範例圖片；確認命中原句、花生共線文字及檸檬酸資料。將兩組不同的標示依次設成 A、B，點差異回查。每份糖 8 公克、鈉 120 毫克，吃 1.5 份應為糖 12 公克、鈉 180 毫克。最後測試修改一條共用規則、匯出 ZIP 及重新部署。


裁切測試：手機與桌面測試四角、四邊、框內移動、框外重新選取、重設、全圖、取消拖曳、方向鍵。辨識測試：首次連網、同頁重複辨識、模型載入失敗、人工校正及確認分析、手機效能。尚未實測辨識率。
