// api.js — cookie helper and core API request function
// Depends on: state.js

function getCookie(name) {
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) {
        let cookieValue = parts.pop().split(';').shift();
        try {
            return decodeURIComponent(cookieValue);
        } catch (e) {
            return cookieValue;
        }
    }
    return null;
}

async function apiRequest(method, data = {}) {
    const requestData = {
        ...data,
        telegram_id: telegramUser?.telegram_id || null
    };

    const sessionToken = getCookie('session_token');
    if (sessionToken) {
        requestData.session_token = sessionToken;
    }

    try {
        const options = {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(requestData)
        };

        if (window.Telegram?.WebApp?.initData) {
            options.headers['Authorization'] = window.Telegram.WebApp.initData;
        }

        const response = await fetch(API_URL + '?method=' + method, options);

        if (!response.ok) {
            throw new Error(`HTTP error! status: ${response.status}`);
        }

        const result = await response.json();

        if (result.error) {
            throw new Error(result.error);
        }

        return result;

    } catch (error) {
        console.error('❌ API Request failed (' + method + '):', error);
        throw error;
    }
}