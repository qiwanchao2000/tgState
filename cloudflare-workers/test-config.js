#!/usr/bin/env node

/**
 * Enhanced tgState 配置測試腳本
 * 驗證部署前的配置是否正確
 */

const fs = require('fs');
const path = require('path');

// 顏色定義
const colors = {
    red: '\x1b[31m',
    green: '\x1b[32m',
    yellow: '\x1b[33m',
    blue: '\x1b[34m',
    reset: '\x1b[0m'
};

function log(message, color = 'reset') {
    console.log(`${colors[color]}${message}${colors.reset}`);
}

function checkFile(filePath, description) {
    if (fs.existsSync(filePath)) {
        log(`✅ ${description}`, 'green');
        return true;
    } else {
        log(`❌ ${description} - 文件不存在: ${filePath}`, 'red');
        return false;
    }
}

function checkWranglerConfig() {
    const configPath = './wrangler.toml';
    if (!fs.existsSync(configPath)) {
        log('❌ wrangler.toml 配置文件不存在', 'red');
        return false;
    }
    
    const config = fs.readFileSync(configPath, 'utf8');
    const checks = [
        { pattern: /name\s*=\s*"[^"]+"/i, desc: 'Worker 名稱配置' },
        { pattern: /main\s*=\s*"index\.js"/i, desc: '主文件配置' },
        { pattern: /compatibility_date/i, desc: '兼容性日期配置' }
    ];
    
    let allPassed = true;
    checks.forEach(check => {
        if (check.pattern.test(config)) {
            log(`✅ ${check.desc}`, 'green');
        } else {
            log(`❌ ${check.desc}`, 'red');
            allPassed = false;
        }
    });
    
    return allPassed;
}

function checkPackageJson() {
    const packagePath = './package.json';
    if (!fs.existsSync(packagePath)) {
        log('❌ package.json 文件不存在', 'red');
        return false;
    }
    
    try {
        const pkg = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
        
        if (pkg.scripts && pkg.scripts.deploy) {
            log('✅ 部署腳本配置', 'green');
        } else {
            log('⚠️  建議添加部署腳本到 package.json', 'yellow');
        }
        
        if (pkg.devDependencies && pkg.devDependencies.wrangler) {
            log('✅ Wrangler 依賴配置', 'green');
        } else {
            log('⚠️  建議添加 Wrangler 到 devDependencies', 'yellow');
        }
        
        return true;
    } catch (error) {
        log(`❌ package.json 格式錯誤: ${error.message}`, 'red');
        return false;
    }
}

