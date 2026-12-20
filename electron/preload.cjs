// Ponte minimo e sicuro tra la pagina e il processo principale.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('mwDesktop', {
  /** Mostra "Salva con nome" e scrive il file. Restituisce il percorso o null se annullato. */
  saveProject: (suggestedName, content, folder) => ipcRenderer.invoke('mw:save-project', suggestedName, content, folder),
  /** Salva un file di testo con estensione data (es. XML di Microsoft Project). */
  saveTextFile: (suggestedName, content, filterName, extension, folder) =>
    ipcRenderer.invoke('mw:save-text-file', suggestedName, content, filterName, extension, folder),
  /** Esporta la vista corrente in PDF con la finestra "Salva con nome". */
  exportPdf: (suggestedName, page, folder) => ipcRenderer.invoke('mw:export-pdf', suggestedName, page, folder),
  /** Percorso completo di un file scelto con Apri (serve a proporre la stessa cartella nei salvataggi). */
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
});
