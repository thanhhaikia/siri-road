// Vietnamese voice + beep output. Uses the native Android TTS engine inside the APK, Web Speech in a browser.
import { plugin } from './native.js';

const native = () => plugin('TextToSpeech');

let ctx = null;
let queue = Promise.resolve();
let rate = 1;
let lastText = '';
let lastAt = 0;
let generation = 0;

export function setRate(r) { rate = r; }

export function speak(text, { priority = false } = {}) {
  const now = Date.now();
  if (text === lastText && now - lastAt < 4000) return;
  lastText = text; lastAt = now;
  const tts = native();
  if (tts) {
    if (priority) { generation++; queue = Promise.resolve(); tts.stop().catch(() => {}); }
    const gen = generation;
    queue = queue.then(() => (gen === generation ? tts.speak({ text, lang: 'vi-VN', rate, pitch: 1, volume: 1, category: 'playback' }) : null)).catch(() => {});
    return;
  }
  if (!('speechSynthesis' in window)) return;
  if (priority) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'vi-VN';
  u.rate = rate;
  const vi = speechSynthesis.getVoices().find((v) => v.lang?.toLowerCase().startsWith('vi'));
  if (vi) u.voice = vi;
  speechSynthesis.speak(u);
}

export function beep(times = 1, freq = 1200) {
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    for (let i = 0; i < times; i++) {
      const t = ctx.currentTime + i * 0.22;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.35, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.18);
    }
  } catch { /* audio unavailable */ }
}

// Must be called from a user gesture once so browsers allow audio later.
export function unlockAudio() {
  beep(0);
  if (!native() && 'speechSynthesis' in window) speechSynthesis.getVoices();
}

export async function hasVietnameseVoice() {
  const tts = native();
  if (tts) {
    try { return (await tts.isLanguageSupported({ lang: 'vi-VN' })).supported; } catch { return true; }
  }
  return 'speechSynthesis' in window && speechSynthesis.getVoices().some((v) => v.lang?.toLowerCase().startsWith('vi'));
}
