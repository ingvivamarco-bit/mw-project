// Ponte minimo e sicuro tra la pagina e il processo principale.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mwDesktop', {
  /** Mostra "Salva con nome" e scrive il file. Restituisce il percorso o null se annullato. */
  saveProject: (suggestedName, content) => ipcRenderer.invoke('mw:save-project', suggestedName, content),
  /** Esporta la vista corrente in PDF con la finestra "Salva con nome". */
  exportPdf: (suggestedName) => ipcRenderer.invoke('mw:export-pdf', suggestedName),
});
