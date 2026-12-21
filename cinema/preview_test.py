"""Offline checks for grid layout, static videos and EXIF-aware display."""
from pathlib import Path
from io import BytesIO
from base64 import b64encode
from PIL import Image,ImageOps
from playwright.sync_api import sync_playwright

def corners(img):
    w,h=img.size
    return [img.getpixel((x,y)) for y in (h//4,3*h//4) for x in (w//4,3*w//4)]

def fixture(tag):
    img=Image.new('RGB',(160,96))
    for i,c in enumerate(('red','green','blue','yellow')):
        x,y=(i%2)*80,(i//2)*48
        img.paste(c,(x,y,x+80,y+48))
    exif=Image.Exif()
    exif[274]=tag
    out=BytesIO()
    img.save(out,'JPEG',quality=96,exif=exif)
    expected=ImageOps.exif_transpose(Image.open(out))
    return b64encode(out.getvalue()).decode(),expected.size,corners(expected)

with sync_playwright() as pw:
    browser=pw.chromium.launch()
    for native in (True,False):
        p=browser.new_page(viewport={'width':1920,'height':1080})
        p.route('**/*',lambda r:r.continue_() if r.request.url.startswith('file:') else r.abort())
        if not native:
            # Simulate a decoder that ignores APP1. Keep the original bytes intact
            # for the application's own parser and strip EXIF only at decode time.
            p.add_init_script("""()=>{
              const decode=URL.createObjectURL.bind(URL);
              URL.createObjectURL=()=>decode(window.noExif);
              const ImageClass=Image;
              window.Image=class extends ImageClass{
                set src(url){super.src=url.startsWith('data:image/jpeg')?'data:,':url}
              };
            }""".replace('()=>{','(()=>{')+')()')
        p.goto((Path(__file__).parent/'dist/index.html').resolve().as_uri())
        p.wait_for_selector('article button')
        assert p.evaluate('nativeExif')==native
        for tag in [6,1,8,3,2,4,5,7]:
            src,size,expected=fixture(tag)
            actual=p.evaluate("""async src=>{
              const bytes=Uint8Array.from(atob(src),c=>c.charCodeAt(0));
              const exif=atob(src).indexOf('Exif')-4;
              const end=exif+2+new DataView(bytes.buffer).getUint16(exif+2);
              window.noExif=new Blob([bytes.slice(0,exif),bytes.slice(end)],{type:'image/jpeg'});
              window.fetch=async()=>new Response(bytes,{headers:{'Content-Type':'image/jpeg'}});
              const c=await picture({name:'sample.jpg',path:'/test.jpg'});
              const w=c.width,h=c.height,ctx=c.getContext('2d'),colors=[];
              for(const y of [h/4,h*3/4])for(const x of [w/4,w*3/4])
                colors.push(Array.from(ctx.getImageData(x,y,1,1).data).slice(0,3));
              return [[w,h],colors];
            }""",src)
            assert tuple(actual[0])==size,(tag,native,actual[0],size)
            assert all(abs(a-b)<5 for x,y in zip(actual[1],expected) for a,b in zip(x,y)),(tag,native,actual,expected)
        print('EXIF 1–8 corner colors OK, native rotation:',native)
        p.close()
    p=browser.new_page(viewport={'width':1920,'height':1080})
    p.route('**/*',lambda r:r.continue_() if r.request.url.startswith('file:') else r.abort())
    p.goto((Path(__file__).parent/'dist/index.html').resolve().as_uri())
    p.wait_for_selector('article button')
    p.evaluate("""()=>{
      const check=(v,msg)=>{if(!v)throw Error(msg)};
      window.videoReads=0;
      const make=document.createElement.bind(document);
      document.createElement=tag=>{if(tag==='video')videoReads++;return make(tag)};
      window.fetch=()=>{videoReads++;throw Error('unexpected network')};
      const files=['MP4','mov'].map(ext=>({name:'clip.'+ext,clip:true}));
      const dirs=Array.from({length:25},(_,i)=>({name:'Folder '+i,files,dirs:[],count:2,videos:2}));
      reset('Gallery');side=false;y=0;x=0;
      actions('',[['Мое видео',()=>{}]]);actions('',[['More',()=>{}]]);
      tiles(dirs,files,()=>{});focus();
      const bounds=()=>{const cards=Array.from(panel.querySelectorAll('.album'));
        check(cards.length===15,'expected 15 albums');
        check(new Set(cards.map(n=>n.getBoundingClientRect().top)).size===3,'expected 3 rows');
        for(const c of cards){
          const box=c.querySelector('.art').getBoundingClientRect();
          check(Math.abs(box.height/box.width-.7125)<.001,'aspect ratio');
          check(c.querySelector('label').getBoundingClientRect().bottom<=panel.getBoundingClientRect().bottom,'clipped label');
        }};
      bounds();
      for(let i=0;i<6;i++)control('ArrowDown');
      bounds();control('ArrowDown');
      check(panel.querySelector('.focus strong').textContent.includes('MP4'),'static MP4');
      control('ArrowRight');
      check(panel.querySelector('.focus strong').textContent.includes('MOV'),'static MOV');
    }""")
    p.wait_for_timeout(700)
    assert p.evaluate('videoReads===0 && !document.querySelector(".tiles canvas")')
    browser.close()
    print('15 complete albums, static MP4 and MOV, no video reads OK')
