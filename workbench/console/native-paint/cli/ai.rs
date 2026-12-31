// SPDX-License-Identifier: GPL-3.0-only
//! Native AI transport. No shell, executable name, route, grant or data-root
//! option comes from a JSONL row. Desktop actions remain in the same dispatcher.
use super::{local_workbench::{read_json,user_root},service_lock::active_owner};
use base64::{engine::general_purpose::STANDARD,Engine};
use clap::Parser;
use serde_json::{json,Map,Value};
use sha2::{Digest,Sha256};
use std::{env,fs::{self,File},io::{self,BufRead,BufReader,Read,Write},path::{Path,PathBuf},
    process::{Child,Command,ExitCode,Stdio},sync::mpsc,thread,time::{Duration,Instant}};
use ureq::Agent;
use uuid::Uuid;

const LIMIT:u64=65*1024*1024;
type Result<T>=std::result::Result<T,Box<dyn std::error::Error>>;
#[derive(Parser)]
#[command(name="arachne ai",about="Local Chromove actions. Use only the tools needed for this edit.",
after_help="ai run layer.opacity --session TOKEN --stdin\nai connect [--project ID] [--layer ID]\nai pipe --project ID   (JSONL: name, input, use)\nai find UV2 | ai describe surface.unwrap\nai stats [summary|show|on|off|clear] [--save FILE.json]")]
struct Args{
    #[arg(value_parser=["connect","run","batch","observe","pipe","find","describe","probe","stats"])]
    op:String,
    /// Action ID or short search phrase
    query:Option<String>,
    #[arg(long)] project:Option<String>,
    #[arg(long)] session:Option<String>,
    #[arg(long)] layer:Option<String>,
    #[arg(long)] slot:Option<String>,
    #[arg(long)] revision:Option<u64>,
    #[arg(long)] request_id:Option<String>,
    #[arg(long)] data_dir:Option<PathBuf>,
    #[arg(long)] port:Option<u16>,
    #[arg(long,conflicts_with_all=["input","stdin"])] json:Option<String>,
    #[arg(long,conflicts_with="stdin")] input:Option<PathBuf>,
    #[arg(long)] stdin:bool,
    /// Read a local image only for asset.import
    #[arg(long)] png:Option<PathBuf>,
    /// Create a new .arcd or .zip from a backup job
    #[arg(long)] save:Option<PathBuf>,
    #[arg(long)] detail:bool,
    #[arg(long)] read_only:bool,
    #[arg(long)] lang:Option<String>,
    /// Opt in to a local release supervisor for the lifetime of this pipe
    #[arg(long)] start:bool,
    #[arg(long,default_value_t=240000,value_parser=clap::value_parser!(u64).range(1..=600000))]
    timeout_ms:u64,
    #[arg(long,default_value_t=900000,value_parser=clap::value_parser!(u64).range(100..=1800000))]
    idle_ms:u64,
}
fn identity()->Result<Value>{
    let exe=env::current_exe()?;
    let mut build=Value::Null;
    let mut candidate=Value::Null;
    if let Some(dir)=exe.ancestors().nth(4){
        let info=dir.join("build-info.json");
        if info.is_file(){
            build=read_json(&info)?["buildId"].clone();
            candidate=build.clone();
            if let Some(integration)=dir.ancestors().nth(2).filter(|p|p.ends_with("Integration")){
                let dev=read_json(&integration.join("DEV.json"))?;
                if dev["nativeBuildId"]!=build{return Err("integration_mismatch".into())}
                candidate=dev["candidate"].clone();
            }
        }
    }
    let mut hash=Sha256::new();
    let mut file=BufReader::new(File::open(&exe)?);
    loop{
        let b=file.fill_buf()?;
        if b.is_empty(){break}
        hash.update(b);let n=b.len();file.consume(n);
    }
    Ok(json!({"exe":exe,"protocol":7,"pid":std::process::id(),"build":build,"candidate":candidate,
        "cli":hash.finalize().iter().map(|b|format!("{b:02x}")).collect::<String>()}))
}
fn read_value(reader:impl Read)->Result<Value>{
    let mut buf=String::new();
    reader.take(LIMIT+1).read_to_string(&mut buf)?;
    if buf.len() as u64>LIMIT{return Err("input_too_large".into())}
    Ok(serde_json::from_str(buf.trim_start_matches('\u{feff}'))?)
}
fn emit(v:&Value)->io::Result<()>{
    let mut stdout=io::stdout().lock();
    serde_json::to_writer(&mut stdout,v)?;
    stdout.write_all(b"\n")?;stdout.flush()
}
fn err(e:impl ToString)->Value{json!({"error":e.to_string().chars().take(400).collect::<String>()})}
// Static discovery never launches a workbench, opens a project, or grants a session.
// Use the sibling signed module and the desktop runtime, never a command from stdin.
fn catalog(args:&Args)->Result<Value>{
    let exe=env::current_exe()?;
    let app=exe.ancestors().nth(5).filter(|dir|dir.join("resources/build-info.json").is_file())
        .map(|dir|dir.join("Chromove.exe"));
    let node=env::var_os("ARACHNE_NODE").map(PathBuf::from).filter(|n|n.is_absolute()&&n.is_file())
        .or(app).ok_or("missing_catalog_runtime")?;
    let mut child=Command::new(node).arg(exe.with_file_name("ai-catalog.mjs"))
        .env("ELECTRON_RUN_AS_NODE","1").stdin(Stdio::piped()).stdout(Stdio::piped())
        .stderr(Stdio::null()).spawn()?;
    let sent=serde_json::to_writer(child.stdin.take().ok_or("missing_catalog_stdin")?,&json!({
        "op":args.op,"query":args.query,"language":args.lang,
        "readOnly":args.read_only||env::var("CHROMOVE_AI_READ_ONLY").as_deref()==Ok("1")
    }));
    let output=child.wait_with_output()?;
    sent?;
    let data=read_value(output.stdout.as_slice())?;
    if data["offline"]!=true||data["authorized"]!=false{return Err("invalid_catalog_reply".into())}
    Ok(data)
}
fn connection_error(args:&Args,error:String)->Value{
    let mut result=err(&error);
    let absent=matches!(error.as_str(),"service_unavailable"|"stale_owner"|"service_unreachable");
    if absent&&matches!(args.op.as_str(),"find"|"describe")&&args.session.is_none()&&args.port.is_none()
        &&env::var("CHROMOVE_AI_OFF").as_deref()!=Ok("1"){
        if let Ok(data)=catalog(args){return data}
    }
    if absent{
        result["next"]=json!("Open Chromove from the same installation, then reconnect to the intended project.");
        result["retry"]=json!(["ai","connect"]);
        if args.data_dir.is_none()&&env::var_os("ARACHNE_DATA_DIR").is_none()&&!args.start&&args.port.is_none()
            &&error!="service_unreachable"{
            let mut start=vec!["ai","pipe","--start"];
            if let Some(id)=args.project.as_deref(){start.extend(["--project",id]);}
            if args.read_only{start.push("--read-only");}
            result["optionalStart"]=json!(start);
        }
    }else if error=="port_mismatch"{
        result["next"]=json!("Check --data-dir and --port against the intended running workbench. No fallback.");
    }else if matches!(error.as_str(),"instance_mismatch"|"build_mismatch"|"integration_mismatch"){
        result["next"]=json!("Check ai probe and the running workbench version before reconnecting.");
    }
    if let Some(retry)=result["retry"].as_array_mut(){
        if let Some(id)=&args.project{retry.extend([json!("--project"),json!(id)]);}
        else{retry.extend([json!("--project"),json!("ID")]);}
        if let Some(dir)=&args.data_dir{retry.extend([json!("--data-dir"),json!(dir)]);}
        if let Some(port)=args.port{retry.extend([json!("--port"),json!(port.to_string())]);}
        if args.read_only{retry.push(json!("--read-only"));}
        if let Some(layer)=&args.layer{retry.extend([json!("--layer"),json!(layer)]);}
        if let Some(slot)=&args.slot{retry.extend([json!("--slot"),json!(slot)]);}
    }
    result
}
struct Lease(Child);
impl Drop for Lease{
    fn drop(&mut self){drop(self.0.stdin.take());let _=self.0.wait();}
}
fn start(data:&Path)->Result<Lease>{
    if data!=user_root()?.join("data"){return Err("start_requires_desktop_data_root".into())}
    let exe=env::current_exe()?;
    let tools=exe.with_file_name(if cfg!(windows){"arachne-paint-tools.exe"}else{"arachne-paint-tools"});
    let mut cmd=Command::new(tools);
    if let Some(node)=env::var_os("ARACHNE_NODE").map(PathBuf::from).filter(|p|p.ends_with("Chromove.exe")){
        cmd.env("CHROMOVE_HOST_RESOURCES",node.with_file_name("resources"));
    }
    let child=cmd.arg("release-workbench").stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null()).spawn()?;
    Ok(Lease(child))
}
struct Link {
    kind: &'static str, last_ms:std::cell::Cell<Option<u64>>,
    agent:Agent,url:String,proof:Value,initial:Option<Value>,timeout:Duration,_lease:Option<Lease>,
}
impl Link {
    fn connect(args:&Args,local:&Value)->Result<Self>{
        let data=args.data_dir.clone().or_else(||env::var_os("ARACHNE_DATA_DIR").map(PathBuf::from)).unwrap_or(user_root()?.join("data"));
        let mut lease=None;
        let mut owner=active_owner(&data)?;
        let mut launch_lock=None;
        if owner.is_none()&&args.start{
            if args.port.is_some(){return Err("port_mismatch".into())}
            if data!=user_root()?.join("data"){return Err("start_requires_desktop_data_root".into())}
            fs::create_dir_all(data.join(".service"))?;
            let gate=File::options().read(true).write(true).create(true).truncate(false)
                .open(data.join(".service/ai-start.lock"))?;
            for _ in 0..150{
                if lease.is_none(){
                    match gate.try_lock(){
                        Ok(())=>{
                            owner=active_owner(&data)?;
                            if owner.is_some(){break}
                            lease=Some(start(&data)?);
                        }
                        Err(fs::TryLockError::WouldBlock)=>(),
                        Err(fs::TryLockError::Error(e))=>return Err(e.into()),
                    }
                }
                thread::sleep(Duration::from_millis(100));owner=active_owner(&data)?;
                if owner.is_some(){break}
                if let Some(child)=&mut lease{
                    if child.0.try_wait()?.is_some(){return Err("start_failed".into())}
                }
            }
            launch_lock=Some(gate);
        }
        drop(launch_lock);
        let owner=owner.ok_or_else(||if data.join("server-lock.json").exists(){"stale_owner"}else{"service_unavailable"})?;
        if let Some(port)=args.port{
            if owner.url!=format!("http://127.0.0.1:{port}"){return Err("port_mismatch".into())}
        }
        let agent=Agent::config_builder().proxy(None).max_redirects(0).http_status_as_error(false).build().into();
        let mut link=Self{kind:match args.op.as_str(){"pipe"=>"pipe","stats"=>"stats",_=>"cli"},last_ms:Default::default(),agent,url:owner.url,initial:None,timeout:Duration::from_millis(args.timeout_ms),_lease:lease,
            proof:json!({"pid":owner.pid,"protocol":7,"build":local["build"],"cli":local["cli"]})};
        let auto=args.op=="connect"&&args.project.is_none()&&args.session.is_none()&&args.layer.is_none()
            &&args.slot.is_none()&&args.revision.is_none()&&args.json.is_none()&&!args.stdin&&args.input.is_none()
            &&args.png.is_none()&&args.save.is_none()&&args.request_id.is_none();
        let mut result=link.post(json!({"op":"hello","connect":auto,"readOnly":args.read_only}),Duration::from_secs(5));
        if args.start{
            for _ in 0..40{
                if result.is_ok(){break}
                thread::sleep(Duration::from_millis(100));
                result=link.post(json!({"op":"hello"}),Duration::from_secs(2));
            }
        }
        let info=result.map_err(|_|"service_unreachable")?;
        if let Some(code)=info["error"].as_str(){
            if auto{link.initial=Some(info);return Ok(link)}
            return Err(code.to_string().into())
        }
        if info["product"]!="Chromove"||info["protocol"]!=7||info["pid"]!=owner.pid
            ||info["build"]!=local["build"]||info["candidate"]!=local["candidate"]||info["cli"]!=local["cli"]
            ||Uuid::parse_str(info["instance"].as_str().unwrap_or("")).is_err()
            ||info["catalog"].as_str().is_none_or(|s|s.len()!=64)
            ||Path::new(info["data"].as_str().ok_or("missing_data_root")?).canonicalize()?!=data.canonicalize()?{
            return Err("instance_mismatch".into())
        }
        for key in ["instance","catalog"]{link.proof[key]=info[key].clone();}
        if auto{link.initial=Some(info);}
        Ok(link)
    }
    fn post(&self,mut data:Value,timeout:Duration)->Result<Value>{
        data.as_object_mut().unwrap().extend(self.proof.as_object().unwrap().clone());
        let start=Instant::now();
        let mut req=self.agent.post(format!("{}/api/ai",self.url)).header("X-Chromove-Mode",self.kind);
        if let Some(ms)=self.last_ms.take(){req=req.header("X-Chromove-Previous-Ms",ms.to_string());}
        let mut r=req
            .header("X-Arachne-Client","arachne-cli").header("Content-Type","application/json")
            .config().timeout_global(Some(timeout)).build().send(serde_json::to_vec(&data)?.as_slice())?;
        let status=r.status();
        let value=read_value(r.body_mut().as_reader())?;
        self.last_ms.set(Some(start.elapsed().as_millis() as u64));
        if !value.is_object()||(!status.is_success()&&!value["error"].is_string()){return Err("invalid_response".into())}
        Ok(value)
    }
    fn backup(&self,mut r:Value,output:&Path)->Result<Value>{
        let id=r["job"]["id"].as_str().ok_or("expected_job")?.to_owned();
        let project=r["project"].as_str().ok_or("project_missing")?.to_owned();
        Uuid::parse_str(&id)?;Uuid::parse_str(&project)?;
        let deadline=Instant::now()+self.timeout;
        while matches!(r["job"]["status"].as_str(),Some("queued"|"running"|"pending")){
            if Instant::now()>deadline{return Err("backup_pending".into())}
            thread::sleep(Duration::from_millis(250));
            r=self.post(json!({"op":"run","project":project,"name":"job.status","input":{"jobId":id}}),self.timeout)?;
        }
        let route=format!("/api/projects/{project}/jobs/{id}/files/backup/project.zip");
        if r["job"]["type"]!="paint-backup"||r["job"]["status"]!="completed"||r["job"]["archiveUrl"]!=route{
            return Err("backup_unavailable".into())
        }
        let mut response=self.agent.get(format!("{}{route}",self.url)).header("X-Arachne-Client","arachne-cli")
            .config().timeout_global(Some(self.timeout)).build().call()?;
        if !response.status().is_success(){return Err("download_failed".into())}
        let mut dest=File::create_new(output)?;
        let bytes=match io::copy(&mut response.body_mut().as_reader(),&mut dest){
            Ok(n)=>n,Err(e)=>{drop(dest);let _=fs::remove_file(output);return Err(e.into())}
        };
        Ok(json!({"file":output,"bytes":bytes,"jobId":id,"revision":r["job"]["revision"]}))
    }
}

