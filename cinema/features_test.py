"""Local-only acceptance checks. All network and AVPlay calls are intercepted."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image,TiffImagePlugin
from io import BytesIO
import base64,sys,statistics

def fixture():
    exif=Image.Exif()
    exif[34665]={36867:'2017:05:12 11:35:10'}
    fraction=TiffImagePlugin.IFDRational
    exif[34853]={1:'N',2:tuple(map(fraction,[40,25,0])),3:'W',4:tuple(map(fraction,[3,42,0]))}
    out=BytesIO()
    Image.new('RGB',(128,96),'#318593').save(out,'JPEG',exif=exif)
    return base64.b64encode(out.getvalue()).decode()

with sync_playwright() as pw:
    b=pw.chromium.launch()
    p=b.new_page(viewport={'width':1920,'height':1080})
    p.set_default_timeout(5000)
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.route('**/*',lambda r:r.continue_() if r.request.url.startswith('file:') else r.abort())
    p.add_init_script("""window.sample='"""+fixture()+"""';
      window.opened=[];window.audioSelected=[];window.posterDownloads=0;
      window.fetch=async (url,options)=>{
        if(url.includes('test-poster'))posterDownloads++;
        const bytes=Uint8Array.from(atob(sample),c=>c.charCodeAt(0));
        return new Response(bytes,{status:options&&options.headers?206:200,headers:{'Content-Type':'image/jpeg'}});
      };
      window.webapis={avplay:{
        open:url=>opened.push(url),setDisplayRect(){},setDisplayMethod(){},pause(){},play(){},close(){},stop(){},
        prepareAsync:ok=>ok(),setListener:x=>window.listener=x,getDuration:()=>120000,
        seekTo:t=>window.seek=t,getCurrentStreamInfo:()=>[{type:'AUDIO',index:0}],
        getTotalTrackInfo:()=>['eng','rus'].map((lang,i)=>({type:'AUDIO',index:i+opened.length*2,extra_info:JSON.stringify({language:lang,fourCC:'AAC'})})),
        setSelectTrack:(type,index)=>audioSelected.push(index)
      }};
    """)
    def check(code):
        assert p.evaluate(code),code
    def keys(*args):
        for key in args:
            p.keyboard.press(key)
            p.wait_for_timeout(40)
    def shot(name):
        if len(sys.argv)>1:p.screenshot(path=Path(sys.argv[1])/(name+'.jpg'),quality=92)
    starts=[]
    for i in range(5):
        p.goto((Path(__file__).parent/'dist/index.html').resolve().as_uri())
        p.wait_for_selector('article .focus')
        starts.append(round(p.evaluate('performance.now()')))
    print('Chromium navigation to first focused action, ms:',starts,flush=True)
    p.evaluate("""()=>{
      const f=(path,added)=>({path,added});
      const old=firstSeen([f('A',20),f('B',10)],[],1);
      const now=firstSeen([f('A',300),f('C',1),f('B',400)],old,2);
      if(now[0].path!=='C'||now[1].seen!==1)throw Error('catalog date');
      window.episodes=[1,2,3].map(n=>{
        const name='Ocean.S01E0'+n+'.1080p.mkv';
        return {name,dir:'Series',path:'/'+name,g:Tmdb.guess(name,'Series'),tv:true,
          meta:{year:2020,genres:['Drama'],art:'https://example.org/test-poster'}};
      });
      library=episodes;
      play(episodes[0]);
    }""")
    keys('ArrowUp','ArrowRight','Enter')
    check('audioSelected[0]===3')
    p.evaluate('listener.oncurrentplaytime(40000);listener.onstreamcompleted()')
    check('player.next===episodes[1]')
    keys('Escape')
    check('player===null&&opened.length===1')
    p.evaluate('library=episodes;play(episodes[0]);listener.onstreamcompleted()')
    keys('Enter')
    p.wait_for_timeout(350)
    check('player.f===episodes[1]&&audioSelected.at(-1)===7')
    p.evaluate('listener.oncurrentplaytime(30000)')
    keys('Escape')
    check("filtered(episodes,{year:'2020',quality:'FHD',genre:'Drama'}).length===3")
    check("filtered(episodes,{quality:'4K'}).length===0")
    p.evaluate("""()=>{
      const img=el(panel,'img');
      poster(img,'https://example.org/test-poster');
    }""")
    p.wait_for_function('!busyPosters')
    check('posterDownloads===1')
    p.reload()
    p.wait_for_selector('article button')
    p.evaluate("""()=>{
      const img=el(panel,'img');img.id='cached';
      poster(img,'https://example.org/test-poster');
    }""")
    p.wait_for_function("document.querySelector('#cached').naturalWidth===128")
    check("posterDownloads===0&&historyMap['/Ocean.S01E02.1080p.mkv'].pos===30000")
    p.evaluate("""()=>{
      const raw='#EXTM3U\\n#EXTINF:-1 tvg-id="rock" group-title="Music",Rock\\nrock\\n#EXTINF:-1 tvg-name="News HD",News\\nnews';
      const list=playlist(raw,'https://example.org/');
      const xml='<tv><channel id="rock"><display-name>Music</display-name></channel><channel id="news"><display-name>News HD</display-name></channel>'+
        '<programme start="20260101120000 +0300" stop="20260101130000 +0300" channel="rock"><title>One &amp; Two</title></programme>'+
        '<programme start="20260101050000 -0500" stop="20260101060000 -0500" channel="rock"><title>Three</title></programme>'+
        '<programme start="20260101090000 Z" stop="20260101100000 Z" channel="news"><title>Four</title></programme></tv>';
      const now=Date.UTC(2026,0,1,9,30);
      guide=parseGuide(xml,list,now);
      if(!programmes(list[0],now).includes('One & Two')||!programmes(list[0],now).includes('Three')||!programmes(list[1],now).includes('Four'))throw Error('EPG mapping');
      for(const rows of guide.values())for(const row of rows){row.start+=Date.now()-now;row.stop+=Date.now()-now}
      channels=list;page=nav=3;
      visit(()=>stationList(list),false);
    }""")
    keys('ArrowRight','Enter')
    check('stars[channels[0].url]')
    shot('EPG')
    keys('ArrowLeft','Enter','ArrowDown')
    check('player.f===channels[1]')
    keys('Escape')
    p.add_script_tag(path=str(Path(__file__).parent/'countries.js'))
    check("countryAt(40.416,-3.7)==='Испания'&&countryAt(30.04,31.23)==='Египет'")
    check("dateKey('20240230')===''&&dateKey('IMG_20240229_175421.jpg')==='2024-02-29'")
    check("anniversary([{name:'20170512.jpg'},{name:'20260512.jpg'},{name:'unknown'}],new Date(2026,4,12)).length===1")
    p.evaluate("""async()=>{
      const files=Array.from({length:1200},(_,i)=>({name:'File '+i+'.jpg',album:'Travel',path:'/test/'+i,srv:'p',size:9000}));
      const root={name:'Travel',dirs:[],files,count:1200,videos:0};
      snapshots.set('p',root);window.rootTest=root;
      const tags=await headerTags(files[0]);
      if(tags.country!=='Испания'||tags.date!=='2017-05-12'||Object.keys(tags).length!==2)throw Error(JSON.stringify(tags));
      files[0].tags=tags;
      page=nav=4;
      window.started=performance.now();
      visit(()=>album({id:'p',name:'Travel'},[]),false);
    }""")
    p.wait_for_selector('.tiles canvas')
    print('1200 images, first synthetic thumbnail, ms:',round(p.evaluate('performance.now()-started')),flush=True)
    check("document.querySelectorAll('.tiles .card').length===15")
    p.evaluate('control("ArrowDown");control("ArrowDown");for(let i=0;i<230;i++)control("ArrowDown")')
    check("document.querySelectorAll('.tiles .card').length===15&&document.querySelector('.focus').innerText.includes('1150')")
    p.evaluate('visit(()=>memories([rootTest]))')
    p.wait_for_selector('article button')
    shot('Memories')
    p.evaluate("""()=>{
      window.Audio=class{
        constructor(){this.paused=true;window.song=this}
        play(){this.paused=false;return Promise.resolve()}
        pause(){this.paused=true}
        removeAttribute(){this.removed=true}
        load(){}
      };
      cfg.musicUrl='https://example.org/test.mp3';
      slides(rootTest.files,0,true,true);
    }""")
    p.wait_for_selector('#screen canvas')
    check("!song.paused&&show.frame&&!document.querySelector('#transport')")
    p.evaluate("musicState(show,false)")
    check('song.paused')
    keys('ArrowRight')
    check("!song.paused&&!!document.querySelector('#screen canvas.fade')")
    keys('Enter','ArrowLeft','ArrowLeft','Enter')
    check('photoStars[fileKey(rootTest.files[1])]')
    keys('Escape','Escape')
    check('song.paused&&song.removed')
    p.reload()
    check("Object.keys(photoStars).length===1&&stars['https://example.org/rock']")
    assert not errors,errors
    b.close()
    print('Feature checks passed')
