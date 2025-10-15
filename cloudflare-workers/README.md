# Enhanced tgState for Cloudflare Workers

## 🚀 項目簡介

Enhanced tgState 是基於原版 tgState 的增強版本，專為 Cloudflare Workers 優化，突破了 Cloudflare 100MB 上傳限制，支持最大 2GB 文件上傳。

### ✨ 主要特性

- 🔥 **突破限制**: 支持最大 2GB 文件上傳（原版僅支持 100MB）
- ⚡ **智能分片**: 50MB 自動分片，最大支持 40 個分片
- 🔄 **斷點續傳**: 網絡中斷自動恢復上傳
- 📱 **現代界面**: 響應式設計，支持拖放和批量上傳
- 🌍 **全球加速**: 基於 Cloudflare CDN 的全球分發
- 🔒 **安全可靠**: 支持密碼保護和文件類型限制
- 💰 **零成本**: 完全基於免費服務構建
- 📊 **實時監控**: 上傳進度追蹤和統計分析

### 🆚 與原版對比

| 功能 | 原版 tgState | Enhanced tgState |
|------|-------------|------------------|
| 最大文件大小 | 20MB | 2GB |
| 分片大小 | 10MB | 50MB |
| 分片數量限制 | 無限制 | 40個分片 |
| 斷點續傳 | ❌ | ✅ |
| 批量上傳 | ❌ | ✅ |
| 拖放上傳 | ❌ | ✅ |
| 進度顯示 | 基礎 | 詳細進度 |
| 文件預覽 | ❌ | ✅ |
| PWA 支持 | ❌ | ✅ |
| 移動端優化 | 基礎 | 完全響應式 |

## 📁 項目結構

```
cloudflare-workers/
├── index.js              # 主要 Worker 代碼
├── wrangler.toml         # Cloudflare Workers 配置
├── package.json          # 項目依賴配置
├── manifest.json         # PWA 應用清單
├── sw.js                 # Service Worker
├── deploy.sh             # 自動部署腳本
├── templates/
│   └── enhanced-upload.html  # 增強版上傳頁面
└── README.md             # 項目說明
```

## 🛠️ 快速開始

### 1. 環境準備

```bash
# 安裝 Node.js (推薦 18+)
# 安裝 Wrangler CLI
npm install -g wrangler

# 登錄 Cloudflare
wrangler login
```

### 2. 克隆項目

```bash
git clone <repository-url>
cd enhanced-tgstate/cloudflare-workers
```

### 3. 配置項目

編輯 `wrangler.toml` 文件：

```toml
name = "your-project-name"
main = "index.js"
compatibility_date = "2024-01-01"
```

### 4. 設置環境變量

```bash
# 設置 Telegram Bot Token
wrangler secret put BOT_TOKEN

# 設置頻道 ID
wrangler secret put CHANNEL_ID

# 設置訪問密碼（可選）
wrangler secret put PASSWORD
```

### 5. 部署

```bash
# 使用自動部署腳本（推薦）
./deploy.sh

# 或手動部署
wrangler deploy
```

## ⚙️ 配置說明

### 環境變量

| 變量名 | 必需 | 說明 | 示例 |
|--------|------|------|------|
| `BOT_TOKEN` | ✅ | Telegram Bot Token | `1234567890:ABCdef...` |
| `CHANNEL_ID` | ✅ | 存儲頻道/群組 ID | `@your_channel` 或 `-1001234567890` |
| `PASSWORD` | ❌ | 訪問密碼 | `your_password` |

### 功能配置

在 `index.js` 中的 `CONFIG` 對象：

```javascript
const CONFIG = {
    MAX_FILE_SIZE: 2 * 1024 * 1024 * 1024, // 2GB
    CHUNK_SIZE: 50 * 1024 * 1024,          // 50MB
    MAX_CHUNKS: 40,                         // 最大分片數
    CACHE_TTL: 86400,                       // 緩存時間
    ENABLE_COMPRESSION: true,               // 啟用壓縮
    ENABLE_PREVIEW: true,                   // 啟用預覽
};
```

## 🔧 高級配置

### 1. 自定義域名

在 Cloudflare Dashboard 中：
1. 進入你的域名管理
2. 添加 Workers 路由：`your-domain.com/*`
3. 選擇對應的 Worker

