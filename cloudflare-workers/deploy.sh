#!/bin/bash

# Enhanced tgState Cloudflare Workers 部署腳本
# 自動化部署流程

set -e

# 顏色定義
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# 函數定義
log_info() {
    echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
    echo -e "${GREEN}[SUCCESS]${NC} $1"
}

log_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

log_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

# 檢查依賴
check_dependencies() {
    log_info "檢查依賴..."
    
    if ! command -v node &> /dev/null; then
        log_error "Node.js 未安裝，請先安裝 Node.js"
        exit 1
    fi
    
    if ! command -v npm &> /dev/null; then
        log_error "npm 未安裝，請先安裝 npm"
        exit 1
    fi
    
    if ! command -v wrangler &> /dev/null; then
        log_warning "Wrangler 未安裝，正在安裝..."
        npm install -g wrangler
    fi
    
    log_success "依賴檢查完成"
}

# 檢查配置
check_config() {
    log_info "檢查配置..."
    
    if [ ! -f "wrangler.toml" ]; then
        log_error "wrangler.toml 文件不存在"
        exit 1
    fi
    
    if [ ! -f "index.js" ]; then
        log_error "index.js 文件不存在"
        exit 1
    fi
    
    log_success "配置檢查完成"
}

# 設置環境變量
setup_env() {
    log_info "設置環境變量..."
    
    if [ -z "$BOT_TOKEN" ]; then
        read -p "請輸入 Telegram Bot Token: " BOT_TOKEN
        if [ -z "$BOT_TOKEN" ]; then
            log_error "Bot Token 不能為空"
            exit 1
        fi
    fi
    
    if [ -z "$CHANNEL_ID" ]; then
        read -p "請輸入 Telegram Channel ID: " CHANNEL_ID
        if [ -z "$CHANNEL_ID" ]; then
            log_error "Channel ID 不能為空"
            exit 1
        fi
    fi
    
    read -p "請輸入訪問密碼 (可選，直接回車跳過): " PASSWORD
    
    # 設置 Wrangler secrets
    echo "$BOT_TOKEN" | wrangler secret put BOT_TOKEN
    echo "$CHANNEL_ID" | wrangler secret put CHANNEL_ID
    
    if [ ! -z "$PASSWORD" ]; then
        echo "$PASSWORD" | wrangler secret put PASSWORD
    fi
    
    log_success "環境變量設置完成"
}

# 驗證 Telegram 配置
validate_telegram() {
    log_info "驗證 Telegram 配置..."
    
    # 測試 Bot Token
    response=$(curl -s "https://api.telegram.org/bot$BOT_TOKEN/getMe")
    if echo "$response" | grep -q '"ok":true'; then
        bot_name=$(echo "$response" | grep -o '"username":"[^"]*"' | cut -d'"' -f4)
        log_success "Bot Token 有效，Bot 用戶名: $bot_name"
    else
        log_error "Bot Token 無效"
        exit 1
    fi
    
    # 測試 Channel 權限
    test_response=$(curl -s "https://api.telegram.org/bot$BOT_TOKEN/sendMessage" \
        -d "chat_id=$CHANNEL_ID" \
        -d "text=Enhanced tgState 部署測試")
    
    if echo "$test_response" | grep -q '"ok":true'; then
        log_success "Channel 配置有效"
    else
        log_warning "Channel 配置可能有問題，請檢查 Bot 是否已添加到頻道並有管理員權限"
    fi
}

# 部署到 Cloudflare
deploy_to_cloudflare() {
    log_info "部署到 Cloudflare Workers..."
    
    # 檢查登錄狀態
    if ! wrangler whoami &> /dev/null; then
        log_info "需要登錄 Cloudflare 賬戶"
        wrangler login
    fi
    
    # 部署
    if [ "$1" = "production" ]; then
        log_info "部署到生產環境..."
        wrangler deploy --env production
    else
        log_info "部署到默認環境..."
        wrangler deploy
    fi
    
    log_success "部署完成"
}

# 測試部署
test_deployment() {
    log_info "測試部署..."
    
    # 獲取 Worker URL
    worker_url=$(wrangler status | grep -o 'https://[^[:space:]]*' | head -1)
    
    if [ -z "$worker_url" ]; then
        log_warning "無法獲取 Worker URL，請手動測試"
        return
    fi
    
    log_info "Worker URL: $worker_url"
    
    # 測試首頁
    response=$(curl -s -o /dev/null -w "%{http_code}" "$worker_url")
    if [ "$response" = "200" ]; then
        log_success "首頁訪問正常"
    else
        log_error "首頁訪問失敗，HTTP 狀態碼: $response"
    fi
    
    # 測試 API
    api_response=$(curl -s -o /dev/null -w "%{http_code}" "$worker_url/api")
    if [ "$api_response" = "405" ]; then
        log_success "API 端點正常（預期的 405 Method Not Allowed）"
    else
        log_warning "API 端點響應異常，HTTP 狀態碼: $api_response"
    fi
}

# 顯示部署信息
show_deployment_info() {
    log_success "🎉 部署完成！"
    echo
    echo "📋 部署信息:"
    echo "  - Worker 名稱: $(grep '^name' wrangler.toml | cut -d'=' -f2 | tr -d ' "')"
    echo "  - 部署時間: $(date)"
    echo
    echo "🔗 訪問鏈接:"
    worker_url=$(wrangler status 2>/dev/null | grep -o 'https://[^[:space:]]*' | head -1)
    if [ ! -z "$worker_url" ]; then
        echo "  - 主頁: $worker_url"
        echo "  - 上傳頁面: $worker_url/upload"
        echo "  - API 端點: $worker_url/api"
    else
        echo "  - 請在 Cloudflare Dashboard 中查看 Worker URL"
    fi
    echo
    echo "📚 後續步驟:"
    echo "  1. 測試文件上傳功能"
    echo "  2. 配置自定義域名（可選）"
    echo "  3. 設置 DNS 記錄指向 Worker"
    echo "  4. 啟用 Cloudflare 緩存和 CDN"
    echo
    echo "🔧 管理命令:"
    echo "  - 查看日誌: wrangler tail"
    echo "  - 更新部署: wrangler deploy"
    echo "  - 查看狀態: wrangler status"
    echo
}

# 主函數
main() {
    echo "🚀 Enhanced tgState Cloudflare Workers 部署腳本"
    echo "=================================================="
    echo
    
    # 解析命令行參數
    ENVIRONMENT="default"
    SKIP_VALIDATION=false
    
    while [[ $# -gt 0 ]]; do
        case $1 in
            -p|--production)
                ENVIRONMENT="production"
                shift
                ;;
            --skip-validation)
                SKIP_VALIDATION=true
                shift
                ;;
            -h|--help)
                echo "用法: $0 [選項]"
                echo
                echo "選項:"
                echo "  -p, --production     部署到生產環境"
                echo "  --skip-validation    跳過 Telegram 配置驗證"
                echo "  -h, --help          顯示幫助信息"
                exit 0
                ;;
            *)
                log_error "未知選項: $1"
                exit 1
                ;;
        esac
    done
    
    # 執行部署步驟
    check_dependencies
    check_config
    setup_env
    
    if [ "$SKIP_VALIDATION" = false ]; then
        validate_telegram
    fi
    
    deploy_to_cloudflare "$ENVIRONMENT"
    test_deployment
    show_deployment_info
    
    log_success "🎉 所有步驟完成！"
}

# 錯誤處理
trap 'log_error "部署過程中發生錯誤，請檢查上面的錯誤信息"; exit 1' ERR

# 執行主函數
main "$@"