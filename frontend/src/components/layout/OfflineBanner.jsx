// Small status strip: offline / pending sync / rejected changes.

import { useEffect, useState } from 'react';
import { offlineQueue } from '@/lib/offlineQueue.js';
import { syncNow } from '@/offline/sync.js';

export default function OfflineBanner() {
  const [online, setOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [pending, setPending] = useState(offlineQueue.pendingCount());
  const [failed, setFailed] = useState(offlineQueue.failed().length);

  useEffect(() => {
    const update = () => {
      setPending(offlineQueue.pendingCount());
      setFailed(offlineQueue.failed().length);
    };
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const unsub = offlineQueue.subscribe(update);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      unsub();
    };
  }, []);

  if (online && pending === 0 && failed === 0) return null;

  let text;
  if (!online) {
    text = pending
      ? `Offline — ${pending} modifiche in attesa di sincronizzazione`
      : 'Offline — puoi continuare a registrare le serie';
  } else if (pending) {
    text = `${pending} modifiche da sincronizzare`;
  } else {
    text = `${failed} modifiche rifiutate dal server durante la sincronizzazione`;
  }

  return (
    <div
      role="status"
      className="flex items-center justify-between gap-2 bg-amber-500/15 px-4 py-2 text-xs font-medium text-amber-700 dark:text-amber-300"
    >
      <span>{text}</span>
      {online && pending > 0 && (
        <button type="button" className="underline" onClick={() => syncNow()}>
          Sincronizza ora
        </button>
      )}
      {online && pending === 0 && failed > 0 && (
        <button type="button" className="underline" onClick={() => offlineQueue.clearFailed()}>
          Ok
        </button>
      )}
    </div>
  );
}
