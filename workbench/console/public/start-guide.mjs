import {releaseFor,releaseVersion,guideKey} from './release-notes.mjs';
// SPDX-License-Identifier: GPL-3.0-only
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {currentLanguage} from './workbench-language.mjs';
function sample(scope){
const canvas=scope.querySelector('canvas')
const render=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true})
render.setPixelRatio(Math.min(2,devicePixelRatio*1.5))
const scene=new T.Scene(),cam=new T.OrthographicCamera(-5,5,3,-3,.1,60),root=new T.Group()
scene.add(root)
const mat=(color)=>new T.MeshStandardMaterial({color,metalness:.04,roughness:.84})
const m=mat(0xcad1d4),panel=mat(0xaeb9bf),dark=mat(0x343d46),rubber=mat(0x222a31),hub=mat(0x788895),white=mat(0xe6ebec),select=mat(0xffac65)
function mesh(g,mt,x,y,z,p=root){let a=new T.Mesh(g,mt);a.position.set(x,y,z);a.receiveShadow=a.castShadow=true;p.add(a);return a}
function box(w,h,d,x,y,z,mt=m,r=.04,p=root){return mesh(new RoundedBoxGeometry(w,h,d,2,r),mt,x,y,z,p)}
function cyl(r,h,x,y,z,mt,axis='y',p=root){let a=mesh(new T.CylinderGeometry(r,r,h,40),mt,x,y,z,p);if(axis==='z')a.rotation.x=Math.PI/2;if(axis==='x')a.rotation.z=Math.PI/2;return a}
const side=[],stripe=new T.Group(),decal=new T.Group();root.add(stripe,decal)
box(4.95,.77,2.18,-.2,.92,0,hub,.16)
for(const s of [-1,1]){
 box(5.38,1.18,.56,-.18,.605,s*1.21,rubber,.29)
 box(5.15,.96,.035,-.18,.6,s*1.5,dark,.017)
 for(let i=0;i<6;i++){
  let x=-2.3+i*.85
  cyl(.405,.075,x,.552,1.52*s,rubber,'z')
  cyl(.333,.084,x,.552,1.562*s,panel,'z')
  cyl(.244,.03,x,.552,1.611*s,hub,'z')
  cyl(.122,.06,x,.552,1.633*s,m,'z')
 }
 for(let i=0;i<4;i++){box(.07,.18,.55,2.51,.37+.22*(i%4),s*1.21,dark,.01)}
 box(5.56,.13,.8,-.2,1.23,s*1.2,hub,.045)
 for(let i=0;i<4;i++){
  const x=-2.18+1.31*i
  const tile=box(1.283,.57,.15,x,1.185,1.56*s,panel,.045)
  if(s===1){side.push(tile);box(1.247,.11,.013,x,1.14,1.643,new T.MeshBasicMaterial({color:0xf58138}),.005,stripe)}
  for(let j of [-1,1])cyl(.029,.022,x+j*.49,1.36,s*1.643,hub,'z')
 }
}
box(5.34,.49,2.9,-.26,1.455,0,m,.105)
box(.87,.42,2.85,2.16,1.381,0,m,.1).rotation.z=-.38
box(2.88,.25,2.49,-.66,1.665,0,panel,.12)
cyl(1.07,.16,-.57,1.81,0,hub)
box(2.78,.85,2.16,-.57,2.265,0,m,.17)
box(2.45,.115,1.92,-.6,2.658,0,panel,.055)
cyl(.48,.09,-1.04,2.758,-.26,hub);cyl(.423,.073,-1.04,2.808,-.26,m)
box(.43,.157,.34,-.35,2.77,.46,m);box(.31,.079,.02,-.35,2.78,.637,dark)
box(.56,.61,.79,.881,2.301,0,panel,.112)
cyl(.245,.56,1.279,2.32,0,hub,'x')
cyl(.148,2.68,2.784,2.32,0,m,'x')
cyl(.186,.14,1.656,2.32,0,panel,'x')
cyl(.195,.46,4.101,2.32,0,panel,'x')
cyl(.127,.012,4.336,2.32,0,dark,'x')
for(let i=0;i<5;i++)box(.065,.045,1.9,-2.625+i*.111,1.714,0,hub,.018)
for(const s of [-1,1]){
 box(.27,.16,.39,2.29,1.648,s*1.095,hub)
 box(.032,.094,.274,2.434,1.649,s*1.095,white,.014)
}
const markMat=new T.MeshBasicMaterial({color:0xf67524})
for(const a of [-.19,.19]){
 let sh=new T.Shape();sh.moveTo(-.19,.26);for(const [x,y] of [[.035,.26],[.226,0],[.035,-.26],[-.19,-.26],[0,0]])sh.lineTo(x,y);sh.closePath()
 mesh(new T.ShapeGeometry(sh),markMat,-.57+a,2.28,1.086,decal)
}
scene.add(new T.HemisphereLight(0xf2f6ff,0xc0c1c4,1.54))
function light(x,y,z,v,color){const l=new T.DirectionalLight(color,v);l.position.set(x,y,z);scene.add(l);return l}
let sun=light(4,9,4,2.13,0xfff5e9)
light(-5,4,-3,1.67,0xc1dcff)
sun.castShadow=true;render.shadowMap.enabled=true;render.shadowMap.type=T.PCFSoftShadowMap
Object.assign(sun.shadow.camera,{left:-6,right:6,top:6,bottom:-6,near:.5,far:26})
sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.016;sun.shadow.bias=-.00012;sun.shadow.radius=4
let plane=new T.Mesh(new T.PlaneGeometry(60,60),new T.ShadowMaterial({opacity:.27}));plane.rotation.x=-Math.PI/2;plane.receiveShadow=true;scene.add(plane)
const tex=document.createElement('canvas');tex.width=tex.height=256
let ctx=tex.getContext('2d'),grad=ctx.createRadialGradient(128,128,0,128,128,128);grad.addColorStop(0,'#000c');grad.addColorStop(.58,'#0008');grad.addColorStop(1,'#0000');ctx.fillStyle=grad;ctx.fillRect(0,0,256,256)
let ao=mesh(new T.PlaneGeometry(8.7,5.45),new T.MeshBasicMaterial({map:new T.CanvasTexture(tex),transparent:true,depthWrite:false}),-.25,.002,0);ao.rotation.x=-Math.PI/2;ao.castShadow=ao.receiveShadow=false
let a=.64,b=.36,drag=null,mode=0
function draw(){
 const w=canvas.clientWidth,h=canvas.clientHeight;if(!h||!w)return
 const size=Math.max(mode===0?5.85:5.67,9.25*h/w)
 const x=.42;cam.position.set(x+Math.sin(a)*13,1.34+Math.tan(b)*13,Math.cos(a)*13)
 cam.lookAt(x,1.34,0);Object.assign(cam,{left:-size*w/h/2,right:size*w/h/2,top:size/2,bottom:-size/2});cam.updateProjectionMatrix()
 render.setSize(w,h,false);render.render(scene,cam)
 const t=scope.querySelector('.place')
 if(t){const p=new T.Vector3(-.57,2.28,1.086).project(cam)
 t.style.left=(canvas.offsetLeft+(p.x+1)*w*.5-19)+'px'
 t.style.top=(canvas.offsetTop+(1-p.y)*h*.5-19)+'px'}
}
canvas.onpointerdown=e=>{drag=[e.clientX,e.clientY,a,b];canvas.setPointerCapture(e.pointerId)}
canvas.onpointermove=e=>{if(!drag)return;a=drag[2]-(e.clientX-drag[0])*.01;b=Math.max(.08,Math.min(1.36,drag[3]+(e.clientY-drag[1])*.009));draw()}
canvas.onpointerup=canvas.onlostpointercapture=()=>drag=null
const paint=(step,state)=>{mode=step;a=step===3||step===5?.25:.66;b=step===3||step===5?.195:.368
decal.visible=step===0||step>3||step===3&&state
stripe.visible=step===0||step>=6
side.forEach(t=>t.material=step===5?select:panel)
draw()}
const observer=new ResizeObserver(draw);observer.observe(canvas)
return {paint,release(){observer.disconnect();scene.traverse(n=>{n.geometry?.dispose();n.material?.map?.dispose();n.material?.dispose()});render.dispose();render.forceContextLoss()}}


}
let opened=false;
export function guide(){
 if(opened)return;
 const lang=currentLanguage(),localData=([["What's new"],["Model","Import a vehicle","Choose File → Import model and select a format.","Try GLB here. Use the matching model and texture template for your vehicle."],["Images","Import a graphic","Open the asset library, choose Images and click Import.","A transparent PNG avoids a white box around the graphic."],["Decals","Place a turret marking","Select the graphic, choose Place decal and click the side of the turret.","You can also drag onto the model and use Transform to resize it."],["Create","Draw your own graphic","Open the asset editor. Create a transparent image and draw an arrow.","Export a PNG, import it as in step 2 and press Esc to return."],["UV layout","Work across four panels","Select the plates and open UV layout. Choose continuous panels.","Use shared edges for a connected plate or join panel edges for matching boundaries."],["Review","Check the seams","Preview on the model and rotate it to check alignment.","Apply as a new layer and save the project. You can edit the original artwork later."],["Export","Export for War Thunder","Hide references, choose game skin DDS under Export and check the template names.","Unzip the skin folder under UserSkins and refresh skins in the game."],["更新内容"],["モデル","車両を読み込む","ファイルからモデルの読み込みを選び、形式を指定します。","練習には GLB を使用します。実際の車両に合うモデルとテンプレートを用意してください。"],["画像","画像を取り込む","下の素材ライブラリから画像を選び、画像を読み込みます。","背景が透明な PNG なら白い枠が付きません。"],["配置","砲塔にマークを貼る","画像を選んでデカールを配置し、砲塔の側面をクリックします。","モデルにドラッグして配置し、変形で位置と大きさを調整できます。"],["作成","マークを描く","素材編集で透明な画像を作り、ブラシで矢印を描きます。","PNG で書き出し、手順 2 で読み込みます。Esc で戻ります。"],["UV 再展開","4 枚の板を 1 枚に","面を選択し、UV 再展開で複数パネルの連続展開を選びます。","つながった板には共有辺を、別の板には一致する辺の接続を使います。"],["仕上げ","継ぎ目を確認","モデルに仮貼りし、回転して帯の位置を確認します。","新しいレイヤーとして貼り付け、保存します。原稿は後で編集できます。"],["書き出し","ゲーム用に書き出す","参考レイヤーを隠し、DDS を選んでファイル名を確認します。","フォルダーを UserSkins に展開し、ゲームでリストを更新します。"]]),index=lang==='ja'?2:lang==='en'?1:0;
 const table=[["随时按","Press","いつでも"],["在「设置」里可以重看","Reopen in Settings","設定で再表示"],["关闭","to close","閉じる"],["绘制示例 · 一笔画过四块板","Draw across four panels","4 枚にまたがる帯"],["文件结构示意 · 未写入磁盘","Example only · no files saved","見本のみ・保存なし"],["可拖动旋转的灰色履带车简模","Drag the vehicle to rotate","ドラッグで回転"],["可自由跳转，按需学习","Choose any step","自由に選択できます"],["已选中 4 块侧板","4 panels selected","4 枚を選択"],["生成 4K 并导出","Export 4K","4K 書き出し"],["素材库　/　图片","Library / Images","素材 / 画像"],["游戏涂装 DDS","Game skin DDS","ゲーム用 DDS"],["已导入 GLB","GLB loaded","読み込み済み"],["在左侧新建图像","Create an image on the left","左で画像を作成"],["保存并开始绘制","Save and draw","保存して描く"],["涂装效果示意","Example","見本"],["画笔　　橙色","Brush · Orange","ブラシ · オレンジ"],["导出 PNG","Export PNG","PNG 書き出し"],["UV 再展开","UV layout","UV 再展開"],["多板连续展开","Panel layout","連続展開"],["在模型上试贴","Preview on model","仮貼り"],["包含材质贴图","Include maps","材質を含む"],["查看导出设置","Export settings","書き出し設定"],["载具配置文件","Configuration","構成ファイル"],["更新与入门","Getting started","はじめに"],["再展开预览","UV preview","プレビュー"],["已新建图层","Layer added","追加済み"],["贴为新图层","New layer","新規レイヤー"],["新手教程","Tutorial","チュートリアル"],["暂时跳过","Skip","スキップ"],["完成教程","Finish","終了"],["开始教程","Start","開始"],["拖动旋转","Drag to rotate","ドラッグで回転"],["导入模型","Import model","モデル読み込み"],["新建工程","New project","新規プロジェクト"],["暂无图片","No images","画像なし"],["导入图片","Import image","画像を読み込む"],["放置贴花","Place decal","デカール配置"],["点选炮塔","Pick turret","砲塔を選択"],["素材编辑","Asset editor","素材編集"],["新建图像","New image","新規画像"],["画出箭头","Draw arrow","矢印を描く"],["表面选择","Select faces","面選択"],["返回模型","Back to model","モデルに戻る"],["侧板色带","Side stripe","側面の帯"],["炮塔标记","Turret mark","砲塔マーク"],["练习载具","Example","練習"],["关闭教程","Close","閉じる"],["上一步","Back","戻る"],["下一步","Next","次へ"],["已放置","Placed","配置済み"],["已绘制","Drawn","描画済み"],["文件","File","ファイル"],["标记","Mark","マーク"],["颜色","Color","色"],["材质","Material","材質"]];
 const host=document.createElement('div');host.id='cm-intro';document.body.append(host);
 const root=host.attachShadow({mode:'open'});
 root.innerHTML="<style>\n*{box-sizing:border-box}:host{margin:0;font:14px/1.55 \"Segoe UI\",\"Microsoft YaHei UI\",\"Microsoft YaHei\",sans-serif;color:#eee;background:#191919;--accent:#ffac71;--line:#383838;color-scheme:dark}button{color:inherit;font:inherit;border:0;cursor:pointer;background:none;padding:0;white-space:nowrap}button:hover{background:#ffffff0f;color:white}button:focus-visible{outline:2px solid #ffb475;outline-offset:2px}svg{vertical-align:middle;flex-shrink:0}h1,h2,p{margin:0}button, .row{display:flex;align-items:center;gap:9px}button{justify-content:center;border-radius:7px;padding:8px 13px;font-size:14px}small{color:#999;font-size:12px}strong{font-weight:600}kbd{font:12px 'Segoe UI';color:#bbb;border:1px solid #515151;padding:1px 6px;border-radius:4px}\n#appbar{padding:0 14px;height:45px;background:#222;gap:20px;border-bottom:1px solid #111}#appbar button{margin-left:auto}#appbar .primary{margin:0;height:30px;background:#e2e2e2}\n#work{position:fixed;inset:45px 0 26px;display:grid;grid-template-columns:55px 1fr min(20vw,284px);color:#c7c7c7}.tools{padding:12px 4px;text-align:center;line-height:2;font-size:12px}.tools svg{margin:7px auto 0;display:block}.workspace{background:#2a2a2a;display:flex;flex-direction:column}.toolbar,.rhead{padding:9px 14px;font-size:13px;background:#222;border:1px solid #161616}.empty{flex:1;display:grid;place-items:center;background:linear-gradient(#ffffff0b 1px,transparent 1px),linear-gradient(90deg,#ffffff0b 1px,transparent 1px),radial-gradient(ellipse at top,#424242,#292929);background-size:39px 39px,39px 39px,100% 100%}.rhead{background:#242424}.props{background:#1f1f1f}.props p{padding:11px 17px;font-size:13px}.props .end{margin-top:23vh}\n#home{text-align:center;display:flex;flex-direction:column;align-items:center;gap:14px;max-width:100%;padding:20px}#home button{padding:11px 18px}#status{position:fixed;bottom:3px;left:12px;color:#aaa;font-size:12px}dialog{padding:0;border:1px solid #ffffff1f;border-radius:18px;color:#f3f3f3;background:#222;box-shadow:0 32px 96px #000a;max-width:calc(100vw - 26px);max-height:calc(100dvh - 24px)}dialog::backdrop{background:#0008;backdrop-filter:blur(2.5px)}#tutorial{width:1008px}#tutorial[open]{display:grid;grid-template-columns:198px 1fr}\naside{display:flex;flex-direction:column;background:#1b1b1b;border-right:1px solid #ffffff0d;padding:24px 13px 20px}.brand{font-size:18px;font-weight:650;letter-spacing:-.5px;gap:9px;margin:0 10px 29px}.brand em{font-style:normal;font-size:11px;letter-spacing:0;color:#c5c5c5;background:#353535;border-radius:5px;padding:1px 6px}\nnav button{justify-content:flex-start;width:100%;padding:10px 14px;color:#c9c9c9;gap:14px;height:42px;margin-bottom:3px;border-radius:8px}nav button span{font-size:12px;font-variant-numeric:tabular-nums;color:#858585;width:17px}nav .chosen{background:#363331;color:#fff;font-weight:600}nav .chosen span,nav .chosen svg{color:var(--accent)}nav label{display:block;padding:23px 14px 8px;color:#919191;font-size:12px}aside .bottom{margin-top:auto;color:#919191;padding:16px 10px 0;line-height:1.8;font-size:12px}#content{padding:30px 32px 21px;display:flex;flex-flow:column;min-width:0}.close{position:absolute;top:15px;right:16px;padding:7px;color:#bdbdbd}.eyebrow{color:var(--accent);font-size:13px;font-weight:600;min-height:21px;display:flex;align-items:center;gap:10px}.eyebrow i{width:3px;height:3px;border-radius:50%;background:currentColor}h1{font-weight:650;font-size:28px;letter-spacing:.2px;margin:6px 0 5px;line-height:1.45}#sub{color:#b9b9b9;font-size:14px;min-height:23px;line-height:1.6}#stage{position:relative;height:clamp(280px,38.5vh,358px);margin:21px 0 0;border-radius:12px;overflow:hidden;isolation:isolate;background:radial-gradient(ellipse at 56% 28%,#525b63 0%,#394148 52%,#30363b 100%);box-shadow:inset 0 0 0 1px #ffffff0d}\n#stage:before{position:absolute;content:\"\";inset:0;background-image:linear-gradient(#e9f0ff10 1px,transparent 1px),linear-gradient(90deg,#e9f0ff10 1px,transparent 1px);background-size:58px 58px;transform:perspective(290px) rotateX(59deg) translateY(25%) scale(1.75) rotateZ(-23deg);mask-image:radial-gradient(#000 0%,transparent 66%);z-index:-1}\ncanvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab}canvas:active{cursor:grabbing}#stage.short canvas{width:68%;left:31%}#overlay{position:absolute;inset:0;pointer-events:none}#overlay button{pointer-events:auto}.hint,.previewTag{position:absolute;display:flex;gap:6px;align-items:center;font-size:12px;color:#d8dce0;bottom:14px;right:17px;pointer-events:none}.previewTag{bottom:auto;top:16px;left:18px;right:auto;color:#ebedef;font-size:12px}.mini{position:absolute;top:50%;left:4.5%;transform:translateY(-50%);width:28%;min-width:145px;padding:14px;background:#212121f7;border:1px solid #ffffff18;box-shadow:0 12px 26px #12121233;border-radius:10px}.mini strong{display:block;font-size:13px;margin:0 0 12px 3px}.mini button,.mock{font-size:13px;justify-content:flex-start;width:100%;height:35px;padding:7px 10px;display:flex;gap:8px;align-items:center;margin-top:5px;border-radius:6px;color:#d8d8d8}.mini .action{color:#ffbc8b;background:#533e30;border:1px solid #d3935f}.mini .action:hover{background:#785038}.mini .checked{color:#c5e8cf;background:#31443a}.mini .sel{background:#393939}.tile{height:87px;display:grid;place-items:center;background:repeating-conic-gradient(#565656 0 25%,#484848 0 50%) 0 0/16px 16px;border-radius:6px;margin:10px 0}.tile svg{width:58px}.inset{position:absolute;inset:0 0 0 36%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:15px}.paper{background:repeating-conic-gradient(#f1f2f3 0 25%,#e1e3e5 0 50%) 0 0/32px 32px;display:grid;place-items:center;width:54%;aspect-ratio:1.22;border-radius:4px;box-shadow:0 15px 40px #0002}.paper svg{width:55%}.paper:not(.done) svg{opacity:.26;filter:grayscale(1)}.paper.done svg{filter:drop-shadow(0 8px 0 #d1d4d6)}.uv{width:88%;padding:30px 14px;background:#202830;border:1px solid #65717d;border-radius:8px}.uv svg{width:100%}.files{background:#1d252c;border:1px solid #ffffff21;border-radius:12px;padding:17px 28px;width:80%}.files .row{margin:9px 0;font-size:13px}.files span{color:#ffc38f;width:37px;font-size:11px;font-weight:700}.files hr{border:0;border-top:1px solid #ffffff20}\n#note{display:flex;gap:10px;color:#ccc;align-items:center;font-size:13px;min-height:62px;line-height:1.7}#note svg{color:var(--accent)}#note b{color:#f8f8f8;font-weight:550}footer{border-top:1px solid var(--line);display:flex;align-items:center;gap:10px;padding-top:17px;margin-top:auto}#back{margin-left:auto}.primary{background:#ffad73;color:#291807;font-weight:600;padding:9px 17px}.primary:hover{background:#ffc394;color:#291807}#progress{display:flex;gap:5px}#progress span{width:21px;height:3px;background:#484848;border-radius:2px}#progress span.active{background:var(--accent)}#settings{width:420px;padding:29px}#settings .row{width:100%;justify-content:space-between;margin-top:22px;background:#333;padding:14px}#settings p{font-size:13px;color:#bbb;margin-top:14px}\n@media(max-height:710px){#content{padding:19px 25px 17px}#stage{height:265px;margin-top:12px}#note{min-height:53px}nav button{height:37px}aside{padding-top:18px}.brand{margin-bottom:13px}}\n@media(max-width:810px){#tutorial[open]{display:block}aside{padding:9px 14px 5px}.brand{margin:3px 0 8px}nav{display:flex;overflow:auto}nav button{width:auto;gap:6px;height:36px;font-size:13px;padding:7px 10px}nav label,aside .bottom{display:none}#content{padding:14px 18px}h1{font-size:22px}#sub{font-size:13px}#stage{height:270px;margin-top:12px}#note{padding:8px 0}#appbar{overflow:hidden}#stage.short canvas{left:35%;width:64%}.mini{padding:10px;min-width:128px;left:2%}.mini button,.mock{font-size:12px;padding:6px}footer small{font-size:11px}#progress span{width:12px}}\n@media(max-width:550px){#work{display:flex}.workspace{width:100%}.tools,.props{display:none}#stage.short{height:335px}.short .mini{top:10px;left:10px;right:10px;width:auto;transform:none;display:flex;align-items:center;gap:5px;padding:8px;overflow:auto}.mini .tile{height:42px;width:56px;margin:0;flex-shrink:0}.tile svg{width:40px}.mini strong,.mini .mock{display:none}.mini button{margin:0;width:auto;flex-shrink:0}.short .inset{inset:65px 0 0}.paper{width:60%}#stage.short canvas{top:45px;height:85%;left:0;width:100%}.hint{bottom:7px;right:10px}footer{gap:3px}footer button{padding:8px 11px;font-size:13px}.close{top:8px}#progress span{width:8px}.files{width:94%}}\n .mini button{max-width:100%;white-space:normal}#tutorial{font-family:inherit} \n#release-list,.updates #sub,.updates #note,.updates #stage{display:none}\n.updates #content{height:min(650px,calc(100dvh - 28px));min-height:0}\n.updates #release-list{display:flex;flex-flow:column;flex:1;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;min-height:0;outline-offset:3px}\n.updates #release-list:focus-visible{outline:1px solid var(--accent)}\n#release-list article{display:flex;align-items:flex-start;gap:15px;padding:10px 8px 10px 1px;flex:1 0 auto}\n#release-list article+article{border-top:1px solid #ffffff0e}\n#release-list svg{color:var(--accent);margin-top:2px}\n#release-list h2{font-size:15px;font-weight:600;line-height:1.45;margin-bottom:3px}\n#release-list p{font-size:13px;line-height:1.55;color:#c4c4c4;overflow-wrap:anywhere}\n.updates footer{flex:none}\n@media(max-width:810px){.updates #content{height:calc(100dvh - 126px)}}\n@media(max-width:550px){.updates #progress{visibility:hidden;width:0}.updates h1{font-size:20px}}\n@media(min-width:811px) and (max-height:585px){.updates aside{height:calc(100dvh - 28px);overflow:auto}}\n</style><dialog id=\"tutorial\" aria-labelledby=\"title\"><aside><div class=\"brand row\"><span id=\"logo\"></span>Chromove<em></em></div><nav></nav><div class=\"bottom\">随时按 <kbd>Esc</kbd> 关闭<br>在「设置」里可以重看</div></aside>\n<section id=\"content\"><button class=\"close\" aria-label=\"关闭教程\"></button><div class=\"eyebrow\"></div><h1 id=\"title\"></h1><p id=\"sub\"></p>\n<div id=\"release-list\" tabindex=\"0\" role=\"region\" aria-labelledby=\"title\"></div><div id=\"stage\"><canvas aria-label=\"可拖动旋转的灰色履带车简模\"></canvas><div id=\"overlay\"></div></div><div id=\"note\"></div>\n<footer><div id=\"progress\"></div><button id=\"back\"></button><button id=\"next\" class=\"primary\"></button></footer></section></dialog>\n"
 let demo,paint;

 const $=s=>root.querySelector(s),modal=$('#tutorial')
const svg=(d,w=17)=>'<svg width="'+w+'" height="'+w+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>'
const logo='<svg viewBox="0 0 28 28" width="24" height="24"><path fill="#f8f8f8" d="M2 7 14 0l12 7-6 3.5L14 7l-6 3.5z"/><path fill="#f99446" d="M2 9l11 6.3V28L2 21.5z"/><path fill="#e17626" d="M15 15.3 26 9v6.5L20 19l6 1.9L15 28z"/></svg>'
$('#logo').innerHTML=logo
$('.brand em').textContent=releaseVersion
const x=svg('M6 6l12 12M6 18 18 6',19)
const arrow=svg('M4 12h16m-6-6 6 6-6 6')
const star=svg('M10 3Q10 11 2 12Q10 13 10 21Q11 13 19 12Q11 11 10 3ZM19 2v6m-3-3h6')
const tick=svg('M4 12l5 5L20 6')
const drag='<div class="hint">'+svg('M12 2a6 6 0 0 0-6 6v8a6 6 0 1 0 12 0V8a6 6 0 0 0-6-6M12 6v4',16)+'拖动旋转</div>'
const mark='<svg viewBox="0 0 150 90" fill="#f67524"><path d="M8 4h36l31 41-31 41H8l31-41zM69 4h36l31 41-31 41H69l31-41z"/></svg>'
const data=index?localData.slice((index-1)*8,index*8):[
 ['本次更新'],
 ['导入模型','先把载具放进工作台','打开「文件」里的「导入模型」，按文件后缀选择格式。','这里用 GLB 练习。做游戏涂装时，请准备对应载具的模型和贴图模板。'],
 ['导入素材','把一张图片放进素材库','展开底部「素材库」，切到「图片」，点「＋ 导入图片」。','试试透明底 PNG。这样贴到车上时，图案周围不会带白框。'],
 ['贴放素材','在炮塔上贴一个标记','选中素材，点「放置贴花」，再点炮塔侧面。','也能从素材库直接拖到模型上。用「变换」调整位置和大小。'],
 ['创作素材','自己画一个图案','打开「素材编辑」，点「新建图像」。新建透明画布，用画笔画出箭头。','画完导出透明 PNG，再按第 2 步导入。按 Esc 返回涂装。'],
 ['UV 再展开','把四块侧板摊成一张画布','用「表面选择」选中侧板，点「UV 再展开」，选择「多板连续展开」。','单块相连的板可选「沿共边展开」。分开的板可用「多板连续展开」，边缘重合时也可用「跨板接边展开」。'],
 ['完成设计','试贴一下，看看接缝','在设计稿里点「在模型上试贴」。转动模型，确认色带在相邻板件上对齐。','满意后点「贴为新图层」，再保存工程。原设计稿可以继续编辑。'],
 ['导出贴图','打包给《战争雷霆》使用','隐藏参考底图，打开「导出」里的「游戏涂装 DDS」，按游戏模板核对贴图名称。','将 ZIP 中的整个涂装文件夹解压到游戏的 <b>UserSkins</b>，再到游戏里刷新涂装。']
]
let page=0,phase=0
const key=guideKey
const jump=n=>{page=n;phase=0;show()}
$('nav').innerHTML=data.map(([s],i)=>(i===1?'<label>新手教程</label>':'')+'<button data-i="'+i+'">'+(i?'<span>0'+i+'</span>':star)+s+'</button>').join('')
$('nav').onclick=e=>{let b=e.target.closest('button');if(b)jump(+b.dataset.i)}
const mock=s=>'<div class="mock">'+s+'</div>',btn=(s,done=false)=>'<button class="'+(done?'checked':'action')+'">'+(done?tick:'')+s+'</button>'
const mini=(s,content)=>'<div class="mini"><strong>'+s+'</strong>'+content+'</div>'
const inset=s=>'<div class="inset">'+s+'</div>'
const tile='<div class="tile">'+mark+'</div>'
const paper='<div class="uv"><svg viewBox="0 0 392 125">'+[0,1,2,3].map(i=>'<g transform="translate('+(i*98+1)+' 26)"><rect width="93" height="70" rx="4" fill="#c5cdd3"/><circle cx="10" cy="10" r="2.5" fill="#67747e"/><circle cx="83" cy="10" r="2.5" fill="#67747e"/><path d="M0 39H93" stroke="#ff8135" stroke-width="13"/></g>').join('')+'</svg></div>'
const releaseIcons={
 surface:'M3 5q4-3 9 0t9 0v14q-4 3-9 0t-9 0zM3 12q4-3 9 0t9 0M12 5v14',
 preview:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 erase:'M3 14 14 3l7 7-10 10H9zM8 9l7 7m-5 4h11',
 elements:'M7 3l5 8H2zM3 15h7v6H3zM21 17.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M17 3v7m-3.5-3.5h7',
 panels:'M2 5h20v14H2ZM9 5v14m6-14v14',
 camera:'M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 update:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5'
}
function renderRelease(){
 const items=releaseFor(releaseVersion,lang)
 const list=$('#release-list')
 $('.eyebrow').innerHTML=star+data[0][0]
 $('#title').textContent='Chromove '+releaseVersion
 list.replaceChildren()
 for(const {icon,title,text} of items){
  const row=document.createElement('article'),body=document.createElement('div')
  const head=document.createElement('h2'),desc=document.createElement('p')
  row.innerHTML=releaseIcons[icon]?svg(releaseIcons[icon],20):star
  head.textContent=title;desc.textContent=text
  body.append(head,desc);row.append(body);list.append(row)
 }
 if(!items.length)list.textContent=['此版本暂无更新说明。','No release notes for this version.','このバージョンの更新情報はありません。'][index]
 list.scrollTop=0
 const count=document.createElement('small')
 count.textContent=[items.length+' 项更新',items.length+' changes',items.length+' 件の更新'][index]
 $('#progress').replaceChildren(count)
 $('#back').textContent=['新手教程','Start tutorial','チュートリアル'][index]
 $('#next').textContent=['我知道了','Got it','閉じる'][index]
}
function show(){
 const [label,title,sub,note]=data[page],f=phase
 root.querySelectorAll('nav button').forEach((el,i)=>{el.classList.toggle('chosen',i===page);el.setAttribute('aria-current',i===page?'step':'false')})
 modal.classList.toggle('updates',!page)
 if(page){
 if(!demo)try{demo=sample(root);paint=demo.paint}catch(err){console.warn('Guide preview',err.message)}
 $('.eyebrow').innerHTML=page+' / 7 <i></i> '+label
 $('#title').textContent=title;$('#sub').textContent=sub
 $('#note').innerHTML=svg('M9 18h6M10 21h4M9 15c0-3-4-3-4-7a7 7 0 1 1 14 0c0 4-4 4-4 7z')+'<div>'+note+'</div>'
 $('#progress').innerHTML=Array.from({length:7},(_,k)=>'<span class="'+(k<page?'active':'')+'"></span>').join('')
 $('#back').textContent=page===1?data[0][0]:'上一步'
 $('#next').innerHTML=page===7?'完成教程 '+tick:'下一步'+arrow
 const overlays=[
 '',
 mini('文件',mock('新建工程')+'<div class="mock sel">导入模型　›</div>'+btn(f?'已导入 GLB':'GLB',f)+mock('glTF')+mock('OBJ')),
 mini('素材库　/　图片',f?tile+btn('标记.png',true):'<div class="tile" style="background:#2e2e2e;color:#999">暂无图片</div>'+btn('＋ 导入图片')),
 mini('素材库　/　图片',tile+btn(f===0?'放置贴花':f===1?'点选炮塔':'已放置',f===2)),
 mini('素材编辑',btn(f===0?'新建图像':f===1?'画出箭头':'已绘制',f===2)+mock('画笔　　橙色')+mock('导出 PNG'))+inset(f?'<div class="paper '+(f===2?'done':'')+'">'+mark+'</div>':'<div style="color:#dde1e4">在左侧新建图像</div>'),
 mini(f?'UV 再展开':'表面选择',f?'<div class="mock sel">多板连续展开</div>'+mock('4096 px')+btn(f===1?'保存并开始绘制':'返回模型'):mock('已选中 4 块侧板')+btn('UV 再展开'))+(f?inset(f===1?paper.replaceAll('#ff8135','transparent')+'<span>再展开预览</span>':paper+'<span>绘制示例 · 一笔画过四块板</span>'):''),
 mini('在模型上试贴',f?'<div class="mock sel">◉　侧板色带</div>'+mock('◉　炮塔标记')+btn('已新建图层',true):btn('贴为新图层')),
 mini('游戏涂装 DDS',mock('☑　包含材质贴图')+btn(f?'查看导出设置':'生成 4K 并导出'))+(f?inset('<div class="files"><strong>练习载具.zip</strong><hr><div class="row"><span>DDS</span>body_c.dds　颜色</div><div class="row"><span>DDS</span>body_n.dds　材质</div><div class="row"><span>BLK</span>载具配置文件</div></div><small style="color:#dde2e6">文件结构示意 · 未写入磁盘</small>'):'')
 ]
 $('#stage').className='short'
 const visible=!(page===4||page===5&&f||page===7&&f||page===1&&!f)
 $('canvas').style.visibility=visible?'visible':'hidden'
 $('#overlay').innerHTML=overlays[page]+(visible?drag:'')+(page===1&&!f?inset('<div style="text-align:center;color:#dde1e4">'+svg('M12 2 2 7v10l10 5 10-5V7ZM2 7l10 5 10-5M12 12v10',60)+'<p style="margin-top:14px">练习载具.glb</p></div>'):'')
 if(page===3&&f===1)$('#overlay').innerHTML+='<button class="place" style="position:absolute;left:56%;top:26%;width:38px;height:38px;border-radius:100%;background:#f7812e;border:3px solid white;box-shadow:0 0 0 9px #ff812847;font-size:23px" aria-label="贴到炮塔">+</button>'
 }
 if(index){
 const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 while(walker.nextNode()){
 const n=walker.currentNode;if(n.parentNode.tagName==='STYLE'||n.parentElement?.closest('#release-list'))continue;
 let s=n.nodeValue;for(const row of table)s=s.replaceAll(row[0],row[index]);if(n.nodeValue!==s)n.nodeValue=s;
 }
 for(const e of root.querySelectorAll('[aria-label]')){const row=table.find(t=>e.getAttribute('aria-label')===t[0]);if(row)e.setAttribute('aria-label',row[index])}
 }
 if(page)paint?.(page,f===2);else renderRelease()
 const nav=$('nav'),item=$('.chosen');if(nav.scrollWidth>nav.clientWidth)nav.scrollLeft+=item.getBoundingClientRect().left-nav.getBoundingClientRect().left-(nav.clientWidth-item.offsetWidth)/2
}
$('#overlay').onclick=e=>{if(!e.target.closest('button'))return;phase=(phase+1)%([3,4,5].includes(page)?3:2);show()}
function close(){try{localStorage.setItem(key,'yes')}catch{} modal.close()}
function openGuide(){modal.showModal();jump(0);$('#next').focus({focusVisible:false})}
$('#next').onclick=()=>!page||page===7?close():jump(page+1)
$('#back').onclick=()=>page?jump(page-1):jump(1)
 const c=modal.querySelector('.close');c.innerHTML=x;c.onclick=close;
 modal.oncancel=e=>{e.preventDefault();close()};
 modal.onkeydown=e=>{e.stopPropagation();if(e.key==='ArrowRight'&&page<7)jump(page+1);if(e.key==='ArrowLeft'&&page)jump(page-1)};
 modal.onclose=()=>{opened=false;demo?.release();host.remove()};
 openGuide();opened=true;
}

