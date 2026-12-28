// Keep exactly what the user is typing in km and min/sec fields.
// The canonical value is an integer (meters / seconds): rendering it back on every
// keystroke rewrote the text mid-typing ("1.05" km became 15, "605" sec became 125).

import { useState } from 'react';
import {
  kmInputToMeters,
  metersToKmInput,
  partsToSeconds,
  secondsToParts,
} from '@/utils/format.js';

export function useKmDraft(meters, onMeters) {
  const [draft, setDraft] = useState(null);
  return {
    value: draft ?? metersToKmInput(meters),
    change: (text) => {
      setDraft(text);
      onMeters(kmInputToMeters(text) ?? '');
    },
    settle: () => setDraft(null),
  };
}

export function useDurationDraft(totalSeconds, onSeconds) {
  const [draft, setDraft] = useState(null);
  const parts = draft ?? secondsToParts(totalSeconds);
  return {
    ...parts,
    change: (part, text) => {
      const next = { ...parts, [part]: text };
      setDraft(next);
      onSeconds(partsToSeconds(next.minutes, next.seconds) ?? '');
    },
    settle: () => setDraft(null),
  };
}
