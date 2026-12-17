// SPDX-License-Identifier: GPL-3.0-only
use super::*;
use std::collections::HashSet;
use zip::ZipArchive;

fn identifier(s: &str) -> bool {
    let lower = s.to_ascii_lowercase();
    let stem = lower.split('.').next().unwrap_or_default();
    !s.is_empty()
        && s.len() <= 126
        && !s.starts_with(['-', '.'])
        && !s.ends_with('.')
        && !s.contains("..")
        && s.bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"_.-".contains(&b))
        && !matches!(stem, "con" | "prn" | "aux" | "nul")
        && !(stem.len() == 4
            && matches!(&stem[..3], "com" | "lpt")
            && stem.as_bytes()[3].is_ascii_digit())
}
fn field<'a>(line: Option<&'a str>, prefix: &str) -> Result<&'a str> {
    line.and_then(|s| s.strip_prefix(prefix))
        .and_then(|s| s.strip_suffix('"'))
        .context("BLK 映射无效")
}
// Only the canonical outputs of the two optional export paths are installable.
fn verify(text: &str, files: &HashSet<String>) -> Result<()> {
    let text = text
        .strip_prefix("name:t=\"user\"\n")
        .and_then(|x| x.strip_suffix('\n'))
        .context("BLK 头无效")?;
    let text = if let Some(rest) = text.strip_prefix("scale:r=") {
        let (raw, body) = rest.split_once("\n\n").context("比例格式无效")?;
        ensure!(
            raw.len() == 8
                && raw.as_bytes()[1] == b'.'
                && raw
                    .bytes()
                    .enumerate()
                    .all(|(i, b)| i == 1 || b.is_ascii_digit())
                && (0.2..=2.0).contains(&raw.parse::<f64>()?),
            "比例无效"
        );
        body
    } else {
        text.strip_prefix('\n').context("BLK 无效")?
    };
    let mut targets = HashSet::new();
    let mut sources = HashSet::new();
    for block in text.split("\n\n") {
        let mut lines = block.lines();
        let kind = lines.next();
        ensure!(
            matches!(kind, Some("replace_tex{" | "set_tex{")),
            "不支持的 BLK 指令"
        );
        let raw = field(lines.next(), "  from:t=\"")?;
        let from = raw.strip_suffix('*').unwrap_or(raw);
        ensure!(
            identifier(from) && sources.insert((kind, from.to_ascii_lowercase())),
            "重复或无效的源名"
        );
        let to = field(lines.next(), "  to:t=\"")?;
        ensure!(files.contains(to), "BLK 与 DDS 不匹配");
        targets.insert(to.to_owned());
        let mut end = lines.next();
        if end != Some("}") {
            ensure!(identifier(field(end, "  param:t=\"")?), "无效参数");
            end = lines.next();
        }
        ensure!(end == Some("}") && lines.next().is_none(), "BLK 附加内容");
    }
    ensure!(targets == *files, "存在未引用文件");
    Ok(())
}
pub(super) fn dds(data: &[u8], size: u64) -> Result<()> {
    ensure!(data.len() >= 128 && &data[..4] == b"DDS ", "DDS 头无效");
    let u = |i: usize| u32::from_le_bytes(data[i..i + 4].try_into().unwrap());
    let (mut w, mut h, mips) = (u(16), u(12), u(28).max(1));
    ensure!(
        u(4) == 124
            && u(76) == 32
            && u(112) == 0
            && u(24) <= 1
            && w.is_power_of_two()
            && h.is_power_of_two()
            && w.max(h) <= 8192
            && mips <= w.max(h).ilog2() + 1,
        "DDS 尺寸无效"
    );
    let block = if u(80) & 4 != 0 {
        match &data[84..88] {
            b"DXT1" | b"ATI1" | b"BC4U" => 8,
            b"DXT3" | b"DXT5" | b"ATI2" | b"BC5U" => 16,
            _ => bail!("DDS 压缩格式不支持"),
        }
    } else {
        ensure!(
            u(80) & 0x45 == 0x41
                && u(88) == 32
                && u(96) == 65280
                && u(104) == 0xff000000
                && matches!((u(92), u(100)), (255, 0xff0000) | (0xff0000, 255)),
            "DDS 通道异常"
        );
        0
    };
    let mut expected = 128u64;
    for _ in 0..mips {
        expected += u64::from(if block > 0 {
            w.div_ceil(4) * h.div_ceil(4) * block
        } else {
            w * h * 4
        });
        w = (w / 2).max(1);
        h = (h / 2).max(1);
    }
    ensure!(size == expected, "DDS 长度无效");
    Ok(())
}

