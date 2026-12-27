# Ultimo riepilogo

**Data:** 27 dicembre 2026
**Branch:** `feat/autopilot`
**Compito:** sviluppo, test e deploy senza passaggi manuali

## Modifiche

- `scripts/auto-deploy.sh`: gira sul server ogni 5 minuti. Pubblica un nuovo commit di `main` solo se i controlli `backend`, `frontend` ed `e2e` sono verdi. Prima copia il database. Se qualcosa fallisce, torna alla versione precedente.
- `scripts/deploy.sh`: accetta un commit preciso e scrive `/version.json` con la versione online.
- `e2e/`: test in un browser con lo schermo del Galaxy S21, ora anche per la modalita vocale.
- `.github/workflows/ci.yml`: i test E2E girano a ogni push su un server e un database usa e getta.
- `.github/workflows/e2e.yml`: il test sul sito vero parte solo a mano.

## Verifiche

- 20 test E2E su 20 passati su una copia locale. Microfono e voce sono simulati.
- Auto-deploy provato su un server finto: controlli in corso, rossi o mancanti, pausa, build rotta, sito giu dopo una migrazione. Dati intatti in tutti i casi.
- Non ancora provati: il nuovo job `e2e` su GitHub e lo script sul server vero.

## Comandi sul server

- Pausa: `touch ~/gym-data/auto-deploy/paused` (per riprendere, cancellare il file)
- Registro: `~/gym-data/auto-deploy/log`
