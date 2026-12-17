// SPDX-License-Identifier: GPL-3.0-only
//! Read just the localized unit labels from a local installation. No archive
//! entries are written to disk or used as filesystem paths.
//! Format reference: https://github.com/patodois/wt-unpack/blob/v0.5.1/src/vromfs.rs
use super::{plain, probe, system, Result};
use ruzstd::decoding::StreamingDecoder;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::fs::File;
use std::io::{BufRead, Read, Write};
use std::path::Path;
use unicode_normalization::UnicodeNormalization;

const INPUT_LIMIT: usize = 64 << 20;
const BODY_LIMIT: usize = 160 << 20;
const TABLE_LIMIT: usize = 24 << 20;
const PAGE: usize = 12;

fn word(data: &[u8], i: usize) -> Option<usize> {
    Some(u32::from_le_bytes(data.get(i..i+4)?.try_into().ok()?) as usize)
}

fn body(raw: &[u8]) -> Option<Vec<u8>> {
    let offset = match raw.get(..4)? {
        b"VRFs" => 16,
        b"VRFx" => {
            let n = u16::from_le_bytes(raw.get(16..18)?.try_into().ok()?) as usize;
            if n < 8 { return None; }
            n+16
        }
        _ => return None,
    };
    let size = word(raw,8)?;
    if !(32..=BODY_LIMIT).contains(&size) { return None; }
    let flags = word(raw,12)?;
    let len = flags & 0x3fff_ffff;
    if len == 0 { return Some(raw.get(offset..offset+size)?.to_vec()); }
    if flags & (1<<30) == 0 || !(32..=INPUT_LIMIT).contains(&len) { return None; }
    let mut stream = raw.get(offset..offset+len)?.to_vec();
    // Dagor's packed form transforms the two outer groups of aligned words.
    for (i,mask) in [0xaa55aa55_u32,0xf00ff00f,0xaa55aa55,0x12481248].iter().enumerate() {
        for at in [i*4,(len/4-1-i)*4] {
            for (dest,byte) in stream[at..at+4].iter_mut().zip(mask.to_le_bytes()) {
                *dest ^= byte;
            }
        }
    }
    let decoder = StreamingDecoder::new_with_max_window_size(stream.as_slice(),BODY_LIMIT as u64).ok()?;
    let mut bytes = Vec::new();
    decoder.take(size as u64+1).read_to_end(&mut bytes).ok()?;
    (bytes.len()==size).then_some(bytes)
}

fn units(data: &[u8]) -> Option<&str> {
    let names = word(data,0)?;
    let count = word(data,4)?;
    let entries = word(data,16)?;
    if count>8192 || count!=word(data,20)? ||
        names+8*count>data.len() || entries+16*count>data.len() { return None; }
    for i in 0..count {
        let at = names+i*8;
        if word(data,at+4)?!=0 { return None; }
        let start = word(data,at)?;
        if !data.get(start..)?.starts_with(b"lang/units.csv\0") { continue; }
        let at = entries+i*16;
        let start = word(data,at)?;
        let len = word(data,at+4)?;
        if len>TABLE_LIMIT { return None; }
        return std::str::from_utf8(data.get(start..start+len)?).ok();
    }
    None
}

// Semicolons, doubled quotes and line breaks can occur inside a quoted field.
fn records(text: &str, mut consume: impl FnMut(&[String])) -> Option<()> {
    let mut cells = Vec::new();
    let mut field = String::new();
    let mut quoted = false;
    let mut chars = text.trim_start_matches('\u{feff}').trim_end_matches('\0').chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '"' if quoted && chars.peek()==Some(&'"') => { chars.next(); field.push('"'); }
            '"' if quoted || field.is_empty() => quoted = !quoted,
            ';' | '\n' if !quoted => {
                cells.push(std::mem::take(&mut field));
                if c=='\n' {
                    consume(&cells);
                    cells.clear();
                }
            }
            '\r' => {}
            _ => field.push(c),
        }
        if field.len()>65536 || cells.len()>128 { return None; }
    }
    if quoted { return None; }
    if !cells.is_empty() || !field.is_empty() {
        cells.push(field);
        consume(&cells);
    }
    Some(())
}

fn key(s: &str) -> String {
    s.nfkc().flat_map(char::to_lowercase).filter(|c|c.is_alphanumeric()).collect()
}

