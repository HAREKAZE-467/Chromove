// SPDX-License-Identifier: GPL-3.0-only
//! Bounded, read-only detection. Do not launch the game or treat a skin folder as a client.
#[path = "wt_search.rs"]
pub mod search;
use serde::Serialize;
use std::{fs, io::{Read, Write}, path::{Path,PathBuf}};
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

#[derive(Serialize, Debug)]
#[serde(rename_all="camelCase")]
struct Installation {
    root: PathBuf, status: &'static str, steam_build: Option<String>,
    client: bool, core: bool, catalog: bool, skins: bool, cdk: bool,
}

fn plain(path:&Path, directory:bool)->bool {
    let Ok(m)=fs::symlink_metadata(path) else{return false};
    #[cfg(windows)] {
        use std::os::windows::fs::MetadataExt;
        if m.file_attributes() & 0x400 != 0 {return false;}
    }
    if directory {m.is_dir()} else {m.is_file() && m.len()>0}
}
fn text(path:&Path)->Option<String>{
    if !plain(path,false){return None;}
    let mut buf=String::new();
    fs::File::open(path).ok()?.take(1024*1024+1).read_to_string(&mut buf).ok()?;
    (buf.len()<=1024*1024).then_some(buf)
}
// Only the quoted key/value records used by the Steam library and app manifests.
fn values<'a>(s:&'a str,key:&'a str)->impl Iterator<Item=&'a str> {
    s.lines().filter_map(move |line|{
        let mut parts=line.trim_start_matches('\u{feff}').trim().strip_prefix('"')?.split('"');
        if !parts.next()?.eq_ignore_ascii_case(key)||!parts.next()?.trim().is_empty(){return None;}
        let val=parts.next()?;
        parts.next()?;
        Some(val)
    })
}
fn manifest(common:&Path)->Option<(String,String)>{
    let s=text(&common.parent()?.join("appmanifest_236390.acf"))?;
    if values(&s,"appid").next()? != "236390" {return None;}
    let dir=values(&s,"installdir").next()?;
    if dir.is_empty()||dir.contains(['/', '\\', ':'])||dir=="."||dir==".."{return None;}
    let build=values(&s,"buildid").next()?;
    if build.is_empty()||!build.bytes().all(|x|x.is_ascii_digit()){return None;}
    Some((dir.into(),build.into()))
}
fn probe(root:&Path)->Option<Installation>{
    if !root.is_absolute() || !plain(root,true){return None;}
    let file=|name:&str|plain(&root.join(name),false);
    let client=["win64","win32"].iter().any(|sub|plain(&root.join(sub),true)&&file(&format!("{sub}/aces.exe")));
    let core=file("aces.vromfs.bin");
    let catalog=file("char.vromfs.bin");
    let skins=plain(&root.join("UserSkins"),true);
    let cdk=plain(&root.join("WarThunderCDK"),true);
    let status=if client&&core&&catalog {"installed"} else if client||core||catalog||file("launcher.exe") {"incomplete"}
        else if skins {"skins-only"} else {return None};
    let steam_build=root.parent().filter(|p|p.file_name().is_some_and(|x|x.eq_ignore_ascii_case("common")))
        .and_then(manifest).filter(|(dir,_)|root.file_name().is_some_and(|s|s.eq_ignore_ascii_case(dir))).map(|(_,b)|b);
    Some(Installation{root:root.to_owned(),status,steam_build,client,core,catalog,skins,cdk})
}