fn extract(file: &Path, name: &str, stage: &Path) -> Result<usize> {
    ensure!(file.metadata()?.len() <= 512 << 20, "ZIP 过大");
    let mut zip = ZipArchive::new(fs::File::open(file)?)?;
    ensure!(zip.len() >= 2, "需要贴图和 BLK");
    let mut names = HashSet::new();
    let mut files = HashSet::new();
    let mut total = 0;
    let mut blk = String::new();
    for i in 0..zip.len() {
        let mut entry = zip.by_index(i)?;
        let filename = entry.name().to_owned();
        let size = entry.size();
        ensure!(
            entry.is_file()
                && !entry.is_symlink()
                && size <= 360 << 20
                && identifier(&filename)
                && names.insert(filename.to_ascii_lowercase()),
            "不安全的 ZIP 条目"
        );
        total += size;
        ensure!(total <= 1024u64 << 20, "解压容量超限");
        let target = stage.join(&filename);
        if filename == format!("{name}.blk") {
            ensure!(size <= 1 << 20, "BLK 过大");
            entry.take(size + 1).read_to_string(&mut blk)?;
            ensure!(blk.len() as u64 == size, "BLK 长度异常");
            fs::File::create_new(target)?.write_all(blk.as_bytes())?;
        } else {
            ensure!(
                filename.to_ascii_lowercase().ends_with(".dds"),
                "只允许 DDS"
            );
            let mut header = [0u8; 128];
            entry.read_exact(&mut header)?;
            dds(&header, size)?;
            let mut f = fs::File::create_new(target)?;
            f.write_all(&header)?;
            ensure!(
                std::io::copy(&mut entry.take(size - 127), &mut f)? == size - 128,
                "DDS 长度异常"
            );
            files.insert(filename);
        }
    }
    verify(&blk, &files)?;
    Ok(files.len())
}
pub(super) fn install(root: &Path, name: &str, file: &Path) -> Result<Value> {
    ensure!(
        identifier(name) && safe(root, true) && child(root, "content/base/res").is_some(),
        "安装目录或包名无效"
    );
    let skins = root.join("UserSkins");
    if !skins.try_exists()? {
        fs::create_dir(&skins)?;
    }
    ensure!(safe(&skins, true), "拒绝链接目录");
    let dest = skins.join(name);
    ensure!(fs::symlink_metadata(&dest).is_err(), "同名涂装已存在");
    let stage = skins.join(format!(
        ".chromove-{}-{}",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)?
            .as_nanos()
    ));
    fs::create_dir(&stage)?;
    let result = extract(file, name, &stage).and_then(|count| {
        ensure!(safe(&skins, true) && !dest.try_exists()?, "目标已变化");
        fs::rename(&stage, &dest)?;
        Ok(json!({"version":1,"count":count}))
    });
    if result.is_err() {
        let _ = fs::remove_dir_all(stage);
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    use zip::{write::SimpleFileOptions, ZipWriter};
    const BLK: &str =
        "name:t=\"user\"\n\nreplace_tex{\n  from:t=\"demo_c*\"\n  to:t=\"demo_c.dds\"\n}\n";
    fn pixels() -> Vec<u8> {
        let mut data = vec![0u8; 132];
        for (pos, value) in [
            (0, 0x20534444u32),
            (4, 124),
            (12, 1),
            (16, 1),
            (76, 32),
            (80, 65),
            (88, 32),
            (92, 255),
            (96, 65280),
            (100, 0xff0000),
            (104, 0xff000000),
        ] {
            data[pos..pos + 4].copy_from_slice(&value.to_le_bytes());
        }
        data
    }
    #[test]
    fn paths_and_reserved_names() {
        for s in [
            "..",
            "a..b",
            "../x",
            "c:foo",
            "out\\file",
            "nul.dds",
            "COM2.foo",
            "a.",
            ".dir",
            "a b",
            "a*",
        ] {
            assert!(!identifier(s));
        }
        assert!(identifier("user-demo_1.dds"));
    }
    #[test]
    fn strict_references() {
        let links = HashSet::from(["demo_c.dds".into()]);
        verify(BLK, &links).unwrap();
        for invalid in [
            BLK.replace("demo_c.dds", "lost.dds"),
            BLK.replace("demo_c*", "demo_c**"),
            BLK.replace("replace_tex", "include"),
            BLK.replace("\n}", "\n  extra:t=\"x\"\n}"),
        ] {
            assert!(verify(&invalid, &links).is_err());
        }
        assert!(verify(
            BLK,
            &HashSet::from(["demo_c.dds".into(), "extra.dds".into()])
        )
        .is_err());
    }
    #[test]
    fn camo_scale_and_paired_overlays() {
        let files = HashSet::from(["demo_c.dds".into()]);
        let body = BLK.replace("\n\n", "\nscale:r=1.000000\n\n");
        verify(&body, &files).unwrap();
        let overlay = BLK
            .split_once("\n\n")
            .unwrap()
            .1
            .replace("replace_tex", "set_tex");
        verify(&format!("{body}\n{overlay}"), &files).unwrap();
        assert!(verify(&body.replace("1.000000", "3.000000"), &files).is_err());
        assert!(verify(&format!("{body}\n{overlay}\n{overlay}"), &files).is_err());
    }
    #[test]
    fn mip_lengths() {
        let mut data = pixels();
        dds(&data, 132).unwrap();
        assert!(dds(&data, 131).is_err());
        data[28] = 2;
        assert!(dds(&data, 132).is_err());
        data[12] = 2;
        data[16] = 2;
        dds(&data, 148).unwrap();
    }
    #[test]
    fn install_rejects_traversal_and_never_merges() {
        let root = std::env::temp_dir().join(format!(
            "wt-test-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&root).unwrap();
        fs::create_dir_all(root.join("content/base/res")).unwrap();
        let zip = root.join("test.zip");
        for (name, content, valid) in [
            ("../demo_c.dds", BLK, false),
            ("demo_c.dds", "invalid", false),
            ("demo_c.dds", BLK, true),
        ] {
            let mut writer = ZipWriter::new(fs::File::create(&zip).unwrap());
            writer
                .start_file(name, SimpleFileOptions::default())
                .unwrap();
            writer.write_all(&pixels()).unwrap();
            writer
                .start_file("demo.blk", SimpleFileOptions::default())
                .unwrap();
            writer.write_all(content.as_bytes()).unwrap();
            writer.finish().unwrap();
            assert_eq!(install(&root, "demo", &zip).is_ok(), valid);
            assert_eq!(
                root.join("UserSkins").read_dir().unwrap().count(),
                usize::from(valid)
            );
        }
        let prior = root.join("UserSkins/demo/demo_c.dds");
        fs::write(&prior, b"keep").unwrap();
        assert!(install(&root, "demo", &zip).is_err());
        assert_eq!(fs::read(&prior).unwrap(), b"keep");
        fs::remove_dir_all(root).unwrap();
    }
}
