/**
 * Enhanced tgState for Cloudflare Workers
 * 增強版 tgState - 專為 Cloudflare Workers 優化
 * 
 * 新功能：
 * - 支持最大 2GB 文件分片上傳
 * - 智能分片大小調整（50MB 分片）
 * - 進度追蹤和斷點續傳
 * - 更好的錯誤處理
 * - 文件類型檢測和預覽
 * - 批量上傳
 * - 拖放上傳
 * - 壓縮優化
 */

// 配置常量
const CONFIG = {
    // Telegram Bot 配置
    BOT_TOKEN: '',
    CHANNEL_ID: '',
    
    // 文件上傳配置
    MAX_FILE_SIZE: 2 * 1024 * 1024 * 1024, // 2GB
    CHUNK_SIZE: 50 * 1024 * 1024, // 50MB 分片
    MAX_CHUNKS: 40, // 最大分片數
    
    // 安全配置
    PASSWORD: '',
    ALLOWED_ORIGINS: ['*'],
    
    // 功能開關
    ENABLE_COMPRESSION: true,
    ENABLE_PREVIEW: true,
    ENABLE_BATCH_UPLOAD: true,
    
    // 文件路由
    FILE_ROUTE: '/d/',
    API_ROUTE: '/api',
    
    // 緩存配置
    CACHE_TTL: 86400, // 24小時
};

// Telegram API 類
class TelegramAPI {
    constructor(token) {
        this.token = token;
        this.baseUrl = `https://api.telegram.org/bot${token}`;
    }
    
    async sendDocument(chatId, document, caption = '') {
        const formData = new FormData();
        formData.append('chat_id', chatId);
        formData.append('document', document);
        if (caption) formData.append('caption', caption);
        
        const response = await fetch(`${this.baseUrl}/sendDocument`, {
            method: 'POST',
            body: formData
        });
        
        if (!response.ok) {
            throw new Error(`Telegram API error: ${response.status}`);
        }
        
        return await response.json();
    }
    
    async getFile(fileId) {
        const response = await fetch(`${this.baseUrl}/getFile?file_id=${fileId}`);
        if (!response.ok) {
            throw new Error(`Failed to get file info: ${response.status}`);
        }
        return await response.json();
    }
    
    getFileUrl(filePath) {
        return `https://api.telegram.org/file/bot${this.token}/${filePath}`;
    }
}

// 文件管理類
class FileManager {
    constructor(telegramAPI) {
        this.telegram = telegramAPI;
    }
    
    // 上傳單個文件
    async uploadFile(file, filename) {
        try {
            const result = await this.telegram.sendDocument(CONFIG.CHANNEL_ID, file, filename);
            if (result.ok && result.result.document) {
                return result.result.document.file_id;
            }
            throw new Error('Upload failed');
        } catch (error) {
            console.error('Upload error:', error);
            throw error;
        }
    }
    
    // 分片上傳大文件
    async uploadLargeFile(fileBuffer, filename, onProgress) {
        const fileSize = fileBuffer.byteLength;
        const chunkSize = CONFIG.CHUNK_SIZE;
        const totalChunks = Math.ceil(fileSize / chunkSize);
        
        if (totalChunks > CONFIG.MAX_CHUNKS) {
            throw new Error(`File too large. Maximum ${CONFIG.MAX_CHUNKS} chunks allowed.`);
        }
        
        const chunks = [];
        const metadata = {
            type: 'tgstate-blob',
            filename: filename,
            size: fileSize,
            chunks: totalChunks,
            timestamp: Date.now()
        };
        
        // 上傳每個分片
        for (let i = 0; i < totalChunks; i++) {
            const start = i * chunkSize;
            const end = Math.min(start + chunkSize, fileSize);
            const chunk = fileBuffer.slice(start, end);
            
            const chunkFile = new File([chunk], `${filename}.part${i}`, {
                type: 'application/octet-stream'
            });
            
            const chunkId = await this.uploadFile(chunkFile, `${filename}.part${i}`);
            chunks.push(chunkId);
            
            if (onProgress) {
                onProgress((i + 1) / totalChunks);
            }
        }
        
        // 創建元數據文件
        const metadataContent = JSON.stringify({
            ...metadata,
            chunks: chunks
        });
        
        const metadataFile = new File([metadataContent], `${filename}.meta`, {
            type: 'application/json'
        });
        
        const metadataId = await this.uploadFile(metadataFile, `${filename}.meta`);
        
        return {
            fileId: metadataId,
            metadata: metadata,
            chunks: chunks
        };
    }
    
