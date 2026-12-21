"""Offline browser smoke test of the packaged page, with fake service and AVPlay."""
from pathlib import Path
from playwright.sync_api import sync_playwright
from zipfile import ZipFile
from xml.etree import ElementTree
import os

os.chdir(Path(__file__).resolve().parent)
with ZipFile('Cinema-unsigned.wgt') as package:
    assert package.testzip() is None
    assert not {'demo.js','preview.html'}.intersection(package.namelist())
    ElementTree.fromstring(package.read('config.xml'))

with sync_playwright() as pw:
    browser=pw.chromium.launch()
    p=browser.new_page(viewport={'width':1920,'height':1080})
    errors=[]
    p.on('pageerror',lambda e:errors.append(str(e)))
    p.route('**/*',lambda r:r.continue_() if r.request.url.startswith('file:') else r.abort())
    p.route('**/smb/ping*',lambda r:r.fulfill(json={'ok':True,'version':'1.58.0'},headers={'Access-Control-Allow-Origin':'*'}))
    p.add_init_script("""if(!localStorage.getItem('config'))localStorage.setItem('config', JSON.stringify({
      vhost:'mock',vshare:'test',phost:'mock',pshare:'albums',url:'https://example.org/list'
    }));
    let attempts=0;
    window.fetch=async (url,opt)=>{
      if(url.includes('/connect')&&++attempts===1)throw Error('offline');
      if(url.includes('example.org'))return new Response('#EXTM3U\\n#EXTINF:-1,Music\\nhttps://example.org/live');
      if(url.includes('/stream'))return new Response('broken');
      return new Response(JSON.stringify({ok:true,entries:[{name:url.includes('srv=p')?'broken.jpg':'Film.2025.1080p.mkv'}]}));
    };
    window.webapis={avplay:{
      open:u=>window.opened=u,setDisplayRect(){},setDisplayMethod(){},
      setListener:l=>window.listener=l,
      prepareAsync:ok=>ok(),play(){},stop(){},close(){},getDuration:()=>90000,
      seekTo:t=>window.seek=t
    }};""")
    p.goto((Path.cwd()/'dist/index.html').as_uri())
    def wait(text):
        p.get_by_text(text,exact=False).first.wait_for(timeout=4000)
    def keys(*args):
        for key in args:
            p.keyboard.press(key)
            p.wait_for_timeout(70)
    wait('Каталог ещё')
    keys('Enter')
    wait('Повторить')
    keys('Enter','Enter')
    wait('Недавно добавленные')
    keys('Enter')
    assert 'srv=v' in p.evaluate('opened')
    p.evaluate('listener.oncurrentplaytime(30000)')
    keys('Escape','Enter')
    assert p.evaluate('seek')==30000
    p.evaluate('listener.onerror()')
    wait('Не удалось открыть поток')
    keys('Escape','ArrowDown','ArrowDown','ArrowDown','Enter')
    wait('Другие')
    keys('ArrowDown','ArrowDown','Enter','Enter')
    assert p.evaluate('opened')=='https://example.org/live'
    keys('Escape','Escape','Escape','ArrowDown','Enter')
    wait('Источники альбомов')
    keys('ArrowDown','ArrowRight','Enter')
    wait('Каталог обновлён')
    p.wait_for_selector('.tiles .card')
    keys('ArrowDown','Enter')
    wait('Слайд-шоу папки')
    keys('Enter')
    wait('Не удалось открыть фотографии')
    keys('Escape','ArrowUp','ArrowRight','ArrowRight','Enter','ArrowDown','Enter')
    wait('Новый источник фото')
    fields=p.locator('input')
    for idx,val in enumerate(['Camera','mock','albums',r'G:\Test']):
        fields.nth(idx).fill(val)
    p.get_by_text('Сохранить',exact=True).click()
    wait('без буквы диска')
    fields.nth(3).fill(r'Photos\Camera')
    p.get_by_text('Сохранить',exact=True).click()
    wait('albums/Photos/Camera')
    p.reload()
    wait('Недавно добавленные')
    keys('Enter')
    wait('Не удалось подключиться к SMB')
    p.locator('nav button').nth(4).click()
    wait('Источники альбомов')
    p.get_by_text('Обновить',exact=True).first.click()
    wait('Каталог обновлён')
    p.get_by_text('Источники альбомов').click()
    wait('albums/Photos/Camera')
    assert p.evaluate('cfg.photoSources.length')==2
    assert p.evaluate('cfg.photoSources[0].id')=='p'
    keys('ArrowDown','Enter')
    wait('Слайд-шоу папки')
    assert p.evaluate("document.querySelector('.photo .art').photo.path")=='/Photos/Camera/broken.jpg'
    assert p.evaluate("document.querySelector('.photo .art').photo.srv===cfg.photoSources[1].id")
    keys('Escape','ArrowRight','Enter')
    wait('Изменить источник')
    fields.first.fill('Backup')
    p.get_by_text('Сохранить',exact=True).click()
    wait('Backup')
    keys('Enter')
    p.get_by_text('Убрать из списка',exact=True).click()
    p.get_by_text('Убрать',exact=True).click()
    wait('Добавить источник')
    assert p.evaluate('cfg.photoSources.length')==1
    assert not errors,errors
    browser.close()
    print('Offline integration OK')
