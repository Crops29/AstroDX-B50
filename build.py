"""Build AstroDX B50 on Windows with the .NET Framework C# compiler."""
import argparse
import base64
import gzip
import hashlib
import html
import http.client
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parent
OUT = ROOT / 'out'
ASSETS = ROOT / '.resources'
RELEASE = 'https://github.com/Crops29/AstroDX-B50/releases/download/v1.1/AstroDX-B50-1.1.exe'
EXPECTED = '8fd1e612b603fa5b36e76fb9eac387defeba9cf4152019efe7c3b1578685c8af'
SIZE = 15513088
MANIFEST = json.loads((ROOT / 'data/resources.json').read_text('utf8'))
MIME = {'.png':'image/png', '.webp':'image/webp', '.jpg':'image/jpeg',
        '.woff2':'font/woff2', '.svg':'image/svg+xml', '.gif':'image/gif'}


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read(name):
    return (ROOT / name).read_text(encoding='utf-8-sig')


def download():
    """Resume interrupted transfers. Only consume a fully verified file."""
    OUT.mkdir(exist_ok=True)
    partial = OUT / 'v1.1-download.part'
    for attempt in range(4):
        offset = partial.stat().st_size if partial.exists() else 0
        if offset >= SIZE:
            if offset == SIZE and digest(partial.read_bytes()) == EXPECTED:
                break
            offset = 0
        request = urllib.request.Request(RELEASE, headers={'User-Agent':'AstroDX-B50-build'})
        if offset:
            request.add_header('Range', 'bytes=%d-' % offset)
        try:
            print('Downloading resources, attempt %d, starting at %d bytes' % (attempt+1, offset), flush=True)
            with urllib.request.urlopen(request, timeout=25) as response:
                if response.status == 200:
                    offset = 0
                elif response.status != 206 or not response.headers.get('Content-Range','').startswith('bytes %d-' % offset):
                    raise OSError('Unexpected byte range')
                with partial.open('ab' if offset else 'wb') as stream:
                    while offset < SIZE:
                        block = response.read1(min(SIZE-offset, 256*1024))
                        if not block:
                            raise OSError('Incomplete download')
                        stream.write(block)
                        offset += len(block)
            if offset == SIZE and digest(partial.read_bytes()) == EXPECTED:
                break
        except (OSError, http.client.HTTPException) as exc:
            print('Download interrupted:', type(exc).__name__, flush=True)
        time.sleep(attempt+1)
    else:
        raise SystemExit('Download failed. Download the original EXE from ' + RELEASE +
                         ' and use python build.py --resources-from PATH_TO_EXE')
    data = partial.read_bytes()
    partial.unlink()
    return data


def restore(exe):
    """Recover only artwork, fonts and WebView2 redistributables from v1.1."""
    if all((ASSETS / key).is_file() and digest((ASSETS / key).read_bytes()) == sha
           for key, sha in MANIFEST.items()):
        return
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp)
        data = exe.read_bytes() if exe else download()
        if digest(data) != EXPECTED:
            raise ValueError('Expected the original Windows v1.1 release. Check its SHA-256.')
        (work/'release.exe').write_bytes(data)
        # Reflection-only loading never starts the application.
        ps = r"""
        $ErrorActionPreference = 'Stop'
        $asm = [Reflection.Assembly]::ReflectionOnlyLoad([IO.File]::ReadAllBytes((Resolve-Path 'release.exe').Path))
        foreach ($key in 'core.dll', 'forms.dll', 'loader.dll', 'page.gz') {
            $stream = $asm.GetManifestResourceStream($key)
            $dest = [IO.File]::Create((Join-Path $PWD.Path $key))
            try { $stream.CopyTo($dest) } finally { $stream.Dispose(); $dest.Dispose() }
        }
        """
        subprocess.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', ps],
                       cwd=work, check=True)
        page = gzip.decompress((work/'page.gz').read_bytes())
        blobs = {}
        for blob in re.finditer(rb'data:(?:image|font)/[\w+]+;base64,([A-Za-z0-9+/=]+)', page):
            raw = base64.b64decode(blob[1], validate=True)
            blobs[digest(raw)] = raw
        for key, sha in MANIFEST.items():
            raw = (work/Path(key).name).read_bytes() if key.startswith('sdk/') else blobs[sha]
            if digest(raw) != sha:
                raise ValueError('Resource mismatch: ' + key)
            target = ASSETS/key
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(raw)


