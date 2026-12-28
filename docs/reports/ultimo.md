# Ultimo riepilogo

**Data:** 28 dicembre 2026
**Branch:** `feat/comodita-manuale`
**Compito:** usare l'app a mano piu in fretta

## Modifiche

- **Tasti - e + sul peso:** 2,5 kg alla volta, 1 kg sotto i 10 kg. Su una serie ancora da fare preparano il peso, senza registrarla, e le serie dopo lo seguono. Su una serie gia fatta la correggono.
- **Aggiungi serie:** propone il peso della serie prima, non quello dell'ultimo allenamento.
- **Recupero per esercizio:** menu con l'orologio in ogni esercizio. "Generale" usa il recupero scelto in alto. Vale anche a voce.
- **Peso insolito:** avvisa se il peso e almeno il doppio dell'ultima volta o meno di un quinto (600 o 6 al posto di 60). Salva comunque.

## Dove sta il codice

- `stepWeight` e `isUnusualWeight` in `frontend/src/lib/tracking.js`.
- `getOwnRests` e `setOwnRest` in `frontend/src/lib/restTimer.js`.
- `handleAdjustWeight` in `frontend/src/pages/WorkoutEditorPage.jsx`.

## Limiti

- Il recupero per esercizio resta su quel telefono, come quello generale.

## Verifiche

- Frontend e build: passati. Test E2E: 46 su 46 in locale. Backend e database non cambiano.

## Prossimi passi

1. Grafici dei progressi e riepilogo della settimana.
2. Esercizi personali anche senza rete, esportazione dei dati.
3. Documentazione per studiare il progetto.
