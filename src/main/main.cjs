const { app, BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { spawn } = require('node:child_process');
const codex = require('./codex.cjs');

let window;
const pages = { claude: 'claude.html', codex: 'codex.html' };

function runClaude(command, request) {
  if (!['read', 'save', 'undo'].includes(command)) throw new Error('Unsupported command');
  return new Promise((resolve, reject) => {
    const python = process.env.MY_AI_PYTHON || (process.platform === 'darwin' ? '/usr/bin/python3' : 'python3');
    const backend = path.join(__dirname, '../backend/claude.py').replace('app.asar/', 'app.asar.unpacked/');
    const child = spawn(python, ['-I', backend, command], {
      stdio: ['pipe', 'pipe', 'pipe'], env: process.env
    });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => child.kill(), 60000);
    child.stdout.on('data', data => { stdout += data; });
    child.stderr.on('data', data => { stderr += data; });
    child.on('error', reject);
    child.on('close', async () => {
      clearTimeout(timer);
      try {
        const result = JSON.parse(stdout);
        if (result.error) throw new Error(result.error);
        if (command === 'read') {
          const file = path.join(app.getPath('home'), '.claude/my-ai/state.json');
          const state = JSON.parse(await fs.readFile(file, 'utf8'));
          resolve(state);
        } else resolve(result);
      } catch (error) { reject(new Error(stdout ? error.message : stderr.trim() || error.message || 'Claude helper failed')); }
    });
    child.stdin.end(request ? JSON.stringify(request) : '');
  });
}

function createWindow() {
  window = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 650,
    title: 'My AI', backgroundColor: '#111317',
    icon: path.join(__dirname, '../../assets/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true, sandbox: true, nodeIntegration: false
    }
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  const initial = process.argv.includes('--provider=codex') ? 'codex' : 'claude';
  window.loadFile(path.join(__dirname, '../renderer', pages[initial]));
}

app.whenReady().then(() => {
  ipcMain.handle('myai:claude', (_event, command, request) => runClaude(command, request));
  ipcMain.handle('myai:codex', (_event, command, request) => codex.handle(command, request));
  ipcMain.handle('myai:switch', (_event, provider) => {
    if (!pages[provider]) throw new Error('Unknown provider');
    return window.loadFile(path.join(__dirname, '../renderer', pages[provider]));
  });
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
