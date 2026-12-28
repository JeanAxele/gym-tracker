# Ultimo riepilogo

**Data:** 28 dicembre 2026
**Branch:** `feat/voce-completa`
**Compito:** usare l'app completamente a voce

## Cosa puoi fare ora

Un solo tocco su "Modalita vocale" nella Home, poi tutto a voce, in italiano o in inglese:

- **Iniziare:** "inizia allenamento gambe", "inizia scheda petto", "continua".
- **Seguire una scheda:** "fine serie" registra la serie prevista e dice la prossima.
- **Correggere:** "erano 8 a 60", "la seconda serie erano 12", "togli l'ultima serie", "togli la panca", "sposta squat per primo". "Annulla" torna indietro.
- **Timer:** "recupero 2 minuti", "altri 30 secondi", "avvia 3 round da 3 minuti al sacco", "pausa", "prossimo round". La fine del recupero viene detta a voce.
- **Domande:** "quanto ho fatto l'ultima volta", "cosa manca", "quante serie ho fatto".
- **Esercizi nuovi:** se non esiste, propone di crearlo.

Togliere un esercizio con serie registrate chiede conferma. Prima di chiudere, dice quante serie previste restano.

## Dove sta il codice

- `frontend/src/lib/voiceActions.js`: dalla frase all'azione. Per aggiungere una frase si parte da qui e dal suo test.
- `frontend/src/lib/voiceEditor.js`: cosa fare e cosa rispondere dentro un allenamento.
- `frontend/src/lib/voiceHome.js`: la voce nella Home.
- `frontend/src/lib/voiceSession.js`: ordine dei comandi, conferme, annulla.
- Backend: per un esercizio sconosciuto `/assistant/interpret` risponde anche `exercise_not_found` con il nome. Nessuna migrazione.

## Verifiche

- Backend, frontend e build: passati. Test E2E: 43 su 43 in locale, prove vocali ripetute 4 volte.
- Microfono e altoparlante sono simulati: il riconoscimento vero, col rumore della palestra, va provato sul telefono.

## Limiti

- Servono internet e schermo acceso.
- Il primo tocco resta necessario.

## Prossimi passi

1. Grafici dei progressi e riepilogo della settimana.
2. Recupero diverso per esercizio, tasti +/- per il peso.
3. Documentazione per studiare il progetto.
