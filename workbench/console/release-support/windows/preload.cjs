const {contextBridge,ipcRenderer,webUtils}=require('electron');

contextBridge.exposeInMainWorld('arachneDesktop',Object.freeze({
  ...(process.platform==='win32'?{openTitleMenu:(group,items,x,y,sequence)=>ipcRenderer.invoke('arachne:title-menu',group,items,x,y,sequence)}:{}),
  chooseModelBundle:format=>ipcRenderer.invoke('chromove:open-model',format),
  droppedModelBundle:file=>{
    const path=webUtils.getPathForFile(file);
    return path&&/\.obj$/i.test(path)?ipcRenderer.invoke('chromove:open-model','obj',path):null;
  },
  updates:action=>ipcRenderer.invoke('chromove:updates',action),
  creativeAPI:q=>ipcRenderer.invoke('chromove:creative-api',q),
  storage:q=>ipcRenderer.invoke('chromove:storage',q),
  chooseDirectory:()=>ipcRenderer.invoke('chromove:directory'),
  pinAssistant:enabled=>ipcRenderer.invoke('chromove:assistant-pin',enabled),
  notifyProject:(id,name)=>ipcRenderer.send('arachne:project',id,name),
  writeImageClipboard:bytes=>ipcRenderer.invoke('arachne:clipboard-image',bytes),
  readImageClipboard:()=>ipcRenderer.invoke('arachne:read-clipboard-image'),
  writeNodeClipboard:text=>ipcRenderer.invoke('arachne:clipboard-nodes',text),
  readNodeClipboard:()=>ipcRenderer.invoke('arachne:read-clipboard-nodes')
}));
