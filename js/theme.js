// theme.js — theme loading and saving
// Depends on: state.js, api.js

function loadTheme() {
    if (!state.isOfflineMode && (telegramUser || checkSession())) {
        apiRequest('getSettings')
            .then(settings => {
                const theme = settings?.theme || localStorage.getItem('theme') || 'linen';
                saveTheme(theme, false);
            })
            .catch(() => {
                const localTheme = localStorage.getItem('theme') || 'linen';
                saveTheme(localTheme, false);
            });
    } else {
        const localTheme = localStorage.getItem('theme') || 'linen';
        saveTheme(localTheme, false);
    }
}

function saveTheme(theme, syncToServer = true) {
    localStorage.setItem('theme', theme);
    document.body.className = theme === 'linen' ? '' : 'theme-' + theme;
    document.body.classList.add('theme-changing');
    setTimeout(() => document.body.classList.remove('theme-changing'), 300);

    const themeSelect = document.getElementById('themeSelect');
    if (themeSelect) themeSelect.value = theme;

    BG.init(); // ← здесь, всегда, при любой смене темы

    if (syncToServer && !state.isOfflineMode && (telegramUser || checkSession())) {
        apiRequest('updateSettings', { theme })
            .catch(error => console.error('Failed to save theme to server:', error));
    }
}
