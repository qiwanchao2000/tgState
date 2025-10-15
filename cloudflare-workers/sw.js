// Enhanced tgState Service Worker
// 提供離線支持和緩存功能

const CACHE_NAME = 'enhanced-tgstate-v1';
const STATIC_CACHE_URLS = [
    '/',
    '/upload',
    '/manifest.json'
];

// 安裝事件
self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => {
                console.log('Opened cache');
                return cache.addAll(STATIC_CACHE_URLS);
            })
    );
});

// 激活事件
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys().then(cacheNames => {
            return Promise.all(
                cacheNames.map(cacheName => {
                    if (cacheName !== CACHE_NAME) {
                        console.log('Deleting old cache:', cacheName);
                        return caches.delete(cacheName);
                    }
                })
            );
        })
    );
});

// 請求攔截
self.addEventListener('fetch', event => {
    // 只緩存 GET 請求
    if (event.request.method !== 'GET') {
        return;
    }
    
    // 對於文件下載請求，使用緩存優先策略
    if (event.request.url.includes('/d/')) {
        event.respondWith(
            caches.match(event.request)
                .then(response => {
                    if (response) {
                        return response;
                    }
                    return fetch(event.request)
                        .then(response => {
                            // 檢查響應是否有效
                            if (!response || response.status !== 200 || response.type !== 'basic') {
                                return response;
                            }
                            
                            // 克隆響應
                            const responseToCache = response.clone();
                            
                            caches.open(CACHE_NAME)
                                .then(cache => {
                                    cache.put(event.request, responseToCache);
                                });
                            
                            return response;
                        });
                })
        );
        return;
    }
    
    // 對於其他請求，使用網絡優先策略
    event.respondWith(
        fetch(event.request)
            .then(response => {
                // 檢查響應是否有效
                if (!response || response.status !== 200 || response.type !== 'basic') {
                    return response;
                }
                
                // 克隆響應
                const responseToCache = response.clone();
                
                caches.open(CACHE_NAME)
                    .then(cache => {
                        cache.put(event.request, responseToCache);
                    });
                
                return response;
            })
            .catch(() => {
                // 網絡失敗時從緩存中獲取
                return caches.match(event.request);
            })
    );
});

// 後台同步
self.addEventListener('sync', event => {
    if (event.tag === 'background-upload') {
        event.waitUntil(doBackgroundUpload());
    }
});

async function doBackgroundUpload() {
    // 處理後台上傳邏輯
    console.log('Background upload triggered');
}

// 推送通知
self.addEventListener('push', event => {
    const options = {
        body: event.data ? event.data.text() : 'New notification',
        icon: '/icon-192x192.png',
        badge: '/badge-72x72.png',
        vibrate: [100, 50, 100],
        data: {
            dateOfArrival: Date.now(),
            primaryKey: '2'
        },
        actions: [
            {
                action: 'explore',
                title: '查看詳情',
                icon: '/images/checkmark.png'
            },
            {
                action: 'close',
                title: '關閉',
                icon: '/images/xmark.png'
            }
        ]
    };
    
    event.waitUntil(
        self.registration.showNotification('Enhanced tgState', options)
    );
});

// 通知點擊
self.addEventListener('notificationclick', event => {
    event.notification.close();
    
    if (event.action === 'explore') {
        // 打開應用
        event.waitUntil(
            clients.openWindow('/')
        );
    } else if (event.action === 'close') {
        // 關閉通知
        event.notification.close();
    } else {
        // 默認行為
        event.waitUntil(
            clients.openWindow('/')
        );
    }
});