import {faces} from './element-fonts.mjs';
// SPDX-License-Identifier: GPL-3.0-only
// Draw in local coordinates. Color and text are inputs, never paths to external assets.
import {color,integer,def,draw,tau,polar,radial} from './element-patterns.mjs';
const names=(s,n)=>s.split('|').map(t=>t+' '+String(n+1).padStart(2,'0')).join('|');
const tones={base:color('#20304A'),accent:color('#E66545'),ink:color('#F3E2BF')};
const font={type:'choice',default:'plexMono',choices:['plexMono','sourceHan',...Object.keys(faces)]};
const lineText=(s,n=24)=>({type:'text',default:s,maxLength:n});
const families=[];
const variant=(cat,label,i,view,params,tag)=>families.push(def(cat+'-'+i,cat,label,view,params,tag));
const ink={ink:tones.ink};
const shapes=['正多边形|Polygon|多角形','星芒|Star|星','切角板|Clipped panel|角切りパネル','盾形|Shield|盾','导向箭头|Arrow|矢印','楔形|Wedge|くさび','角标|Corner|コーナー','十字|Cross|十字'];
for(let i=0;i<40;i++)variant('shape',names(shapes[Math.floor(i/5)],i%5),i,[1000,1000],ink,['几何','shape','図形']);
function geometry(i,d,{ink:c}){
 const k=i%5,j=Math.floor(i/5),z=100+k*75;
 if(j===0)d.poly(radial(500,500,485,k+3),c);
 if(j===1)d.poly(radial(500,500,485,2*(k+4),-tau/4,.4+.035*k),c);
 if(j===2){
  const a=[1,3,5,7,15][k],p=[];
  for(let t=0;t<4;t++){
   const x=[40,960,960,40][t],y=[160,160,840,840][t],dx=t===0||t===3?1:-1,dy=t<2?1:-1;
   if(a&(1<<t))p.push(...(t%2?[[x+dx*136,y],[x,y+dy*136]]:[[x,y+dy*136],[x+dx*136,y]]));else p.push([x,y]);
  }d.poly(p,c);
 }
 if(j===3)d.poly([[100,100],[500,20+k*38],[900,100],[900,815-z],[735,795],[500,980],[265,795],[100,815-z]],c);
 if(j===4)d.poly([[30,500-z*.5],[490,500-z*.5],[490,75],[975,500],[490,925],[490,500+z*.5],[30,500+z*.5]],c);
 if(j===5)d.poly([[40,800],[z,200],[960,200],[970-z*1.5,800]],c);
 if(j===6)d.poly([[70,70],[930,70],[930-z/2,70+z],[70+z,70+z],[70+z,930-z/2],[70,930]],c);
 if(j===7){d.rect(500-z/2,45,z,910,c);d.rect(45,500-z/2,910,z,c);}
}
const strips=['双轨|Twin rails|二重線','赛道|Track|トラック','闪电|Lightning|稲妻','断续|Dashes|破線','阶梯|Steps|ステップ','尾迹|Slipstream|航跡'];
for(let i=0;i<30;i++)variant('line',names(strips[Math.floor(i/5)],i%5),i,[1000,240],{base:tones.accent,accent:tones.ink},['lines','色带','ストライプ']);
function stripes(i,d,{base:b,accent:c}){
 const k=i%5,j=Math.floor(i/5),a=36+k*31;
 if(j===0)for(const y of [32,148])d.poly([[a,y],[995,y],[995-a,y+60],[5,y+60]],y===32?c:b);
 if(j===1){d.rect(0,30,1000,180,b);d.rect(0,70,1000,14,c);d.rect(0,160,1000,12,c);for(let m=0;m<=k;m++)d.rect(840-m*130,90,70,60,c,-20)}
 if(j===2)d.poly([[0,166],[340+a,12],[510+a,100],[1000,8],[660-a,224],[500-a,130],[0,233]],b);
 if(j===3){const n=4+k*2,w=1000/n;for(let t=0;t<n;t++)d.rect(w*t+4,55,w*.68,130,t%3?c:b)}
 if(j===4){const n=5+k*2,w=1000/n;for(let t=0;t<n;t++){const h=20+195*(t+1)/n;d.rect(t*w+5,225-h,w-10,h,t===n-1?b:c)}}
 if(j===5)for(let t=0;t<3;t++)d.poly([[0,36+74*t],[1000-a*t,15+74*t],[955-a*t,68+74*t]],t===1?b:c);
}
const decor=['重瓣花|Rosette|八重花','罗盘|Compass|羅針盤','光环|Halo|光輪','羽翼|Wings|翼','麦穗|Laurel|月桂','放射星|Flare|光芒','坐标盘|Dial|目盛盤','雪晶|Crystal|雪晶','菱格|Lattice|菱格子','扇骨|Fan|扇'];
for(let i=0;i<80;i++)variant('decor',names(decor[Math.floor(i/8)],i%8),i,[1000,1000],{base:tones.ink,accent:tones.accent},['motif','纹样','装飾']);
function ornament(i,d,{base:b,accent:c}){
 const j=Math.floor(i/8),k=i%8,n=5+k,pt=(r,a)=>polar(500,500,r,a);
 const ring=(r,t,count,offset=0)=>{
   const loop=(radius)=>Array.from({length:count+1},(_,u)=>pt(radius,(tau-.0001)*u/count+offset));
   d.poly([...loop(r+t/2),...loop(r-t/2).reverse()],b);
 };
 if(j===0){
  for(let u=0;u<n;u++){const a=u*tau/n;d.dot(...pt(252,a),222,340/Math.sqrt(n),b,a*360/tau);d.dot(...pt(205,a),130,25,c,a*360/tau)}
  d.dot(500,500,110,110,c);d.dot(500,500,55,55,b);
 }else if(j===1){
  ring(300,13,40);
  for(let u=0;u<n;u++){const a=u*tau/n-tau/4;d.poly([pt(60,a),pt(180,a-1.6/n),pt(475,a),pt(180,a+1.6/n)],u?b:c)}
  d.dot(500,500,45,45,b);
 }else if(j===2){
  ring(420,18,44);ring(265,8,36);
  for(let u=0;u<n;u++){const a=u*tau/n;d.poly(radial(...pt(335,a),48,4,a),u%2?b:c)}
 }else if(j===3){
  for(const sign of [-1,1])for(let u=0;u<n;u++){
   const y=270+470*u/n,x=450-320*u/n;
   d.poly([[500+sign*28,y],[500+sign*x,y-185],[500+sign*x*.81,y-87],[500+sign*28,y+285/n]],u?b:c);
  }
 }else if(j===4){
  for(const sign of [-1,1])for(let u=0;u<n;u++){
   const a=tau*.25+sign*(.2+u*2.6/n);
   d.dot(...pt(375,a),100,195/n,b,(a+sign*1.05)*360/tau);
  }d.poly(radial(500,500,128,10,-tau/4,.4),c);
 }else if(j===5){
  d.poly(radial(500,500,470,2*n,-tau/4,.23),b);d.poly(radial(500,500,260,2*n,Math.PI/n-tau/4,.22),c);
 }else if(j===6){
  for(let u=0;u<n*3;u++){const a=tau*u/(n*3);d.line(pt(u%3?390:280,a),pt(470,a),u%3?14:28,u%3?b:c)}
  d.dot(500,500,55,55,b);
 }else if(j===7){
  for(let u=0;u<n;u++){
   const a=tau*u/n;d.line(pt(0,a),pt(472,a),25,b);
   for(const sign of [-1,1])d.line(pt(224,a),pt(397,a+sign*1.75/n),18,c);
  }
 }else if(j===8){
  const s=820/n;
  for(let u=0;u<n;u++)for(let v=0;v<n;v++)if((u+v)%2===0&&Math.abs(u-(n-1)/2)+Math.abs(v-(n-1)/2)<n*.72)d.poly(radial(90+(u+.5)*s,90+(v+.5)*s,s*.74,4,0),(u+v)%4?b:c);
 }else{
  const c0=[500,810];
  for(let u=0;u<n;u++){const a=-2.4+u*1.66/(n-1);d.line(c0,polar(...c0,626,a),18,b);d.dot(...polar(...c0,630,a),28,28,c)}
  d.dot(...c0,60,60,c);
 }
}

