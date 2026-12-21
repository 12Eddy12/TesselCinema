from pathlib import Path
from playwright.sync_api import sync_playwright
import sys
with sync_playwright() as pw:
    browser=pw.chromium.launch()
    p=browser.new_page(viewport={'width':1920,'height':1080})
    p.set_default_timeout(5000)
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.route('**/*',lambda r:r.continue_() if r.request.url.startswith('file:') else r.abort())
    p.goto((Path(__file__).parent/'preview.html').resolve().as_uri())
    def keys(*seq):
        for k in seq:
            p.keyboard.press(k)
            p.wait_for_timeout(40)
    def check(code):
        assert p.evaluate(code),code
    check("library.length===25 && panel.querySelectorAll('.card').length===15")
    check("panel.textContent.includes('Серий: 16')")
    keys('Escape','ArrowDown','ArrowDown','Enter')
    assert p.locator('.card').count()==1
    keys('ArrowDown','Enter')
    assert p.locator('.episode').count()==9
    keys('ArrowUp','ArrowRight','Enter')
    assert p.locator('.episode').count()==7
    keys('ArrowDown','Enter','Escape')
    assert 'Серия 2' in p.locator('.focus').inner_text()
    if len(sys.argv)>1:p.screenshot(path=sys.argv[1])
    keys('Escape')
    assert 'Серий: 16' in p.locator('.focus').inner_text()
    p.evaluate("""()=>{
      const make=(name,dir)=>({name,dir,path:dir+'/'+name,g:Tmdb.guess(name,dir),tv:true});
      const items=[make('S02E01.mkv','/Ocean/Сезон 2'),make('S01E10.mkv','/Ocean/Season 1'),make('S01E02.mkv','/Ocean/Season 1'),
                   make('S01E01.mkv','/Other/Season 1')];
      const groups=groupedTitles(items);
      if(groups.length!==2||groups[0].episodes.length!==3||nextEpisode(items[2],items)!==items[1]||nextEpisode(items[1],items)!==items[0])throw Error('season order');
      library=items;
      historyMap[items[0].path]={pos:5000,total:60000,time:99};
      historyMap[items[1].path]={pos:4000,total:60000,time:10};
      openPage(0);
    }""")
    check("panel.querySelectorAll('.card').length===3")
    keys('Enter')
    check("player.f.name==='S02E01.mkv'")
    assert not errors,errors
    browser.close()
    print('Grouped titles, seasons, remote, history and next episode OK')
