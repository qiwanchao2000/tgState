# tgState CF（Cloudflare Workers 版）

本專案將 Telegram 當作儲存後端，提供：
- 前端分片上傳（≤100MB/請求，符合 Cloudflare 限制）
- 續傳（Durable Objects 維護上傳會話；新增 /api/status）
- 重試（指數退避）
- 下載端合併串流（支援 Range；單區段）

對齊原專案路由：
- `POST /api`：上傳；前端會帶 `uploadId/index/totalSize/totalChunks/chunkSize/filename` 參數
- `GET /api/status?uploadId=...`：查詢會話狀態，支援續傳
- `GET /d/:fileId`：下載（可對索引檔進行 Range 映射，單區段）
- `GET/POST /pwd`：密碼頁（若 `PASS != none`）

---

## A. 超級詳細部署教學（Windows 11 + Git Bash）

### A1. 安裝必要工具
- 安裝 Node.js 18+（`https://nodejs.org/`）
- 安裝 Git（你已有 Git Bash）
- 登入 `https://dash.cloudflare.com/` 並啟用 Workers、KV、Durable Objects

### A2. 取得原始碼
```bash
# 建議使用者目錄桌面，亦可自行替換路徑
cd /c/Users/<你的使用者>/Desktop

# 若你已在專案資料夾內（例如本檔即存在），可跳過 clone
git clone https://github.com/<你的倉庫>/tgstate-cf.git
cd tgstate-cf
```

### A3. 安裝依賴
```bash
npm i
```

### A4. Cloudflare 資源建立
1) 建立 KV 命名空間（用於快取 Telegram 直鏈）
```bash
npx wrangler kv:namespace create TG_CACHE
# 會輸出 id / preview_id，將其填入 wrangler.toml 對應欄位
```
> 開啟 `wrangler.toml`，在 `[[kv_namespaces]]` 區塊填入 `id` 與（可選）`preview_id`。

2) Durable Objects（上傳會話）
- `wrangler.toml` 已宣告 `UploadSession` 類別與 `[[migrations]]`。
- 首次部署會自動建立對應類別。

### A5. 設定機密與變數
```bash
# 機密（不會寫入檔案）
npx wrangler secret put TG_TOKEN    # 你的 Telegram Bot Token（@BotFather 取得）
npx wrangler secret put TG_TARGET   # 你的 chat_id（公開頻道可用 @xxx；或數字 ID）

# 非機密變數（亦可在 Cloudflare 介面設定）
# wrangler.toml 中 [vars] 預設：MODE=p, PASS=none, BASE_URL=""
# 若你有自訂網域（例如 https://files.example.com），建議設定 BASE_URL
```

### A6. 本地開發預覽
```bash
npx wrangler dev
# 開啟 http://127.0.0.1:8787
```
步驟：
- 打開首頁，選擇一個大檔（例如 300MB），預設分片大小 64MB。
- 觀察日誌：分片會並發上傳，失敗自動重試。
- 成功後出現下載連結 `/d/:fileId`。

### A7. 正式部署
```bash
npx wrangler deploy
```
部署完成後：
- 於 Worker 服務頁 -> Triggers -> Custom Domains 綁定自訂域名（如 `files.example.com`）
- 在 wrangler.toml 或 Workers 變數面板設定 `BASE_URL=https://files.example.com`

測試檢查表：
- 打開首頁是否能載入（靜態資產由 Workers Assets 提供）
- 上傳 150MB 測試檔（預設分片 64MB）是否成功，日誌有分片完成訊息
- 完成後是否得到 `/d/:fileId` 連結並可下載
- 用支援 Range 的播放器（或 curl -H "Range: bytes=..."）測試分段抓取是否 206 回應

### A8. Cloudflare 最佳化
- SSL：Full (strict)
- Cache 規則：`GET /d/*` 設定 Cache Everything，適度延長 TTL
- WAF 速率：限制 `POST /api`（例如每 IP 10 秒 ≤ 2 次）
- Always Online：可開啟，提高耐受度

---

## B. 使用方式與操作
1) 開啟首頁：選擇檔案 → 設定分片大小（MB，≤100）與並發 → 點「開始上傳」。
2) 日誌區會顯示每片成功/失敗與重試。
3) 完成後顯示最終連結；若 `BASE_URL` 設定為你的域名，會顯示完整 URL。

### 續傳
- 前端以 `localStorage` 保存 `uploadId` 與完成索引。
- 重載頁面後，會自動呼叫 `/api/status` 與 DO 同步，續傳未完成分片。

小技巧：
- 若要在不同瀏覽器/機器續傳，可在 UI 中加入自訂 `uploadId` 欄位（可自行擴充）；目前預設以檔名關聯 `uploadId`。

---

## C. Range 支援（Composite 檔案）
Finalize 產生的索引檔格式：
```
tgstate-blob
<filename>
size<total_bytes>
chunk<chunk_size>
<chunk_file_id_0>
<chunk_file_id_1>
...
```
帶 `Range: bytes=start-end` 時：
- 以 `chunk` 與 `size` 計算對應分片與偏移，逐段向 Telegram 下 Range 請求，回送 206 與對應 `Content-Range`。
無 Range 時：
- 依序將分片串流回送，瀏覽器可邊載邊播。

---

## D. 常見問題（FAQ）
- Cloudflare 單請求 ≤100MB：前端分片與後端檢查均已確保。
- Telegram 速率限制：前端並發可調，失敗自動重試；遇到嚴重限流可降低並發或拉長退避時間。
- MODE = m：/api 被禁用（相容原版）；僅支援 Telegram 端上傳。
- 密碼：`PASS != none` 時，/api 需帶 `?pass` 或先到 `/pwd` 設置 Cookie。

---

祝順利部署！若需要，我可協助將此專案整合至你的私有 Git 倉庫，並代為設定 Workers、KV 與自訂網域。