struct Stream<'a>{
    args:&'a Args,link:Link,project:Option<String>,session:Option<String>,
    owned:bool,refs:Map<String,Value>,paused:bool
}
impl Stream<'_>{
    fn close(&mut self){
        if self.owned{
            if let Some(token)=self.session.take(){
                let _=self.link.post(json!({"op":"run","name":"session.close","input":{"session":token}}),Duration::from_secs(3));
            }
        }
        self.refs.clear();self.owned=false;
    }
    fn remember(&mut self,r:&Value){
        for key in ["selectionId","documentId","imageDocumentId","layerId","designId","asset"]{
            if r[key].is_string(){self.refs.insert(key.into(),r[key].clone());}
        }
        if r["imageDocumentId"].is_string(){self.refs.insert("documentId".into(),r["imageDocumentId"].clone());}
        if r["asset"]["id"].is_string(){self.refs.insert("asset".into(),r["asset"]["id"].clone());}
        if r["job"]["id"].is_string(){self.refs.insert("jobId".into(),r["job"]["id"].clone());}
        if let Some(layers)=r["createdLayers"].as_array(){
            if layers.len()==1{self.refs.insert("layerId".into(),layers[0]["id"].clone());}
            else if !layers.is_empty(){self.refs.remove("layerId");}
        }
        if let Some(refs)=r["refs"].as_object(){
            for (k,v) in refs {if v.is_string(){self.refs.insert(format!("${k}"),v.clone());}}
        }
    }
    fn send(&mut self,op:&str,name:&str,mut input:Value)->Result<Value>{
        let bind=name=="session.open";
        if bind{
            if self.session.is_some()&&!self.owned{return Err("external_session_already_bound".into())}
            self.close();
        }else if let Some(s)=&self.session{
            if input.get("session").is_some()&&input["session"]!=*s{return Err("session_mismatch".into())}
            input["session"]=json!(s);
        }
        let rid=input.as_object_mut().ok_or("expected_object")?.entry("requestId").or_insert_with(||json!(Uuid::new_v4().to_string())).clone();
        let q=json!({"op":op,"name":name,"input":input,"project":self.project,
            "detail":self.args.detail,"readOnly":self.args.read_only,"query":self.args.query,"language":self.args.lang});
        let r=match self.link.post(q,self.link.timeout){
            Ok(r)=>r,
            Err(e)=>{
                // Never retry a write on transport failure.
                self.paused=true;
                let mut result=json!({"error":"transport","state":"unknown","requestId":rid,
                    "check":"project.receipt","reason":e.to_string().chars().take(150).collect::<String>()});
                if op=="run"&&name!="project.receipt"&&!bind{
                    let mut receipt=json!({"op":"run","name":"project.receipt","project":self.project,"input":{"key":rid}});
                    if input.get("session").is_some(){receipt["input"]["session"]=input["session"].clone();}
                    if let Ok(status)=self.link.post(receipt,Duration::from_secs(3)){
                        if status["state"].is_string(){result["state"]=status["state"].clone();
                            result["revision"]=status["revision"].clone();
                            if status["state"]=="recorded"{result["receipt"]=status["receipt"].clone();}
                        }
                    }
                }
                return Ok(result)
            }
        };
        if r["error"].is_string(){
            if bind||matches!(r["error"].as_str(),Some("invalid_session"|"revision_conflict"|"instance_changed"|"view_changed"|"selection_changed"|"material_changed"|"unsaved_edits")){
                self.refs.clear();self.paused=true;
            }
            return Ok(r)
        }
        if bind{
            self.project=r["project"].as_str().map(String::from);
            self.session=r["session"].as_str().map(String::from);
            self.owned=self.args.op=="pipe"&&self.session.is_some();
            self.paused=self.session.is_none();
        }
        if name=="session.close"{
            self.session=None;self.owned=false;self.refs.clear();self.paused=true;
        }else if name=="session.sync"{self.refs.clear();self.paused=false;}
        if !r["replayed"].as_bool().unwrap_or(false)&&!r["stale"].as_bool().unwrap_or(false){self.remember(&r);}
        Ok(r)
    }
    fn step(&mut self,mut row:Value)->Result<Value>{
        let name=row["name"].as_str().ok_or("missing_name")?.to_string();
        if self.paused&&!matches!(name.as_str(),"session.open"|"session.close"|"session.sync"|"project.status"|"project.receipt"){return Err("review_then_reconnect".into())}
        if !row.as_object().is_some_and(|obj|obj.keys().all(|k|matches!(k.as_str(),"name"|"input"|"use"|"save"))){
            return Err("expected_name_input_use_save".into())
        }
        let mut input=row.get_mut("input").map(Value::take).unwrap_or_else(||json!({}));
        if !input.is_object(){return Err("expected_object".into())}
        if let Some(items)=row.get("use"){
            let put=|input:&mut Value,k:&str,key:&str|->Result<()>{
                let source=match key{"id"=>"layerId","image"=>"asset",_=>key};
                if input.get(k).is_some(){return Err(format!("duplicate_field:{k}").into())}
                input[k]=self.refs.get(source).ok_or_else(||format!("missing_reference:{source}"))?.clone();Ok(())
            };
            if let Some(keys)=items.as_array(){
                for k in keys{let key=k.as_str().ok_or("invalid_reference")?;put(&mut input,key,key)?;}
            }else if let Some(map)=items.as_object(){
                for (k,v) in map{put(&mut input,k,v.as_str().ok_or("invalid_reference")?)?;}
            }else{return Err("invalid_reference".into())}
        }
        let dest=row.get("save").map(|v|v.as_str().map(PathBuf::from).ok_or("invalid_save_path")).transpose()?;
        if let Some(path)=&dest{
            if !matches!(name.as_str(),"export.backup"|"job.status")||
                !matches!(path.extension().and_then(|x|x.to_str()).map(str::to_ascii_lowercase).as_deref(),Some("arcd"|"zip")){
                return Err("expected_backup_and_new_path".into())
            }
        }
        if self.args.op=="pipe"&&self.session.is_none()&&!self.paused&&name!="session.open"{
            if input.get("session").is_some(){return Err("use_pipe_session_flag".into())}
            let bind=self.send("connect","session.open",self.args.target(json!({}))?)?;
            if self.session.is_none(){self.paused=true;return Ok(bind)}
        }
        let result=self.send(if name=="session.open"{"connect"}else{"run"},&name,input)?;
        if let Some(path)=dest.filter(|_|result.get("error").is_none()){
            let job=result["job"]["id"].clone();
            return Ok(self.link.backup(result,&path).unwrap_or_else(|e|json!({"error":e.to_string(),"jobId":job,"retry":"job.status --save NEW_PATH"})))
        }
        Ok(result)
    }
    fn pipe(&mut self)->Result<()>{
        let (tx,rx)=mpsc::sync_channel(1);
        thread::spawn(move||{
            let mut stdin=io::stdin().lock();
            loop{
                let mut line=String::new();
                match stdin.by_ref().take(LIMIT+1).read_line(&mut line){
                    Ok(0)=>break,
                    Ok(_) if line.len() as u64<=LIMIT=>if tx.send(Ok(line)).is_err(){break},
                    _=>{let _=tx.send(Err("invalid_or_oversized_line"));break}
                }
            }
        });
        loop{
            match rx.recv_timeout(Duration::from_millis(self.args.idle_ms)){
                Ok(Ok(line))=>{
                    if line.trim().is_empty(){continue}
                    let r=read_value(line.as_bytes()).and_then(|v|self.step(v)).unwrap_or_else(err);
                    emit(&r)?;
                }
                Ok(Err(e))=>return Err(e.into()),
                Err(mpsc::RecvTimeoutError::Disconnected)=>return Ok(()),
                Err(mpsc::RecvTimeoutError::Timeout)=>return Err("pipe_idle_timeout".into()),
            }
        }
    }
}

