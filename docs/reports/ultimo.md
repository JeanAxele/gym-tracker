# Ultimo riepilogo

**Data:** 28 dicembre 2026, turno di notte
**Branch:** `feat/night-tests` (parte da `feat/autopilot`, `main` invariato)
**Compito:** testare l'app come in palestra, correggere i bug, registrare i video dei test

## Bug corretti

| Problema | Ora |
|---|---|
| Digitando `1.05` km veniva salvato 15 km; `605` secondi diventavano 1 min 5 s | Resta quello che scrivi |
| Un peso cancellato tornava dopo la riapertura | Resta vuoto |
| Un peso o un nome impossibile bloccava la sincronizzazione di tutto l'allenamento | Avviso sotto la serie, il resto si salva |
| Rinominare e poi tornare al nome precedente non veniva salvato | Salvato, anche mentre scrivi |
| L'ultimo peso usato appariva solo riaprendo l'allenamento | Appare appena aggiungi l'esercizio |
| Con una rete debole l'avviso "Offline setup" restava fisso | Riprova da solo ogni 15 secondi |
| Con un nome lungo il pulsante "New" usciva dallo schermo | Resta visibile |
| La voce non capiva "10 ripetizioni di panca a 60 chili", "plank un minuto e mezzo", "5 chilometri" | Le capisce |

"4 per 8" senza altre parole resta ambiguo di proposito: l'app non registra una serie a caso.

## Verifiche

- Backend, frontend e build: passati.
- Test E2E: 29 su 29 su una copia locale (prima erano 20). Microfono e voce sono simulati.
- Non provati: il sito vero, il Galaxy S21 vero, la voce vera.

## Da controllare

I dati già salvati non si correggono da soli: controllare le corse con km decimali e le durate inserite solo in secondi.

## Idee emerse dai test

1. Timer di recupero, anche a voce.
2. Volume, record e ripetizioni dell'ultima volta.
3. Confermare con un tocco una serie già pronta da un modello.
4. Testi dell'app in italiano, come la voce.
