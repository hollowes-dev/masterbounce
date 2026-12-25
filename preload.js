const {contextBridge,ipcRenderer,webUtils}=require('electron');
contextBridge.exposeInMainWorld('mb',{call:(k,...a)=>ipcRenderer.invoke('call',k,...a),stop:()=>ipcRenderer.send('stop'),finish:()=>ipcRenderer.send('finish'),on:f=>ipcRenderer.on('ev',(_,k,v)=>f(k,v)),path:f=>webUtils.getPathForFile(f)});
