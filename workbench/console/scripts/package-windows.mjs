import {execFileSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {createReadStream} from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {registry} from 'playwright-core/lib/server/registry/index';
import {stageReleaseDemo} from './release-demo.mjs';
import {paintKernelName,paintToolsName} from '../paint-tools.mjs';
import metadata from '../release-support/windows/app.json' with {type:'json'};
import {windowsSigning} from './windows-signing.mjs';
import {windowsMenuIcons} from './windows-menu-icons.mjs';
import {APP_VERSION,PACKAGE_VERSION,DISPLAY_VERSION} from '../public/app-version.mjs';
import {signingKey} from './update-release.mjs';
import {checkRelease} from './check-release.mjs';
import {generateDesktopUpdate} from './windows-desktop-update.mjs';
import {stagePlugins} from './stage-wt-plugins.mjs';
import {stageWorkbench} from './stage-workbench.mjs';
import {verifyWindowsPreview} from './verify-windows-preview.mjs';
import {Data,NtExecutable,NtExecutableResource,Resource} from 'resedit';

const root=path.resolve(import.meta.dirname,'..');
const releaseNotes=checkRelease();
const signing=process.env.CHROMOVE_UPDATE_KEY?await signingKey(process.env.CHROMOVE_UPDATE_KEY):null;
if(!signing)console.warn('未配置 CHROMOVE_UPDATE_KEY，本次构建禁用在线更新');
const output=path.resolve(process.env.ARACHNE_PACKAGE_OUTPUT_DIR||path.join(root,'release'));
const cache=path.resolve(process.env.ARACHNE_WIN_RUNTIME_CACHE||path.join(os.tmpdir(),'arachne-windows-runtime'));
const baseName=metadata.productName+'-'+PACKAGE_VERSION+'-windows-x64';
const electron='45.3.0';
const electronArchive=['electron-v'+electron+'-win32-x64.zip','https://github.com/electron/electron/releases/download/v'+electron+'/',
  'b43b532e712a4323f4224627b73808a039c9769fdf7ba1dbc3cb49c1dbfa350b'];
const write=async(file,value)=>{await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,JSON.stringify(value,null,2)+'\n');};
const copy=async(from,to)=>{await fs.mkdir(path.dirname(to),{recursive:true});await fs.copyFile(from,to);};
const tree=(from,to)=>fs.cp(from,to,{recursive:true,filter:file=>!['.DS_Store','__pycache__'].includes(path.basename(file))&&!file.endsWith('.pyc')});
const exists=file=>fs.access(file).then(()=>true,()=>false);
const run=(file,args,options={})=>execFileSync(file,args,{cwd:root,windowsHide:true,stdio:'inherit',...options});
async function hash(file){
  const digest=createHash('sha256');
  for await(const bytes of createReadStream(file))digest.update(bytes);
  return digest.digest('hex');
}

async function download([name,url,expected]){
  const file=path.join(cache,name);
  if(await exists(file)){
    if(await hash(file)===expected)return file;
    throw Error('Cached archive checksum mismatch: '+file);
  }
  const pending=file+'.'+randomUUID()+'.tmp';
  try{
    run(process.platform==='win32'?'curl.exe':'curl',
      ['--fail','--location','--retry','2','--max-time','900','--output',pending,url+name]);
    if(await hash(pending)!==expected)throw Error('Archive checksum mismatch: '+name);
    await fs.rename(pending,file);
    return file;
  }finally{await fs.rm(pending,{force:true});}
}