impl Args{
    fn target(&self,mut input:Value)->Result<Value>{
        let obj=input.as_object_mut().ok_or("expected_object")?;
        for (key,value) in [("id",json!(self.layer)),("slot",json!(self.slot)),("revision",json!(self.revision)),("requestId",json!(self.request_id))]{
            if !value.is_null()&&obj.insert(key.into(),value).is_some(){return Err(format!("duplicate_field:{key}").into())}
        }
        Ok(input)
    }
    fn run(&self)->Result<bool>{
        let local=identity()?;
        if self.query.is_some()&&!matches!(self.op.as_str(),"run"|"find"|"describe"|"stats"){return Err("unexpected_argument".into())}
        if self.op=="probe"{emit(&local)?;return Ok(true)}
        if self.start&&self.op!="pipe"{return Err("start_requires_pipe".into())}
        if self.op=="pipe"&&(self.stdin||self.input.is_some()||self.json.is_some()||self.save.is_some()||self.png.is_some()||self.request_id.is_some()){
            return Err("pipe_expects_jsonl".into())
        }
        let mut link=match Link::connect(self,&local){
            Ok(link)=>link,
            Err(e)=>{
                let result=connection_error(self,e.to_string());
                emit(&result)?;
                return Ok(result.get("error").is_none())
            }
        };
        if self.op=="stats"{
            let action=self.query.as_deref().unwrap_or(if self.detail||self.save.is_some(){"show"}else{"summary"});
            if self.save.is_some()&&!matches!(action,"summary"|"show"){return Err("stats_export_read_only".into())}
            if self.session.is_some()||self.project.is_some()||self.stdin||self.json.is_some()||self.input.is_some(){return Err("stats_local_only".into())}
            let value=link.post(json!({"op":"stats","query":action,"readOnly":self.read_only}),link.timeout)?;
            if let Some(file)=&self.save{
                if value.get("error").is_none(){
                    if file.extension().and_then(|s|s.to_str())!=Some("json"){return Err("expected_json".into())}
                    File::options().write(true).create_new(true).open(file)?.write_all(&serde_json::to_vec_pretty(&value)?)?;
                }
            }
            emit(&value)?;
            return Ok(value.get("error").is_none())
        }
        if let Some(info)=link.initial.take(){
            emit(&info)?;
            return Ok(info.get("error").is_none()&&info["available"]!=false)
        }
        let mut stream=Stream{args:self,link,project:self.project.clone(),session:self.session.clone(),owned:false,paused:false,refs:Map::new()};
        if self.op=="pipe"{
            let r=stream.pipe();stream.close();r?;return Ok(true)
        }
        let r=if self.op=="find"||self.op=="describe"{
            stream.send(&self.op,"",json!({}))?
        }else{
            let name=match self.op.as_str(){
                "connect"=>"session.open","batch"=>"edit.batch","observe"=>"observe.model",
                "run"=>self.query.as_deref().ok_or("missing_action")?,_=>return Err("unknown_operation".into())};
            let mut input=if self.stdin||self.input.as_deref()==Some(Path::new("-")){read_value(io::stdin().lock())?}
                else if let Some(file)=&self.input{read_value(File::open(file)?)?}
                else if let Some(raw)=&self.json{read_value(raw.as_bytes())?}
                else{json!({})};
            if self.op=="batch"&&input.is_array(){input=json!({"steps":input});}
            input=self.target(input)?;
            if let Some(path)=&self.png{
                if name!="asset.import"||input.get("data").is_some(){return Err("expected_asset_import".into())}
                let mut buf=Vec::new();
                File::open(path)?.take(48*1024*1024).read_to_end(&mut buf)?;
                if !buf.starts_with(b"\x89PNG\r\n\x1a\n")||buf.len()>=48*1024*1024{return Err("expected_png".into())}
                if input.get("name").is_none(){input["name"]=json!(path.file_name().and_then(|n|n.to_str()).ok_or("invalid_name")?);}
                input["data"]=json!(STANDARD.encode(buf));
            }
            let mut row=json!({"name":name,"input":input});
            if let Some(path)=&self.save{row["save"]=json!(path);}
            stream.step(row)?
        };
        emit(&r)?;
        Ok(r.get("error").is_none()&&r["available"]!=false&&r["write"]!="stopped")
    }
}
pub(super) fn entry(args:impl Iterator<Item=std::ffi::OsString>)->ExitCode{
    let args=match Args::try_parse_from(args){
        Ok(a)=>a,
        Err(e) if e.use_stderr()=>{let _=emit(&json!({"error":"usage","hint":e.to_string().lines().next()}));return ExitCode::from(2)},
        Err(e)=>e.exit(),
    };
    match args.run(){
        Ok(true)=>ExitCode::SUCCESS,Ok(false)=>ExitCode::from(1),
        Err(e)=>{let _=emit(&err(e));ExitCode::from(1)}
    }
}