#[cfg(windows)]
mod system {
    use super::*;
    #[link(name="advapi32")]
    extern "system" {
        fn RegGetValueW(key:isize,sub:*const u16,value:*const u16,flags:u32,kind:*mut u32,
            data:*mut u8,size:*mut u32)->i32;
    }
    #[link(name="kernel32")]
    extern "system" {fn GetLogicalDrives()->u32;fn GetDriveTypeW(path:*const u16)->u32;}
    fn wide(s:&str)->Vec<u16>{s.encode_utf16().chain([0]).collect()}
    fn registry(key:isize,sub:&str,name:&str)->Option<PathBuf>{
        let mut bytes=vec![0u16;32768];
        let mut size=(bytes.len()*2) as u32;
        // REG_SZ only. The size returned by RegGetValueW includes the terminator.
        let ok=unsafe{RegGetValueW(key,wide(sub).as_ptr(),wide(name).as_ptr(),2,std::ptr::null_mut(),
            bytes.as_mut_ptr().cast(),&mut size)};
        if ok!=0||size<4||size as usize>bytes.len()*2{return None;}
        Some(String::from_utf16(&bytes[..size as usize/2-1]).ok()?.into())
    }
    pub fn local(p:&Path)->bool{
        let s=p.to_string_lossy();
        let b=s.as_bytes();
        if b.len()<3||!b[0].is_ascii_alphabetic()||b[1]!=b':'||!matches!(b[2],b'/'|b'\\'){return false;}
        let drive=wide(&format!("{}:\\",b[0] as char));
        unsafe{GetDriveTypeW(drive.as_ptr())==3}
    }
    pub fn roots()->(Vec<PathBuf>,Vec<PathBuf>){
        let user=0x80000001u32 as i32 as isize;
        let machine=0x80000002u32 as i32 as isize;
        let mut steam=Vec::new();
        let mut games=Vec::new();
        for (base,sub,name) in [(user,r"Software\Valve\Steam","SteamPath"),(machine,r"SOFTWARE\WOW6432Node\Valve\Steam","InstallPath")] {
            if let Some(p)=registry(base,sub,name).filter(|p|local(p)){steam.push(p);}
        }
        for base in [user,machine] {
            for name in ["Steam App 236390","War Thunder_is1"]{
                let sub=format!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{name}");
                if let Some(p)=registry(base,&sub,"InstallLocation").filter(|p|local(p)){games.push(p);}
            }
        }
        let mask=unsafe{GetLogicalDrives()};
        for i in 0..26 {
            if mask&(1<<i)==0{continue;}
            let drive=PathBuf::from(format!("{}:\\",(b'A'+i) as char));
            if !local(&drive){continue;}
            for name in ["Steam","SteamLibrary","Program Files (x86)/Steam"] {steam.push(drive.join(name));}
            for name in ["War Thunder","WarThunder","Games/War Thunder","Games/WarThunder"]{games.push(drive.join(name));}
        }
        (steam,games)
    }
}
#[cfg(not(windows))]
mod system {
    use super::*;
    pub fn local(p:&Path)->bool{p.is_absolute()}
    pub fn roots()->(Vec<PathBuf>,Vec<PathBuf>){(vec![],vec![])}
}
fn discover(steam:Vec<PathBuf>,mut games:Vec<PathBuf>)->Vec<Installation>{
    let mut libraries=steam.clone();
    for root in steam {
        if let Some(s)=text(&root.join("steamapps/libraryfolders.vdf")){
            for name in values(&s,"path").take(64){
                let lib=PathBuf::from(name.replace("\\\\","\\"));
                if system::local(&lib){libraries.push(lib);}
            }
        }
    }
    for lib in libraries{
        let common=lib.join("steamapps/common");
        if let Some((dir,_))=manifest(&common){games.push(common.join(dir));}
        games.push(common.join("War Thunder"));
    }
    let mut seen=std::collections::HashSet::new();
    let mut list:Vec<_>=games.iter().filter_map(|p|probe(p)).filter(|hit|{
        let path=fs::canonicalize(&hit.root).unwrap_or_else(|_|hit.root.clone());
        seen.insert(path.to_string_lossy().replace('/',"\\").to_lowercase())
    }).collect();
    list.sort_by_key(|hit|(match hit.status {"installed"=>0,"incomplete"=>1,_=>2},hit.steam_build.is_none()));
    list
}
// A directory selected by a user may be the game itself, an immediate
// subdirectory, or a Steam library. Never walk unrelated folders or drives.
fn manual(dir: &Path) -> Vec<Installation> {
    if let Some(hit) = probe(dir) {
        return vec![hit];
    }
    let name = dir.file_name().and_then(|x|x.to_str()).unwrap_or("").to_ascii_lowercase();
    if matches!(name.as_str(),"win64"|"win32"|"userskins"|"content"|"content.hq") {
        return dir.parent().and_then(probe).into_iter().collect();
    }
    let common = match name.as_str() {
        "common" => dir.to_owned(),
        "steamapps" => dir.join("common"),
        _ => dir.join("steamapps/common"),
    };
    let mut candidates=vec![common.join("War Thunder")];
    if let Some((folder,_))=manifest(&common) {
        candidates.push(common.join(folder));
    }
    discover(vec![], candidates)
}

pub fn run(root:Option<&Path>,writer:impl Write)->Result<()> {
    let installations=if let Some(root)=root {
        if !system::local(root){return Err("请选择本机固定磁盘中的安装目录".into());}
        manual(root)
    }else{
        let (steam,games)=system::roots();
        discover(steam,games)
    };
    serde_json::to_writer(writer,&serde_json::json!({"version":1,"installations":installations}))?;
    Ok(())
}

// Probe physical packages only. Neither names nor counts imply a particular vehicle is supported.
#[derive(Serialize, Debug, Default)]
struct Counts {
    grp: u32,
    dxp: u32,
    skipped: u32,
    truncated: bool,
}