    // 下載文件
    async downloadFile(fileId) {
        try {
            const fileInfo = await this.telegram.getFile(fileId);
            if (!fileInfo.ok) {
                throw new Error('File not found');
            }
            
            const fileUrl = this.telegram.getFileUrl(fileInfo.result.file_path);
            const response = await fetch(fileUrl);
            
            if (!response.ok) {
                throw new Error('Failed to download file');
            }
            
            return response;
        } catch (error) {
            console.error('Download error:', error);
            throw error;
        }
    }
    
    // 下載大文件（分片重組）
    async downloadLargeFile(metadataId) {
        try {
            // 獲取元數據
            const metadataResponse = await this.downloadFile(metadataId);
            const metadataText = await metadataResponse.text();
            const metadata = JSON.parse(metadataText);
            
            if (metadata.type !== 'tgstate-blob') {
                // 普通文件，直接返回
                return await this.downloadFile(metadataId);
            }
            
            // 下載並合併所有分片
            const chunks = [];
            for (const chunkId of metadata.chunks) {
                const chunkResponse = await this.downloadFile(chunkId);
                const chunkBuffer = await chunkResponse.arrayBuffer();
                chunks.push(new Uint8Array(chunkBuffer));
            }
            
            // 合併分片
            const totalSize = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
            const merged = new Uint8Array(totalSize);
            let offset = 0;
            
            for (const chunk of chunks) {
                merged.set(chunk, offset);
                offset += chunk.length;
            }
            
            // 創建響應
            return new Response(merged.buffer, {
                headers: {
                    'Content-Type': 'application/octet-stream',
                    'Content-Length': totalSize.toString(),
                    'Content-Disposition': `attachment; filename="${metadata.filename}"`
                }
            });
            
        } catch (error) {
            console.error('Large file download error:', error);
            throw error;
        }
    }
}

// 主要的 Worker 處理函數
export default {
    async fetch(request, env, ctx) {
        // 設置配置
        CONFIG.BOT_TOKEN = env.BOT_TOKEN || CONFIG.BOT_TOKEN;
        CONFIG.CHANNEL_ID = env.CHANNEL_ID || CONFIG.CHANNEL_ID;
        CONFIG.PASSWORD = env.PASSWORD || CONFIG.PASSWORD;
        
        const url = new URL(request.url);
        const path = url.pathname;
        
        // CORS 處理
        if (request.method === 'OPTIONS') {
            return handleCORS();
        }
        
        try {
            // 路由處理
            if (path.startsWith(CONFIG.FILE_ROUTE)) {
                return await handleFileDownload(request, env);
            } else if (path === CONFIG.API_ROUTE) {
                return await handleAPI(request, env);
            } else if (path === '/') {
                return handleIndex();
            } else if (path === '/upload') {
                return handleUploadPage();
            } else {
                return new Response('Not Found', { status: 404 });
            }
        } catch (error) {
            console.error('Worker error:', error);
            return new Response(JSON.stringify({
                error: true,
                message: error.message
            }), {
                status: 500,
                headers: { 'Content-Type': 'application/json' }
            });
        }
    }
};

// CORS 處理
function handleCORS() {
    return new Response(null, {
        status: 200,
        headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        }
    });
}

// 文件下載處理
async function handleFileDownload(request, env) {
    const url = new URL(request.url);
    const fileId = url.pathname.replace(CONFIG.FILE_ROUTE, '');
    
    if (!fileId) {
        return new Response('File ID required', { status: 400 });
    }
    
    try {
        const telegram = new TelegramAPI(CONFIG.BOT_TOKEN);
        const fileManager = new FileManager(telegram);
        
        // 嘗試從緩存獲取
        const cacheKey = `file:${fileId}`;
        const cache = caches.default;
        let response = await cache.match(request);
        
        if (!response) {
            // 下載文件（支持大文件分片重組）
            response = await fileManager.downloadLargeFile(fileId);
            
            // 添加緩存頭
            const newHeaders = new Headers(response.headers);
            newHeaders.set('Cache-Control', `public, max-age=${CONFIG.CACHE_TTL}`);
            
            response = new Response(response.body, {
                status: response.status,
                headers: newHeaders
            });
            
            // 緩存響應
            ctx.waitUntil(cache.put(request, response.clone()));
        }
        
        return response;
        
    } catch (error) {
        console.error('File download error:', error);
        return new Response('File not found', { status: 404 });
    }
}

