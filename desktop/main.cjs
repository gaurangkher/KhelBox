const { app, BrowserWindow, protocol, session } = require('electron');
const { readFile } = require('node:fs/promises');
const path = require('node:path');

const home = 'khelbox://game/index.html';
protocol.registerSchemesAsPrivileged([{
  scheme: 'khelbox',
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
}]);

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.wasm': 'application/wasm',
  '.task': 'application/octet-stream',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png'
};

async function serveGame(request) {
  const url = new URL(request.url);
  const type = types[path.extname(url.pathname)];
  if (url.host !== 'game' || !type || !/^\/(wasm\/)?[\w.-]+$/.test(url.pathname)) {
    return new Response(null, { status: 404 });
  }
  try {
    const bytes = await readFile(path.join(__dirname, 'build/game', url.pathname));
    return new Response(bytes, { headers: {
      'Content-Type': type,
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-src 'none'"
    } });
  } catch {
    return new Response(null, { status: 404 });
  }
}

function openGame() {
  const window = new BrowserWindow({
    width: 1152, height: 800, minWidth: 680, minHeight: 500,
    backgroundColor: '#101d22', autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false }
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.loadURL(home);
}

app.whenReady().then(() => {
  protocol.handle('khelbox', serveGame);
  const ses = session.defaultSession;
  ses.setPermissionCheckHandler((contents, permission, origin, details) =>
    contents?.getURL().split('#')[0] === home && permission === 'media' && details.mediaType === 'video');
  ses.setPermissionRequestHandler((contents, permission, respond, details) =>
    respond(contents?.getURL().split('#')[0] === home && permission === 'media' &&
      details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'video'));
  openGame();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openGame();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