def image(key):
    path = ASSETS/key
    return 'data:' + MIME[path.suffix] + ';base64,' + base64.b64encode(path.read_bytes()).decode('ascii')


def render():
    images = {k:image(k) for k in MANIFEST if k.startswith('assets/')}
    jackets = {Path(k).stem:image(k) for k in MANIFEST if k.startswith('jackets/')}
    insert = {
        'bundled-images':'const localImages=' + json.dumps(images) + ';const jacketFiles=' + json.dumps(jackets) + ';',
        'style.css':read('ui/style.css'),
        'WindowsUI.css':read('ui/WindowsUI.css'),
        'notices':html.escape(read('LICENSE') + '\n' + read('THIRD_PARTY.txt')),
        'alias-index':'globalThis.songSearch=SongSearch.create(' + read('data/aliases.json').replace('<',r'\u003c') + ');',
        'merge-ui':read('ui/merge.js') + '\n{\nconst songLibrary=' + read('data/catalog.json') +
                   ';\nconst editorLibrary={...' + read('data/editor-notes.json') + ',...songLibrary};\n' +
                   read('ui/Editor.js') + '\n' + read('ui/SongQuery.js') + '\n' + read('ui/WindowsUI.js') + '\n}'
    }

    def expand(match):
        key = match[1]
        if key.startswith('script:'):
            code = read('ui/' + key[7:])
            return '\n' + code.replace('</script', '<\\/script') + '\n'
        return insert[key]

    template = re.sub(r'{{([^{}]+)}}', lambda m:m[0] if m[1].startswith('asset:') else expand(m),
                      read('ui/index.html'))
    return re.sub(r'{{asset:([^{}]+)}}', lambda m:image(m[1]), template).encode('utf8')


def compile_app():
    OUT.mkdir(exist_ok=True)
    compiler = Path(os.environ['WINDIR'])/'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    version = '1.3'
    name = f'AstroDX-B50-{version}.exe'
    with tempfile.TemporaryDirectory(dir=OUT) as tmp:
        page = Path(tmp)/'desktop.gz'
        page.write_bytes(gzip.compress(render(), compresslevel=6, mtime=0))
        exe = Path(tmp)/name
        subprocess.run([str(compiler), '/nologo', '/target:winexe', '/platform:x64',
            '/optimize+', '/codepage:65001', '/win32manifest:desktop/app.manifest',
            '/win32icon:desktop/app.ico', '/out:'+str(exe),
            '/reference:System.Windows.Forms.dll,System.Drawing.dll,System.Net.Http.dll,System.Web.Extensions.dll',
            '/reference:.resources/sdk/core.dll,.resources/sdk/forms.dll',
            '/resource:'+str(page)+',page.gz',
            *['/resource:.resources/sdk/'+key+','+key for key in ('core.dll','forms.dll','loader.dll')],
            *[str(f) for f in sorted((ROOT/'desktop').glob('*.cs'))]], check=True, cwd=ROOT)
        exe.replace(OUT/name)
    package = OUT/f'AstroDX-B50-{version}-Windows-x64.zip'
    with zipfile.ZipFile(package,'w',zipfile.ZIP_DEFLATED) as archive:
        archive.write(OUT/name,name)
        archive.writestr('使用说明.txt',read('desktop/使用说明.txt').encode('utf-8-sig'))
        archive.write(ROOT/'LICENSE','LICENSE')
        archive.write(ROOT/'THIRD_PARTY.txt','THIRD_PARTY.txt')
    sums = ''.join(digest(f.read_bytes())+'  '+f.name+'\n' for f in (OUT/name,package))
    (OUT/f'SHA256SUMS-{version}.txt').write_bytes(sums.encode('ascii'))
    print('Built',OUT/name)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--resources-from',type=Path,help='Local copy of the original v1.1 EXE for offline resource restoration')
    restore(parser.parse_args().resources_from)
    compile_app()
