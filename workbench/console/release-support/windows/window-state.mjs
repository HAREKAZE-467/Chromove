const size={width:1440,height:900};
const minimum={width:900,height:600};
const validBounds=bounds=>bounds&&
  ['x','y','width','height'].every(key=>Number.isInteger(bounds[key])&&Math.abs(bounds[key])<1_000_000)&&
  bounds.width>0&&bounds.height>0;
const overlap=(a,b)=>Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x))*
  Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));
const clamp=(value,min,max)=>Math.max(min,Math.min(value,max));

export function restoreWindowState(saved,workAreas,primary,minimumSize=minimum,defaultSize=size){
  const prior=validBounds(saved?.bounds)?saved.bounds:null;
  let target=primary,largest=0;
  if(prior)for(const area of workAreas){
    const pixels=overlap(prior,area);
    if(pixels>largest){largest=pixels;target=area;}
  }
  // Leave resizing room on compact displays. Using the whole work area as the
  // native minimum lets Windows frame/DPI rounding push the window off-screen.
  const minWidth=Math.min(minimumSize.width,Math.max(1,target.width-32));
  const minHeight=Math.min(minimumSize.height,Math.max(1,target.height-32));
  const width=clamp(prior?.width??defaultSize.width,minWidth,target.width);
  const height=clamp(prior?.height??defaultSize.height,minHeight,target.height);
  const x=largest?clamp(prior.x,target.x,target.x+target.width-width):target.x+Math.floor((target.width-width)/2);
  const y=largest?clamp(prior.y,target.y,target.y+target.height-height):target.y+Math.floor((target.height-height)/2);
  return {bounds:{x,y,width,height},minWidth,minHeight,maximized:prior!==null&&saved.maximized===true};
}

export function setupAssistantWindow(win,{screen,ipcMain,state,sameOrigin,saveState,icon}){
  const assistantBounds=()=>restoreWindowState(state.assistant,screen.getAllDisplays().map(d=>d.workArea),
    screen.getPrimaryDisplay().workArea,{width:346,height:300},{width:462,height:604});
  let assistant=null,timer,keepOnTop=false;
  // Windows can drop the topmost flag while changing displays or minimizing the owner.
  const syncPin=()=>{
    if(keepOnTop&&assistant&&!assistant.isDestroyed()&&!assistant.isAlwaysOnTop())
      assistant.setAlwaysOnTop(true);
  };
  for(const event of ['minimize','restore'])win.on(event,()=>setImmediate(syncPin));
  const refit=()=>{
    if(assistant&&!assistant.isDestroyed()){
      state.assistant={bounds:assistant.getNormalBounds()};
      assistant.setBounds(assistantBounds().bounds);
    }
  };
  screen.on('display-removed',refit);
  screen.on('display-metrics-changed',refit);
  win.webContents.on('did-create-window',(panel,options)=>{
    if(!sameOrigin(options.url)||new URL(options.url).pathname!=='/chromove-companion.html')return;
    assistant=panel;keepOnTop=false;
    for(const event of ['focus','restore','moved'])panel.on(event,()=>setImmediate(syncPin));
    panel.setMenu(null);
    const remember=()=>{
      if(!panel.isDestroyed()&&!panel.isMinimized()){
        state.assistant={bounds:panel.getNormalBounds()};
        saveState();
      }
    };
    for(const event of ['move','resize'])panel.on(event,()=>{
      clearTimeout(timer);timer=setTimeout(remember,240);
    });
    panel.on('close',remember);
    panel.on('closed',()=>{if(assistant===panel)assistant=null;});
  });
  ipcMain.handle('chromove:assistant-pin',(event,pinned)=>{
    if(event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||
       !sameOrigin(event.senderFrame.url)||typeof pinned!=='boolean'||!assistant||assistant.isDestroyed()||
       !sameOrigin(assistant.webContents.getURL())||new URL(assistant.webContents.getURL()).pathname!=='/chromove-companion.html')return false;
    keepOnTop=pinned;
    assistant.setAlwaysOnTop(pinned);
    return assistant.isAlwaysOnTop();
  });
  return ()=>{
    const {bounds,minWidth,minHeight}=assistantBounds();
    return {action:'allow',overrideBrowserWindowOptions:{...(icon?{icon}:{}),...bounds,minWidth,minHeight,autoHideMenuBar:true,
      backgroundColor:'#222222',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webviewTag:false}}};
  };
}
