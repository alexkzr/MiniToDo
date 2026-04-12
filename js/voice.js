// voice.js — voice input via Web Speech API or Whisper, WAV conversion, indicators
// Depends on: state.js, tasks.js

const WHISPER_MAX_SECONDS = 7;

// ==================== ENTRY POINT ====================

function startVoiceInput() {
    const method = localStorage.getItem('voiceMethod') || 'web';
    method === 'whisper' ? startVoiceInputWhisper() : startVoiceInputWeb();
}

// ==================== WEB SPEECH API ====================

function startVoiceInputWeb() {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
        alert('Голосовой ввод не поддерживается вашим браузером. Используйте Whisper API в настройках.');
        return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition       = new SpeechRecognition();

    recognition.lang            = 'ru-RU';
    recognition.continuous      = false;
    recognition.interimResults  = false;
    recognition.maxAlternatives = 1;

    showVoiceIndicator('web');

    recognition.onresult = (event) => {
        addTask('🎤 ' + event.results[0][0].transcript);
        hideVoiceIndicator();
    };

    recognition.onerror = (event) => {
        const messages = {
            'not-allowed': 'Доступ к микрофону запрещен',
            'no-speech':   'Ничего не услышал. Попробуйте еще раз.',
            'network':     'Ошибка сети. Попробуйте Whisper API в настройках.'
        };
        alert(messages[event.error] || 'Ошибка распознавания');
        hideVoiceIndicator();
    };

    recognition.onend = () => hideVoiceIndicator();

    try {
        recognition.start();
    } catch (error) {
        alert('Не удалось запустить голосовой ввод');
        hideVoiceIndicator();
    }
}

// ==================== WHISPER API ====================

async function startVoiceInputWhisper() {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
        stopVoiceInput();
        return;
    }

    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

        showVoiceIndicator('whisper');

        // Prefer MP4/AAC, fall back to WebM/Opus
        const mimeType = MediaRecorder.isTypeSupported('audio/mp4;codecs=mp4a.40.2')
            ? 'audio/mp4;codecs=mp4a.40.2'
            : 'audio/webm;codecs=opus';

        mediaRecorder = new MediaRecorder(stream, { mimeType });
        audioChunks   = [];

        mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);

        mediaRecorder.onstop = async () => {
            hideVoiceIndicator();
            showVoiceIndicator('processing');

            stream.getTracks().forEach(t => t.stop());

            if (audioChunks.length === 0) {
                alert('❌ Не удалось записать аудио');
                hideVoiceIndicator();
                return;
            }

            const audioBlob = new Blob(audioChunks, { type: mimeType });

            if (audioBlob.size < 1000) {
                alert('❌ Запись слишком короткая');
                hideVoiceIndicator();
                return;
            }

            // Whisper needs WAV/MP4 — convert WebM if necessary
            const finalBlob = mimeType.includes('webm')
                ? await convertWebMToWav(audioBlob)
                : audioBlob;

            await sendAudioToWhisper(finalBlob);
        };

        mediaRecorder.start();

        // Auto-stop after max duration
        recordingTimeout = setTimeout(() => {
            if (mediaRecorder?.state === 'recording') stopVoiceInput();
        }, WHISPER_MAX_SECONDS * 1000);

    } catch (error) {
        alert('❌ Не удалось получить доступ к микрофону');
        hideVoiceIndicator();
    }
}

function stopVoiceInput() {
    if (recordingTimeout) {
        clearTimeout(recordingTimeout);
        recordingTimeout = null;
    }
    if (mediaRecorder?.state === 'recording') {
        mediaRecorder.stop();
    }
}

// ==================== AUDIO CONVERSION ====================

async function convertWebMToWav(webmBlob) {
    return new Promise((resolve) => {
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        const reader       = new FileReader();

        reader.onload = async () => {
            try {
                const audioBuffer = await audioContext.decodeAudioData(reader.result);
                resolve(audioBufferToWav(audioBuffer));
            } catch (error) {
                // Conversion failed — send as-is and let server handle it
                resolve(webmBlob);
            }
        };

        reader.onerror = () => resolve(webmBlob);
        reader.readAsArrayBuffer(webmBlob);
    });
}

