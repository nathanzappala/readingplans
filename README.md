# Piano di lettura biblica automatico per Craft

Aggiorna automaticamente la cima di ogni pagina dei due documenti pubblicati di Craft (italiano e inglese) per il 2027 con la data di oggi e la lettura del giorno. Ogni domenica mostra un messaggio automatico di adorazione. La data è calcolata nel fuso `Europe/Rome`.

> Stato: Fasi 3-5 completate. Calendario, logica date, integrazione read-only di Craft, pianificatore dry-run e scrittura idempotente con backup/verifica sono implementati e coperti da 28 test. La scrittura live sui documenti reali non è ancora stata eseguita: serve un'approvazione esplicita. La Fase 6 (GitHub Actions) è configurata.

## Requisiti

- Node.js 20 o superiore (in questa macchina è installato Node 26).
- Nessuna dipendenza runtime.
- Per la scrittura: una chiave API Craft con permessi di lettura/scrittura sui due documenti 2027.

## Come funziona

1. `calendar/readings.json` è l'unica fonte di verità per le letture.
2. Per la data di oggi (Europe/Rome) il programma sceglie il testo italiano o inglese. Le domeniche usano il messaggio automatico; le date mancanti usano il messaggio di fallback.
   Nel blocco mostra `Oggi, D mese YYYY` per l’italiano e `Today, Month D, YYYY` per l’inglese.
3. Per ogni pagina dei due documenti 2027 cerca un blocco che inizia con `**Oggi, ...**` o `**Today, ...**`:
   - Nessun blocco: inserisce il blocco in cima alla pagina.
   - Un blocco identico (tranne spazi iniziali/finali): salta.
   - Un blocco diverso: aggiorna quel blocco.
   - Più blocchi: errore di ambiguità, nessuna scrittura per quella pagina.
4. Prima di scrivere crea un backup completo degli alberi delle pagine in `backups/<data>/`.
5. Dopo la scrittura rilegge i documenti e ripianifica; se restano differenze, esce con codice di errore.

## Struttura

- `calendar/readings.json` — calendario bilingue, fonte di verità.
- `src/dates.js` — data di oggi in Europe/Rome, validazione date, domenica.
- `src/calendar.js` — lettura e validazione del calendario.
- `src/plan.js` — costruisce il testo del blocco per una data e una lingua.
- `src/cli.js` — anteprima locale del piano (non tocca Craft).
- `src/config.js` — caricamento e validazione di `config.json`.
- `src/craft/client.js` — client HTTP Craft con retry/backoff, autenticazione e ridactione dei token negli errori.
- `src/craft/documents.js` — scoperta e identificazione dei documenti.
- `src/craft/pages.js` — albero delle pagine e titoli.
- `src/craft/plan.js` — pianificazione per pagina (insert/update/skip/errore).
- `src/craft/apply.js` — esecuzione delle operazioni (dry-run/apply, concorrenza).
- `src/craft/write-run.js` — CLI di scrittura con backup, apply e verifica.
- `src/craft/plan-run.js` — CLI dry-run Craft.
- `src/date-cli.js` — stampa la data di oggi in Europe/Rome.
- `config.json` — impostazioni non segrete: ID documenti, URL API, etichette, messaggi.
- `.env` — solo sviluppo locale, non va committato; `.env.example` è il template.
- `backups/` — backup pre-scrittura, non va committato.

## Calendario

Formato: array di oggetti con `date` (ISO 8601 `YYYY-MM-DD`), `it` e `en`. Entrambi i testi devono essere non vuoti. Le date mancanti sono consentite: il sistema mostrerà un messaggio di fallback. Date duplicate o non valide sono errori bloccanti.

Esempio:

```json
[
  { "date": "2027-01-01", "it": "Salmi 1–2", "en": "Psalms 1–2" },
  { "date": "2027-01-02", "it": "Salmo 3", "en": "Psalm 3" }
]
```

Il calendario include tutte le 31 giornate di gennaio 2027, comprese le domeniche, che già contengono il messaggio di adorazione:

- IT: `Tempo di adorare!`
- EN: `Time to Worship!`

Il sistema continua a sovrascrivere qualsiasi entrata domenicale con il messaggio automatico, quindi è possibile aggiungere o modificare una domenica senza cambiare il risultato.

Le date non definite mostrano:

- IT: `Nessuna lettura prevista per oggi.`
- EN: `No reading scheduled for today.`

## Comandi

