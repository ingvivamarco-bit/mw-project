// Avvio della versione desktop: carica la build web in una finestra nativa.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 900,
    minHeight: 500,
    title: 'MW Project',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
  });
  win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));

  // I link esterni si aprono nel browser predefinito, non nell'app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) e.preventDefault();
  });

}

/** Ultima cartella usata in Salva/Esporta, proposta quando la pagina non ne indica una. */
let lastFolder = null;

/** Percorso proposto: cartella indicata (se esiste), altrimenti l'ultima usata o Documenti. */
async function defaultPathFor(suggestedName, folder) {
  for (const dir of [folder, lastFolder]) {
    if (!dir) continue;
    try {
      if ((await fs.stat(String(dir))).isDirectory()) return path.join(String(dir), String(suggestedName));
    } catch {
      // cartella non raggiungibile (es. disco di rete scollegato): si prova la successiva
    }
  }
  return path.join(app.getPath('documents'), String(suggestedName));
}

function remember(filePath) {
  lastFolder = path.dirname(filePath);
  return filePath;
}

// Salvataggio su file con la finestra di sistema "Salva con nome".
ipcMain.handle('mw:save-project', async (event, suggestedName, content, folder) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Salva progetto',
    defaultPath: await defaultPathFor(suggestedName, folder),
    filters: [{ name: 'Progetto MW Project', extensions: ['json'] }],
  });
  if (canceled || !filePath) return null;
  await fs.writeFile(filePath, String(content), 'utf8');
  return remember(filePath);
});

// Salvataggio di altri file di testo (es. XML di Microsoft Project).
ipcMain.handle('mw:save-text-file', async (event, suggestedName, content, filterName, extension, folder) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Esporta',
    defaultPath: await defaultPathFor(suggestedName, folder),
    filters: [{ name: String(filterName), extensions: [String(extension)] }],
  });
  if (canceled || !filePath) return null;
  await fs.writeFile(filePath, String(content), 'utf8');
  return remember(filePath);
});

// Esportazione PDF della pagina con le regole di stampa (@page, zoom) già applicate.
ipcMain.handle('mw:export-pdf', async (event, suggestedName, page, folder) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Salva PDF',
    defaultPath: await defaultPathFor(suggestedName, folder),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (canceled || !filePath) return null;
  // Formato esplicito (in pollici): senza, Chromium usa Letter se non riconosce la regola @page.
  const options = { printBackground: true, preferCSSPageSize: true, landscape: false };
  if (page && page.widthMm > 0 && page.heightMm > 0) options.pageSize = { width: page.widthMm / 25.4, height: page.heightMm / 25.4 };
  const pdf = await event.sender.printToPDF(options);
  await fs.writeFile(filePath, pdf);
  return remember(filePath);
});

Menu.setApplicationMenu(null);
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
