import { language, LANGUAGES, setLanguage, t } from '@/lib/i18n.js';

export const selectClass =
  'h-12 rounded-lg border border-input bg-background px-3 text-base text-foreground ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export default function LanguageSelect({ label = t('Language') }) {
  return (
    <label className="flex items-center justify-between gap-3 text-sm font-medium">
      {label}
      <select
        aria-label={label}
        className={selectClass}
        value={language()}
        onChange={(e) => {
          setLanguage(e.target.value);
          window.location.reload();
        }}
      >
        {LANGUAGES.map(({ id, label: name }) => (
          <option key={id} value={id}>{name}</option>
        ))}
      </select>
    </label>
  );
}
