// Short beeps plus vibration. The browser only allows sound after a tap, so
// unlockAudio() must be called from the tap that starts a timer.

let audio;

export function unlockAudio() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    void audio.resume?.();
  } catch {
    /* no sound: the screen and the vibration remain */
  }
}

export function beep(times, { frequency = 880, length = 0.15 } = {}) {
  navigator.vibrate?.(Array.from({ length: times * 2 - 1 }, (_, i) => (i % 2 ? 120 : length * 1500)));
  if (audio?.state !== 'running') return;
  for (let i = 0; i < times; i += 1) {
    const at = audio.currentTime + i * (length + 0.1);
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.frequency.value = frequency;
    gain.gain.value = 0.2;
    tone.connect(gain).connect(audio.destination);
    tone.start(at);
    tone.stop(at + length);
  }
}
