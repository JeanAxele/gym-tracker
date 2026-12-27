import type { Page } from '@playwright/test';

/**
 * Replaces the phone microphone and speaker with scripted ones.
 * Everything after the browser speech API is the real app and the real server.
 * Not covered: Google's speech recognition itself (accent, gym noise, headset).
 */
export async function installFakeVoice(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as any;
    w.__spoken = [] as string[];
    w.__mic = null;

    class FakeRecognition {
      onresult: any = null;
      onerror: any = null;
      onend: any = null;
      results: any[] = [];
      start() {
        w.__mic = this;
      }
      stop() {
        this.abort();
      }
      abort() {
        if (w.__mic === this) w.__mic = null;
        setTimeout(() => this.onend?.(), 0);
      }
    }
    class FakeUtterance {
      onend: any = null;
      onerror: any = null;
      constructor(public text: string) {}
    }
    const synth = {
      cancel() {},
      getVoices: () => [],
      speak(u: FakeUtterance) {
        w.__spoken.push(u.text);
        setTimeout(() => u.onend?.(), 30);
      },
    };
    const define = (key: string, value: unknown) =>
      Object.defineProperty(window, key, { value, configurable: true, writable: true });
    define('SpeechRecognition', FakeRecognition);
    define('webkitSpeechRecognition', FakeRecognition);
    define('SpeechSynthesisUtterance', FakeUtterance);
    define('speechSynthesis', synth);
  });
}

/** Says a phrase once the app is listening. */
export async function say(page: Page, text: string): Promise<void> {
  await page.waitForFunction(() => Boolean((window as any).__mic));
  await page.evaluate((transcript) => {
    const row: any = [{ transcript }];
    row.isFinal = true;
    // Like Chrome: one recognizer keeps appending results to the same list.
    const mic = (window as any).__mic;
    mic.results.push(row);
    mic.onresult({ resultIndex: mic.results.length - 1, results: mic.results });
  }, text);
}

/** Everything the app has said out loud so far. */
export const spoken = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as any).__spoken as string[]);
