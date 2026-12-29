// SPDX-License-Identifier: GPL-3.0-only
import {tr} from './surface-impact.mjs';
import {protectionDialog} from './layer-protection.mjs';
const el=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
function label(key){
  const text={
    asset:['原图','Image','元画像'],master:['母版','Master','マスター'],instance:['实例','Instance','インスタンス'],
    font:['字体','Font','フォント'],model:['模型','Model','モデル'],export:['成品','Export','出力'],evidence:['观察图','Observation','観察画像'],
    external:['外部依赖','External','外部依存'],missing:['缺失','Missing','不足'],ready:['已校验','Verified','検証済み'],
    registered:['已登记','Registered','登録済み'],embedded:['已内嵌','Embedded','埋め込み済み'],runtime:['随程序提供','Bundled','同梱'],
    local:['本地','Local','ローカル'],mismatch:['内容不符','Content mismatch','内容不一致']
  }[key];
  return text?tr(...text):key;
}
export function installDependencies(read){
  const button=el('button');button.id='project-dependencies';button.type='button';
  document.getElementById('project-transfer').append(button);
  const title=()=>button.textContent=tr('资源与迁移','Dependencies','リソースと移行');
  title();document.getElementById('delivery-dialog').addEventListener('delivery-task',title);
  let selection=new Set(),stamp='';
  const ids=doc=>stamp===doc.id+'/'+doc.revision?[...selection]:[];
  button.onclick=()=>{
    const doc=read(),url='/api/projects/'+doc.id+'/dependencies';
    selection=new Set(ids(doc));stamp=doc.id+'/'+doc.revision;
    const {dialog,body,message,footer}=protectionDialog(title());
    dialog.id='dependency-dialog';dialog.style.width='min(740px,88vw)';
    async function refresh(){
      const response=await fetch(url,{cache:'no-store'}),state=await response.json();
      if(!response.ok||state.revision!==doc.revision)throw Error(state.error||'revision_changed');
      body.replaceChildren(el('small',tr('只随个人迁移包携带勾选的观察图，最多 12 张、合计 8 MiB。外部字体请另行安装。',
        'Personal ZIP only. Select up to 12 frames, 8 MiB total. Install external fonts separately.',
        '個人移行 ZIP に選択画像を最大12枚、計8 MiBまで含めます。外部フォントは別途必要です。')));
      for(const r of state.resources){
        const row=el('details'),head=el('summary',[label(r.kind),r.name||r.key,label(r.status),r.bytes&&r.bytes+' B',r.revision!=null?'r'+r.revision:''].filter(Boolean).join(' · '));
        row.style.overflowWrap='anywhere';row.append(head,el('small',[r.key,...r.owners??[]].join('  ·  ')));
        if(r.kind==='asset'&&r.status==='missing'){
          const f=el('input');f.type='file';f.accept='image/png';
          f.onchange=async()=>{
            try{
              if(!f.files[0])return;
              const res=await fetch(url+'/'+r.key+'?revision='+doc.revision,{method:'POST',body:f.files[0]});
              if(!res.ok)throw Error((await res.json()).error);
              message.textContent=tr('内容校验一致，已补齐','Content matched and restored','一致を確認して復元');await refresh();
            }catch(e){message.textContent=e.message}
          };
          row.append(f);row.open=true;
        }
        if(r.kind==='evidence'&&r.status==='local'){
          const check=Object.assign(el('input'),{type:'checkbox',checked:selection.has(r.key)});
          check.onchange=()=>check.checked?selection.add(r.key):selection.delete(r.key);
          head.prepend(check);
          const image=el('img');image.loading='lazy';image.width=260;image.src='/api/projects/'+doc.id+'/visual/'+r.key+'?png';row.append(image);
        }
        body.append(row);
      }
      const text=tr('全部工程可重建纹理缓存','Rebuildable texture cache for all projects','全プロジェクトの再生成可能キャッシュ')+' · '+state.cache.count+' · '+state.cache.bytes+' B';
      const clear=el('button',tr('清理缓存','Clear cache','キャッシュ削除'));clear.id='clear-dependency-cache';
      clear.onclick=async()=>{
        if(!confirm(text))return;
        const r=await fetch('/api/texture-cache',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
        if(r.ok)await refresh();else message.textContent=String(r.status);
      };
      body.append(el('div',text),clear);
    }
    footer.firstElementChild.textContent=tr('完成','Done','完了');
    refresh().catch(e=>message.textContent=e.message);
  };
  return ids;
}