#[derive(Default)]
struct Labels {
    zh: String,
    en: String,
    priority: u8,
    aliases: Vec<String>,
    listed: bool,
    forms: u8,
}

#[derive(Serialize)]
struct Vehicle {
    id: String,
    zh: String,
    en: String,
    listed: bool,
    #[serde(skip)]
    aliases: Vec<String>,
}

fn catalog(text: &str) -> Option<Vec<Vehicle>> {
    let mut index = BTreeMap::<String,Labels>::new();
    let mut languages = Vec::new();
    let mut header = true;
    let mut overflow = false;
    records(text, |row| {
        if header {
            header=false;
            for name in ["<Chinese>","<English>","<TChinese>","<HChinese>"] {
                languages.push(row.iter().position(|s|s==name));
            }
            return;
        }
        let Some((id,form))=row.first().and_then(|s|s.rsplit_once('_')) else{return};
        let rank = match form {"shop"=>4,"1"=>3,"0"=>2,"2"=>1,_=>return};
        if id.is_empty() || id.len()>160 || id.chars().any(char::is_control) {return;}
        if index.len()>=20000 { overflow=true; return; }
        let item=index.entry(id.into()).or_default();
        item.listed |= form=="shop";
        item.forms |= 1<<(rank-1);
        for (lang,col) in languages.iter().enumerate() {
            let Some(label)=col.and_then(|i|row.get(i)) else {continue};
            let label=label.trim();
            if label.is_empty() || label.len()>384 || label.chars().any(char::is_control) {continue;}
            if lang==0 && (rank>=item.priority || item.zh.is_empty()) {item.zh=label.into();}
            if lang==1 && (rank>=item.priority || item.en.is_empty()) {item.en=label.into();}
            if item.aliases.len()<20 {item.aliases.push(key(label));}
        }
        item.priority=item.priority.max(rank);
    })?;
    if overflow || header || !languages.iter().any(Option::is_some) {return None;}
    let mut rows=Vec::new();
    for (id,mut labels) in index {
        if !labels.listed && labels.forms!=7 {continue;}
        if labels.zh.is_empty() && labels.en.is_empty() {continue;}
        labels.aliases.push(key(&id));
        labels.aliases.sort();
        labels.aliases.dedup();
        labels.aliases.retain(|s|!s.is_empty());
        rows.push(Vehicle{id,zh:labels.zh,en:labels.en,listed:labels.listed,aliases:labels.aliases});
    }
    (!rows.is_empty()).then_some(rows)
}

// Bounded optimal string alignment. Short queries require literal matches,
// so a single digit or Chinese character never matches the entire catalog.
fn near(needle:&[char], candidate:&str) -> bool {
    let n=needle.len();
    if !(4..=48).contains(&n) {return false;}
    let limit=if n>=8 {2}else{1};
    let m=candidate.chars().count();
    if m.abs_diff(n)>limit {return false;}
    let mut prev=[0usize;49];
    for (i,v) in prev.iter_mut().enumerate() {*v=i;}
    let mut prev2=prev;
    let mut last='\0';
    for (i,c) in candidate.chars().enumerate() {
        let mut next=[99usize;49];
        next[0]=i+1;
        for j in (i+1).saturating_sub(limit).max(1)..=(i+1+limit).min(n) {
            next[j]=(1+prev[j]).min(1+next[j-1]).min(prev[j-1]+usize::from(needle[j-1]!=c));
            if i>0 && j>=2 && c==needle[j-2] && last==needle[j-1] {
                next[j]=next[j].min(prev2[j-2]+1);
            }
        }
        last=c;prev2=prev;prev=next;
    }
    prev[n]<=limit
}

