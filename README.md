# MW Project

Applicazione web per la pianificazione di progetti in stile Microsoft Project, pensata per i cronoprogrammi di cantiere.

## Funzioni

- **Attività e WBS**: struttura ad albero con rientro/riduzione rientro, codici WBS automatici, attività di riepilogo comprimibili.
- **Durate** in giorni lavorativi (`5g`, `2s` = 10 g, `0` = attività cardine).
- **Collegamenti** FI, II, FF, IF con ritardo/anticipo, scritti come in Project nella colonna Predecessori (`3;5II+2g;7FF-1g`) o dalla finestra *Informazioni attività*.
- **Vincoli**: Il più presto possibile, Iniziare non prima del, Finire non prima del, Deve iniziare il. Scrivere una data nella colonna Inizio imposta "Iniziare non prima del", come in Project.
- **Calendario** lun-ven con festività nazionali italiane (Pasquetta inclusa), giorni non lavorativi personalizzabili (es. ferie di agosto).
- **Percorso critico** (CPM): passata in avanti e all'indietro, margine totale e libero, evidenziazione delle attività critiche nel Gantt.
- **Diagramma di Gantt** con scala Giorni / Settimane / Mesi, barre di riepilogo, cardini, avanzamento e frecce dei collegamenti.
- **Risorse** di lavoro, materiali e di costo: foglio risorse, assegnazioni dalla colonna "Nomi risorse" (`Squadra edile[50%];Calcestruzzo C25/30[40]`), lavoro, costi e segnalazione delle sovrallocazioni.
- **Uso risorse**: lavoro (o quantità) per risorsa e per attività, giorno per giorno, a settimane o a mesi, con i periodi di sovrallocazione in rosso.
- **Livellamento risorse**: *Livella risorse* ritarda le attività che sovrallocano le risorse di lavoro (in ordine di inizio, prima quelle con meno margine), rispettando collegamenti e vincoli; il ritardo si vede come linea sottile nel Gantt, si modifica in *Informazioni attività → Avanzate* e si toglie con *Cancella livellamento*. Passa anche da e verso Project (Ritardo livellamento).
- **Baseline**: *Imposta baseline* salva le date attuali come piano di riferimento; il Gantt mostra le barre grigie della baseline sotto quelle attuali, la tabella le colonne *Fine baseline* e *Var. fine* e la barra di stato lo scostamento della fine progetto. Passa da e verso Project.
- **Costi**: vista con budget per attività o ramo della WBS (sui riepiloghi senza budget si vede la somma dei figli), costo previsto e scostamento; con la baseline anche il **costo realizzato** alla data di stato: valore pianificato (PV), valore acquisito (EV), costo effettivo (AC = costo × % completamento), variazioni SV e CV, indici SPI e CPI, stima a finire, e curva a S dei costi cumulati. Modelli *Creazione budget* (voci del quadro economico con importi a corpo) e *Costo realizzato* (cantiere in corso) nella schermata Nuovo. Il budget e la data di stato si salvano nel file .mwp.json, non nell'XML per Project.
- Annulla/Ripeti, salvataggio automatico nel browser, apri/salva su file `.mwp.json`.
- **Import/export XML di Microsoft Project** (formato MSPDI, *File → Salva con nome → Formato XML* in Project): attività, WBS, durate, collegamenti con ritardo, vincoli, calendario con festività, risorse e assegnazioni. Le funzioni che MW Project non gestisce (attività manuali, altri vincoli, ritardi in % o trascorsi) vengono segnalate all'importazione. Provato con Project Professional: il file torna indietro identico.
- **Nuovo…** apre una schermata con progetto vuoto, apertura da file o da XML di Project e modelli pronti con anteprima: nuova costruzione, adeguamento sismico di una scuola, cronoprogramma PFTE senza date, progettazione PFTE, riqualificazione energetica, manutenzione stradale, gara d'appalto, cantiere con risorse. Si sceglie la data di inizio lavori (predefinito il prossimo lunedì). I modelli sono in `src/engine/templates.ts`, una riga per attività.
- **Cronoprogrammi senza date** (PFTE): *Formato → Giorni da inizio lavori* mostra g1, g2… al posto delle date, con scala in settimane (Settimana 1, S1…); nella colonna *Giorno inizio* si può scrivere `g12`.
- **Formato**: frecce dei collegamenti nascondibili (i predecessori restano), larghezza della colonna *Nome attività* trascinabile e salvata nel file, nomi a capo su due righe; il costo sparisce dalla barra di stato se non ci sono risorse né costi.
- **Stampa da tavola** in A4, A3, A2, A1 o A0, orizzontale o verticale (il PDF ha davvero quel formato), adattata a un solo foglio o alla larghezza, con cartiglio (codice elaborato, titolo, revisione, data, firma, salvati nel progetto), legenda e numero di pagina "Pag. n di N" con codice e titolo su ogni foglio, ciascuno facoltativo; nella versione desktop anche **Salva PDF**, che propone come nome il codice elaborato e come cartella quella del progetto aperto. Con *Giorni da inizio lavori* il Gantt mostra solo i giorni lavorativi (g1, g2…), così entra meglio nel foglio.
- **Nomi dei file**: Salva, Salva PDF ed Esporta per Project propongono il nome del file aperto (es. `LEX0003-PRV-CRONOPROG-XX-PR-H-C00001`) o il titolo del progetto senza caratteri speciali.
- Prima di sostituire un progetto con attività (Apri, Importa) chiede conferma; dopo l'import elenca i campi di Project non importati (campi personalizzati, date effettive, scadenze, baseline 1-10, costi fissi, attività disattivate, eccezioni dei calendari risorse).