function audioBufferToWav(buffer) {
    const numChannels = buffer.numberOfChannels;
    const sampleRate  = buffer.sampleRate;
    const rawData     = buffer.getChannelData(0);

    // Convert float32 → int16
    const samples = new Int16Array(rawData.length);
    for (let i = 0; i < rawData.length; i++) {
        const s   = Math.max(-1, Math.min(1, rawData[i]));
        samples[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
    }

    const dataSize  = samples.length * 2;
    const wavBuffer = new ArrayBuffer(44 + dataSize);
    const view      = new DataView(wavBuffer);

    const str = (offset, val) => {
        for (let i = 0; i < val.length; i++) view.setUint8(offset + i, val.charCodeAt(i));
    };

    // WAV header
    str(0,  'RIFF');
    view.setUint32( 4,  36 + dataSize,               true);
    str(8,  'WAVE');
    str(12, 'fmt ');
    view.setUint32(16,  16,                           true); // fmt chunk size
    view.setUint16(20,  1,                            true); // PCM
    view.setUint16(22,  numChannels,                  true);
    view.setUint32(24,  sampleRate,                   true);
    view.setUint32(28,  sampleRate * numChannels * 2, true); // byte rate
    view.setUint16(32,  numChannels * 2,              true); // block align
    view.setUint16(34,  16,                           true); // bits per sample
    str(36, 'data');
    view.setUint32(40,  dataSize,                     true);

    // Audio data
    for (let i = 0; i < samples.length; i++) {
        view.setInt16(44 + i * 2, samples[i], true);
    }

    return new Blob([wavBuffer], { type: 'audio/wav' });
}

// ==================== SEND TO WHISPER ====================

async function sendAudioToWhisper(audioBlob) {
    const formData = new FormData();
    formData.append('audio', audioBlob, 'voice.wav');

    try {
        const response = await fetch('/api.php?method=transcribe', {
            method: 'POST',
            body:   formData
        });

        if (!response.ok) {
            alert('❌ Ошибка сервера: ' + response.status);
            hideVoiceIndicator();
            return;
        }

        let data;
        try {
            data = JSON.parse(await response.text());
        } catch (e) {
            alert('❌ Сервер вернул некорректный ответ');
            hideVoiceIndicator();
            return;
        }

        if (data.success && data.text) {
            addTask('🎤 ' + data.text);
            hideVoiceIndicator();
        } else {
            alert('❌ Не удалось распознать речь: ' + (data.error || 'Неизвестная ошибка'));
            hideVoiceIndicator();
        }

    } catch (error) {
        alert('❌ Ошибка при распознавании: ' + error.message);
        hideVoiceIndicator();
    }
}

// ==================== INDICATORS ====================

function showVoiceIndicator(mode = 'web') {
    const indicator = document.getElementById('voiceIndicator');
    const voiceBtn  = document.getElementById('voiceBtn');
    if (!indicator) return;

    if (window.voiceTimerInterval) {
        clearInterval(window.voiceTimerInterval);
        window.voiceTimerInterval = null;
    }

    indicator.className = 'voice-indicator ' + mode;

    if (mode === 'processing') {
        indicator.innerHTML = `
            <div class="voice-pulse processing"></div>
            <span>⏳ Обработка...</span>
        `;
    } else if (mode === 'whisper') {
        indicator.innerHTML = `
            <div class="voice-pulse recording"></div>
            <span class="voice-timer">🎤 Запись (Whisper)... ${WHISPER_MAX_SECONDS}с</span>
            <button onclick="stopVoiceInput()" class="voice-stop">✕</button>
        `;

        let seconds = WHISPER_MAX_SECONDS;
        const timerSpan = indicator.querySelector('.voice-timer');

        window.voiceTimerInterval = setInterval(() => {
            seconds--;
            if (timerSpan && seconds > 0) {
                timerSpan.textContent = `🎤 Запись (Whisper)... ${seconds}с`;
            }
            if (seconds <= 0) {
                clearInterval(window.voiceTimerInterval);
                window.voiceTimerInterval = null;
            }
        }, 1000);
    } else {
        indicator.innerHTML = `
            <div class="voice-pulse recording"></div>
            <span>🎤 Говорите...</span>
        `;
    }

    indicator.classList.remove('hidden');
    voiceBtn?.classList.add('recording');
}

function hideVoiceIndicator() {
    const indicator = document.getElementById('voiceIndicator');
    const voiceBtn  = document.getElementById('voiceBtn');

    indicator?.classList.add('hidden');
    voiceBtn?.classList.remove('recording');

    if (recordingTimeout) {
        clearTimeout(recordingTimeout);
        recordingTimeout = null;
    }

    if (window.voiceTimerInterval) {
        clearInterval(window.voiceTimerInterval);
        window.voiceTimerInterval = null;
    }
}