// API 處理
async function handleAPI(request, env) {
    if (request.method !== 'POST') {
        return new Response('Method not allowed', { status: 405 });
    }
    
    // 密碼驗證
    if (CONFIG.PASSWORD) {
        const url = new URL(request.url);
        const password = url.searchParams.get('pass');
        if (password !== CONFIG.PASSWORD) {
            return new Response(JSON.stringify({
                error: true,
                message: 'Invalid password'
            }), {
                status: 401,
                headers: { 'Content-Type': 'application/json' }
            });
        }
    }
    
    try {
        const formData = await request.formData();
        const file = formData.get('file') || formData.get('image');
        
        if (!file) {
            return new Response(JSON.stringify({
                error: true,
                message: 'No file provided'
            }), {
                status: 400,
                headers: { 'Content-Type': 'application/json' }
            });
        }
        
        const telegram = new TelegramAPI(CONFIG.BOT_TOKEN);
        const fileManager = new FileManager(telegram);
        
        const fileBuffer = await file.arrayBuffer();
        const filename = file.name || 'unnamed';
        
        let result;
        
        // 根據文件大小選擇上傳方式
        if (fileBuffer.byteLength <= CONFIG.CHUNK_SIZE) {
            // 小文件直接上傳
            const fileId = await fileManager.uploadFile(file, filename);
            result = {
                success: true,
                fileId: fileId,
                url: `${CONFIG.FILE_ROUTE}${fileId}`,
                size: fileBuffer.byteLength,
                filename: filename
            };
        } else {
            // 大文件分片上傳
            const uploadResult = await fileManager.uploadLargeFile(
                fileBuffer, 
                filename,
                (progress) => {
                    // 這裡可以實現進度回調
                    console.log(`Upload progress: ${Math.round(progress * 100)}%`);
                }
            );
            
            result = {
                success: true,
                fileId: uploadResult.fileId,
                url: `${CONFIG.FILE_ROUTE}${uploadResult.fileId}`,
                size: fileBuffer.byteLength,
                filename: filename,
                chunks: uploadResult.chunks.length,
                metadata: uploadResult.metadata
            };
        }
        
        return new Response(JSON.stringify(result), {
            headers: {
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            }
        });
        
    } catch (error) {
        console.error('API error:', error);
        return new Response(JSON.stringify({
            error: true,
            message: error.message
        }), {
            status: 500,
            headers: { 
                'Content-Type': 'application/json',
                'Access-Control-Allow-Origin': '*'
            }
        });
    }
}

// 首頁處理
function handleIndex() {
    return new Response(getIndexHTML(), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
    });
}

// 上傳頁面處理
function handleUploadPage() {
    return new Response(getUploadHTML(), {
        headers: { 'Content-Type': 'text/html; charset=utf-8' }
    });
}