```bash
npm test
npm run date
npm run plan -- --date 2027-01-01
npm run craft:read
npm run craft:plan -- --date 2027-01-01
npm run craft:write -- --date 2027-01-01
npm run craft:write -- --date 2027-01-01 --apply --yes
```

- `npm run plan` è un'anteprima locale del testo: non modifica Craft.
- `npm run craft:read` elenca documenti e pagine in sola lettura.
- `npm run craft:plan` è una pianificazione Craft in dry-run: legge le pagine e mostra insert/update/skip, non scrive.
- `npm run craft:write` è di norma un dry-run. Per scrivere serve `--apply --yes`.
- `--date YYYY-MM-DD` imposta la data (default: oggi in Europe/Rome).
- `--concurrency N` imposta il numero di scritture parallele (default 1, massimo 4).
- `node src/craft/write-run.js --help` mostra l'aiuto completo.

Il dry-run non crea, aggiorna o cancella blocchi. Il comando di scrittura crea prima un backup, poi esegue le operazioni e infine rilegge e verifica. Se una pagina ha più blocchi con il marcatore, la scrittura si interrompe con errore di ambiguità. Non vengono eseguite operazioni di cancellazione.

## Comportamento di scrittura

- Le operazioni sono idempotenti: una seconda esecuzione sulla stessa data salta tutte le pagine già corrette.
- Il backup è scritto in `backups/<data>/<document-id>.json` e un `manifest.json`; contiene l'albero delle pagine prima della scrittura.
- Dopo le scritture il programma rilegge i documenti e ripianifica. Se restano insert/update o ambiguità, esce con codice 1.
- Codici di uscita: `0` successo o nulla da fare, `1` errore di scrittura/verifica, `2` errore di configurazione/argomenti/ambiguità.
- Le pagine dell'archivio 2026 sono incluse per decisione: ricevono lo stesso messaggio in cima. Un'eccezione per l'archivio è possibile solo in futuro.

## GitHub Actions

Il workflow `.github/workflows/daily-update.yml`:

- viene avviato alle 22:05 e alle 23:05 UTC; la guardia `Europe/Rome` applica la modifica una sola volta al giorno, circa alle 00:05 locali, adattandosi automaticamente all’ora legale. L’avvio alcuni minuti dopo l’ora tonda riduce il rischio di ritardi o eventi cron persi su GitHub Actions;
- può ricevere un input `date` in `YYYY-MM-DD`; se vuoto usa oggi in Europe/Rome;
- gli avvii automatici aggiornano anche le date precedenti al 2027 con il messaggio di lettura mancante;
- esegue i test, risolve la data, fa un dry-run, poi applica e verifica;
- carica il backup come artifact GitHub con conservazione di 30 giorni (se esiste);
- usa `permissions: contents: read`, una concorrenza unica e non committa nulla.

Per attivarlo:

1. In GitHub: *Settings > Secrets and variables > Actions > New repository secret*.
2. Crea il segreto `CRAFT_API_KEY` con la chiave Craft.
3. Il workflow usa l'URL API già presente in `config.json`; non serve un segreto separato per l'URL.
4. Avvia manualmente un run con la data desiderata (ad esempio `2026-12-20` per un test live oppure `2027-01-01` per il primo giorno del piano) e controlla i log: il dry-run deve mostrare le operazioni attese, poi il apply deve terminare con `Verification complete`.
5. Una volta configurato il secret e presente il workflow nel repository GitHub, la schedulazione aggiornerà automaticamente i documenti alle 00:00 Europe/Rome ogni giorno.

Se il dry-run trova ambiguità o i test falliscono, il job si ferma prima di scrivere.

## Sicurezza

- La chiave API sta solo in `.env` locale (gitignored, permessi `600`) o nel secret GitHub. Non va mai committata o stampata nei log.
- `.env.example` contiene solo lo schema con chiave vuota.
- Il client Craft ridige i token `Bearer` negli errori.
- I backup contengono il contenuto dei documenti, non segreti; localmente sono in `backups/` (gitignored), in CI vengono caricati come artifact per 30 giorni.
- Le operazioni sono limitate ai due documenti 2027 configurati e non includono cancellazioni.

## Limiti e prossimi passi

- La visibilità immediata sulla pagina pubblicata senza republish non è ancora verificata contro Craft live.
- Gli endpoint di insert/update sono implementati secondo la documentazione Craft; la validazione live resta da fare.
- Il calendario copre gennaio 2027 (31 giorni); il resto dell'anno va completato.
- La prima esecuzione del workflow in CI va verificata con un run manuale dopo l'approvazione della scrittura live.