#[derive(Deserialize)]
struct Query {query:String, #[serde(default)] offset:usize}

fn search(items:&[Vehicle], q:&Query) -> serde_json::Value {
    let term=key(&q.query);
    let chars:Vec<_>=term.chars().collect();
    let parts:Vec<_>=q.query.split_whitespace().map(key).filter(|s|!s.is_empty()).collect();
    let mut found=Vec::new();
    for row in items {
        let rank=if term.is_empty(){
            if !q.query.trim().is_empty(){continue;}
            0
        }else if row.id.eq_ignore_ascii_case(q.query.trim()) {0}
        else if row.aliases.contains(&term) {1}
        else if row.aliases.iter().any(|v|v.starts_with(&term)) {2}
        else if row.aliases.iter().any(|v|v.contains(&term)) {3}
        else if (2..=8).contains(&parts.len()) && parts.iter().all(|p|row.aliases.iter().any(|v|v.contains(p))) {4}
        else if row.aliases.iter().any(|v|near(&chars,v)) {5}
        else {continue};
        found.push((rank,!row.listed,row));
    }
    found.sort_unstable_by_key(|&(rank,other,row)|(rank,other,row.id.as_str()));
    let rows:Vec<_>=found.iter().skip(q.offset).take(PAGE).map(|t|t.2).collect();
    serde_json::json!({"status":"ok","total":found.len(),"size":items.len(),
        "offset":q.offset,"rows":rows})
}

fn read_index(root:&Path)->Option<Vec<Vehicle>> {
    let lang=root.join("lang.vromfs.bin");
    if !plain(&lang,false) {return None;}
    let mut bytes=Vec::new();
    File::open(lang).ok()?.take(INPUT_LIMIT as u64+1).read_to_end(&mut bytes).ok()?;
    if bytes.len()>INPUT_LIMIT{return None;}
    let data=body(&bytes)?;
    catalog(units(&data)?)
}

// A single index belongs to one trusted installation, never shared across roots.
pub fn run(root:&Path,mut input:impl BufRead,mut output:impl Write)->Result<()> {
    if !system::local(root)||!probe(root).is_some_and(|p|p.status=="installed"){
        return Err("本机安装已变化".into());
    }
    let file=root.join("lang.vromfs.bin");
    let stamp=||std::fs::symlink_metadata(&file).ok().and_then(|m|Some((m.len(),m.modified().ok()?)));
    let build=probe(root).and_then(|v|v.steam_build);
    let before=stamp();
    let index=read_index(root);
    loop {
        let mut line=Vec::new();
        let n=input.by_ref().take(2049).read_until(b'\n',&mut line)?;
        if n==0 {break;}
        if n>2048 {return Err("查询过长".into());}
        let response=match (&index, serde_json::from_slice::<Query>(&line)) {
            _ if before!=stamp() || !probe(root).is_some_and(|p|p.status=="installed" && p.steam_build==build) =>
                serde_json::json!({"status":"stale"}),
            (None,_)=>serde_json::json!({"status":"no-catalog"}),
            (Some(items),Ok(q)) if q.query.chars().count()<=96 => search(items,&q),
            _=>serde_json::json!({"status":"invalid-query"}),
        };
        serde_json::to_writer(&mut output,&response)?;
        output.write_all(b"\n")?;
        output.flush()?;
    }
    Ok(())
}

#[cfg(test)]
mod tests{
    use super::*;
    fn demo()->Vec<Vehicle>{
        let mut csv=String::from("\"<ID>\";\"<English>\";\"<Chinese>\";\"<TChinese>\"\n");
        csv.push_str("\"neo_a_shop\";\"Blue; Sky 12\";\"蓝天 12\";\"藍天 12\"\r\n");
        csv.push_str("\"neo_a_0\";\"Test \"\"Sky\"\"\";\"海洋\n蓝天\";\"\"\n");
        for i in 0..16{csv.push_str(&format!("model_{i}_shop;Sample {i};样件 {i};\n"));}
        catalog(&csv).unwrap()
    }
    #[test]
    fn multilingual_fuzzy_and_page(){
        let items=demo();
        let find=|s:&str,offset|search(&items,&Query{query:s.into(),offset});
        assert_eq!(items.len(),17);
        for s in ["蓝天","藍天","BLue-Sky１２","天 12","sky 蓝","neoa","BlueSyk12","testsky"] {
            assert_eq!(find(s,0)["rows"][0]["id"],"neo_a","{s}");
        }
        assert_eq!(find("model_1",0)["rows"][0]["id"],"model_1");
        assert_eq!(find("样件",0)["total"],16);
        assert_eq!(find("样件",12)["rows"].as_array().unwrap().len(),4);
        assert_eq!(find("!!!",0)["total"],0);
        assert_eq!(find("不存在",0)["total"],0);
    }
    #[test]
    fn invalid_or_unrelated_data_is_not_a_catalog(){
        assert!(body(&[0;64]).is_none());
        assert!(units(&[255;64]).is_none());
        assert!(catalog("a;b\nhello;world").is_none());
        assert!(catalog("id;<English>\ndemo_shop;\"oops").is_none());
    }
}