fn count_packages(folder: &Path, depth: u8, budget: &mut u32, counts: &mut Counts) {
    let Ok(items) = fs::read_dir(folder) else {
        counts.skipped += 1;
        return;
    };
    for entry in items {
        if *budget == 0 {
            counts.truncated = true;
            return;
        }
        *budget -= 1;
        let Ok(entry) = entry else { counts.skipped += 1; continue; };
        let Ok(m) = entry.metadata() else { counts.skipped += 1; continue; };
        #[cfg(windows)]
        {
            use std::os::windows::fs::MetadataExt;
            if m.file_attributes() & 0x400 != 0 { counts.skipped += 1; continue; }
        }
        if m.is_dir() {
            if depth > 0 { count_packages(&entry.path(), depth-1, budget, counts); }
            else { counts.truncated = true; }
        } else if m.is_file() {
            let name = entry.file_name().to_string_lossy().to_ascii_lowercase();
            if name.ends_with(".grp") || name.ends_with(".dxp.bin") {
                if m.len()==0 { counts.skipped+=1; }
                else if name.ends_with(".grp") { counts.grp+=1; }
                else { counts.dxp+=1; }
            }
        } else { counts.skipped += 1; }
    }
}

fn inventory(root: &Path, branch: &str) -> Option<Counts> {
    let dir = root.join(branch);
    if !plain(&dir,true) { return None; }
    let mut counts = Counts::default();
    count_packages(&dir, 7, &mut 150000, &mut counts);
    Some(counts)
}

pub fn packages(root: &Path, writer: impl Write) -> Result<()> {
    if !system::local(root) || !probe(root).is_some_and(|p|p.status=="installed") {
        return Err("没有可用的本机客户端".into());
    }
    serde_json::to_writer(writer, &serde_json::json!({
        "version":1, "base":inventory(root,"content"), "hq":inventory(root,"content.hq")
    }))?;
    Ok(())
}

#[cfg(test)]
mod tests{
    use super::*;
    #[test]
    fn inventory_ignores_unrelated_files_and_reports_partial_results() {
        let root=std::env::temp_dir().join(format!("chromove-wt-packs-{}",std::process::id()));
        fs::create_dir(&root).unwrap();
        let res=root.join("content/base/res");
        fs::create_dir_all(&res).unwrap();
        for name in ["one.grp","two.DXP.BIN","other.bin","empty.grp"] {
            fs::write(res.join(name),if name=="empty.grp"{""}else{"dummy"}).unwrap();
        }
        let all=inventory(&root,"content").unwrap();
        assert_eq!((all.grp,all.dxp,all.skipped,all.truncated),(1,1,1,false));
        assert!(inventory(&root,"content.hq").is_none());
        let mut limited=Counts::default();
        count_packages(&res,1,&mut 1,&mut limited);
        assert!(limited.truncated);
        fs::remove_dir_all(root).unwrap();
    }
    #[test]
    fn old_skin_directory_and_incomplete_client_are_not_active_installs(){
        let temp=std::env::temp_dir().join(format!("chromove-wt-{}",std::process::id()));
        fs::create_dir(&temp).unwrap();
        let old=temp.join("旧目录");
        let client=temp.join("Steam 目录/steamapps/common/Custom");
        fs::create_dir_all(old.join("UserSkins")).unwrap();
        fs::create_dir_all(client.join("win64")).unwrap();
        fs::write(client.join("win64/aces.exe"),[1]).unwrap();
        assert_eq!(probe(&client).unwrap().status,"incomplete");
        for name in ["aces","char"]{fs::write(client.join(format!("{name}.vromfs.bin")),[1]).unwrap();}
        let steam=temp.join("Steam 目录");
        fs::write(steam.join("steamapps/appmanifest_236390.acf"),
            "\"appid\" \"236390\"\n\"installdir\" \"Custom\"\n\"buildid\" \"123\"").unwrap();
        fs::create_dir(temp.join("steamapps")).unwrap();
        fs::write(temp.join("steamapps/libraryfolders.vdf"),
            format!("\"path\" \"{}\"\n\"path\" \"\\\\\\\\server\\\\share\"",steam.display().to_string().replace('\\',"\\\\"))).unwrap();
        for p in [&steam, &steam.join("steamapps"), &steam.join("steamapps/common"), &client.join("win64")] {
            let picked=manual(p);
            assert_eq!(picked.len(),1);
            assert_eq!(picked[0].root,client);
        }
        assert_eq!(manual(&old.join("UserSkins"))[0].status,"skins-only");
        let hits=discover(vec![temp.clone(),temp.clone()],vec![old]);
        assert_eq!(hits.len(),2);
        assert_eq!(hits[0].status,"installed");
        assert_eq!(hits[0].steam_build.as_deref(),Some("123"));
        assert_eq!(hits[1].status,"skins-only");
        fs::remove_dir_all(temp).unwrap();
    }
    #[test]
    fn reject_truncated_and_unrelated_records(){
        assert_eq!(values("\"buildid\" \"123","buildid").count(),0);
        assert_eq!(values("\"other\" \"456\"","buildid").count(),0);
        assert!(!system::local(Path::new("relative")));
        #[cfg(windows)]
        assert!(!system::local(Path::new(r"\\server\share")));
    }
}
