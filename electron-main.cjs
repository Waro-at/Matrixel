const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');

// 1. .env nativ einlesen (Linux & Windows kompatibel!)
const homeDir = app.getPath('home');
const exeDir = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(app.getPath('exe'));
const envPaths = [
  path.join(exeDir, '.env'),
  path.join(homeDir, '.config', 'Matrixel', '.env'),
  path.join(homeDir, 'Matrixel', '.env'),
  path.join(__dirname, '.env')
];

for (const envPath of envPaths) {
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const line of content.split(/\r?\n/)) {
      const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        let val = (match[2] || '').trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (!process.env[match[1]]) {
          process.env[match[1]] = val;
        }
      }
    }
    break;
  }
}

// 2. Eingebauten Server im Produktionsmodus starten
process.env.NODE_ENV = 'production';
const serverPort = process.env.PORT || '3000';
const serverUrl = `http://127.0.0.1:${serverPort}`;

const serverCandidates = [
  path.join(__dirname, 'dist-server', 'electron-server.cjs'),
  path.join(__dirname, 'electron-server.cjs')
];

for (const candidate of serverCandidates) {
  if (fs.existsSync(candidate)) {
    try {
      require(candidate);
      console.log('Interner Matrixel-Server gestartet:', candidate);
      break;
    } catch (err) {
      console.error('Fehler beim Starten des internen Servers:', err);
    }
  }
}

let mainWindow;

function waitForServer(url, maxRetries, onSuccess, onFallback) {
  let attempts = 0;
  const check = () => {
    attempts++;
    const req = http.get(url, (res) => {
      if (res.statusCode && res.statusCode >= 200 && res.statusCode < 400) {
        res.resume();
        onSuccess();
      } else if (attempts < maxRetries) {
        res.resume();
        setTimeout(check, 200);
      } else {
        onFallback();
      }
    });
    req.on('error', () => {
      if (attempts < maxRetries) {
        setTimeout(check, 200);
      } else {
        onFallback();
      }
    });
  };
  check();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 940,
    title: 'Matrixel',
    icon: path.join(__dirname, 'public', 'matrixel.png'),
    autoHideMenuBar: true,
    backgroundColor: '#0f172a',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      spellcheck: true
    }
  });

  try {
    mainWindow.webContents.session.setSpellCheckerLanguages(['de', 'en-US']);
  } catch (e) {}

  mainWindow.webContents.on('context-menu', (_event, params) => {
    const menuTemplate = [];
    if (params.isEditable) {
      menuTemplate.push(
        { label: 'Ausschneiden', role: 'cut', enabled: params.editFlags.canCut },
        { label: 'Kopieren', role: 'copy', enabled: params.editFlags.canCopy },
        { label: 'Einfügen', role: 'paste', enabled: params.editFlags.canPaste },
        { type: 'separator' },
        { label: 'Alles auswählen', role: 'selectAll' }
      );
    } else if (params.selectionText && params.selectionText.trim().length > 0) {
      menuTemplate.push(
        { label: 'Kopieren', role: 'copy' },
        { label: 'Alles auswählen', role: 'selectAll' }
      );
    }
    if (menuTemplate.length > 0 && mainWindow) {
      Menu.buildFromTemplate(menuTemplate).popup({ window: mainWindow });
    }
  });

  const loadLocalDistFallback = () => {
    const localIndex = path.join(__dirname, 'dist', 'index.html');
    if (mainWindow && fs.existsSync(localIndex)) {
      mainWindow.loadFile(localIndex);
    }
  };

  waitForServer(
    serverUrl,
    40,
    () => {
      if (mainWindow) {
        mainWindow.loadURL(serverUrl).catch(() => loadLocalDistFallback());
      }
    },
    () => {
      loadLocalDistFallback();
    }
  );

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Linux Mint 21/22 & Ubuntu 24.04 AppImage Fix: AppArmor & SHM-Fix
try {
  app.commandLine.appendSwitch('no-sandbox');
  app.commandLine.appendSwitch('disable-gpu-sandbox');
  app.commandLine.appendSwitch('disable-dev-shm-usage');
} catch (_e) {}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  app.quit();
  process.exit(0);
});

ipcMain.handle('matrixel-capture-page', async () => {
  try {
    const wins = BrowserWindow.getAllWindows();
    const win = wins.find((w) => !w.isDestroyed()) || null;
    if (!win) return { ok: false, error: 'No active window' };
    const img = await win.webContents.capturePage();
    return { ok: true, dataUrl: img.toDataURL() };
  } catch (err) {
    return { ok: false, error: String(err && err.message ? err.message : err) };
  }
});
