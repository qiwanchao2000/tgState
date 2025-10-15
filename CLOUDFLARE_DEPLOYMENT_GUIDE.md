# Enhanced tgState Cloudflare 部署完整教程

## 🚀 項目介紹

Enhanced tgState 是基於原版 tgState 的增強版本，專為 Cloudflare Workers 優化，支持：

- ✅ **2GB 大文件上傳**：突破 Cloudflare 100MB 限制
- ✅ **智能分片技術**：50MB 自動分片，最大 40 個分片
- ✅ **斷點續傳**：網絡中斷自動恢復
- ✅ **批量上傳**：支持拖放多文件上傳
- ✅ **實時進度**：可視化上傳進度
- ✅ **文件預覽**：支持圖片、視頻預覽
- ✅ **CDN 加速**：全球 CDN 分發
- ✅ **零成本部署**：完全免費使用

## 📋 準備工作

### 1. 創建 Telegram Bot

1. 在 Telegram 中找到 [@BotFather](https://t.me/botfather)
2. 發送 `/newbot` 命令
3. 按提示設置 Bot 名稱和用戶名
4. 獲取 Bot Token（格式：`1234567890:ABCdefGHIjklMNOpqrSTUvwxYZ`）

### 2. 準備存儲頻道/群組

#### 方案一：私人頻道（推薦）
1. 創建一個私人頻道
2. 將 Bot 添加為管理員
3. 獲取頻道 ID：
   - 轉發頻道中任意消息到 [@userinfobot](https://t.me/userinfobot)
   - 獲得類似 `-1001234567890` 的 ID

#### 方案二：公開頻道
1. 創建公開頻道並設置用戶名（如 @your_channel）
2. 將 Bot 添加為管理員
3. 使用頻道用戶名作為 Channel ID（如 `@your_channel`）

#### 方案三：個人聊天
1. 與 [@userinfobot](https://t.me/userinfobot) 對話獲取自己的用戶 ID
2. 與創建的 Bot 開始對話
3. 使用個人 ID 作為 Channel ID

### 3. 安裝 Cloudflare CLI

```bash
# 使用 npm 安裝
npm install -g wrangler

# 或使用 yarn
yarn global add wrangler

# 驗證安裝
wrangler --version
```

## 🛠️ 部署步驟

### 步驟 1：登錄 Cloudflare

```bash
# 登錄 Cloudflare 賬戶
wrangler login

# 驗證登錄狀態
wrangler whoami
```

### 步驟 2：克隆項目

```bash
# 克隆項目
git clone https://github.com/your-repo/enhanced-tgstate.git
cd enhanced-tgstate/cloudflare-workers

# 或直接創建文件
mkdir enhanced-tgstate
cd enhanced-tgstate
```

### 步驟 3：配置項目

創建或編輯 `wrangler.toml` 文件：

```toml
name = "enhanced-tgstate"
main = "index.js"
compatibility_date = "2024-01-01"
compatibility_flags = ["nodejs_compat"]

# 生產環境配置
[env.production.vars]
# 這些敏感信息將在 Dashboard 中設置
# BOT_TOKEN = "your_bot_token"
# CHANNEL_ID = "your_channel_id"
# PASSWORD = "your_access_password"

# 開發環境配置
[env.development.vars]
BOT_TOKEN = "your_dev_bot_token"
CHANNEL_ID = "your_dev_channel_id"
PASSWORD = "dev_password"
```

### 步驟 4：設置環境變量

#### 方法一：使用 Cloudflare Dashboard（推薦）

1. 登錄 [Cloudflare Dashboard](https://dash.cloudflare.com/)
2. 進入 Workers & Pages
3. 找到你的 Worker
4. 點擊 Settings → Variables
5. 添加以下環境變量：
   - `BOT_TOKEN`: 你的 Telegram Bot Token
   - `CHANNEL_ID`: 你的頻道/群組/用戶 ID
   - `PASSWORD`: 訪問密碼（可選）

#### 方法二：使用命令行

```bash
# 設置 Bot Token
wrangler secret put BOT_TOKEN
# 輸入你的 Bot Token

# 設置頻道 ID
wrangler secret put CHANNEL_ID
# 輸入你的頻道 ID

# 設置訪問密碼（可選）
wrangler secret put PASSWORD
# 輸入訪問密碼
```

### 步驟 5：部署到 Cloudflare

```bash
# 部署到生產環境
wrangler deploy

# 或部署到指定環境
wrangler deploy --env production

# 查看部署狀態
wrangler tail
```

### 步驟 6：配置自定義域名（可選）

1. 在 Cloudflare Dashboard 中進入你的域名
2. 點擊 Workers Routes
3. 添加路由：
   - Route: `your-domain.com/*`
   - Worker: `enhanced-tgstate`

## ⚙️ 高級配置

### 1. 性能優化配置

在 `wrangler.toml` 中添加：

```toml
# KV 存儲用於緩存
[[kv_namespaces]]
binding = "CACHE"
id = "your_kv_namespace_id"
preview_id = "your_preview_kv_namespace_id"

# 增加資源限制
[limits]
cpu_ms = 30000
memory_mb = 128
```

### 2. 創建 KV 命名空間

```bash
# 創建生產環境 KV
wrangler kv:namespace create "CACHE"

# 創建預覽環境 KV
wrangler kv:namespace create "CACHE" --preview
```

### 3. 安全配置

在代碼中添加更多安全選項：

```javascript
const CONFIG = {
    // 允許的文件類型
    ALLOWED_TYPES: ['image/*', 'video/*', 'application/*'],
    
    // 禁止的文件擴展名
    BLOCKED_EXTENSIONS: ['.exe', '.bat', '.cmd', '.scr'],
    
    // 最大上傳速率（每分鐘）
    RATE_LIMIT: 10,
    
    // IP 白名單
    ALLOWED_IPS: [],
    
    // 啟用 HTTPS 重定向
    FORCE_HTTPS: true,
};
```

## 🔧 功能配置

### 1. 文件大小限制

```javascript
const CONFIG = {
    MAX_FILE_SIZE: 2 * 1024 * 1024 * 1024, // 2GB
    CHUNK_SIZE: 50 * 1024 * 1024,          // 50MB 分片
    MAX_CHUNKS: 40,                         // 最大分片數
};
```

### 2. 壓縮配置

```javascript
const CONFIG = {
    ENABLE_COMPRESSION: true,
    COMPRESSION_QUALITY: 0.8,
    AUTO_COMPRESS_THRESHOLD: 10 * 1024 * 1024, // 10MB
};
```

### 3. 緩存配置

```javascript
const CONFIG = {
    CACHE_TTL: 86400,           // 24小時
    BROWSER_CACHE_TTL: 3600,    // 1小時
    CDN_CACHE_TTL: 604800,      // 7天
};
```

## 📱 使用方法

### 1. Web 上傳

訪問你的 Worker 域名：
- `https://your-worker.your-subdomain.workers.dev/`
- 或自定義域名：`https://your-domain.com/`

### 2. API 上傳

```bash
# 基本上傳
curl -X POST \
  -F "file=@your-file.jpg" \
  https://your-domain.com/api

# 帶密碼上傳
curl -X POST \
  -F "file=@your-file.jpg" \
  https://your-domain.com/api?pass=your-password

# 批量上傳
curl -X POST \
  -F "file=@file1.jpg" \
  -F "file=@file2.pdf" \
  https://your-domain.com/api
```

### 3. 文件訪問

```
# 直接訪問
https://your-domain.com/d/FILE_ID

# 帶參數訪問
https://your-domain.com/d/FILE_ID?download=1
```

## 🔍 監控和調試

### 1. 查看實時日誌

```bash
# 查看實時日誌
wrangler tail

# 過濾錯誤日誌
wrangler tail --format pretty --level error
```

### 2. 性能監控

在 Cloudflare Dashboard 中：
1. 進入 Workers & Pages
2. 選擇你的 Worker
3. 查看 Analytics 標籤
4. 監控請求數、錯誤率、延遲等指標

### 3. 調試模式

```bash
# 本地開發模式
wrangler dev

# 指定端口
wrangler dev --port 8080

# 本地模式（不連接 Cloudflare）
wrangler dev --local
```

## 🚨 故障排除

### 常見問題

1. **Bot Token 無效**
   ```
   錯誤：Unauthorized
   解決：檢查 Bot Token 是否正確設置
   ```

2. **頻道權限不足**
   ```
   錯誤：Forbidden: bot is not a member of the channel
   解決：確保 Bot 已添加到頻道並有管理員權限
   ```

3. **文件上傳失敗**
   ```
   錯誤：Request entity too large
   解決：檢查文件是否超過 2GB 限制
   ```

4. **分片上傳錯誤**
   ```
   錯誤：Chunk upload failed
   解決：檢查網絡連接，啟用斷點續傳
   ```

### 調試命令

```bash
# 檢查 Worker 狀態
wrangler status

# 查看環境變量
wrangler secret list

# 測試部署
wrangler dev --test

# 查看詳細錯誤
wrangler tail --format json
```

## 🔐 安全最佳實踐

### 1. 環境變量安全

- ✅ 使用 Cloudflare Secrets 存儲敏感信息
- ✅ 定期輪換 Bot Token
- ✅ 設置強密碼保護
- ❌ 不要在代碼中硬編碼密鑰

### 2. 訪問控制

```javascript
// IP 白名單
const ALLOWED_IPS = ['192.168.1.0/24', '10.0.0.0/8'];

// 域名限制
const ALLOWED_ORIGINS = ['https://your-domain.com'];

// 速率限制
const RATE_LIMITS = {
    upload: 10,    // 每分鐘 10 次
    download: 100, // 每分鐘 100 次
};
```

### 3. 內容安全

```javascript
// 文件類型檢查
const ALLOWED_MIME_TYPES = [
    'image/*',
    'video/*',
    'application/pdf',
    'text/*'
];

// 惡意文件檢測
const BLOCKED_PATTERNS = [
    /\.exe$/i,
    /\.bat$/i,
    /\.scr$/i,
    /virus/i
];
```

## 📊 性能優化

### 1. 緩存策略

```javascript
// 多層緩存
const CACHE_CONFIG = {
    browser: 3600,      // 瀏覽器緩存 1 小時
    cloudflare: 86400,  // CF 緩存 24 小時
    kv: 604800         // KV 緩存 7 天
};
```

### 2. 壓縮優化

```javascript
// 自動壓縮大文件
if (fileSize > 10 * 1024 * 1024) {
    // 啟用壓縮
    enableCompression = true;
}
```

### 3. 並發控制

```javascript
// 限制並發上傳
const MAX_CONCURRENT_UPLOADS = 3;

// 隊列管理
const uploadQueue = new Queue(MAX_CONCURRENT_UPLOADS);
```

## 🌐 多語言支持

### 添加語言文件

```javascript
const LANGUAGES = {
    'zh-TW': {
        upload_success: '上傳成功',
        upload_failed: '上傳失敗',
        file_too_large: '文件過大'
    },
    'en': {
        upload_success: 'Upload successful',
        upload_failed: 'Upload failed',
        file_too_large: 'File too large'
    }
};
```

## 📈 擴展功能

### 1. 統計分析

```javascript
// 上傳統計
const stats = {
    totalUploads: 0,
    totalSize: 0,
    dailyUploads: new Map()
};
```

### 2. 用戶管理

```javascript
// 用戶配額
const userQuotas = new Map();
const DAILY_QUOTA = 1024 * 1024 * 1024; // 1GB/天
```

### 3. 文件管理

```javascript
// 文件過期
const FILE_TTL = 30 * 24 * 3600; // 30天

// 自動清理
async function cleanupExpiredFiles() {
    // 實現文件清理邏輯
}
```

## 🎯 最佳實踐

### 1. 代碼組織

```
enhanced-tgstate/
├── src/
│   ├── handlers/
│   ├── utils/
│   ├── config/
│   └── types/
├── tests/
├── docs/
└── examples/
```

### 2. 錯誤處理

```javascript
try {
    await uploadFile(file);
} catch (error) {
    console.error('Upload failed:', error);
    return errorResponse(error.message);
}
```

### 3. 日誌記錄

```javascript
// 結構化日誌
console.log(JSON.stringify({
    timestamp: new Date().toISOString(),
    level: 'info',
    message: 'File uploaded',
    fileId: result.fileId,
    size: file.size
}));
```

## 📞 技術支持

- 📧 Email: support@your-domain.com
- 💬 Telegram: [@your_support_bot](https://t.me/your_support_bot)
- 🐛 Issues: [GitHub Issues](https://github.com/your-repo/enhanced-tgstate/issues)
- 📖 文檔: [完整文檔](https://docs.your-domain.com)

## 📄 許可證

MIT License - 詳見 [LICENSE](LICENSE) 文件

## 🎯 實用技巧

### 1. 批量文件管理

```bash
# 批量上傳腳本
#!/bin/bash
for file in /path/to/files/*; do
    curl -X POST -F "file=@$file" https://your-domain.com/api
    sleep 1  # 避免速率限制
done
```

### 2. 自動備份腳本

```bash
#!/bin/bash
# 定期備份重要文件到 tgState
BACKUP_DIR="/path/to/backup"
DATE=$(date +%Y%m%d)
tar -czf "backup_$DATE.tar.gz" "$BACKUP_DIR"
curl -X POST -F "file=@backup_$DATE.tar.gz" https://your-domain.com/api
rm "backup_$DATE.tar.gz"
```

### 3. 圖片壓縮優化

```javascript
// 在上傳前自動壓縮圖片
function compressImage(file, quality = 0.8) {
    return new Promise((resolve) => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        const img = new Image();
        
        img.onload = () => {
            canvas.width = img.width;
            canvas.height = img.height;
            ctx.drawImage(img, 0, 0);
            
            canvas.toBlob(resolve, 'image/jpeg', quality);
        };
        
        img.src = URL.createObjectURL(file);
    });
}
```

### 4. 進度條組件

```javascript
// 自定義進度條組件
class UploadProgress {
    constructor(container) {
        this.container = container;
        this.create();
    }
    
    create() {
        this.element = document.createElement('div');
        this.element.className = 'upload-progress';
        this.element.innerHTML = `
            <div class="progress-bar">
                <div class="progress-fill"></div>
            </div>
            <div class="progress-text">0%</div>
        `;
        this.container.appendChild(this.element);
    }
    
    update(percent) {
        const fill = this.element.querySelector('.progress-fill');
        const text = this.element.querySelector('.progress-text');
        
        fill.style.width = percent + '%';
        text.textContent = Math.round(percent) + '%';
    }
}
```

## 🔧 進階自定義

### 1. 自定義文件處理器

```javascript
class FileProcessor {
    static async process(file) {
        // 文件類型檢測
        const type = await this.detectType(file);
        
        // 根據類型進行不同處理
        switch (type) {
            case 'image':
                return await this.processImage(file);
            case 'video':
                return await this.processVideo(file);
            default:
                return file;
        }
    }
    
    static async detectType(file) {
        const buffer = await file.slice(0, 1024).arrayBuffer();
        // 實現文件類型檢測邏輯
        return 'unknown';
    }
}
```

### 2. 智能重試機制

```javascript
class RetryUploader {
    constructor(maxRetries = 3, backoffMs = 1000) {
        this.maxRetries = maxRetries;
        this.backoffMs = backoffMs;
    }
    
    async upload(file, onProgress) {
        let lastError;
        
        for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
            try {
                return await this.attemptUpload(file, onProgress);
            } catch (error) {
                lastError = error;
                
                if (attempt < this.maxRetries) {
                    const delay = this.backoffMs * Math.pow(2, attempt);
                    await new Promise(resolve => setTimeout(resolve, delay));
                }
            }
        }
        
        throw lastError;
    }
}
```

### 3. 文件去重功能

```javascript
class FileDeduplicator {
    constructor() {
        this.hashes = new Map();
    }
    
    async calculateHash(file) {
        const buffer = await file.arrayBuffer();
        const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }
    
    async isDuplicate(file) {
        const hash = await this.calculateHash(file);
        return this.hashes.has(hash);
    }
    
    addFile(file, hash, url) {
        this.hashes.set(hash, { file, url, timestamp: Date.now() });
    }
}
```

## 📊 監控和分析

### 1. 使用統計收集

```javascript
class Analytics {
    constructor() {
        this.stats = {
            uploads: 0,
            totalSize: 0,
            errors: 0,
            avgUploadTime: 0
        };
    }
    
    trackUpload(size, duration, success) {
        if (success) {
            this.stats.uploads++;
            this.stats.totalSize += size;
            this.stats.avgUploadTime = 
                (this.stats.avgUploadTime * (this.stats.uploads - 1) + duration) / this.stats.uploads;
        } else {
            this.stats.errors++;
        }
        
        this.saveStats();
    }
    
    saveStats() {
        localStorage.setItem('tgstate-analytics', JSON.stringify(this.stats));
    }
}
```

### 2. 錯誤報告系統

```javascript
class ErrorReporter {
    static report(error, context = {}) {
        const report = {
            message: error.message,
            stack: error.stack,
            timestamp: new Date().toISOString(),
            userAgent: navigator.userAgent,
            url: window.location.href,
            context
        };
        
        // 發送到錯誤收集服務
        fetch('/api/errors', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(report)
        }).catch(console.error);
    }
}
```

## 🛡️ 安全增強

### 1. 文件內容掃描

```javascript
class SecurityScanner {
    static async scanFile(file) {
        const threats = await Promise.all([
            this.checkFileSignature(file),
            this.scanForMalware(file),
            this.validateFileSize(file)
        ]);
        
        return threats.every(result => result.safe);
    }
    
    static async checkFileSignature(file) {
        const header = await file.slice(0, 32).arrayBuffer();
        const signature = new Uint8Array(header);
        
        // 檢查已知的惡意文件簽名
        const maliciousSignatures = [
            [0x4D, 0x5A], // PE executable
            [0x50, 0x4B, 0x03, 0x04] // ZIP (可能包含惡意內容)
        ];
        
        return { safe: !this.matchesAnySignature(signature, maliciousSignatures) };
    }
}
```

### 2. 加密存儲

```javascript
class EncryptedStorage {
    constructor(password) {
        this.password = password;
    }
    
    async encrypt(data) {
        const encoder = new TextEncoder();
        const key = await this.deriveKey(this.password);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        
        const encrypted = await crypto.subtle.encrypt(
            { name: 'AES-GCM', iv },
            key,
            encoder.encode(data)
        );
        
        return { encrypted, iv };
    }
    
    async deriveKey(password) {
        const encoder = new TextEncoder();
        const keyMaterial = await crypto.subtle.importKey(
            'raw',
            encoder.encode(password),
            'PBKDF2',
            false,
            ['deriveKey']
        );
        
        return crypto.subtle.deriveKey(
            {
                name: 'PBKDF2',
                salt: encoder.encode('tgstate-salt'),
                iterations: 100000,
                hash: 'SHA-256'
            },
            keyMaterial,
            { name: 'AES-GCM', length: 256 },
            false,
            ['encrypt', 'decrypt']
        );
    }
}
```

---

## 🎉 部署成功！

恭喜！你已經成功部署了 Enhanced tgState。現在你可以：

1. 🚀 上傳最大 2GB 的文件
2. 📱 使用現代化的 Web 界面
3. 🔗 獲得永久的文件鏈接
4. 🌍 享受全球 CDN 加速
5. 💰 完全免費使用
6. 🔧 使用高級功能和自定義選項
7. 📊 監控使用統計和性能
8. 🛡️ 享受企業級安全保護

### 🎯 下一步建議

1. **設置監控**: 配置 Cloudflare Analytics 和自定義監控
2. **優化性能**: 根據使用情況調整緩存和分片策略
3. **增強安全**: 實施額外的安全措施和訪問控制
4. **自動化管理**: 設置自動備份和清理腳本
5. **用戶體驗**: 根據反饋持續改進界面和功能

開始使用你的增強版文件存儲服務吧！🎊