# Ultimo riepilogo

**Data:** 25 dicembre 2026
**Branch:** `fix/deps-audit` (`main` invariato)
**Compito:** aprire la pull request per l'aggiornamento delle dipendenze di produzione
**Pull request:** https://github.com/JeanAxele/gym-tracker/pull/4 (aperta verso `main`, non unita)

## Modifiche

| Commit | Contenuto |
|---|---|
| `0783a15` | axios 1.23.0, follow-redirects 1.16.3, form-data 4.0.7, react-router 6.30.6 |
| `c23f08e` | react-router-dom 7.18.8, senza modifiche al codice dell'app |
| `8aacad1` | `python-jose` sostituita con PyJWT 2.15.1, più i test in `backend/tests/test_tokens.py` |

`python-jose` è stata sostituita e non aggiornata perché anche l'ultima versione ha avvisi senza correzione. I token restano HS256 con gli stessi campi.

## Verifiche

- Test backend e frontend, build e sync offline: passati.
- Navigazione con react-router 7: provata sulla build in Firefox headless, anche a server spenti.
- Token emessi prima del cambio: ancora validi. Funziona anche il rollback.
- Token scaduti, manomessi o firmati in altro modo: rifiutati con 401.
- CI su GitHub: verde su tutti e tre i commit.

## Da fare

- Completare l'aggiornamento delle altre dipendenze, backend e frontend.
- Prima del deploy, controllare che `JWT_SECRET` sia di almeno 32 byte. Se cambia, tutti dovranno rifare il login.
