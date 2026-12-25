"""Build a staging directory for Tizen Studio and an unsigned widget."""
from pathlib import Path
from subprocess import run
from zipfile import ZipFile, ZIP_DEFLATED
import os, shutil

os.chdir(Path(__file__).resolve().parent)
base = Path('../tizen-app')
out = Path('dist')
out.mkdir(exist_ok=True)
(out/'service').mkdir(exist_ok=True)
service = out/'service/service.js'
run(['node', '../scripts/bundle-service.js', str(service)], check=True)

def adapt(source, target, changes):
    data = source.read_text(encoding='utf8')
    for before, after in changes:
        if before not in data:
            raise RuntimeError('Check upstream change in ' + str(source) + ' near ' + before)
        data = data.replace(before, after)
    target.write_text(data, encoding='utf8')

common = [('madebypatk','TslCinema1'), ('8127','8137')]
adapt(base/'config.xml', out/'config.xml', common + [
    ('http://madebypatrick.com/vlctv','https://example.org/tessel-cinema'),
    ('version="1.57.0"','version="1.59.1"'),
    ('<icon src="icon.png"/>','<icon src="cinema-hd.png"/>'),
    ('<name>Tessel</name>','<name>Tessel Cinema</name>'),
    ('<description>Media player for Samsung Tizen TV — plays network streams, USB files, SMB shares, HLS, DASH and more via AVPlay.</description>', '<description>Tessel Cinema — SMB, IPTV и фото</description>'),
    ('required_version="4.0"', 'required_version="6.0"')])
adapt(base/'js/smb.js', out/'smb.js', common)
adapt(service, service, [
    ('function handleDlnaBrowse(req, res) {', Path('relay.js').read_text(encoding='utf8')+'\nfunction handleDlnaBrowse(req, res) {'),
    ('pick = didlPickMedia(media);', "pick = media.filter(function(m){return /\\/MediaItems\\//i.test(m.url);})[0] || didlPickMedia(media);"),
    ('var DLNA_MAX_ENTRIES = 5000;', 'var DLNA_MAX_ENTRIES = 100000;'),
    ('var PORT        = 8127;', 'var PORT        = 8137;'),
    ("if (u.pathname === '/smb/ping')", """if (u.pathname === '/cinema/media' && req.method === 'GET') return cinemaMedia(req,res,u.query);
    if (u.pathname !== '/dlna/browse' && !/^\\/smb\\/(ping|quit|connect|list|stream)$/.test(u.pathname)) {
        cors(res, 403, 'text/plain'); return res.end('Forbidden');
    }
    if (u.pathname === '/smb/ping')"""),
    ('out.push({ name: name, isDir: !!(attrs', """var stamp = readU64LE(buf, p + 8) || readU64LE(buf, p + 24);
            out.push({ added: Math.max(0, stamp / 10000 - 11644473600000), name: name, isDir: !!(attrs""")])
shutil.copy(base/'js/tmdb.js', out)
shutil.copy('../LICENSE', out)
shutil.copy('../LICENSE-Tessel', out)
files = ['index.html','style.css','core.js','media.js','movies.js','guide.js','memories.js','catalog.js','gallery.js','viewer.js','photo.js','app.js','countries.js','icon.png']
for file in files:
    shutil.copy(file, out)
shutil.copy('icon.png',out/'cinema-hd.png')
files[files.index('icon.png')]='cinema-hd.png'
with ZipFile('Cinema-unsigned.wgt','w', ZIP_DEFLATED) as widget:
    for file in files + ['smb.js','tmdb.js','config.xml','LICENSE','LICENSE-Tessel','service/service.js']:
        if file.endswith('.js'):
            run(['node','--check',str(out/file)],check=True)
        widget.write(out/file, file)
# A standalone browser preview outside the widget.
preview = (out/'index.html').read_text(encoding='utf8').replace(
    '<script src="$WEBAPIS/webapis/webapis.js"></script>', '').replace(
    '<script src="smb.js"></script>', '').replace(
    '<script src="app.js">','<script src="demo.js"></script><script src="app.js">')
preview = preview.replace('<link rel="stylesheet" href="style.css">',
    '<style>'+Path('style.css').read_text(encoding='utf8')+'</style>')
for name in ['tmdb.js','core.js','media.js','movies.js','guide.js','memories.js','catalog.js','gallery.js','viewer.js','photo.js','demo.js','app.js']:
    source = (out/name if name=='tmdb.js' else Path(name)).read_text(encoding='utf8')
    preview = preview.replace('<script src="'+name+'"></script>', '<script>'+source+'</script>')
Path('preview.html').write_text(preview,encoding='utf8')
