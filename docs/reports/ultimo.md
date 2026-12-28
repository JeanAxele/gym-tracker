# Ultimo riepilogo

**Data:** 28 dicembre 2026
**Branch:** `fix/pubblicazione-senza-npm`
**Compito:** sbloccare la pubblicazione del sito

## Problema

Il server provava a pubblicare ogni nuova versione, ma `npm ci` veniva terminato (`Killed`), quasi certamente per poca memoria. Tornava indietro ogni volta, e anche il ritorno falliva perche ricostruiva l'app.

## Soluzione

- **GitHub costruisce l'app.** Il nuovo job `publish` salva sul branch `site-build` gli stessi file provati dai test E2E, un commit per versione.
- **Il server la scarica.** `deploy.sh` prende la versione giusta prima di toccare qualsiasi cosa: se manca, si ferma senza cambiare niente.
- **Ritorno indietro senza npm.** La versione precedente resta in `frontend/dist-old`.
- **Una pubblicazione alla volta,** anche se la lanci a mano mentre parte quella automatica.

## Verifiche

Provato su un server finto, con npm bloccato: pubblicazione riuscita, sito giu dopo la pubblicazione, build mancante, build arrivata dopo, due avvii insieme. Il job `publish` su GitHub e il server vero si provano solo dopo l'unione a `main`.

## Da sapere

Il branch `site-build` lo gestisce GitHub: non va modificato ne unito a `main`.
