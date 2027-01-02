// Settings: create, copy and revoke the token that lets a report read the workouts.

import { useEffect, useState } from 'react';
import { createExportToken, getExportToken, revokeExportToken } from '@/api/export.js';
import AppButton from '@/components/ui/AppButton.jsx';
import { t } from '@/lib/i18n.js';

export default function ExportTokenSection() {
  const [active, setActive] = useState(null); // null until the server answers
  const [token, setToken] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let open = true;
    getExportToken()
      .then((status) => open && setActive(status.active))
      .catch((e) => open && setError(e.message));
    return () => {
      open = false;
    };
  }, []);

  async function run(action) {
    setBusy(true);
    setError('');
    setCopied(false);
    try {
      await action();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const create = () => run(async () => {
    const created = await createExportToken();
    setToken(created.token);
    setActive(true);
  });

  const revoke = () => run(async () => {
    await revokeExportToken();
    setToken('');
    setActive(false);
  });

  const copy = () => run(async () => {
    try {
      await navigator.clipboard.writeText(token);
    } catch {
      throw new Error(t('Copy failed. Select the token and copy it by hand.'));
    }
    setCopied(true);
  });

  return (
    <section className="flex flex-col gap-3 border-t border-border pt-4" aria-label={t('Training export')}>
      <h3 className="text-sm font-medium">{t('Training export')}</h3>
      <p className="text-sm text-muted-foreground">
        {t('A token that lets a report read your workouts. It cannot change anything.')}
      </p>
      {token && (
        <>
          <code aria-label={t('Export token')} className="select-all break-all rounded-lg bg-secondary p-3 text-sm">
            {token}
          </code>
          <p className="text-sm text-muted-foreground">{t('Copy it now: it will not be shown again.')}</p>
          <AppButton onClick={copy} disabled={busy}>{copied ? t('Copied') : t('Copy token')}</AppButton>
        </>
      )}
      {active !== null && !token && (
        <AppButton variant="secondary" onClick={create} disabled={busy}>
          {active ? t('Replace token') : t('Create token')}
        </AppButton>
      )}
      {active && !token && (
        <p className="text-sm text-muted-foreground">{t('A token is active. Replacing it stops the old one.')}</p>
      )}
      {active && (
        <AppButton variant="outline" onClick={revoke} disabled={busy}>{t('Revoke token')}</AppButton>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </section>
  );
}