await fs.mkdir(output,{recursive:true});
await fs.mkdir(cache,{recursive:true});
const destination=path.join(output,baseName),zip=destination+'.zip';
if(await exists(destination)||await exists(zip))throw Error('Windows release already exists: '+destination);
const staging=await fs.mkdtemp(path.join(output,'.windows-'));
try{
  const electronZip=await download(electronArchive);
  const host=path.join(staging,'host-tools');
  run('cargo',['run','--locked','--quiet','--manifest-path','native-paint/build-tools/Cargo.toml','--','native',host]);
  const hostKernel=path.join(host,paintKernelName()),hostTool=path.join(host,paintToolsName());
  const bundle=path.join(staging,baseName),resources=path.join(bundle,'resources');
  const extract=(file,target)=>run(hostTool,['unpack-release',file,target]);
  extract(electronZip,bundle);
  await fs.rm(path.join(resources,'default_app.asar'),{force:true});

  const renderBrowser=process.env.ARACHNE_PACKAGE_WIN_BROWSER||
    path.dirname(registry.findExecutable('chromium-headless-shell').executablePath());
  if(!await exists(path.join(renderBrowser,'chrome-headless-shell.exe')))
    throw Error('请先安装 Windows Chromium Headless Shell，跨平台构建可设置 ARACHNE_PACKAGE_WIN_BROWSER');
  await tree(renderBrowser,path.join(resources,'runtime/browser'));
  const workspace=path.join(resources,'workspace');
  await stageWorkbench(workspace);
  const consoleOut=path.join(workspace,'workbench/console');
  const nativeWindows=process.platform==='win32'&&process.arch==='x64';
  if(nativeWindows){
    await copy(hostKernel,path.join(consoleOut,paintKernelName()));
    await copy(hostTool,path.join(consoleOut,paintToolsName()));
  }else{
    const kernel=process.env.ARACHNE_WINDOWS_PAINT_KERNEL;
    if(!kernel)throw Error('跨平台打包需要设置 ARACHNE_WINDOWS_PAINT_KERNEL，指向已构建的 Windows x64 原生库');
    await copy(kernel,path.join(consoleOut,paintKernelName('win32')));
    const tools=paintToolsName('win32'),tool=path.join(path.dirname(kernel),tools);
    if(!await exists(tool))throw Error('Windows x64 原生库旁缺少 '+tools+'，请重新构建原生组件');
    await copy(tool,path.join(consoleOut,tools));
  }
  const cliSource=nativeWindows?host:path.dirname(process.env.ARACHNE_WINDOWS_PAINT_KERNEL);
  await copy(path.join(cliSource,'arachne.exe'),path.join(bundle,'bin','arachne.exe'));
  await copy(path.join(root,'release-support/windows/Install-CLI.ps1'),path.join(bundle,'Install-CLI.ps1'));
  const helpers=nativeWindows?host:path.dirname(process.env.ARACHNE_WINDOWS_PAINT_KERNEL);
  for(const name of ['chromove-hd-preview.exe','d3-uv-mask.exe'])
    await copy(path.join(helpers,name),path.join(consoleOut,name));
  await verifyWindowsPreview(path.join(helpers,'chromove-hd-preview.exe'),workspace);
  const inputs=await stageReleaseDemo(workspace,hostTool);
  for(const name of ['Rust-LICENSE-APACHE.txt','Rust-LICENSE-MIT.txt','Rust-PNG-LICENSES.txt','Rust-ICC-LICENSES.txt','Rust-TIFF-LICENSES.txt','Rust-FONT-LICENSES.txt','Rust-SELECTION-LICENSES.txt','Rust-MCP-LICENSES.txt','Rust-UPLOAD-LICENSES.txt','Rust-CLI-LICENSES.txt'])
    await copy(path.join(root,'release-support/licenses',name),path.join(resources,'licenses',name));
  const native=path.join(root,'release-support/windows'),app=path.join(resources,'app');
  await copy(path.join(native,'app.json'),path.join(app,'package.json'));
  await write(path.join(app,'menu-icons.json'),await windowsMenuIcons());
  for(const name of ['main.mjs','updates.mjs','preload.cjs','project-file.mjs','arcd-document.ico','window-state.mjs','download-target.mjs','close-check.mjs','native-service.mjs','work-directory.mjs'])await copy(path.join(native,name),path.join(app,name));
  run(hostTool,['release-ico',
    path.join(native,'arachne-desktop.png'),path.join(app,'arachne.ico'),'--desktop']);
  const runtime=path.join(bundle,'electron.exe');
  const executable=NtExecutable.from(await fs.readFile(runtime),{ignoreCert:true});
  const resourcesPE=NtExecutableResource.from(executable);
  const icons=Data.IconFile.from(await fs.readFile(path.join(app,'arachne.ico'))).icons.map(item=>item.data);
  const groups=Resource.IconGroupEntry.fromEntries(resourcesPE.entries);
  const versions=Resource.VersionInfo.fromEntries(resourcesPE.entries);
  if(!groups.length||!versions.length)throw Error('Electron runtime lacks Windows icon or version resources');
  for(const {id,lang} of groups)Resource.IconGroupEntry.replaceIconsForResource(resourcesPE.entries,id,lang,icons);
  for(const version of versions){
    for(const language of version.getAllLanguagesForStringValues()){
      version.setFileVersion(PACKAGE_VERSION.split('-')[0],language.lang);
      version.setProductVersion(PACKAGE_VERSION.split('-')[0],language.lang);
      version.setStringValues(language,{ProductName:metadata.productName,FileDescription:metadata.productName,
        InternalName:'Chromove',OriginalFilename:'Chromove.exe',CompanyName:'Arachne contributors',
        ProductVersion:DISPLAY_VERSION,FileVersion:PACKAGE_VERSION});
    }
    version.outputToResourceEntries(resourcesPE.entries);
  }
  resourcesPE.outputResource(executable);
  await fs.writeFile(path.join(bundle,'Chromove.exe'),Buffer.from(executable.generate()));
  await fs.unlink(runtime);
  await copy(path.join(native,'Windows.md'),path.join(bundle,'使用说明.md'));
  const sourceCommit=run('git',['rev-parse','HEAD'],{stdio:'pipe',encoding:'utf8'}).trim();
  const sourceDirty=Boolean(run('git',['status','--porcelain'],{stdio:'pipe',encoding:'utf8'}).trim());
  const signer=windowsSigning();
  const extensions=await stagePlugins({app,folder:consoleOut,licenses:path.join(resources,'licenses'),
    source:process.env.CHROMOVE_WINDOWS_WT_DIR,key:signing?.key,signer});
  const info={...extensions,updateProtocol:2,displayVersion:DISPLAY_VERSION,version:APP_VERSION,packageVersion:PACKAGE_VERSION,buildId:randomUUID(),sourceCommit,sourceDirty,platform:'windows-x64',
    electron,inputs,updateKey:signing?.updateKey,created:new Date().toISOString()};
  await write(path.join(resources,'build-info.json'),info);

  if(signer)for(const file of ['Chromove.exe','bin/arachne.exe','resources/workspace/workbench/console/arachne-paint-tools.exe',
    'resources/workspace/workbench/console/arachne_paint.dll'])signer.sign(path.join(bundle,file));
  if(signing){
    await copy(path.join(bundle,'bin','arachne.exe'),path.join(consoleOut,'arachne.exe'));
    await generateDesktopUpdate({bundle,output,host:info,key:signing.key,
      channel:process.env.CHROMOVE_UPDATE_CHANNEL||'preview',
      notes:releaseNotes.summary});
  }
  console.log('Compressing Windows desktop package');
  const packed=path.join(staging,baseName+'.zip');
  run(hostTool,['pack-release',bundle,packed]);
  const digest=await hash(packed);
  await fs.rename(bundle,destination);
  await fs.rename(packed,zip);
  await fs.writeFile(zip+'.sha256',digest+'  '+path.basename(zip)+'\n');
  console.log(zip);
}finally{await fs.rm(staging,{recursive:true,force:true});}