// Decorative labels for artwork. They are not certified safety signage.
const groups=['航空|Air|航空','甲板|Deck|甲板','车辆|Vehicle|車両','检修|Service|整備','电气|Electrical|電気','警示|Caution|注意','编号|Identity|番号','方向|Direction|方向','运输|Handling|輸送','仪表|Instrument|計器'];
const legends=[
'RESCUE|INTAKE|NO STEP|JET BLAST|CANOPY|WING FOLD|FLAP|PILOT|EXHAUST|NO PUSH',
'PORT|STARBOARD|BOW|STERN|WATERLINE|DECK EDGE|MOORING|ANCHOR|LIFT|BRIDGE',
'TOW|DIESEL|TRACK|HATCH|ENGINE|SPARE|BRAKE|TRAILER|DRIVER|VENT',
'ACCESS|OPEN|CLOSE|LATCH|FILTER|FLUID|INSPECT|PANEL|SEAL|OIL',
'POWER|GROUND|BATTERY|FUSE|OUTLET|INPUT|OUTPUT|RESET|SWITCH|BUS',
'CAUTION|WARNING|KEEP CLEAR|HOT|MOVING PART|FRAGILE|HIGH VOLTAGE|LIMIT|RESTRICTED|KEEP DRY',
'UNIT 021|SERIAL 04|GROUP A|SEC 07|BLOCK 16|TYPE 09|TEAM 02|BAY 01|ZONE D|REV 03',
'UP|DOWN|FORWARD|AFT|LEFT|RIGHT|ROTATE|ALIGN|CENTER|FRONT',
'LOAD|WEIGHT|HOOK|SLING|JACK|SECURE|TIE DOWN|STOW|BALANCE|CARGO',
'RADAR|SENSOR|LASER|CAMERA|LIGHT|ANTENNA|PROBE|OPTICS|BEACON|MONITOR'
].flatMap(g=>g.split('|'));
const markTags=['飞机 进气 救援 机翼 禁踩 aircraft','船舶 舷 水线 ship','陆战 载具 牵引 坦克 tank','维护 维修 检查 maintenance','电压 电源 power','危险 注意 hazard','序列 数字 编号 code','箭头 指向 arrow','起吊 搬运 重量 cargo','雷达 设备 光学 sensor'];
for(const [i,s] of legends.entries()){
 const g=Math.floor(i/10);
 variant('mark',groups[g].split('|').map(t=>t+' · '+s).join('|'),i,[1000,272],{text:lineText(s),...tones,font},['标识','label','stencil','industrial',markTags[g]]);
}
function mark(i,d,v){
 const group=Math.floor(i/10),k=i%10,{base:b,accent:c,ink:f}=v;
 const W=(s,x,y,w,h,color)=>d.word(s,x,y,w,h,color,v.font,2);
 const arrow=(x,y,dir,color)=>{
  const points=[[-74,-22],[2,-22],[2,-65],[81,0],[2,65],[2,22],[-74,22]];
  d.poly(points.map(([a,b])=>[x+Math.cos(dir)*a-Math.sin(dir)*b,y+Math.sin(dir)*a+Math.cos(dir)*b]),color);
 };
 if(group===0){
  d.poly([[0,136],[136,12],[996,12],[996,260],[136,260]],c);
  arrow(183,136,Math.PI,b);W(v.text,292,48,658,176,b);
 }else if(group===1){
  d.rect(0,0,1000,272,b);d.rect(12,12,976,248,f);d.rect(25,25,950,222,b);
  for(let j=0;j<3;j++)d.rect(60,77+j*48,120,20,j===1?c:f);
  W(v.text,208,60,724,150,f);
 }else if(group===2){
  d.rect(0,0,224,272,f);d.rect(234,0,766,272,b);W(String(k+1).padStart(2,'0'),10,40,204,190,b);
  W(v.text,262,52,700,168,f);d.rect(265,230,680,9,c);
 }else if(group===3){
  d.rect(10,10,980,252,f);d.rect(24,24,952,224,b);
  for(const x of [60,940])for(const y of [60,212])d.dot(x,y,13,13,f);
  W(v.text,104,50,792,172,f);
 }else if(group===4){
  d.rect(0,0,1000,272,b);
  d.poly([[140,20],[60,152],[119,152],[74,252],[215,110],[155,110],[205,20]],c);
  d.rect(259,38,8,196,f);W(v.text,298,52,670,168,f);
 }else if(group===5){
  d.rect(0,0,1000,272,c);d.poly([[144,22],[27,241],[261,241]],b);
  d.rect(130,96,28,76,c);d.dot(144,202,15,15,c);
  W(v.text,284,46,690,184,b);
 }else if(group===6){
  d.rect(0,0,1000,272,f);
  for(let j=0;j<18;j++)d.rect(23+j*12,30,3+(j*j+3*k+j*k)%8,212,b);
  W(v.text,256,36,706,200,b);
 }else if(group===7){
  d.rect(0,10,1000,252,b);d.rect(0,10,232,252,c);
  arrow(116,136,[-.25,.25,0,.5,.5,0,.125,-.125,0,-.25][k]*tau,b);
  W(v.text,261,38,714,196,f);
 }else if(group===8){
  d.rect(0,0,1000,272,b);
  for(const x of [0,832])for(let u=0;u<3;u++)d.poly([[x,76+u*90],[x+55,u*90],[x+164,u*90],[x+109,76+u*90]],c);
  W(v.text,180,44,636,184,f);
 }else{
  d.rect(0,0,1000,272,b);
  for(let u=0;u<9;u++){const a=tau*u/9;d.line(polar(138,136,59,a),polar(138,136,108,a),12,f)}
  d.dot(138,136,37,37,c);W(v.text,280,45,682,182,f);
 }
}
const sets=['编辑编号|Folio|整理番号','无边标题|Masthead|見出し','分区铭牌|Division|区分','赛道字标|Racing|レーシング','框线组合|Keyline|枠組み','叠印字标|Overprint|重ね刷り','角标索引|Register|見当','断层标题|Split title|分割見出し'];
const pairs=[['ORBIT','STUDIO'],['NORTH','SERIES'],['VECTOR','DESIGN'],['AXIS','SPECIAL'],['ECHO','EDITION']];
for(let i=0;i<40;i++)variant('component',names(sets[Math.floor(i/5)],i%5),i,[1000,360],{text:lineText(pairs[i%5][0]),subtitle:lineText(pairs[i%5][1]),serial:lineText(String(i+1).padStart(2,'0'),8),...tones,font:{...font,default:['BigShoulders','Tektur','Outfit','GeistMono','CrimsonPro'][i%5]}},['组合','排版','editorial','typography']);
function compose(i,d,v){
 const j=Math.floor(i/5),k=i%5,{base:b,accent:c,ink:f,text:t,subtitle:u,serial:s}=v;
 const type=(str,x,y,w,h,color=f,tracking=1,weight=700)=>d.word(str,x,y,w,h,color,v.font,tracking,1,weight);
 const tag=(x,y)=>{for(let m=0;m<=k;m++)d.rect(x+m*28,y,14,46,c,16)};
 if(j===0){d.rect(0,0,1000,360,b);type(s,24,20,290,312,c);d.rect(330,30,6,300,f);type(t,360,36,600,168);type(u,355,218,610,80,f,5+k*3,400);tag(798,306)}
 if(j===1){type(t,0,0,1000,228,f,k*4);d.rect(0,238,1000,11,c);type(s,0,265,132,82,c);type(u,150,263,680,86);tag(837,278)}
 if(j===2){d.rect(0,0,1000,360,b);d.rect(0,0,1000,95,f);type(u,20,12,690,70,b,8);type(s,780,12,200,70,b);type(t,28,105,884,238);d.rect(948,110,26,120+k*26,c)}
 if(j===3){d.poly([[0,320],[148,25],[1000,25],[846,320]],b);for(let m=0;m<=k;m++)d.rect(160+m*35,59,20,215,c,24);type(t,300,50,562,168);type(u,285,227,470,75,c);type(s,775,220,110,80)}
 if(j===4){d.rect(2,2,996,356,c);d.rect(16,16,968,328,b);d.rect(698,20,12,320,c);type(s,730,55,222,249);type(t,45,27,615,180);type(u,45,227,615,85,c,k*4)}
 if(j===5){type(t,20+k*9,30+k*8,914,200,c);type(t,0,0,914,200);type(u,36,268,625,76,f,8);type(s,795,250,191,97);d.rect(670,270,105,48,c)}
 if(j===6){for(const x of [48,950])for(const y of [46,314]){d.rect(x-38,y-5,76,10,c);d.rect(x-5,y-38,10,76,c)}type(t,92,78,816,204);type(u,115,10,456,66,f,6);type(s,777,279,116,70);tag(170,289)}
 if(j===7){d.rect(0,0,1000,222,b);type(t,15,14,962,200,f,k*3);d.rect(0,234,700,126,c);type(u,28,254,655,88,b);type(s,732,242,250,108,c)}
}
const titles=['双重偏移|Offset|ずらし','双线标题|Rules|罫線','透明重叠|Echo|残像','反白标题|Reversed|白抜き','斜切标题|Slashed|斜線'];
for(let i=0;i<20;i++)variant('type',names(titles[Math.floor(i/4)],i%4),i,[1000,300],{text:lineText('ORBIT'),font:{...font,default:Object.keys(faces)[i%16]},ink:tones.ink,accent:tones.accent,tracking:integer((i%4)*5,0,20),opacity:integer(100,5,100)},['字母','标题','title','lettering']);
function lettering(i,d,v){
 const j=Math.floor(i/4),k=i%4,{ink,accent}=v;
 const word=(x,y,w,h,c=ink,alpha=1)=>d.word(v.text,x,y,w,h,c,v.font,v.tracking,alpha*v.opacity/100);
 if(j===0){word(20+12*k,24+10*k,935,238,accent);word(0,0,935,238)}
 if(j===1){d.rect(0,10,1000,9+k*6,accent);d.rect(0,278-k*6,1000,9+k*6,accent);word(22,48,956,204)}
 if(j===2){word(0,0,905,148,accent,.28);word(44,73,905,148,ink,.58);word(92,146,905,148)}
 if(j===3){d.rect(0,0,1000,300,accent);word(25,20+k*10,950,255-k*20)}
 if(j===4){for(let m=0;m<=k;m++)d.rect(60+34*m,32,16,236,accent,17);word(216,16,775,268)}
}
export const presets=families;
export function renderPreset(p,v){
 const d=draw(),i=Number(p.recipe.split('-').at(-1));
 ({shape:geometry,line:stripes,decor:ornament,mark,component:compose,type:lettering})[p.category](i,d,v);
 return d.nodes;
}
