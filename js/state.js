// state.js — global state and shared variables
// Must be the first script loaded on the page.

const API_URL = '/api.php';

const state = {
    lists:           [],
    activeListId:    null,
    searchMode:      false,
    searchQuery:     '',
    activeTag:       null,
    activeDeadline:  null,
    globalFilterMode: false,
    isTelegramUser:  false,
    isOfflineMode:   false,
    user:            null,
    selectionMode:   false,
    selectedTasks:   [],
    selectAll:       false,
    calendarMode:    false,
    calendarEvents:  []
};

let telegramUser = null;

// Voice input globals
let mediaRecorder    = null;
let audioChunks      = [];
let recordingTimeout = null;