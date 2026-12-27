// SPDX-License-Identifier: GPL-3.0-only
export function showCamo(host,invoke,live){
  host.innerHTML='<details><summary>可选 · UV2 复用转换</summary>'+
    '<small>普通涂装直接使用原 UV。需要独立颜色时，勾选可用部件或导入已标记 Reused 的 OBJ。转换在单独工程中进行。</small>'+
    '<label>迷彩比例 <select data-scale></select></label>'+
    '<div><button type="button" data-op="parts">检查可用的 UV2 部件</button></div>'+
    '<div data-parts style="max-height:12rem;overflow:auto"></div>'+
    '<button type="button" data-op="auto" hidden>用勾选部件创建独立 UV 工程</button>'+
    '<div><button type="button" data-op="extract">提取原 UV 模型 ZIP</button>'+
    '<button type="button" data-op="prepare">从 OBJ 创建 UV 工程</button>'+
    '<button type="button" data-op="open">打开 UV 工程</button></div>'+
    '<button type="button" data-op="check" hidden>按当前比例复查</button>'+
    '<small aria-live="polite" data-note></small><div data-report></div>'+
    '<div data-publish hidden><small>只勾选要转换的槽。选择含 槽名_BaseColor.1001.png 等 UDIM 文件的目录。</small>'+
    '<label>输出 <select data-size><option>512</option><option>1024</option><option>2048</option><option selected>4096</option></select></label>'+
    '<label><input type="checkbox" data-material>包含材质（Metallic、Roughness、DirectX Normal）</label>'+
    '<button type="button" data-op="export">转换为 DDS 和 BLK…</button><button type="button" data-op="install" hidden>安装转换结果到 UserSkins…</button></div></details>';
  const get=k=>host.querySelector('[data-'+k+']'),note=get('note'),scale=get('scale'),report=get('report');
  const check=host.querySelector('[data-op=check]'),publish=get('publish');
  for(const v of [20,28,36,44,52,60,68,76,84,92,100,110,120,130,140,150,160,170,180,190,200])
    scale.add(new Option(v+'%',String(v),false,v===200));
  const install=host.querySelector('[data-op=install]');
  host.addEventListener('change',()=>{install.hidden=true;});
  const reset=()=>{install.hidden=true;publish.hidden=true;report.replaceChildren();};
  scale.onchange=()=>{reset();note.textContent=check.hidden?'':'比例已变化，请先复查。';};
  const line=s=>{const el=document.createElement('small');el.textContent=s;report.append(el);};
  const errors={exists:'同名涂装已存在，安装停止。',rejected:'安装未通过，请核对游戏目录和导出的包。',cancelled:'已取消',failed:'处理失败，请核对载具、原 UV、文件命名及 PNG 是否齐全。',
    stale:'来源或工程已变化，请重新打开。',mismatch:'所选载具与工程不一致。',outside:'请选择游戏目录以外的位置。',
    timeout:'处理超时。',busy:'正在处理另一个请求。','no-camo':'未安装 UV2 插件，仍可使用普通涂装。'};
  async function action(op){
    const indices=[...get('parts').querySelectorAll('input:checked')].map(el=>Number(el.value));
    if(op==='auto'&&!indices.length){note.textContent='请先勾选需要独立颜色的部件。';return;}
    const slots=[...report.querySelectorAll('input:checked')].map(el=>el.value);
    if(op==='export'&&!slots.length){note.textContent='请勾选要转换的材质槽。';return;}
    if(op!=='install')install.hidden=true;
    host.inert=true;note.textContent='处理中，请按提示选择本机文件…';
    try{
      const data=await invoke({op,indices,scale:Number(scale.value),size:Number(get('size').value),material:get('material').checked,slots});
      if(!live())return;
      if(data?.status!=='ok'){note.textContent=errors[data?.status]||'请核对插件、选择内容及窗口状态。';return;}
      if(data.parts){
        const list=get('parts');list.replaceChildren();
        const eligible=data.parts.filter(x=>x.eligible);
        note.textContent=eligible.length?'有 '+eligible.length+' 个部件具有可用的 UV2。仅勾选需要独立颜色的部件。':'未发现可用的 UV2 与迷彩材质组合，请使用原 UV。';
        for(const item of data.parts){
          const label=document.createElement('label'),box=document.createElement('input');
          box.type='checkbox';box.disabled=!item.eligible;box.value=String(item.index);
          label.append(box,item.name+' · '+(item.eligible?item.eligible+'/'+item.total+' 面可用':'无适用 UV2'));
          list.append(label,document.createElement('br'));
        }
        host.querySelector('[data-op=auto]').hidden=!eligible.length;
        return;
      }
      if(op==='install'){install.hidden=true;note.textContent='已安装 '+data.count+' 张 DDS 和 BLK · '+data.dest;return;}
      note.textContent=data.dir;
      if(data.report){
        reset();check.hidden=false;
        const r=data.report;
        if(!r.triangles)line('没有进入重叠检查的面，请检查 UV2 或重新提取旧工程。');
        line(r.triangles+' 个可检查面 · 重叠 '+r.overlaps+' 组 · Reused 缺少有效 UV2 或迷彩绑定 '+r.missing+' 面');
        for(const slot of r.slots){
          if(!slot.eligible){line(slot.name+' · '+(slot.matched?'没有可转换的 Reused 面':'未匹配 UV2')+'，沿用原 UV');continue;}
          const label=document.createElement('label'),box=document.createElement('input');
          box.type='checkbox';box.value=slot.name;
          label.append(box,slot.name+' · 已匹配 '+slot.matched+' 面 · 可转换 '+slot.eligible+'/'+slot.reused+' 面 · UDIM '+slot.tiles.join('、'));
          report.append(label,document.createElement('br'));publish.hidden=false;
        }
        if(publish.hidden)line('本工程没有需要转换的可用面，可继续使用原 UV。');
        if(r.worst.length)line('面积最大的重叠（最多 12 组）');
        for(const x of r.worst)line(x.slots.join(' ↔ ')+' · '+[x.native?'原生':'',x.tiled?'平铺':''].filter(Boolean).join(' / ')+
          ' · '+(100*x.area).toFixed(3)+'% · '+x.objects.map(parts=>parts.join('/')).join(' ↔ '));
      }else if(op==='export'){
        install.hidden=!data.archive;
        note.textContent+=data.archive?' · ZIP 已生成':' · 仅保存目录，ZIP 不可用';
        note.textContent+=' · '+data.count+' 组 · 迷彩 '+data.pixels+' 像素 · 颜色冲突 '+data.conflicts+
          ' · 缺 UV2 '+data.missing+' · 与未标记面共用 '+data.shared+' 像素';
      }
    }catch{note.textContent='UV2 插件不可用，可继续使用原 UV。';}
    finally{host.inert=false;}
  }
  for(const b of host.querySelectorAll('button[data-op]'))b.onclick=()=>void action(b.dataset.op);
}