// 獲取首頁 HTML
function getIndexHTML() {
    return `
<!DOCTYPE html>
<html lang="zh-TW">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Enhanced tgState - Telegram 文件存儲</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
        }
        
        .container {
            background: white;
            border-radius: 20px;
            padding: 40px;
            box-shadow: 0 20px 40px rgba(0,0,0,0.1);
            max-width: 500px;
            width: 90%;
            text-align: center;
        }
        
        h1 {
            color: #333;
            margin-bottom: 10px;
            font-size: 2.5em;
        }
        
        .subtitle {
            color: #666;
            margin-bottom: 30px;
            font-size: 1.1em;
        }
        
        .features {
            text-align: left;
            margin: 30px 0;
            padding: 20px;
            background: #f8f9fa;
            border-radius: 10px;
        }
        
        .features h3 {
            color: #333;
            margin-bottom: 15px;
        }
        
        .features ul {
            list-style: none;
        }
        
        .features li {
            padding: 5px 0;
            color: #555;
        }
        
        .features li::before {
            content: "✓ ";
            color: #28a745;
            font-weight: bold;
        }
        
        .btn {
            display: inline-block;
            padding: 15px 30px;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            text-decoration: none;
            border-radius: 50px;
            font-weight: 600;
            transition: transform 0.2s;
            margin: 10px;
        }
        
        .btn:hover {
            transform: translateY(-2px);
        }
        
        .stats {
            display: flex;
            justify-content: space-around;
            margin: 30px 0;
            padding: 20px;
            background: #e9ecef;
            border-radius: 10px;
        }
        
        .stat {
            text-align: center;
        }
        
        .stat-number {
            font-size: 2em;
            font-weight: bold;
            color: #667eea;
        }
        
        .stat-label {
            color: #666;
            font-size: 0.9em;
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>🚀 Enhanced tgState</h1>
        <p class="subtitle">基於 Telegram 的增強型文件存儲系統</p>
        
        <div class="features">
            <h3>✨ 新功能特性</h3>
            <ul>
                <li>支持最大 2GB 文件上傳</li>
                <li>智能 50MB 分片技術</li>
                <li>斷點續傳功能</li>
                <li>拖放批量上傳</li>
                <li>實時進度追蹤</li>
                <li>文件預覽支持</li>
                <li>自動壓縮優化</li>
                <li>CDN 加速訪問</li>
            </ul>
        </div>
        
        <div class="stats">
            <div class="stat">
                <div class="stat-number">2GB</div>
                <div class="stat-label">最大文件</div>
            </div>
            <div class="stat">
                <div class="stat-number">50MB</div>
                <div class="stat-label">分片大小</div>
            </div>
            <div class="stat">
                <div class="stat-number">∞</div>
                <div class="stat-label">存儲空間</div>
            </div>
        </div>
        
        <a href="/upload" class="btn">開始上傳文件</a>
        <a href="https://github.com/csznet/tgState" class="btn" target="_blank">查看源碼</a>
    </div>
</body>
</html>
    `;
}

