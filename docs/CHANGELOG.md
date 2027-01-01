# Changelog

## 2027-01-01

### Fixed
- Se la rete cade dopo una serie a voce e si continua a mano, le serie vengono unite. Prima compariva un falso conflitto. Per ogni altra differenza l'app chiede ancora.
- Un esercizio appena creato si trova nell'elenco anche se subito dopo manca la rete.
- Voce: capiti "cento e dieci", "62 e 5" e "trazioni 8" (il numero da solo vale come ripetizioni solo per gli esercizi a corpo libero).
- In italiano i messaggi per un'email non valida e per un gruppo muscolare troppo lungo.
- Date impossibili e password con caratteri nulli danno 422 invece di 500.

### Tests
- Nuovi casi pytest e Vitest, un nuovo test E2E, corretto un test E2E instabile.

Report: [docs/reports/2027-01-01-0830.md](reports/2027-01-01-0830.md), [docs/reports/2027-01-01-1012.md](reports/2027-01-01-1012.md)

## 2026-12-31

### Added
- Export degli allenamenti in sola lettura (`GET /api/export/workouts`) con un token dedicato, da creare e revocare nelle Impostazioni. Nuova tabella `export_tokens` (migrazione `c4e8b7a15d20`), nessun dato esistente modificato.

### Fixed
- "Fine allenamento" dalla pagina di dettaglio avvisa se mancano serie, come nell'editor.
- Una serie già fatta con le ripetizioni cancellate viene segnalata (prima restava salvato il valore vecchio, senza dirlo).
- Un tempo oltre 24 ore, una distanza oltre 1000 km o un anno sbagliato vengono spiegati subito e non bloccano più la sincronizzazione.
- "Salva come scheda": il nome è pronto all'apertura e non sovrascrive più quello che scrivi.
- Voce: capiti "a corpo libero" e "senza peso".
- Un testo con caratteri non validi dà 422 invece di 500.

### Tests
- `e2e/tests/session-edges.spec.ts` (5 test) e nuovi casi pytest e Vitest.

Report: [docs/reports/2026-12-31-0405.md](reports/2026-12-31-0405.md)

## 2026-12-30

### Fixed
- Voce: una serie senza il nome dell'esercizio va a quello che stai facendo, e l'app ne dice il nome. Prima chiedeva "Quale?" ogni volta.
- Voce: capite "aggiungi panca 3 serie da 10 a 60", "aggiungi una serie", "stesso peso 8 ripetizioni", "panca 60 chili 3 serie da 10", "62 virgola 5", "centottanta", "duecento", "ho finito l'allenamento".
- Template: il tempo massimo mancante viene segnalato (prima il salvataggio non faceva niente), obiettivi ed errori in italiano, al massimo 99 serie previste.

### Tests
- Nuovi casi in `test_assistant_rules.py`, nei test Vitest della voce e in `validators.test.js`; due nuovi test E2E.

Report: [docs/reports/2026-12-30-0405.md](reports/2026-12-30-0405.md)

## 2026-12-29

### Fixed
- Con una connessione che non risponde l'app si apre subito e usa i dati già sul telefono dopo 3 secondi al massimo (prima 8 secondi per ogni passaggio).
- Gli allenamenti cancellati da un altro dispositivo non contano più per "Ultima volta", peso suggerito e record.
- Un orologio del telefono spostato indietro non blocca più la sincronizzazione di un allenamento concluso.

### Tests
- Due nuovi test E2E e `frontend/src/offline/workouts.test.js`.

Report: [docs/reports/2026-12-29-0405.md](reports/2026-12-29-0405.md)

## 2026-12-28

### Fixed
- Email case-insensitive per registrazione e login (salvata in minuscolo; gli account esistenti funzionano ancora, anche due che differiscono solo per le maiuscole).
- `NaN`/`Infinity` in una serie ora dà 422 invece di 500.
- ID fuori range nell'URL ora dà 422 "Value out of range" invece di 500.
- Nomi degli allenamenti puliti dagli spazi ai lati; un nome vuoto viene rifiutato.
- Pubblicazione: l'app la costruisce GitHub (branch `site-build`) e il server la scarica pronta. Prima `npm ci` veniva terminato sul server e nessuna versione andava online.

### Tests
- `backend/tests/test_input_edge_cases.py` (7 test di regressione).

Report: [docs/reports/2026-12-28-0413.md](reports/2026-12-28-0413.md)

## 2026-12-27

- Deploy automatico dei commit verdi con rollback (`scripts/auto-deploy.sh`), E2E in CI. Vedi `docs/reports/ultimo.md`.
