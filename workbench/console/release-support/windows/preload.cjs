const {contextBridge,ipcRenderer,webUtils}=require('electron');

// Only a real click on the export dialog's direct install control arms a direct export.
// Scripts can still use the ordinary installer with its native confirmation.
let wtClick=false,wtPlan=null;
window.addEventListener('click',event=>{
  if(!event.isTrusted)return;
  wtClick=!!event.target.closest?.('#delivery-dialog[open][data-task="game"] [data-wt="direct"]:enabled');
  if(wtClick||event.target.closest?.('[data-wt="cancel"]'))wtPlan=null;
},true);
window.addEventListener('close',event=>{
  if(event.target.id==='delivery-dialog'){wtClick=false;wtPlan=null;}
},true);
async function wtPlugin(action,request){
  if(action==='install-plan'){
    if(!wtClick)return {status:'cancelled'};
    wtClick=false;
    const reply=await ipcRenderer.invoke('chromove:wt-plugin',action,request);
    if(reply?.status==='ok')wtPlan={name:reply.name,source:request.source};
    return reply;
  }
  if(action==='install-direct'){
    const plan=wtPlan;wtPlan=null;
    if(!plan||plan.source!==request?.source||plan.name!==request?.name||
        !document.getElementById('delivery-dialog')?.open)return {status:'cancelled'};
  }
  return ipcRenderer.invoke('chromove:wt-plugin',action,request);
}

contextBridge.exposeInMainWorld('arachneDesktop',Object.freeze({
  ...(process.platform==='win32'?{openTitleMenu:(group,items,x,y,sequence)=>ipcRenderer.invoke('arachne:title-menu',group,items,x,y,sequence)}:{}),
  ...(process.platform==='win32'?{
    fileCommand:label=>ipcRenderer.invoke('chromove:file-command',label),
    wtLocal:action=>ipcRenderer.invoke('chromove:wt-local',action),
    wtPlugin,
    wtSearch:(source,query,offset)=>ipcRenderer.invoke('chromove:wt-search',source,query,offset)
  }:{}),
  chooseModelBundle:format=>ipcRenderer.invoke('chromove:open-model',format),
  droppedModelBundle:file=>{
    const path=webUtils.getPathForFile(file);
    return path&&/\.obj$/i.test(path)?ipcRenderer.invoke('chromove:open-model','obj',path):null;
  },
  updates:action=>ipcRenderer.invoke('chromove:updates',action),
  creativeAPI:q=>ipcRenderer.invoke('chromove:creative-api',q),
  storage:q=>ipcRenderer.invoke('chromove:storage',q),
  interfaceLanguage:lang=>ipcRenderer.invoke('chromove:interface-language',lang),
  chooseDirectory:()=>ipcRenderer.invoke('chromove:directory'),
  pinAssistant:enabled=>ipcRenderer.invoke('chromove:assistant-pin',enabled),
  notifyProject:(id,name)=>ipcRenderer.send('arachne:project',id,name),
  writeImageClipboard:bytes=>ipcRenderer.invoke('arachne:clipboard-image',bytes),
  readImageClipboard:()=>ipcRenderer.invoke('arachne:read-clipboard-image'),
  writeNodeClipboard:text=>ipcRenderer.invoke('arachne:clipboard-nodes',text),
  readNodeClipboard:()=>ipcRenderer.invoke('arachne:read-clipboard-nodes')
}));
