const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('myAI', Object.freeze({
  claude: (command, request) => ipcRenderer.invoke('myai:claude', command, request),
  codex: (command, request) => ipcRenderer.invoke('myai:codex', command, request),
  library: (command, request) => ipcRenderer.invoke('myai:library', command, request),
  chooseSkill: () => ipcRenderer.invoke('myai:choose-skill'),
  switchProvider: provider => ipcRenderer.invoke('myai:switch', provider)
}));
