// SPDX-License-Identifier: GPL-3.0-only
//! Host-selected external originals. The renderer receives metadata and
//! short-lived identifiers only. Never use a display name as an output path.
use super::*;
use image::ImageEncoder;
use wt_unpack::texlib::{shrink, Rgba};

pub type Files = BTreeMap<String, (PathBuf, String)>;

fn decode(bytes: &[u8], ext: &str) -> Result<(vehicle::Image, Value)> {
    if matches!(ext, "dds" | "tga") {
        return skin::decode(bytes, ext == "dds");
    }
    let format = match ext {
        "png" => image::ImageFormat::Png,
        "jpg" | "jpeg" => image::ImageFormat::Jpeg,
        "webp" => image::ImageFormat::WebP,
        _ => bail!("不支持的贴图类型"),
    };
    let reader = image::ImageReader::with_format(std::io::Cursor::new(bytes), format);
    let (w, h) = reader.into_dimensions()?;
    ensure!(w.min(h) > 0 && w.max(h) <= 8192, "尺寸异常");
    let img = image::load_from_memory_with_format(bytes, format)?;
    ensure!(img.width() == w && img.height() == h, "解码尺寸不符");
    let alpha = img.color().has_alpha();
    Ok((
        vehicle::Image {
            width: w,
            height: h,
            rgba: img.into_rgba8().into_raw(),
        },
        json!({"width":w,"height":h,"mips":1,"alpha":alpha,"encoding":ext.to_ascii_uppercase()}),
    ))
}

fn load(
    path: &Path,
    expected: Option<&str>,
    mut store: Option<&mut sources::Store>,
) -> Result<(vehicle::Image, Value)> {
    ensure!(safe(path, false), "本地贴图不可读");
    let file = fs::File::open(path)?;
    let size = file.metadata()?.len();
    ensure!(size > 0 && size <= 360 << 20, "无效的本地贴图尺寸");
    let mut bytes = Vec::new();
    file.take(size + 1).read_to_end(&mut bytes)?;
    ensure!(bytes.len() as u64 == size, "贴图读取期间发生变化");
    let hash = format!("{:x}", Sha256::digest(&bytes));
    ensure!(expected.is_none_or(|e| e == hash), "本地贴图内容已变化");
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .context("缺扩展名")?
        .to_ascii_lowercase();
    let (img, mut info) = decode(&bytes, &ext)?;
    info["sha256"] = json!(hash);
    info["bytes"] = json!(size);
    info["file"] = json!(path
        .file_name()
        .and_then(|x| x.to_str())
        .context("无效贴图名")?);
    info["origin"] = json!("player");
    info["format"] = info["encoding"].clone();
    info["kind"] = json!("2d");
    if let Some(s) = store.as_mut() {
        info["raw"] = json!(s.put(&bytes, &ext)?);
        drop(bytes);
        let mut png = Vec::new();
        image::codecs::png::PngEncoder::new(&mut png).write_image(
            &img.rgba,
            img.width,
            img.height,
            image::ExtendedColorType::Rgba8,
        )?;
        info["png"] = json!(s.put(&png, "png")?);
    }
    Ok((img, info))
}

pub fn probe(list: &Path) -> Result<Value> {
    let paths: Vec<PathBuf> =
        serde_json::from_reader(std::io::BufReader::new(fs::File::open(list)?))?;
    let results: Vec<_> = paths
        .iter()
        .map(|path| match load(path, None, None) {
            Ok((_, info)) => info,
            Err(_) => json!({"error":"文件不可读、尺寸超出解码范围或格式不受支持"}),
        })
        .collect();
    Ok(json!({"version":1,"items":results}))
}

pub fn resolve(
    key: &str,
    source: &(PathBuf, String),
    side: u32,
    store: Option<&mut sources::Store>,
) -> Result<(Option<vehicle::Image>, Value)> {
    let (image, info) =
        load(&source.0, Some(&source.1), store).with_context(|| format!("WT_LOCAL_FILE {key}"))?;
    let mut report = json!({"key":key,"status":"local","source":info,"failures":[]});
    if side == 0 {
        return Ok((None, report));
    }
    let p = shrink(
        Rgba {
            width: image.width,
            height: image.height,
            rgba: image.rgba,
        },
        side,
    );
    report["preview"] = json!([p.width, p.height]);
    Ok((
        Some(vehicle::Image {
            width: p.width,
            height: p.height,
            rgba: p.rgba,
        }),
        report,
    ))
}
