# Ultimo riepilogo

**Data:** 28 dicembre 2026, turno di notte
**Branch:** `feat/night-tests` (parte da `feat/autopilot`, ora in `main`, `main` invariato)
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
| In una scheda bastava toccare un campo e uscirne per registrare una serie mai fatta | Conta solo se la confermi o la modifichi |
| La voce non capiva "10 ripetizioni di panca a 60 chili", "plank un minuto e mezzo", "5 chilometri" | Le capisce |

"4 per 8" senza altre parole resta ambiguo di proposito: l'app non registra una serie a caso.

## Funzione nuova: timer di recupero

Parte da solo quando finisci una serie, a mano o con "fine serie". Durata predefinita 1:30, modificabile o disattivabile nell'editor. Alla fine vibra, suona e lo mostra. Funziona offline e dopo la riapertura. Limite: a schermo spento il telefono può ritardare o saltare l'avviso.

## Funzione nuova: storico utile

"Ultima volta" sotto ogni esercizio, serie e volume in Home e nel dettaglio, etichetta "New record" quando superi tutti gli allenamenti precedenti. Tutto calcolato sul telefono, quindi anche offline. Offline ora viene proposto anche l'ultimo peso. Le serie di riscaldamento non contano.

## Funzione nuova: serie confermate con un tocco

Il numero della serie è un pulsante: un tocco la registra così com'è e avvia il recupero. La spunta verde distingue le serie fatte da quelle solo previste.

## Verifiche

- Backend, frontend e build: passati.
- Test E2E: 35 su 35 su una copia locale (prima erano 20). Microfono e voce sono simulati.
- Non provati: il sito vero, il Galaxy S21 vero, la voce vera.

## Da controllare

I dati già salvati non si correggono da soli: controllare le corse con km decimali e le durate inserite solo in secondi.

## Idee emerse dai test

1. Cambiare l'ordine degli esercizi durante l'allenamento.
2. Testi dell'app in italiano, come la voce.