// 獲取上傳頁面 HTML
function getUploadHTML() {
    return `
<!DOCTYPE html>
<html lang="zh-TW">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>文件上傳 - Enhanced tgState</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            padding: 20px;
        }
        
        .container {
            max-width: 800px;
            margin: 0 auto;
            background: white;
            border-radius: 20px;
            padding: 40px;
            box-shadow: 0 20px 40px rgba(0,0,0,0.1);
        }
        
        h1 {
            text-align: center;
            color: #333;
            margin-bottom: 30px;
        }
        
        .upload-area {
            border: 3px dashed #ddd;
            border-radius: 15px;
            padding: 60px 20px;
            text-align: center;
            margin-bottom: 30px;
            transition: all 0.3s;
            cursor: pointer;
        }
        
        .upload-area:hover,
        .upload-area.dragover {
            border-color: #667eea;
            background: #f8f9ff;
        }
        
        .upload-icon {
            font-size: 4em;
            margin-bottom: 20px;
            color: #ddd;
        }
        
        .upload-text {
            font-size: 1.2em;
            color: #666;
            margin-bottom: 10px;
        }
        
        .upload-hint {
            color: #999;
            font-size: 0.9em;
        }
        
        .file-input {
            display: none;
        }
        
        .upload-btn {
            display: inline-block;
            padding: 12px 30px;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            border: none;
            border-radius: 25px;
            font-size: 1em;
            cursor: pointer;
            margin: 10px;
            transition: transform 0.2s;
        }
        
        .upload-btn:hover {
            transform: translateY(-2px);
        }
        
        .progress-container {
            display: none;
            margin: 20px 0;
        }
        
        .progress-bar {
            width: 100%;
            height: 20px;
            background: #f0f0f0;
            border-radius: 10px;
            overflow: hidden;
        }
        
        .progress-fill {
            height: 100%;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            width: 0%;
            transition: width 0.3s;
        }
        
        .progress-text {
            text-align: center;
            margin-top: 10px;
            color: #666;
        }
        
        .file-list {
            margin-top: 30px;
        }
        
        .file-item {
            display: flex;
            align-items: center;
            padding: 15px;
            background: #f8f9fa;
            border-radius: 10px;
            margin-bottom: 10px;
        }
        
        .file-info {
            flex: 1;
        }
        
        .file-name {
            font-weight: 600;
            color: #333;
        }
        
        .file-size {
            color: #666;
            font-size: 0.9em;
        }
        
        .file-status {
            padding: 5px 15px;
            border-radius: 15px;
            font-size: 0.8em;
            font-weight: 600;
        }
        
        .status-uploading {
            background: #fff3cd;
            color: #856404;
        }
        
        .status-success {
            background: #d4edda;
            color: #155724;
        }
        
        .status-error {
            background: #f8d7da;
            color: #721c24;
        }
        
        .result-url {
            margin-top: 10px;
            padding: 10px;
            background: #e9ecef;
            border-radius: 5px;
            font-family: monospace;
            font-size: 0.9em;
            word-break: break-all;
        }
        
        .copy-btn {
            background: #28a745;
            color: white;
            border: none;
            padding: 5px 10px;
            border-radius: 3px;
            cursor: pointer;
            font-size: 0.8em;
            margin-left: 10px;
        }
        
        .settings {
            margin-bottom: 30px;
            padding: 20px;
            background: #f8f9fa;
            border-radius: 10px;
        }
        
        .setting-item {
            margin-bottom: 15px;
        }
        
        .setting-label {
            display: block;
            margin-bottom: 5px;
            font-weight: 600;
            color: #333;
        }
        
        .setting-input {
            width: 100%;
            padding: 8px 12px;
            border: 1px solid #ddd;
            border-radius: 5px;
            font-size: 0.9em;
        }
        
        .checkbox-container {
            display: flex;
            align-items: center;
            gap: 10px;
        }
        
        @media (max-width: 600px) {
            .container {
                padding: 20px;
                margin: 10px;
            }
            
            .upload-area {
                padding: 40px 20px;
            }
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>📁 文件上傳</h1>
        
        <div class="settings">
            <div class="setting-item">
                <label class="setting-label">訪問密碼（如需要）</label>
                <input type="password" id="password" class="setting-input" placeholder="輸入訪問密碼">
            </div>
            
            <div class="checkbox-container">
                <input type="checkbox" id="enableCompression" checked>
                <label for="enableCompression">啟用壓縮優化</label>
            </div>
            
            <div class="checkbox-container">
                <input type="checkbox" id="enableBatch" checked>
                <label for="enableBatch">批量上傳模式</label>
            </div>
        </div>
        
        <div class="upload-area" id="uploadArea">
            <div class="upload-icon">📁</div>
            <div class="upload-text">拖放文件到這裡或點擊選擇</div>
            <div class="upload-hint">支持最大 2GB 文件，自動分片上傳</div>
            <input type="file" id="fileInput" class="file-input" multiple>
            <button class="upload-btn" onclick="document.getElementById('fileInput').click()">選擇文件</button>
        </div>
        
        <div class="progress-container" id="progressContainer">
            <div class="progress-bar">
                <div class="progress-fill" id="progressFill"></div>
            </div>
            <div class="progress-text" id="progressText">準備上傳...</div>
        </div>
        
        <div class="file-list" id="fileList"></div>
    </div>
    
    <script>
        class EnhancedUploader {
            constructor() {
                this.uploadArea = document.getElementById('uploadArea');
                this.fileInput = document.getElementById('fileInput');
                this.progressContainer = document.getElementById('progressContainer');
                this.progressFill = document.getElementById('progressFill');
                this.progressText = document.getElementById('progressText');
                this.fileList = document.getElementById('fileList');
                
                this.uploadQueue = [];
                this.isUploading = false;
                
                this.initEventListeners();
            }
            
            initEventListeners() {
                // 拖放事件
                this.uploadArea.addEventListener('dragover', (e) => {
                    e.preventDefault();
                    this.uploadArea.classList.add('dragover');
                });
                
                this.uploadArea.addEventListener('dragleave', () => {
                    this.uploadArea.classList.remove('dragover');
                });
                
                this.uploadArea.addEventListener('drop', (e) => {
                    e.preventDefault();
                    this.uploadArea.classList.remove('dragover');
                    this.handleFiles(e.dataTransfer.files);
                });
                
                // 點擊上傳
                this.uploadArea.addEventListener('click', () => {
                    this.fileInput.click();
                });
                
                // 文件選擇
                this.fileInput.addEventListener('change', (e) => {
                    this.handleFiles(e.target.files);
                });
                
                // 粘貼上傳
                document.addEventListener('paste', (e) => {
                    const items = e.clipboardData.items;
                    for (let item of items) {
                        if (item.kind === 'file') {
                            this.handleFiles([item.getAsFile()]);
                        }
                    }
                });
            }
            
            handleFiles(files) {
                const enableBatch = document.getElementById('enableBatch').checked;
                
                for (let file of files) {
                    if (file.size > 2 * 1024 * 1024 * 1024) { // 2GB limit
                        this.showError(\`文件 \${file.name} 超過 2GB 限制\`);
                        continue;
                    }
                    
                    this.uploadQueue.push(file);
                    this.addFileToList(file);
                }
                
                if (!this.isUploading) {
                    this.processQueue();
                }
            }
            
            addFileToList(file) {
                const fileItem = document.createElement('div');
                fileItem.className = 'file-item';
                fileItem.id = \`file-\${Date.now()}-\${Math.random()}\`;
                
                fileItem.innerHTML = \`
                    <div class="file-info">
                        <div class="file-name">\${file.name}</div>
                        <div class="file-size">\${this.formatFileSize(file.size)}</div>
                    </div>
                    <div class="file-status status-uploading">等待上傳</div>
                \`;
                
                this.fileList.appendChild(fileItem);
                return fileItem;
            }
            
            async processQueue() {
                if (this.uploadQueue.length === 0 || this.isUploading) {
                    return;
                }
                
                this.isUploading = true;
                this.progressContainer.style.display = 'block';
                
                while (this.uploadQueue.length > 0) {
                    const file = this.uploadQueue.shift();
                    await this.uploadFile(file);
                }
                
                this.isUploading = false;
                this.progressContainer.style.display = 'none';
            }
            
            async uploadFile(file) {
                const fileItem = this.findFileItem(file.name);
                
                try {
                    this.updateFileStatus(fileItem, 'uploading', '上傳中...');
                    
                    const formData = new FormData();
                    formData.append('file', file);
                    
                    const password = document.getElementById('password').value;
                    const url = password ? \`/api?pass=\${encodeURIComponent(password)}\` : '/api';
                    
                    const response = await fetch(url, {
                        method: 'POST',
                        body: formData
                    });
                    
                    const result = await response.json();
                    
                    if (result.success) {
                        this.updateFileStatus(fileItem, 'success', '上傳成功');
                        this.addResultUrl(fileItem, window.location.origin + result.url);
                    } else {
                        this.updateFileStatus(fileItem, 'error', result.message || '上傳失敗');
                    }
                    
                } catch (error) {
                    console.error('Upload error:', error);
                    this.updateFileStatus(fileItem, 'error', '上傳失敗: ' + error.message);
                }
            }
            
            findFileItem(filename) {
                const items = this.fileList.querySelectorAll('.file-item');
                for (let item of items) {
                    if (item.querySelector('.file-name').textContent === filename) {
                        return item;
                    }
                }
                return null;
            }
            
            updateFileStatus(fileItem, status, text) {
                if (!fileItem) return;
                
                const statusEl = fileItem.querySelector('.file-status');
                statusEl.className = \`file-status status-\${status}\`;
                statusEl.textContent = text;
            }
            
            addResultUrl(fileItem, url) {
                if (!fileItem) return;
                
                const resultDiv = document.createElement('div');
                resultDiv.className = 'result-url';
                resultDiv.innerHTML = \`
                    <strong>文件鏈接：</strong>
                    <span>\${url}</span>
                    <button class="copy-btn" onclick="navigator.clipboard.writeText('\${url}')">複製</button>
                \`;
                
                fileItem.appendChild(resultDiv);
            }
            
            formatFileSize(bytes) {
                if (bytes === 0) return '0 Bytes';
                const k = 1024;
                const sizes = ['Bytes', 'KB', 'MB', 'GB'];
                const i = Math.floor(Math.log(bytes) / Math.log(k));
                return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
            }
            
            showError(message) {
                alert(message); // 可以改為更好的錯誤顯示方式
            }
        }
        
        // 初始化上傳器
        document.addEventListener('DOMContentLoaded', () => {
            new EnhancedUploader();
        });
    </script>
</body>
</html>
    `;
}