import { describe, expect, it, vi } from 'vitest';

import { createHomeSession } from './voiceHome.js';

function setup({ open = null, names = [] } = {}) {
  const spoken = [];
  const home = {
    openWorkout: () => open,
    templates: vi.fn(async () => names.map((name, id) => ({ id, name }))),
    startWorkout: vi.fn(async () => {}),
    startTemplate: vi.fn(async () => {}),
    open: vi.fn(),
  };
  const onStopRequested = vi.fn();
  const session = createHomeSession({ locale: 'it-IT', home, onStopRequested, speak: async (text) => { spoken.push(text); } });
  return { home, session, spoken, onStopRequested };
}

describe('voice mode on the Home page', () => {
  it('starts a workout, with a name if said', async () => {
    const { home, session } = setup();
    await session.handleTranscript('inizia allenamento');
    expect(home.startWorkout).toHaveBeenLastCalledWith('Allenamento');
    await session.handleTranscript('inizia allenamento gambe');
    expect(home.startWorkout).toHaveBeenLastCalledWith('Gambe');
  });

  it('does not open a second workout by mistake', async () => {
    const { home, session, spoken } = setup({ open: { id: 4, name: 'Petto' } });
    expect(session.greeting()).toContain('Petto è ancora aperto');
    await session.handleTranscript('inizia allenamento');
    expect(home.startWorkout).not.toHaveBeenCalled();
    expect(spoken.at(-1)).toContain('ancora aperto');
    await session.handleTranscript('continua');
    expect(home.open).toHaveBeenCalledWith(4);
    await session.handleTranscript('nuovo allenamento');
    expect(home.startWorkout).toHaveBeenCalledTimes(1);
  });

  it('finds a scheda, or asks which one', async () => {
    const { home, session, spoken } = setup({ names: ['Petto e tricipiti', 'Petto leggero', 'Gambe'] });
    await session.handleTranscript('inizia la scheda gambe');
    expect(home.startTemplate).toHaveBeenLastCalledWith(2);
    await session.handleTranscript('inizia scheda petto');
    expect(spoken.at(-1)).toBe('Quale? 1: Petto e tricipiti. 2: Petto leggero.');
    await session.handleTranscript('due');
    expect(home.startTemplate).toHaveBeenLastCalledWith(1);
    await session.handleTranscript('inizia scheda petto');
    await session.handleTranscript('tricipiti');
    expect(home.startTemplate).toHaveBeenLastCalledWith(0);
    await session.handleTranscript('inizia scheda schiena');
    expect(spoken.at(-1)).toBe('Non trovo la scheda schiena.');
  });

  it('ignores chatter, explains the rest, reports errors, stops', async () => {
    const { home, session, spoken, onStopRequested } = setup();
    await session.handleTranscript('ciao come stai');
    expect(spoken).toEqual([]);
    expect(session.snapshot().lastIgnored).toBe('ciao come stai');
    await session.handleTranscript('recupero 2 minuti');
    expect(spoken.at(-1)).toContain('Prima apri un allenamento');
    await session.handleTranscript('quali schede ho');
    expect(spoken.at(-1)).toContain('nessuna scheda');
    home.startWorkout.mockRejectedValueOnce(new Error('disco pieno'));
    await session.handleTranscript('inizia allenamento');
    expect(spoken.at(-1)).toBe('Errore: disco pieno');
    await session.handleTranscript('stop voce');
    expect(onStopRequested).toHaveBeenCalled();
  });
});
