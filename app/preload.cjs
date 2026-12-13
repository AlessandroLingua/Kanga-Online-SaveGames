const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('kanga', {
  call: (op, args) => ipcRenderer.invoke('kanga', op, args),
  listen: (fn) => {
    const handler = (_, data) => fn(data)
    ipcRenderer.on('update', handler)
    return () => ipcRenderer.off('update', handler)
  },
})