### 2. KV 存儲（可選）

```bash
# 創建 KV 命名空間
wrangler kv:namespace create "CACHE"
wrangler kv:namespace create "CACHE" --preview
```

在 `wrangler.toml` 中添加：

```toml
[[kv_namespaces]]
binding = "CACHE"
id = "your_kv_namespace_id"
preview_id = "your_preview_kv_namespace_id"
```

### 3. 安全配置

```javascript
// 文件類型限制
const ALLOWED_TYPES = ['image/*', 'video/*', 'application/pdf'];

// IP 白名單
const ALLOWED_IPS = ['192.168.1.0/24'];

// 速率限制
const RATE_LIMITS = {
    upload: 10,    // 每分鐘 10 次
    download: 100  // 每分鐘 100 次
};
```

## 📱 使用方法

### Web 界面

1. 訪問 Worker URL
2. 拖放或選擇文件
3. 等待上傳完成
4. 複製文件鏈接

### API 調用

```bash
# 上傳文件
curl -X POST \
  -F "file=@your-file.jpg" \
  https://your-worker.workers.dev/api

# 帶密碼上傳
curl -X POST \
  -F "file=@your-file.jpg" \
  https://your-worker.workers.dev/api?pass=your-password
```

### 文件訪問

```
https://your-worker.workers.dev/d/FILE_ID
```

## 🔍 監控和調試

### 查看日誌

```bash
# 實時日誌
wrangler tail

# 過濾錯誤
wrangler tail --format pretty --level error
```

### 本地開發

```bash
# 本地運行
wrangler dev

# 指定端口
wrangler dev --port 8080
```

### 性能監控

在 Cloudflare Dashboard 中查看：
- 請求數量和頻率
- 錯誤率統計
- 響應時間分布
- 帶寬使用情況

## 🚨 故障排除

### 常見問題

1. **上傳失敗**
   - 檢查文件大小是否超過 2GB
   - 確認 Bot Token 和頻道配置正確
   - 查看 Worker 日誌獲取詳細錯誤

2. **分片上傳錯誤**
   - 檢查網絡連接穩定性
   - 確認 Telegram API 限制
   - 嘗試減小分片大小

3. **文件下載失敗**
   - 檢查文件 ID 是否正確
   - 確認文件未被 Telegram 刪除
   - 查看緩存配置

### 調試命令

```bash
# 檢查 Worker 狀態
wrangler status

# 查看環境變量
wrangler secret list

# 測試部署
wrangler dev --test
```

## 🔐 安全最佳實踐

1. **密鑰管理**
   - 使用 Cloudflare Secrets 存儲敏感信息
   - 定期輪換 Bot Token
   - 設置強密碼保護

2. **訪問控制**
   - 配置 IP 白名單
   - 設置速率限制
   - 啟用 HTTPS 強制跳轉

3. **內容安全**
   - 限制文件類型
   - 掃描惡意文件
   - 設置文件大小限制

## 📈 性能優化

1. **緩存策略**
   - 啟用多層緩存
   - 配置適當的 TTL
   - 使用 KV 存儲元數據

2. **網絡優化**
   - 啟用 Gzip 壓縮
   - 使用 CDN 分發
   - 優化分片大小

3. **資源管理**
   - 監控 CPU 使用率
   - 控制內存占用
   - 優化代碼執行效率

## 🤝 貢獻指南

歡迎提交 Issue 和 Pull Request！

1. Fork 項目
2. 創建功能分支
3. 提交更改
4. 發起 Pull Request

## 📄 許可證

MIT License - 詳見 [LICENSE](../LICENSE) 文件

## 🙏 致謝

- 原版 [tgState](https://github.com/csznet/tgState) 項目
- [Cloudflare Workers](https://workers.cloudflare.com/) 平台
- [Telegram Bot API](https://core.telegram.org/bots/api)

---

## 📞 支持

- 📧 Email: support@your-domain.com
- 💬 Telegram: [@your_support_bot](https://t.me/your_support_bot)
- 🐛 Issues: [GitHub Issues](https://github.com/your-repo/enhanced-tgstate/issues)

**享受你的增強版 tgState 體驗！** 🎉