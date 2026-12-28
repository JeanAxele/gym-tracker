import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import IT from './it.js';
import { language, setLanguage, t } from './i18n.js';

function sources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.jsx?$/.test(path) && !/\.test\.|voiceSession/.test(path) ? [path] : [];
  });
}

const slots = (text) => (text.match(/\{\w+\}/g) || []).sort().join();

describe('app language', () => {
  afterEach(() => setLanguage('en'));

  it('starts in English, keeps notes hidden and fills the values', () => {
    expect(language()).toBe('en');
    expect(t('Add set')).toBe('Add set');
    expect(t('New|template')).toBe('New');
    expect(t('Set {n} done', { n: 2 })).toBe('Set 2 done');
    setLanguage('it');
    expect(t('Set {n} done', { n: 2 })).toBe('Serie 2 fatta');
    expect(t('New|template')).toBe('Nuova');
    expect(t('Not translated yet')).toBe('Not translated yet');
  });

  it('every text of the app has an Italian version with the same values', () => {
    const keys = sources('src').flatMap((path) =>
      [...readFileSync(path, 'utf8').matchAll(/\bt\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)]
        .map((match) => match[1] ?? match[2])
    );
    expect(keys.length).toBeGreaterThan(200);
    expect(keys.filter((key) => !Object.hasOwn(IT, key))).toEqual([]);
    expect(Object.entries(IT).filter(([en, text]) => slots(en) !== slots(text))).toEqual([]);
  });
});
