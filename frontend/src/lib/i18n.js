// App language. English is the default and the key: t('Add set') returns the Italian text
// only when the user chose Italian. A missing translation falls back to English.
//
// Some texts are built once, when a module loads (form rules, menus), so a change of
// language reloads the page. Unsent sets are already stored on the phone.

import IT from './it.js';

const KEY = 'gym.language';
export const LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'it', label: 'Italiano' },
];

function stored() {
  try {
    return localStorage.getItem(KEY) === 'it' ? 'it' : 'en';
  } catch {
    return 'en';
  }
}

let current = stored();

export const language = () => current;
export const localeTag = () => (current === 'it' ? 'it-IT' : 'en-GB');

export function setLanguage(id) {
  current = id === 'it' ? 'it' : 'en';
  try {
    localStorage.setItem(KEY, current);
  } catch {
    /* valid until the page closes */
  }
}

/** `{name}` is replaced by params.name. A `|note` in a key separates two meanings. */
export function t(key, params) {
  const text = (current === 'it' && IT[key]) || key.split('|')[0];
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
}
