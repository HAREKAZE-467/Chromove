import * as THREE from 'three';
import {preferenceDefaults} from './paint-preferences.mjs';
import {viewportNavigationCommand} from './uv-selection-geometry.mjs';

let preferences=preferenceDefaults;
export function setNavigationPreferences(next){preferences=next;}
export function laptopViewCommand(event){
  if(preferences.laptopViews&&event.altKey&&!event.metaKey&&!event.ctrlKey&&!event.shiftKey&&/^Digit\d$/.test(event.code))
    return ['front','right','top'].find(view=>preferences.bindings[view]==='Alt+'+event.code.slice(-1))??null;
  return null;
}
export function navigationCommand(event){return laptopViewCommand(event)??viewportNavigationCommand(event);}
export {viewportCameraProjection as projectionCamera,
  viewportCameraAlignment as alignedCamera,viewportCameraMove as movedCamera} from './uv-selection-geometry.mjs';

// OrbitControls already turns ROTATE + Shift into PAN. Mapping Shift to
// MOUSE.PAN would invert it a second time and rotate instead.
export function configureNavigation(controls) {
  controls.enableDamping = false;
  controls.screenSpacePanning = true;
  controls.mouseButtons = {LEFT: null, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: null};
}

export function useOrbitPivot(controls,selectionCenter){
  if(preferences.orbitSelection){
    const center=selectionCenter?.();
    if(center)controls.target.copy(center);
  }
}

export function attachOrbitInput(canvas, getControls, selectionCenter, turntable) {
  const updateZoom=()=>{getControls().zoomSpeed=preferences.invertZoom?-1:1;};
  canvas.addEventListener('wheel',updateZoom,{capture:true,passive:true});
  canvas.addEventListener('pointerdown', event => {
    const controls = getControls();
    updateZoom();
    const orbit=(event.button===1||event.button===0&&event.altKey)&&!event.shiftKey&&!event.ctrlKey&&!event.metaKey;
    if(orbit&&!turntable?.ready()&&controls.enabled&&controls.enableRotate)useOrbitPivot(controls,selectionCenter);
    controls.mouseButtons.MIDDLE = event.ctrlKey || event.metaKey ? THREE.MOUSE.DOLLY : THREE.MOUSE.ROTATE;
    controls.mouseButtons.LEFT = event.altKey ? (event.ctrlKey ? THREE.MOUSE.DOLLY : THREE.MOUSE.ROTATE) : null;
    canvas.focus({preventScroll: true});
  }, true);
  if(turntable)bindViewDrag(canvas,{...turntable,capture:true,exclusive:true,
    accept:e=>!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&
      (e.button===1&&!e.altKey||e.button===0&&e.altKey)
  });
}


export function bindViewDrag(button,{ready,start,move,end,accept=event=>event.button===0,capture=false,exclusive=false}){
  let pointer=null,x,y,moved=false,listeners;
  button.addEventListener('pointerdown',event=>{
    if(pointer!==null||!event.isPrimary||!accept(event)||!ready())return;
    pointer=event.pointerId;x=event.clientX;y=event.clientY;moved=false;
    button.setPointerCapture(pointer);
    listeners=new AbortController();
    window.addEventListener('keydown',key=>{
      if(key.key==='Escape'){key.preventDefault();key.stopImmediatePropagation();finish(true);}
    },{capture:true,signal:listeners.signal});
    window.addEventListener('blur',()=>finish(true),{signal:listeners.signal});
    event.preventDefault();
    if(exclusive)event.stopImmediatePropagation();else event.stopPropagation();
  },{capture});
  function update(event){
    if(event.pointerId!==pointer)return;
    const dx=event.clientX-x,dy=event.clientY-y;
    if(!moved&&Math.hypot(dx,dy)<3)return;
    if(!dx&&!dy)return;
    if(!moved){moved=true;start();button.dataset.dragging='';}
    move(dx,dy);
    x=event.clientX;y=event.clientY;
  }
  function finish(cancelled){
    if(pointer===null)return;
    const id=pointer;
    pointer=null;listeners.abort();
    if(moved){delete button.dataset.dragging;end(cancelled);}
    if(button.hasPointerCapture(id))button.releasePointerCapture(id);
  }
  button.addEventListener('pointermove',update);
  for(const type of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(type,event=>{
    if(event.pointerId!==pointer)return;
    if(type==='pointerup')update(event);
    finish(type!=='pointerup');
  });
}

// Absolute axes (Blender's six-direction layout). Distances are in CSS pixels.
// Treat the two unused lower diagonals as the nearest horizontal or bottom view.
export function axisDragCommand(dx,dy){
  if(Math.hypot(dx,dy)<10)return null;
  const x=Math.abs(dx),y=Math.abs(dy);
  if(dy<0 && Math.min(x,y)>Math.max(x,y)*Math.tan(Math.PI/8))
    return dx<0?'front':'back';
  return x>y?(dx<0?'left':'right'):(dy<0?'top':'bottom');
}

export function bindAxisDrag(view,{ready,read,restore,align}){
  let initial,x,y,snapped;
  bindViewDrag(view,{
    capture:true,ready,
    accept:e=>e.target.tagName==='CANVAS'&&e.button===1&&e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey,
    start:()=>{view.querySelector('canvas')?.focus({preventScroll:true});initial=read();x=0;y=0;snapped=false;},
    move:(dx,dy)=>{
      if(snapped)return;
      x+=dx;y+=dy;
      const command=axisDragCommand(x,y);
      if(!command||!ready())return;
      snapped=true;
      align(command);
    },
    end:cancelled=>{
      if(cancelled&&snapped&&initial&&view.isConnected)restore(initial);
      initial=null;
    }
  });
}
