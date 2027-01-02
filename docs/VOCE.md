# Modalità vocale

Guida alla modalità vocale a mani libere. Dettagli tecnici: [AI_HANDOFF.md](AI_HANDOFF.md) §2.17 e §2.19. Uso senza rete: [OFFLINE.md](OFFLINE.md).

**Stato:** provata nei test con un microfono simulato. La prova con il microfono vero, in palestra e sul Galaxy S21, è ancora da fare (vedi [Prova sul telefono](#prova-sul-telefono)).

## Cosa serve

- Chrome su Android, sito aperto in HTTPS e permesso per il microfono.
- Connessione. Senza rete la voce si spegne e si continua a mano.
- Schermo acceso e app in primo piano. L'app chiede al telefono di tenere acceso lo schermo; se non ci riesce, lo scrive nel pannello.
- Lingua della voce giusta in Impostazioni (italiano o inglese). È separata dalla lingua dell'app.

## Come funziona

1. Tocca **Modalità vocale** nella Home o in un allenamento aperto. È l'unico tocco necessario.
2. Parla. Il pannello mostra cosa ha sentito e cosa ha risposto; **Cosa posso dire?** elenca alcuni esempi.
3. Mentre l'app parla il microfono è in pausa: aspetta che finisca.
4. Le frasi che non sembrano comandi compaiono come "Ignorato" e non registrano niente.
5. Dopo 10 minuti senza sentire niente la voce si spegne da sola.

Partendo dalla Home, l'ascolto continua anche dentro l'allenamento.

## Cosa puoi dire

### Dalla Home

| Per | Esempi |
| --- | --- |
| Iniziare | "inizia allenamento", "inizia allenamento gambe" |
| Aprirne uno nuovo anche se ce n'è già uno aperto | "nuovo allenamento" |
| Usare una scheda | "inizia scheda petto", "quali schede ho" |
| Riprendere quello aperto | "continua" |

### Registrare le serie

| Per | Esempi |
| --- | --- |
| Una serie | "panca piana 10 a 60", "10 ripetizioni di panca a 60 chili", "plank 60 secondi" |
| Più serie in programma | "panca piana 3 serie da 10 a 60 kg", poi "fine serie" dopo ognuna |
| Seguire una scheda | "fine serie" registra la prossima serie prevista |
| Ripetere l'ultima | "altra serie", "stesso peso 8 ripetizioni", "5 chili in più" |
| Aggiungere un esercizio | "aggiungi stacco da terra", "aggiungi panca 3 serie da 10 a 60" |
| Senza peso | "trazioni 8", "trazioni 10 a corpo libero" |

- **Serie in programma:** "3 serie da 10" non registra subito niente. Ogni "fine serie" ne registra una. Al massimo 7 serie per frase.
- **Senza nome dell'esercizio** ("10 a 60"): la serie va all'esercizio che stai facendo e, se ce n'è più di uno, l'app ne dice il nome.
- **Numero da solo:** "trazioni 8" vale 8 ripetizioni solo per gli esercizi a corpo libero più comuni. "Panca 8" non viene capito, perché potrebbe essere il peso.
- **Esercizio sconosciuto:** l'app chiede se crearlo. Rispondi "ripetizioni", "tempo", "distanza" oppure "no".
- **Più esercizi possibili:** l'app ne legge al massimo tre. Rispondi "uno", "due" o "tre".

### Correggere

| Per | Esempi |
| --- | --- |
| Cambiare una serie | "erano 8 a 60", "la prima serie erano 12" |
| Togliere una serie | "togli l'ultima serie" |
| Togliere un esercizio | "togli la panca piana" (se ha serie registrate chiede conferma) |
| Cambiare l'ordine | "sposta panca piana per primo" |
| Tornare indietro | "annulla" (solo l'ultima azione) |

### Timer

| Per | Esempi |
| --- | --- |
| Recupero | "recupero 2 minuti", "altri 30 secondi", "ferma il recupero" |
| Round | "avvia 3 round da 3 minuti al sacco", "pausa", "riprendi", "prossimo round", "ferma i round" |
| Tempo rimasto | "quanto manca" |

### Domande e chiusura

| Per | Esempi |
| --- | --- |
| Sapere a che punto sei | "cosa manca", "quante serie ho fatto" |
| Rivedere l'ultimo allenamento | "quanto ho fatto l'ultima volta di panca" |
| Farsi elencare i comandi | "aiuto" |
| Chiudere l'allenamento | "fine allenamento", poi 5 secondi per dire "annulla" ("sì" chiude subito) |
| Spegnere la voce | "stop voce" |

La chiusura non si può annullare dopo i 5 secondi.

## Se qualcosa non va

| Cosa succede | Perché e cosa fare |
| --- | --- |
| Il pulsante è disattivato | Manca la rete, il browser non ha il riconoscimento vocale (usa Chrome) o l'allenamento non è ancora sincronizzato. Sotto il pulsante c'è il motivo. |
| "Microfono bloccato" | Permetti il microfono nelle impostazioni del sito in Chrome. |
| "Connessione persa" | La voce si spegne. Continua a mano e riaccendila quando torna la rete. Se una serie dettata era già arrivata al server, l'app la unisce a quelle scritte a mano. |
| Ha registrato la serie sbagliata | Di' "annulla", oppure correggila a voce o a mano. |
| Smette di ascoltare | Succede con lo schermo spento o cambiando app. Torna sull'app. |

## Limiti noti

- Rumore, musica, accento e cuffie Bluetooth possono ridurre la precisione. Non sono coperti dai test.
- Android può emettere un suono ogni volta che il microfono riparte.
- Ripetizioni in riserva, sforzo percepito e tipo di serie (per esempio riscaldamento) non sono tra le frasi capite dalle regole integrate.
- Se una serie dettata viene riscritta a mano dopo aver perso la rete, restano tutte e due.

## Cosa è coperto dai test

| Parte | Test |
| --- | --- |
| Frasi capite dal server | `backend/tests/test_assistant_rules.py`, `test_assistant.py` |
| Comandi, correzioni, timer e domande | `frontend/src/lib/voice*.test.js` |
| Microfono che riparte, permesso negato, schermo acceso | `frontend/src/lib/voiceBrowser.test.js` |
| Allenamenti interi a voce, con microfono simulato | `e2e/tests/voice-mode.spec.ts`, `voice-complete.spec.ts` |
| Rete persa dopo una serie a voce | `e2e/tests/voice-drop.spec.ts` |

Il microfono simulato consegna all'app un testo già pronto: questi test non dicono quanto bene il telefono riconosce la voce.

## Prova sul telefono

Da fare in palestra, con Chrome sul Galaxy S21. La lista tecnica completa è in [AI_HANDOFF.md](AI_HANDOFF.md) §2.19.

1. Accendi la modalità vocale dalla Home e di' "inizia allenamento".
2. Di' "panca piana 3 serie da 10 a 60 kg", poi "fine serie" tre volte. Controlla che le serie siano tre.
3. Di' "erano 8 a 60", poi "annulla".
4. Di' "recupero 1 minuto" e controlla che lo schermo resti acceso fino alla fine.
5. Parla con qualcuno per un minuto: non deve registrare niente.
6. Attiva la modalità aereo: deve avvisare e lasciarti continuare a mano.
7. Togli la modalità aereo, riaccendi la voce e di' "fine allenamento".
