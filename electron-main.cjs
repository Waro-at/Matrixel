const { app, BrowserWindow, ipcMain, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const net = require('net');
const os = require('os');

// Linux Mint 21/22 & Ubuntu 24.04 AppImage Fix:
// WICHTIG: NIEMALS 'disable-dev-shm-usage' setzen! Das zwingt Chromium von /dev/shm auf /tmp
// und führt unter Linux Mint zu "Creating shared memory in /tmp/.org.chromium... failed: No such process (3)" (Schwarzes Fenster!).
// Wichtig: Kein appendSwitch('no-sandbox') im JS-Code, da der C++ Zygote-Prozess vorher startet
// und sonst der Shared-Memory-Broker (/dev/shm) mit ESRCH (No such process 3) fehlschlägt!

// 1. .env nativ einlesen (Linux & Windows kompatibel!)
const homeDir = os.homedir();
const exeDir = process.env.PORTABLE_EXECUTABLE_DIR || path.dirname(process.execPath);
const envPaths = [
  path.join(exeDir, '.env'),
  path.join(homeDir, '.config', 'Matrixel', '.env'),
  path.join(homeDir, 'Matrixel', '.env'),
  path.join(__dirname, '.env')
];

for (const envPath of envPaths) {
  if (fs.existsSync(envPath)) {
    try {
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
    } catch (e) {
      console.error('Fehler beim Lesen von .env:', e);
    }
    break;
  }
}

process.env.NODE_ENV = 'production';

function findFreePort(preferredPort) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', () => {
      const srv2 = net.createServer();
      srv2.unref();
      srv2.on('error', () => resolve(preferredPort));
      srv2.listen(0, '127.0.0.1', () => {
        const p = srv2.address().port;
        srv2.close(() => resolve(p));
      });
    });
    srv.listen(preferredPort, '127.0.0.1', () => {
      srv.close(() => resolve(preferredPort));
    });
  });
}

let mainWindow;
let activeServerUrl = 'http://127.0.0.1:3000';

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

async function startServerAndCreateWindow() {
  const preferred = Number(process.env.PORT) || 3000;
  const chosenPort = await findFreePort(preferred);
  process.env.PORT = String(chosenPort);
  activeServerUrl = `http://127.0.0.1:${chosenPort}`;

  const serverCandidates = [
    path.join(__dirname, 'dist-server', 'electron-server.cjs'),
    path.join(__dirname, 'electron-server.cjs')
  ];

  for (const candidate of serverCandidates) {
    if (fs.existsSync(candidate)) {
      try {
        require(candidate);
        console.log(`Interner Matrixel-Server gestartet (${candidate}) auf Port ${chosenPort}`);
        break;
      } catch (err) {
        console.error('Fehler beim Starten des internen Servers:', err);
      }
    }
  }

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 940,
    title: 'Matrixel',
    icon: path.join(__dirname, 'public', 'matrixel.png'),
    autoHideMenuBar: true,
    backgroundColor: '#131314',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      spellcheck: true
    }
  });

  try {
    await mainWindow.webContents.session.clearCache();
    await mainWindow.webContents.session.clearStorageData({
      storages: ['serviceworkers', 'cachestorage']
    });
  } catch (_e) {}

  try {
    mainWindow.webContents.session.setSpellCheckerLanguages(['de', 'en-US']);
  } catch (_e) {}

  mainWindow.webContents.on('before-input-event', (_event, input) => {
    if (input.key === 'F12' || (input.control && input.shift && input.key.toLowerCase() === 'i')) {
      mainWindow.webContents.toggleDevTools();
    }
  });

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

  waitForServer(
    `${activeServerUrl}/api/health`,
    60,
    () => {
      if (mainWindow) {
        mainWindow.loadURL(activeServerUrl);
      }
    },
    () => {
      if (mainWindow) {
        mainWindow.loadURL(activeServerUrl);
      }
    }
  );

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(startServerAndCreateWindow);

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
