// Browser Web Speech API helpers. No network.

export const SPEECH_LOCALES = [
  { id: 'it-IT', label: 'IT' },
  { id: 'en-US', label: 'EN' },
];

export function getSpeechRecognitionCtor(globalObj = globalThis) {
  return globalObj.SpeechRecognition || globalObj.webkitSpeechRecognition || null;
}

export function isSpeechSupported(globalObj = globalThis) {
  return Boolean(getSpeechRecognitionCtor(globalObj));
}

export function preferredLocale(stored, navigatorLanguage) {
  if (stored === 'it-IT' || stored === 'en-US') return stored;
  const lang = String(navigatorLanguage || '').toLowerCase();
  if (lang.startsWith('en')) return 'en-US';
  return 'it-IT';
}

export function extractFinalTranscript(event) {
  const results = event?.results;
  if (!results) return '';
  let text = '';
  for (let i = 0; i < results.length; i += 1) {
    const row = results[i];
    if (row?.isFinal && row[0]?.transcript) {
      text += row[0].transcript;
    }
  }
  return text.trim();
}

export function extractInterimTranscript(event) {
  const results = event?.results;
  if (!results) return '';
  let text = '';
  for (let i = 0; i < results.length; i += 1) {
    const row = results[i];
    if (row && !row.isFinal && row[0]?.transcript) {
      text += row[0].transcript;
    }
  }
  return text.trim();
}

export function normalizeSpeechError(error) {
  if (error === 'not-allowed' || error === 'service-not-allowed') {
    return 'microphone_denied';
  }
  if (error === 'no-speech') return 'no_speech';
  if (error === 'audio-capture') return 'unavailable';
  if (error === 'network') return 'unavailable';
  return error || 'speech_error';
}

export function createRecognizer({
  locale = 'it-IT',
  onInterim,
  onFinal,
  onError,
  onEnd,
  ctor,
  globalObj = globalThis,
} = {}) {
  const Recognition = ctor || getSpeechRecognitionCtor(globalObj);
  if (!Recognition) return null;

  const recognition = new Recognition();
  recognition.lang = locale;
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    const interim = extractInterimTranscript(event);
    if (interim) onInterim?.(interim);
    const finalText = extractFinalTranscript(event);
    if (finalText) onFinal?.(finalText);
  };
  recognition.onerror = (event) => {
    onError?.(normalizeSpeechError(event?.error));
  };
  recognition.onend = () => {
    onEnd?.();
  };

  return recognition;
}

// Hands-free listening. Chrome on Android ends a recognition session after a
// few seconds of silence even with continuous=true, so we restart it on every
// `end` while active. pause() / resume() are used while the app is speaking
// (otherwise the mic hears the TTS) and while the tab is hidden.
// Fatal errors (mic denied, network, too many instant restarts) stop it and
// are reported through onError.
export function createContinuousListener({
  locale = 'it-IT',
  onFinal,
  onInterim,
  onError,
  onStateChange,
  ctor,
  globalObj = globalThis,
  now = () => Date.now(),
  schedule = (fn, ms) => setTimeout(fn, ms),
  cancel = (id) => clearTimeout(id),
  restartDelayMs = 300,
  maxQuickRestarts = 5,
} = {}) {
  const Recognition = ctor || getSpeechRecognitionCtor(globalObj);
  if (!Recognition) return null;

  let wanted = false;
  let paused = false;
  let current = null;
  let timer = null;
  let quickRestarts = 0;

  const notify = () => onStateChange?.();

  const fail = (code) => {
    wanted = false;
    halt();
    onError?.(code);
    notify();
  };

  function halt() {
    if (timer != null) cancel(timer);
    timer = null;
    const rec = current;
    current = null;
    if (rec) {
      try {
        rec.abort();
      } catch {
        /* already ended */
      }
    }
  }

  function spawn() {
    timer = null;
    if (!wanted || paused || current) return;
    const rec = new Recognition();
    rec.lang = locale;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    const startedAt = now();
    let delivered = 0;

    rec.onresult = (event) => {
      if (current !== rec) return;
      const results = event?.results || [];
      let interim = '';
      for (let i = event?.resultIndex ?? 0; i < results.length; i += 1) {
        const row = results[i];
        const text = (row?.[0]?.transcript || '').trim();
        if (row?.isFinal) {
          if (i >= delivered) {
            delivered = i + 1;
            if (text) onFinal?.(text);
          }
        } else if (text) {
          interim = interim ? `${interim} ${text}` : text;
        }
      }
      onInterim?.(interim);
    };
    rec.onerror = (event) => {
      if (current !== rec) return;
      const raw = event?.error;
      if (raw === 'aborted' || raw === 'no-speech') return; // restart on end
      if (raw === 'network') fail('network');
      else if (raw === 'not-allowed' || raw === 'service-not-allowed') fail('microphone_denied');
      else if (raw === 'audio-capture') fail('unavailable');
    };
    rec.onend = () => {
      if (current !== rec) return; // superseded by pause()/stop()
      current = null;
      if (!wanted || paused) {
        notify();
        return;
      }
      const quick = now() - startedAt < 1000;
      quickRestarts = quick ? quickRestarts + 1 : 0;
      if (quickRestarts >= maxQuickRestarts) {
        fail('unavailable');
        return;
      }
      timer = schedule(spawn, restartDelayMs * (quickRestarts + 1));
      notify();
    };

    current = rec;
    try {
      rec.start();
    } catch {
      current = null;
      fail('unavailable');
      return;
    }
    notify();
  }

  return {
    start() {
      wanted = true;
      paused = false;
      quickRestarts = 0;
      spawn();
    },
    stop() {
      wanted = false;
      paused = false;
      halt();
      onInterim?.('');
      notify();
    },
    pause() {
      if (paused) return;
      paused = true;
      halt();
      onInterim?.('');
      notify();
    },
    resume() {
      if (!paused) return;
      paused = false;
      quickRestarts = 0;
      spawn();
    },
    get active() {
      return wanted;
    },
    get listening() {
      return Boolean(current);
    },
    get paused() {
      return paused;
    },
  };
}
