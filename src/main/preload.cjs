const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('myAI', Object.freeze({
  claude: (command, request) => ipcRenderer.invoke('myai:claude', command, request),
  codex: (command, request) => ipcRenderer.invoke('myai:codex', command, request),
  switchProvider: provider => ipcRenderer.invoke('myai:switch', provider)
}));
