'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog, Menu, session } = require('electron');
const path = require('path');
const fs = require('fs');

// Une seule fenêtre à la fois (évite que deux instances écrivent le même fichier)
if (!app.requestSingleInstanceLock()) { app.quit(); }

let win = null;
const dataDir = () => path.join(app.getPath('userData'), 'donnees');
const backupDir = () => path.join(app.getPath('userData'), 'sauvegardes-automatiques');
const dataFile = () => path.join(dataDir(), 'lova-beauty-donnees.json');

function ensureDirs() {
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.mkdirSync(backupDir(), { recursive: true });
}

// Écriture « atomique » : fichier temporaire puis renommage, avec copie de l'ancienne version
function writeData(json) {
  ensureDirs();
  const f = dataFile();
  const tmp = f + '.tmp';
  fs.writeFileSync(tmp, json, 'utf8');
  if (fs.existsSync(f)) { try { fs.copyFileSync(f, f + '.precedent'); } catch (e) { /* ignore */ } }
  fs.renameSync(tmp, f);
}

function readData() {
  ensureDirs();
  for (const f of [dataFile(), dataFile() + '.precedent']) {
    try {
      if (fs.existsSync(f)) {
        const txt = fs.readFileSync(f, 'utf8');
        JSON.parse(txt); // vérifie que le fichier n'est pas abîmé
        return txt;
      }
    } catch (e) { /* on essaie la copie précédente */ }
  }
  return null;
}

// Sauvegarde automatique quotidienne, on garde les 60 dernières
function dailyBackup() {
  try {
    ensureDirs();
    if (!fs.existsSync(dataFile())) return;
    const d = new Date();
    const name = `sauvegarde-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;
    const target = path.join(backupDir(), name);
    fs.copyFileSync(dataFile(), target);
    const files = fs.readdirSync(backupDir()).filter(n => /^sauvegarde-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
    while (files.length > 60) fs.unlinkSync(path.join(backupDir(), files.shift()));
  } catch (e) { /* une sauvegarde ratée ne doit pas bloquer le logiciel */ }
}

function todayBackupExists() {
  const d = new Date();
  return fs.existsSync(path.join(backupDir(), `sauvegarde-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1366, height: 820, minWidth: 1000, minHeight: 640,
    title: 'Lova Beauty Gestion',
    icon: path.join(__dirname, 'app', 'icon.png'),
    backgroundColor: '#23262e',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged
    }
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.once('ready-to-show', () => { win.maximize(); win.show(); });

  // Seuls les liens WhatsApp sortent vers le navigateur / l'application WhatsApp
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) e.preventDefault();
  });
  // Téléchargements (sauvegardes, exports) : on demande où enregistrer
  win.webContents.session.on('will-download', (e, item) => {
    item.setSaveDialogOptions({ title: 'Enregistrer le fichier', defaultPath: path.join(app.getPath('documents'), item.getFilename()) });
  });
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  // Aucune permission (caméra, micro, position…) n'est accordée à la page
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(false));

  ipcMain.handle('store:load', () => readData());
  ipcMain.handle('store:save', (e, json) => {
    if (typeof json !== 'string' || json.length > 200 * 1024 * 1024) return false;
    try { JSON.parse(json); writeData(json); if (!todayBackupExists()) dailyBackup(); return true; } catch (err) { return false; }
  });
  ipcMain.handle('store:info', () => ({ dataFile: dataFile(), backupDir: backupDir(), version: app.getVersion() }));
  ipcMain.handle('store:openBackups', () => { ensureDirs(); return shell.openPath(backupDir()); });
  ipcMain.handle('store:backupNow', () => { dailyBackup(); return true; });

  createWindow();
  dailyBackup();
  setupUpdates();
  setInterval(dailyBackup, 60 * 60 * 1000);
});

// Mises à jour automatiques (comme Loresse Room) : téléchargées depuis GitHub Releases
function setupUpdates() {
  if (!app.isPackaged) return;
  let autoUpdater;
  try { ({ autoUpdater } = require('electron-updater')); } catch (e) { return; }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-downloaded', (info) => {
    dialog.showMessageBox(win, {
      type: 'info', title: 'Mise à jour disponible',
      message: `La version ${info.version} de Lova Beauty Gestion est prête.`,
      detail: 'Vos données ne sont pas touchées. Redémarrer maintenant pour l’installer ? (Sinon, elle s’installera à la prochaine fermeture.)',
      buttons: ['Redémarrer maintenant', 'Plus tard'], defaultId: 0, cancelId: 1
    }).then(r => { if (r.response === 0) { dailyBackup(); setTimeout(() => autoUpdater.quitAndInstall(), 800); } });
  });
  autoUpdater.on('error', () => { /* pas d'internet : on réessaiera plus tard */ });
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 15000);
  setInterval(check, 4 * 60 * 60 * 1000);
}

app.on('before-quit', () => dailyBackup());
app.on('window-all-closed', () => app.quit());

process.on('uncaughtException', (err) => {
  try { dialog.showErrorBox('Lova Beauty Gestion', 'Une erreur est survenue : ' + err.message); } catch (e) { /* ignore */ }
});
