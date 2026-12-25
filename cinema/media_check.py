"""Synthetic DLNA, JPEG and MP4 fixtures. Never contacts a server."""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run,check_output
from io import BytesIO
from PIL import Image
from playwright.sync_api import sync_playwright
import re,sys

def encode(*args):
    run(['ffmpeg','-loglevel','error','-y',*args],check=True)
def jpeg(w,h,orientation=1):
    out=BytesIO()
    exif=Image.Exif()
    exif[274]=orientation
    Image.new('RGB',(w,h),'teal').save(out,'JPEG',exif=exif)
    return out.getvalue()

with TemporaryDirectory() as d,sync_playwright() as pw:
    temp=Path(d)
    for n,size in [(1,'1080x1920'),(2,'1920x1080'),(3,'1920x1080')]:
        src=temp/'source.mp4'
        dest=temp/f'{n}.mp4'
        half='iw:ih/2' if n==1 else 'iw/2:ih'
        encode('-f','lavfi','-i','color=c=0x1870c0:s='+size+':r=10:d=1.5,drawbox=0:0:'+half+':0xf6a744:t=fill','-c:v',
               'libx265' if n==3 else 'libx264','-preset','ultrafast','-threads','2',src)
        encode('-display_rotation','0' if n==1 else '-90','-i',src,'-c','copy',dest)
        if n>1:
            rotation=check_output(['ffprobe','-v','error','-show_entries','stream_side_data=rotation',dest])
            assert b'rotation=-90' in rotation
            assert dest.read_bytes().index(b'moov')>dest.read_bytes().index(b'mdat')
    browser=pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
    p=browser.new_page(viewport={'width':1920,'height':1080})
    p.set_default_timeout(5000)
    errors=[]; requests=[]; ranges=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    origin='http://192.168.0.123:8200/MediaItems/'
    photos={0:jpeg(4032,3024,6),1080:jpeg(809,1080),1008:jpeg(756,1008),240:jpeg(360,240)}
    def route(r):
        req=r.request
        url=req.url
        if url.startswith('file:'):return r.continue_()
        cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Expose-Headers':'Content-Range'}
        if req.method=='OPTIONS':return r.fulfill(status=204,headers=cors)
        if '/smb/ping' in url:return r.fulfill(json={'ok':True,'version':'1.58.0'},headers=cors)
        if '/dlna/browse' in url:
            code=req.post_data_json['id']
            requests.append(code)
            entries=([dict(isDir=True,id='A',title='Test'),dict(isDir=True,id='M',title='Media')] if code=='64' else
                     [dict(title='Film',url=origin+'1.mp4',width=1920,height=1080),dict(title='Show.S01E02',url=origin+'2.mp4',width=3840,height=2160)] if code=='M' else
                     [dict(isDir=True,id='B',title='Folder')] if code=='A' else
                     [dict(title=name,url=origin+name,id=name) for name in ['1.mp4','2.mp4','4.jpg']])
            return r.fulfill(json=dict(ok=True,entries=entries),headers=cors)
        if '/cinema/media' in url or url.startswith(origin):
            import urllib.parse
            path=urllib.parse.unquote(url)
            if '.jpg' in path:
                key=int(path.split('height=')[-1]) if 'height=' in path else 0
                requests.append(key)
                return r.fulfill(body=photos[key],content_type='image/jpeg',headers=cors)
            movie=(temp/path.split('/')[-1]).read_bytes()
            match=re.match(r'bytes=(\d+)-(\d*)',req.headers.get('range',''))
            if match:
                start=int(match[1]);end=int(match[2]) if match[2] else len(movie)-1
                if end>=len(movie):
                    errors.append('416')
                    return r.fulfill(status=416)
                ranges.append((start,end))
                cors['Content-Range']=f'bytes {start}-{end}/{len(movie)}'
                return r.fulfill(status=206,body=movie[start:end+1],content_type='video/mp4',headers=cors)
            return r.fulfill(body=movie,content_type='video/mp4',headers=cors)
        return r.abort()
    p.route('**/*',route)
    p.add_init_script("""if(!localStorage.config)localStorage.config=JSON.stringify({
      photoSources:[{dlna:true,id:'test',name:'Test',host:'192.168.0.123'}]})""")
    p.goto((Path(__file__).parent/'dist/index.html').resolve().as_uri())
    p.locator('nav button').nth(4).click()
    p.wait_for_selector('.tiles .card')
    assert not requests
    p.get_by_text('Обновить',exact=True).first.click()
    p.wait_for_selector('.tiles canvas')
    assert requests[:3]==['64','A','B'],requests
    assert p.evaluate("snapshots.get('test').videos")==2
    p.reload()
    p.locator('nav button').nth(4).click()
    p.wait_for_selector('.tiles canvas')
    assert requests.count('64')==1
    assert p.evaluate("async url=>await movieInfo({url},new AbortController().signal)",origin+'3.mp4')==dict(width=1920,height=1080,rotation=90)
    # Launch the focused slideshow immediately after entering Photos.
    assert 'Вся библиотека' in p.locator('#shell .focus').inner_text()
    p.keyboard.press('Enter')
    p.wait_for_selector('#screen')
    for selector in ('aside','header','footer','.tiles .card','#notice'):
        assert not p.locator(selector).first.is_visible(),selector
    for i in [1,2]:
        p.wait_for_function("i=>show&&show.ready&&show.i===i",arg=i-1)
        frame=p.locator('#screen video').bounding_box()
        assert frame==dict(x=656,y=0,width=608,height=1080),frame
        assert not p.locator('#transport').count()
    p.wait_for_selector('#screen canvas')
    assert p.evaluate("document.querySelector('#screen canvas').height===1080 && document.querySelector('#screen canvas').width===810")
    assert not p.locator('#transport').count()
    assert not p.locator('#shell').is_visible()
    p.keyboard.press('Enter')
    assert p.locator('#transport').is_visible()
    p.keyboard.press('Escape')
    assert p.locator('#screen').is_visible() and not p.locator('#transport').count()
    p.keyboard.press('Escape')
    assert not p.locator('#screen').is_visible()
    assert p.locator('aside').is_visible() and p.locator('.tiles .card').first.is_visible()
    assert 'Вся библиотека' in p.locator('#shell .focus').inner_text()
    before_resize=len(requests)
    dims=p.evaluate("""async()=>{cfg.hd=true;const c=await picture(flatten([snapshots.get('test')])[2]);return [c.width,c.height]}""")
    assert dims==[756,1008] and [size for size in requests[before_resize:] if size!=240]==[1080,1008],(dims,requests)
    before=len(ranges)
    p.get_by_text('Мое видео · 2').first.click()
    p.wait_for_selector('.tiles .card')
    p.wait_for_timeout(800)
    assert p.locator('.tiles strong').all_inner_texts()==['▶ MP4','▶ MP4']
    assert len(ranges)==before and not p.locator('.tiles canvas,video').count()
    if len(sys.argv)>1:
        p.screenshot(path=sys.argv[1])
    print('Static video tiles, no preview range reads')
    p.evaluate("cfg.mediaHost='192.168.0.123';openPage(1)")
    p.get_by_text('Обновить',exact=True).click()
    p.wait_for_selector('.card')
    assert p.locator('.card b').all_inner_texts()==['FHD']
    p.evaluate('openPage(2)')
    p.wait_for_selector('.card')
    assert p.locator('.card b').all_inner_texts()==['4K']
    assert requests.count('M')==1
    assert not errors,errors
    print('DLNA persistence, HEVC metadata, AVC portrait playback, EXIF, resized fallback OK',len(ranges))
    browser.close()
