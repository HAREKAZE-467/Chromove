// SPDX-License-Identifier: GPL-3.0-only
import assert from 'node:assert/strict';
export async function review(page,shot){
  const original=page.viewportSize();
  const root=await page.evaluate(()=>[document.documentElement.getAttribute('data-windows-titlebar'),document.documentElement.style.getPropertyValue('--caption-available')]);
  const mode=await page.locator('html').getAttribute('data-interface');
  try{
    for(const [width,height] of [[1920,1080],[1366,768],[1200,800],[1100,768],[1024,768],[900,680]]){
      await page.setViewportSize({width,height});
      await page.evaluate(()=>{const e=document.documentElement;e.dataset.windowsTitlebar='';e.style.setProperty('--caption-available',innerWidth-140+'px')});
      await page.waitForTimeout(300);
      const more=page.locator('.chromove-design-actions:visible .design-more').first();
      if(mode==='simple'){
        assert.equal(await page.locator('.area-projector-gizmo:visible').count(),0);
        if([1920,1024].includes(width))await shot(mode+'-'+width);
        await more.click();
      }
      const metrics=await page.evaluate(()=>{
        const controls=[...document.querySelectorAll('.paint-menubar :is(#interface-mode,.app-menus>details>summary,.area-switch button,#studio-views button,#studio-export,.project-save-settings,#agent-follow),.editor-viewport>.area-projector-gizmo,.editor-viewport-stage>.chromove-design-actions')].filter(e=>e.getClientRects().length);
        const errors=[];
        for(const cls of ['area-projector-gizmo','chromove-design-actions']){
          if(!controls.some(e=>e.classList.contains(cls)))errors.push(cls+' missing');
        }
        for(const [i,a] of controls.entries()){
          const r=a.getBoundingClientRect(),name=e=>e.id||e.innerText.slice(0,8);
          if(r.left<0||r.right>innerWidth-(a.closest('.paint-menubar')?140:0)+1)errors.push(name(a)+' outside');
          for(const b of controls.slice(i+1)){
            const s=b.getBoundingClientRect();
            if(Math.min(r.right,s.right)>Math.max(r.left,s.left)+1&&Math.min(r.bottom,s.bottom)>Math.max(r.top,s.top)+1)errors.push(name(a)+' / '+name(b));
          }
        }
        if(!controls.some(e=>e.classList.contains('project-save-settings')))errors.push('save settings hidden');
        const r=document.querySelector('.editor-viewport[data-state=ready]>canvas').getBoundingClientRect();
        return {errors,canvas:Math.round(r.width)+'x'+Math.round(r.height),percent:Math.round(1000*r.width*r.height/innerWidth/innerHeight)/10};
      });
      console.log(mode,width,JSON.stringify(metrics));
      if(mode==='simple'){
        if(width===1366)await shot('expanded');
        await more.press('Escape');
      }else if([1920,1024].includes(width))await shot(mode+'-'+width);
      assert.deepEqual(metrics.errors,[]);
    }
  }finally{
    await page.evaluate(([attr,style])=>{const e=document.documentElement;if(attr===null)e.removeAttribute('data-windows-titlebar');else e.setAttribute('data-windows-titlebar',attr);e.style.setProperty('--caption-available',style)},root);
    await page.setViewportSize(original);
  }
}
