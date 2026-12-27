const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { spawn } = require('node:child_process');
const codex = require('./codex.cjs');
const library = require('./library.cjs');
const { createProjectSelection } = require('./project.cjs');

let window;
const pages = { skills: 'library.html', claude: 'claude.html', codex: 'codex.html' };
const projectSelection = createProjectSelection(app.getPath('home'), path.join(app.getPath('userData'), 'project-selection.json'));

async function runClaude(command, request) {
  if (!['read', 'save', 'undo'].includes(command)) throw new Error('Unsupported command');
  const selectedProject = await projectSelection.get();
  return new Promise((resolve, reject) => {
    const python = process.env.MY_AI_PYTHON || (process.platform === 'darwin' ? '/usr/bin/python3' : 'python3');
    const backend = path.join(__dirname, '../backend/claude.py').replace('app.asar/', 'app.asar.unpacked/');
    const child = spawn(python, ['-I', backend, command], {
      stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, MY_AI_SELECTED_PROJECT: selectedProject }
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
  const initial = process.argv.includes('--provider=codex') ? 'codex' : process.argv.includes('--provider=claude') ? 'claude' : 'skills';
  window.loadFile(path.join(__dirname, '../renderer', pages[initial]));
}

app.whenReady().then(() => {
  ipcMain.handle('myai:project', async (_event, command, value) => {
    if (command === 'set') return projectSelection.set(value);
    if (command === 'get') {
      const absolute = await projectSelection.get();
      const home = app.getPath('home');
      return { absolute, display: absolute.startsWith(home + path.sep) ? '~' + absolute.slice(home.length) : absolute };
    }
    throw new Error('Unsupported project command.');
  });
  ipcMain.handle('myai:claude', (_event, command, request) => runClaude(command, request));
  ipcMain.handle('myai:codex', (_event, command, request) => codex.handle(command, request));
  ipcMain.handle('myai:library', (_event, command, request) => {
    if (command === 'import') throw new Error('Choose a folder in the app.');
    return library.handle(command, request);
  });
  ipcMain.handle('myai:choose-skill', async () => {
    const choice = await dialog.showOpenDialog(window, { title: 'Choose a skill or collection folder', properties: ['openDirectory'] });
    if (choice.canceled || !choice.filePaths.length) return null;
    return library.handle('import', { source: choice.filePaths[0] });
  });
  ipcMain.handle('myai:switch', (_event, provider) => {
    if (!pages[provider]) throw new Error('Unknown provider');
    return window.loadFile(path.join(__dirname, '../renderer', pages[provider]));
  });
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
