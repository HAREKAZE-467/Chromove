"""Build a complete portable Windows package using the pinned upstream native runtime."""
import datetime as dt, hashlib, json, os, re, shutil, sys, tarfile, uuid, zipfile
from pathlib import Path

if len(sys.argv) != 3:
    raise SystemExit('Usage: package-overlay.py BUILD_DIR PRISTINE_UPSTREAM_SOURCE')
base = Path(sys.argv[1]).resolve()
source = base / 'source'
pristine = Path(sys.argv[2]).resolve()
original = base / 'windows-base.zip'
out = base / 'deliver'
out.mkdir(exist_ok=True)
name = 'Chromove-0.1.2-AI-Preview-Windows-x64'
target = out / (name + '.zip')
temporary = out / (name + '.tmp')

with original.open('rb') as reader:
    assert hashlib.file_digest(reader, 'sha256').hexdigest() == '36efa77122373275b442c57497618bd0727e85bfc20aee67db59e15d4752af8e'

console = Path('workbench/console')
files = {}
for path in (source / console).rglob('*'):
    rel = path.relative_to(source)
    sub = rel.relative_to(console)
    distributable = sub.parts[0] == 'public' or (len(sub.parts) == 1 and sub.suffix == '.mjs')
    if not distributable or not path.is_file() or path.is_symlink():
        continue
    original_path = pristine / rel
    if not original_path.exists() or path.read_bytes() != original_path.read_bytes():
        files[str(rel)] = path
assert files, 'No changes to portable runtime'
texture_scope = {'public/'+f+'.mjs' for f in (
    'area-editors','chromove-surface-workflow','material-focus','paint-area-adapter',
    'paint-live-view','viewport3d')}
assert all(str(Path(f).relative_to(console)) in texture_scope or re.fullmatch(r"(?:public/chromove-|agent-|model-services|creative-service|server|task-).*", str(Path(f).relative_to(console))) for f in files), sorted(files)
with zipfile.ZipFile(original) as src:
    entries = {x.filename: x for x in src.infolist()}
    marker = [n for n in entries if n.endswith('resources/build-info.json')]
    assert len(marker) == 1, marker
    prefix = marker[0].removesuffix('resources/build-info.json')
    original_metadata = json.loads(src.read(marker[0]))
    assert original_metadata['sourceCommit'].startswith('38580bf'), original_metadata
    requirements = ['Chromove.exe', 'bin/arachne.exe',
        'resources/workspace/workbench/console/arachne_paint.dll',
        'resources/workspace/workbench/console/arachne-paint-tools.exe']
    assert all(prefix + f in entries for f in requirements), requirements

    overlay = {prefix + 'resources/workspace/' + f: p.read_bytes() for f, p in files.items()}
    original_metadata.update(sourceDirty=True, buildId=str(uuid.uuid4()),
        created=dt.datetime.now(dt.timezone.utc).isoformat(), distribution='Chromove AI assistant preview; native files from pinned Windows release',
        aiOverlaySHA256={f: hashlib.sha256(p.read_bytes()).hexdigest() for f, p in sorted(files.items())})
    source_archive = base / 'Chromove-complete-corresponding-source.tar.gz'
    with tarfile.open(source_archive, 'w:gz', compresslevel=5) as tar:
        # Source distribution uses the exact upstream manifest plus new checked source.
        manifest = {f.relative_to(pristine) for f in pristine.rglob('*') if f.is_file() and 'node_modules' not in f.relative_to(pristine).parts}
        manifest.update(Path(f) for f in files)
        tests = (source / console / 'tests')
        manifest.update(f.relative_to(source) for f in tests.glob('chromove-*.mjs') if f.is_file())
        for rel in sorted(manifest):
            f = source / rel
            if f.is_file() and not f.is_symlink():
                tar.add(f, arcname='Chromove-0.1.2-AI-Preview-source/'+str(rel), recursive=False)
        tar.add(Path(__file__), arcname='Chromove-0.1.2-AI-Preview-source/tools/package-overlay.py', recursive=False)
    overlay[prefix + 'Chromove-complete-corresponding-source.tar.gz'] = source_archive.read_bytes()
    overlay[marker[0]] = (json.dumps(original_metadata, ensure_ascii=False, indent=2) + '\n').encode()
    notes = base / 'AI-Preview-notes.md'
    if notes.is_file():
        overlay[prefix + 'AI-Preview-使用说明.md'] = notes.read_bytes()

    mapping = lambda f: name + '/' + f[len(prefix):]
    with zipfile.ZipFile(temporary, 'w', allowZip64=True, compression=zipfile.ZIP_DEFLATED, compresslevel=4) as dst:
        for n, item in entries.items():
            assert n.startswith(prefix)
            if item.is_dir() or n in overlay:
                continue
            new_info = zipfile.ZipInfo(mapping(n), item.date_time)
            new_info.compress_type = zipfile.ZIP_DEFLATED
            new_info.external_attr = item.external_attr
            with src.open(item) as inp, dst.open(new_info, 'w', force_zip64=True) as outp:
                shutil.copyfileobj(inp, outp, length=2**20)
        for n, data in overlay.items():
            dst.writestr(mapping(n), data)
    with zipfile.ZipFile(temporary) as verified:
        assert verified.testzip() is None
        for n, entry in entries.items():
            if not entry.is_dir() and n not in overlay:
                dst = verified.getinfo(mapping(n))
                assert (dst.file_size, dst.CRC) == (entry.file_size, entry.CRC), n
        for n, data in overlay.items():
            assert verified.read(mapping(n)) == data, n
os.replace(temporary, target)
with target.open('rb') as reader:
    digest = hashlib.file_digest(reader, 'sha256').hexdigest()
(out / 'SHA256SUMS.txt').write_text(f'{digest}  {target.name}\n')
print(f'{target} {target.stat().st_size} bytes SHA256 {digest}')
print('Runtime replacements:', *sorted(files), sep='\n')
