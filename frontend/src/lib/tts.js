// Spoken feedback via the browser SpeechSynthesis API. Works offline with the
// device's installed voices. Resolves when speaking ends (or on a safety
// timeout: some Android builds never fire `end`).

export function isTtsSupported(globalObj = globalThis) {
  return Boolean(globalObj.speechSynthesis && globalObj.SpeechSynthesisUtterance);
}

export function pickVoice(voices, locale) {
  const list = voices || [];
  const wanted = String(locale || '').toLowerCase();
  const prefix = wanted.split('-')[0];
  return (
    list.find((voice) => String(voice.lang).toLowerCase().replace('_', '-') === wanted) ||
    list.find((voice) => String(voice.lang).toLowerCase().startsWith(prefix)) ||
    null
  );
}

export function speak(text, { locale = 'it-IT', globalObj = globalThis, rate = 1.05 } = {}) {
  if (!text || !isTtsSupported(globalObj)) return Promise.resolve();
  const synth = globalObj.speechSynthesis;
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(safety);
      resolve();
    };
    const safety = setTimeout(finish, 3000 + text.length * 90);
    try {
      synth.cancel();
      const utterance = new globalObj.SpeechSynthesisUtterance(text);
      utterance.lang = locale;
      utterance.rate = rate;
      const voice = pickVoice(synth.getVoices?.(), locale);
      if (voice) utterance.voice = voice;
      utterance.onend = finish;
      utterance.onerror = finish;
      synth.speak(utterance);
    } catch {
      finish();
    }
  });
}

export function stopSpeaking(globalObj = globalThis) {
  try {
    globalObj.speechSynthesis?.cancel();
  } catch {
    /* ignore */
  }
}
