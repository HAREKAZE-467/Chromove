// Show the artwork only while the editor modules and the saved session load.
const launch=document.getElementById('chromove-launch');
const params=new URLSearchParams(location.search);
if(launch&&(!params.has('project')||params.get('welcome')==='1')){
  launch.hidden=false;
}

// Reuse the cover's last screen position when the real controls take its place.
// Nothing waits for this animation, including a direct file launch.
export function finishLaunch(){
  if(!launch)return;
  const from=launch.getBoundingClientRect();
  const opacity=getComputedStyle(launch).opacity;
  launch.remove();
  const card=document.getElementById('welcome-card');
  if(!from.width||!card?.getClientRects().length||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const to=card.getBoundingClientRect();
  const shift=from.top-to.top;
  const reveal=card.animate([
    {opacity,transform:`translateY(${shift}px)`,clipPath:`inset(0 0 ${Math.max(0,to.height-from.height)}px 0 round 10px)`},
    {opacity:1,transform:'none',clipPath:'inset(0 0 0 0 round 10px)'}
  ],{duration:360,easing:'cubic-bezier(.2,.7,.2,1)'});
  const finish=()=>reveal.finish();
  card.addEventListener('pointerdown',finish,{once:true});
  reveal.onfinish=reveal.oncancel=()=>card.removeEventListener('pointerdown',finish);
}
