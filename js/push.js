// push.js — Web Push Notifications for Mini Todo
// Depends on: state.js, api.js (API_URL)
// Requires: service worker with push handler (sw.js)
// Public VAPID key: set window.__MINI_TODO_VAPID_PUBLIC_KEY__ or load from api.php?method=publicConfig (.env VAPID_PUBLIC_KEY)

let vapidPublicKeyCache = null;

async function getVapidPublicKey() {
    if (typeof window !== 'undefined' && window.__MINI_TODO_VAPID_PUBLIC_KEY__) {
        return window.__MINI_TODO_VAPID_PUBLIC_KEY__;
    }
    if (vapidPublicKeyCache) {
        return vapidPublicKeyCache;
    }
    const api = typeof API_URL !== 'undefined' ? API_URL : '/api.php';
    const sep = api.includes('?') ? '&' : '?';
    const res = await fetch(`${api}${sep}method=publicConfig`, { method: 'GET', credentials: 'same-origin' });
    const data = await res.json().catch(() => ({}));
    vapidPublicKeyCache = data.vapidPublicKey || '';
    return vapidPublicKeyCache;
}

// ── Helpers ───────────────────────────────────────────────────

function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64  = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    const rawData = atob(base64);
    return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)));
}

// ── Main API ──────────────────────────────────────────────────

async function pushIsSupported() {
    return 'serviceWorker' in navigator
        && 'PushManager' in window
        && 'Notification' in window;
}

async function getPushPermission() {
    return Notification.permission; // 'default' | 'granted' | 'denied'
}

async function subscribeToPush() {
    if (!await pushIsSupported()) {
        showNotification('❌ Браузер не поддерживает push-уведомления');
        return false;
    }

    // Ask permission
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
        showNotification('🔕 Уведомления отклонены');
        return false;
    }

    try {
        const vapidKey = await getVapidPublicKey();
        if (!vapidKey) {
            showNotification('❌ Не настроен VAPID ключ на сервере');
            return false;
        }
        const reg = await navigator.serviceWorker.ready;
        const subscription = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(vapidKey)
        });

        // Send subscription to server
        await apiRequest('savePushSubscription', {
            subscription: JSON.stringify(subscription)
        });

        showNotification('🔔 Уведомления включены!');
        return true;

    } catch (err) {
        console.error('Push subscribe error:', err);
        showNotification('❌ Ошибка подписки на уведомления');
        return false;
    }
}

async function unsubscribeFromPush() {
    try {
        const reg = await navigator.serviceWorker.ready;
        const subscription = await reg.pushManager.getSubscription();
        if (subscription) {
            await subscription.unsubscribe();
            await apiRequest('deletePushSubscription', {
                endpoint: subscription.endpoint
            });
        }
        showNotification('🔕 Уведомления отключены');
        return true;
    } catch (err) {
        console.error('Push unsubscribe error:', err);
        return false;
    }
}

async function getPushSubscriptionStatus() {
    if (!await pushIsSupported()) return 'unsupported';
    if (Notification.permission === 'denied') return 'denied';
    try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        return sub ? 'subscribed' : 'unsubscribed';
    } catch {
        return 'unsubscribed';
    }
}

// ── Settings UI ───────────────────────────────────────────────
// Call this after settings panel is rendered to wire up the push toggle

async function initPushSettingsUI() {
    const btn = document.getElementById('pushToggleBtn');
    const status = document.getElementById('pushStatus');
    if (!btn || !status) return;

    if (!await pushIsSupported()) {
        btn.style.display = 'none';
        status.textContent = '❌ Не поддерживается браузером';
        return;
    }

    const state = await getPushSubscriptionStatus();
    updatePushUI(btn, status, state);

    btn.addEventListener('click', async () => {
        const current = await getPushSubscriptionStatus();
        if (current === 'subscribed') {
            await unsubscribeFromPush();
        } else {
            await subscribeToPush();
        }
        const updated = await getPushSubscriptionStatus();
        updatePushUI(btn, status, updated);
    });
}

function updatePushUI(btn, status, subscriptionState) {
    if (subscriptionState === 'subscribed') {
        btn.textContent   = '🔕 Отключить';
        btn.className     = 'push-btn push-btn--on';
        status.textContent = '✅ Уведомления включены';
    } else if (subscriptionState === 'denied') {
        btn.textContent   = '⚠️ Заблокированы';
        btn.className     = 'push-btn push-btn--denied';
        btn.disabled      = true;
        status.textContent = 'Разрешите уведомления в настройках браузера';
    } else {
        btn.textContent   = '🔔 Включить';
        btn.className     = 'push-btn push-btn--off';
        status.textContent = '🔕 Уведомления выключены';
    }
}