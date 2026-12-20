// Screen Wake Lock: keeps the screen on during voice mode. The browser drops
// the lock whenever the page is hidden (app switch, power button), so it is
// re-requested when the page becomes visible again. It cannot stop the user
// from turning the screen off with the power button.

export function createWakeLock({
  nav = globalThis.navigator,
  doc = globalThis.document,
  onChange,
} = {}) {
  const supported = Boolean(nav?.wakeLock?.request);
  let wanted = false;
  let sentinel = null;
  let requesting = false;

  async function acquire() {
    if (!supported || !wanted || sentinel || requesting) return;
    if (doc && doc.visibilityState !== 'visible') return;
    requesting = true;
    try {
      const lock = await nav.wakeLock.request('screen');
      if (!wanted) {
        await lock.release?.();
        return;
      }
      sentinel = lock;
      lock.addEventListener?.('release', () => {
        if (sentinel === lock) sentinel = null;
        onChange?.(false);
      });
      onChange?.(true);
    } catch {
      sentinel = null;
      onChange?.(false);
    } finally {
      requesting = false;
    }
  }

  const onVisibility = () => {
    if (doc?.visibilityState === 'visible') acquire();
  };

  return {
    supported,
    async enable() {
      if (wanted) return;
      wanted = true;
      doc?.addEventListener?.('visibilitychange', onVisibility);
      await acquire();
    },
    async disable() {
      wanted = false;
      doc?.removeEventListener?.('visibilitychange', onVisibility);
      const lock = sentinel;
      sentinel = null;
      try {
        await lock?.release?.();
      } catch {
        /* already released */
      }
      onChange?.(false);
    },
    get held() {
      return Boolean(sentinel);
    },
  };
}
