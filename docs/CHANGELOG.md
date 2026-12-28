# Changelog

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
