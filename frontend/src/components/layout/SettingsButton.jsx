// Settings: app language, the language spoken in voice mode, and the training export.

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Settings } from 'lucide-react';
import LanguageSelect, { selectClass } from '@/components/ui/LanguageSelect.jsx';
import Modal from '@/components/ui/Modal.jsx';
import ExportTokenSection from './ExportTokenSection.jsx';
import { t } from '@/lib/i18n.js';
import { preferredLocale } from '@/lib/speech.js';
import { getAssistantLocale, setAssistantLocale } from '@/utils/storage.js';

export default function SettingsButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('Settings')}
        title={t('Settings')}
        className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      >
        <Settings className="h-5 w-5" aria-hidden="true" />
      </button>
      {/* Outside the header: its blur would trap a fixed sheet inside it. */}
      {open && createPortal(<Modal open title={t('Settings')} onClose={() => setOpen(false)}>
        <div className="flex flex-col gap-4 p-4">
          <LanguageSelect label={t('App language')} />
          <label className="flex items-center justify-between gap-3 text-sm font-medium">
            {t('Voice language')}
            <select
              aria-label={t('Voice language')}
              className={selectClass}
              value={preferredLocale(getAssistantLocale(), navigator.language)}
              onChange={(e) => {
                setAssistantLocale(e.target.value);
                window.location.reload(); // the open workout reads it when it loads
              }}
            >
              <option value="en-US">English</option>
              <option value="it-IT">Italiano</option>
            </select>
          </label>
          <p className="text-sm text-muted-foreground">
            {t('The language you speak in voice mode. It can differ from the app.')}
          </p>
          <ExportTokenSection />
        </div>
      </Modal>, document.body)}
    </>
  );
}