### Scorciatoie

| Tasto | Azione |
|---|---|
| Ins | Inserisci attività |
| Canc | Elimina attività selezionate |
| Alt+Maiusc+→ / ← | Aumenta / riduci rientro |
| Ctrl+F2 | Collega le attività selezionate (FI) |
| Ctrl+S | Salva su file |
| Ctrl+P | Stampa / PDF del Gantt |
| Ctrl+Z / Ctrl+Y | Annulla / Ripeti |
| Doppio clic o F2 su una cella | Modifica |
| Doppio clic sul numero di riga | Informazioni attività |

## Sviluppo

```bash
npm install
npm run dev      # avvia l'app su http://localhost:5173
npm test         # test del motore di calcolo
npm run build    # verifica dei tipi e build di produzione
```

## Versione desktop (Windows)

L'app gira anche come programma desktop con Electron: "Salva" apre la normale finestra *Salva con nome* e il salvataggio automatico resta sul PC.

```bash
npm run desktop     # avvia la versione desktop
npm run dist:win    # crea l'installer in release/MW-Project-Setup-<versione>.exe
```

L'installer viene compilato anche da GitHub Actions (workflow *Installer Windows*) e si scarica dagli artefatti dell'esecuzione. Si installa per l'utente corrente, senza diritti di amministratore, con icona sul desktop e nel menu Start. Non essendo firmato, al primo avvio Windows SmartScreen chiede conferma (*Ulteriori informazioni* → *Esegui comunque*).

## Struttura

- `src/engine/` – motore di calcolo indipendente dall'interfaccia (calendario, WBS, CPM, risorse, operazioni di modifica). È TypeScript puro e testato, riutilizzabile anche in una futura versione desktop.
- `src/ui/` – interfaccia React (tabella attività, Gantt in SVG, foglio risorse, finestre di dialogo).
- `electron/` – avvio della versione desktop e salvataggio su file (`preload.cjs` espone `saveProject`, `saveTextFile` ed `exportPdf`).
- `build/` – icona dell'applicazione.
- `tests/` – test Vitest del motore.

## Limiti attuali

- Granularità a giorni interi (niente ore o calendari per singola risorsa).
- Collegamenti da/verso attività di riepilogo: supportati FI e II verso un riepilogo, FI e FF da un riepilogo.
- Il livellamento sposta intere attività: non le interrompe e non riduce le unità assegnate.
- I file `.mpp` non si aprono direttamente: da Project salvarli prima in formato XML.
- Importando in Project un XML con risorse di costo, Project riconosce la risorsa ma azzera l'importo dell'assegnazione: va reinserito in Project. In senso inverso (da Project a MW Project) gli importi arrivano.
