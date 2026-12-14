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

// Salvataggio su file con la finestra di sistema "Salva con nome".
ipcMain.handle('mw:save-project', async (event, suggestedName, content) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Salva progetto',
    defaultPath: path.join(app.getPath('documents'), String(suggestedName)),
    filters: [{ name: 'Progetto MW Project', extensions: ['json'] }],
  });
  if (canceled || !filePath) return null;
  await fs.writeFile(filePath, String(content), 'utf8');
  return filePath;
});

// Salvataggio di altri file di testo (es. XML di Microsoft Project).
ipcMain.handle('mw:save-text-file', async (event, suggestedName, content, filterName, extension) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Esporta',
    defaultPath: path.join(app.getPath('documents'), String(suggestedName)),
    filters: [{ name: String(filterName), extensions: [String(extension)] }],
  });
  if (canceled || !filePath) return null;
  await fs.writeFile(filePath, String(content), 'utf8');
  return filePath;
});

// Esportazione PDF della pagina con le regole di stampa (@page, zoom) già applicate.
ipcMain.handle('mw:export-pdf', async (event, suggestedName) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Salva PDF',
    defaultPath: path.join(app.getPath('documents'), String(suggestedName)),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  });
  if (canceled || !filePath) return null;
  const pdf = await event.sender.printToPDF({ printBackground: true, preferCSSPageSize: true });
  await fs.writeFile(filePath, pdf);
  return filePath;
});

Menu.setApplicationMenu(null);
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
