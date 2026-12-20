import { describe, expect, it, vi } from 'vitest';

import { createContinuousListener } from './speech.js';
import { pickVoice } from './tts.js';
import { createWakeLock } from './wakeLock.js';

function fakeRecognition() {
  const instances = [];
  class Rec {
    constructor() {
      this.started = false;
      this.aborted = false;
      instances.push(this);
    }
    start() {
      this.started = true;
    }
    abort() {
      this.aborted = true;
    }
    say(text, { index = 0, isFinal = true } = {}) {
      const results = [];
      results[index] = Object.assign([{ transcript: text }], { isFinal });
      this.onresult({ resultIndex: index, results });
    }
  }
  return { Rec, instances };
}

function listenerSetup(extra = {}) {
  const { Rec, instances } = fakeRecognition();
  const scheduled = [];
  let clock = 0;
  const finals = [];
  const errors = [];
  const listener = createContinuousListener({
    ctor: Rec,
    onFinal: (text) => finals.push(text),
    onError: (code) => errors.push(code),
    now: () => clock,
    schedule: (fn) => {
      scheduled.push(fn);
      return scheduled.length;
    },
    cancel: (id) => {
      scheduled[id - 1] = null;
    },
    ...extra,
  });
  const runScheduled = () => scheduled.splice(0).filter(Boolean).forEach((fn) => fn());
  return {
    listener,
    instances,
    finals,
    errors,
    runScheduled,
    tick: (ms) => {
      clock += ms;
    },
  };
}

describe('continuous listener', () => {
  it('uses continuous mode and delivers each final once', () => {
    const ctx = listenerSetup();
    ctx.listener.start();
    const rec = ctx.instances[0];
    expect(rec.continuous).toBe(true);
    rec.say('fine serie', { index: 0 });
    rec.say('annulla', { index: 1 });
    expect(ctx.finals).toEqual(['fine serie', 'annulla']);
  });

  it('restarts after Chrome ends the session on silence', () => {
    const ctx = listenerSetup();
    ctx.listener.start();
    ctx.tick(8000);
    ctx.instances[0].onerror({ error: 'no-speech' });
    ctx.instances[0].onend();
    ctx.runScheduled();
    expect(ctx.instances).toHaveLength(2);
    expect(ctx.instances[1].started).toBe(true);
    expect(ctx.errors).toEqual([]);
  });

  it('does not restart while paused, and resumes with a new session', () => {
    const ctx = listenerSetup();
    ctx.listener.start();
    ctx.listener.pause();
    expect(ctx.instances[0].aborted).toBe(true);
    ctx.instances[0].onend(); // late end of the aborted session
    ctx.runScheduled();
    expect(ctx.instances).toHaveLength(1);
    ctx.listener.resume();
    expect(ctx.instances).toHaveLength(2);
  });

  it('ignores results from a superseded session', () => {
    const ctx = listenerSetup();
    ctx.listener.start();
    const old = ctx.instances[0];
    ctx.listener.pause();
    ctx.listener.resume();
    old.say('rumore');
    expect(ctx.finals).toEqual([]);
  });

  it('stops on network and mic-denied errors', () => {
    const net = listenerSetup();
    net.listener.start();
    net.instances[0].onerror({ error: 'network' });
    expect(net.errors).toEqual(['network']);
    expect(net.listener.active).toBe(false);

    const denied = listenerSetup();
    denied.listener.start();
    denied.instances[0].onerror({ error: 'not-allowed' });
    expect(denied.errors).toEqual(['microphone_denied']);
  });

  it('gives up after repeated instant restarts', () => {
    const ctx = listenerSetup({ maxQuickRestarts: 3 });
    ctx.listener.start();
    for (let i = 0; i < 3; i += 1) {
      ctx.instances.at(-1).onend();
      ctx.runScheduled();
    }
    expect(ctx.errors).toEqual(['unavailable']);
    expect(ctx.listener.active).toBe(false);
  });
});

describe('tts voice choice', () => {
  it('prefers exact locale, then language prefix', () => {
    const voices = [{ lang: 'en-US' }, { lang: 'it_IT' }, { lang: 'it-CH' }];
    expect(pickVoice(voices, 'it-IT')).toBe(voices[1]);
    expect(pickVoice([{ lang: 'it-CH' }], 'it-IT').lang).toBe('it-CH');
    expect(pickVoice([], 'it-IT')).toBeNull();
  });
});

describe('wake lock', () => {
  function env() {
    const listeners = {};
    const doc = {
      visibilityState: 'visible',
      addEventListener: (type, fn) => {
        listeners[type] = fn;
      },
      removeEventListener: (type) => {
        delete listeners[type];
      },
    };
    const sentinels = [];
    const nav = {
      wakeLock: {
        request: vi.fn(async () => {
          const handlers = {};
          const sentinel = {
            release: vi.fn(async () => handlers.release?.()),
            addEventListener: (type, fn) => {
              handlers[type] = fn;
            },
            fireRelease: () => handlers.release?.(),
          };
          sentinels.push(sentinel);
          return sentinel;
        }),
      },
    };
    return { doc, nav, listeners, sentinels };
  }

  it('re-acquires the lock when the page becomes visible again', async () => {
    const e = env();
    const lock = createWakeLock({ nav: e.nav, doc: e.doc });
    await lock.enable();
    expect(lock.held).toBe(true);

    e.doc.visibilityState = 'hidden';
    e.sentinels[0].fireRelease(); // browser drops it on hide
    expect(lock.held).toBe(false);

    e.doc.visibilityState = 'visible';
    await e.listeners.visibilitychange();
    expect(e.nav.wakeLock.request).toHaveBeenCalledTimes(2);
    expect(lock.held).toBe(true);

    await lock.disable();
    expect(lock.held).toBe(false);
    expect(e.listeners.visibilitychange).toBeUndefined();
  });

  it('is a no-op without the API', async () => {
    const lock = createWakeLock({ nav: {}, doc: null });
    expect(lock.supported).toBe(false);
    await lock.enable();
    expect(lock.held).toBe(false);
  });
});
