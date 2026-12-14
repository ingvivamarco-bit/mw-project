// Ponte minimo e sicuro tra la pagina e il processo principale.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mwDesktop', {
  /** Mostra "Salva con nome" e scrive il file. Restituisce il percorso o null se annullato. */
  saveProject: (suggestedName, content) => ipcRenderer.invoke('mw:save-project', suggestedName, content),
  /** Salva un file di testo con estensione data (es. XML di Microsoft Project). */
  saveTextFile: (suggestedName, content, filterName, extension) =>
    ipcRenderer.invoke('mw:save-text-file', suggestedName, content, filterName, extension),
  /** Esporta la vista corrente in PDF con la finestra "Salva con nome". */
  exportPdf: (suggestedName) => ipcRenderer.invoke('mw:export-pdf', suggestedName),
});