function checkJavaScriptSyntax() {
    const indexPath = './index.js';
    if (!fs.existsSync(indexPath)) {
        log('❌ index.js 主文件不存在', 'red');
        return false;
    }
    
    try {
        const code = fs.readFileSync(indexPath, 'utf8');
        
        // 檢查基本語法結構
        const checks = [
            { pattern: /export\s+default\s*{/i, desc: 'Worker 導出格式' },
            { pattern: /async\s+fetch\s*\(/i, desc: 'fetch 處理函數' },
            { pattern: /TelegramAPI/i, desc: 'Telegram API 類' },
            { pattern: /FileManager/i, desc: '文件管理類' }
        ];
        
        let allPassed = true;
        checks.forEach(check => {
            if (check.pattern.test(code)) {
                log(`✅ ${check.desc}`, 'green');
            } else {
                log(`❌ ${check.desc}`, 'red');
                allPassed = false;
            }
        });
        
        return allPassed;
    } catch (error) {
        log(`❌ 讀取 index.js 時出錯: ${error.message}`, 'red');
        return false;
    }
}

function checkManifest() {
    const manifestPath = './manifest.json';
    if (!fs.existsSync(manifestPath)) {
        log('⚠️  manifest.json 不存在（PWA 功能將不可用）', 'yellow');
        return true;
    }
    
    try {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        
        const requiredFields = ['name', 'short_name', 'start_url', 'display', 'icons'];
        let allPresent = true;
        
        requiredFields.forEach(field => {
            if (manifest[field]) {
                log(`✅ PWA ${field} 配置`, 'green');
            } else {
                log(`❌ PWA ${field} 配置缺失`, 'red');
                allPresent = false;
            }
        });
        
        return allPresent;
    } catch (error) {
        log(`❌ manifest.json 格式錯誤: ${error.message}`, 'red');
        return false;
    }
}

function checkTemplates() {
    const templateDir = './templates';
    if (!fs.existsSync(templateDir)) {
        log('⚠️  templates 目錄不存在', 'yellow');
        return true;
    }
    
    const templateFile = path.join(templateDir, 'enhanced-upload.html');
    if (fs.existsSync(templateFile)) {
        log('✅ 增強版上傳模板', 'green');
        
        const content = fs.readFileSync(templateFile, 'utf8');
        if (content.includes('EnhancedTgState')) {
            log('✅ 模板包含增強功能', 'green');
        } else {
            log('⚠️  模板可能缺少增強功能', 'yellow');
        }
        
        return true;
    } else {
        log('⚠️  增強版上傳模板不存在', 'yellow');
        return true;
    }
}

function generateReport() {
    log('\n📊 配置檢查報告', 'blue');
    log('==================', 'blue');
    
    const checks = [
        { name: '基本文件結構', fn: () => {
            return checkFile('./index.js', 'Worker 主文件') &&
                   checkFile('./wrangler.toml', 'Wrangler 配置文件') &&
                   checkFile('./package.json', 'Package 配置文件');
        }},
        { name: 'Wrangler 配置', fn: checkWranglerConfig },
        { name: 'Package.json 配置', fn: checkPackageJson },
        { name: 'JavaScript 語法', fn: checkJavaScriptSyntax },
        { name: 'PWA 配置', fn: checkManifest },
        { name: '模板文件', fn: checkTemplates }
    ];
    
    let passedCount = 0;
    const totalCount = checks.length;
    
    checks.forEach(check => {
        log(`\n🔍 檢查: ${check.name}`, 'blue');
        if (check.fn()) {
            passedCount++;
        }
    });
    
    log('\n📈 檢查結果', 'blue');
    log(`通過: ${passedCount}/${totalCount}`, passedCount === totalCount ? 'green' : 'yellow');
    
    if (passedCount === totalCount) {
        log('\n🎉 所有檢查通過！可以開始部署。', 'green');
        log('💡 建議執行: ./deploy.sh', 'blue');
    } else {
        log('\n⚠️  存在一些問題，建議修復後再部署。', 'yellow');
        log('📖 請參考 README.md 獲取詳細說明。', 'blue');
    }
    
    return passedCount === totalCount;
}

function main() {
    log('🚀 Enhanced tgState 配置檢查工具', 'blue');
    log('===================================', 'blue');
    
    // 檢查當前目錄
    const currentDir = process.cwd();
    log(`📁 當前目錄: ${currentDir}`, 'blue');
    
    // 執行檢查
    const allPassed = generateReport();
    
    // 提供下一步建議
    log('\n📋 下一步建議:', 'blue');
    if (allPassed) {
        log('1. 設置環境變量: wrangler secret put BOT_TOKEN', 'green');
        log('2. 設置頻道 ID: wrangler secret put CHANNEL_ID', 'green');
        log('3. 執行部署: ./deploy.sh', 'green');
    } else {
        log('1. 修復上述問題', 'yellow');
        log('2. 重新運行此檢查工具', 'yellow');
        log('3. 問題修復後執行部署', 'yellow');
    }
    
    process.exit(allPassed ? 0 : 1);
}

// 如果直接運行此腳本
if (require.main === module) {
    main();
}

module.exports = {
    checkFile,
    checkWranglerConfig,
    checkPackageJson,
    checkJavaScriptSyntax,
    checkManifest,
    checkTemplates,
    generateReport
};