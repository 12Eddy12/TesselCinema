from pathlib import Path
from playwright.sync_api import sync_playwright
import sys
sys.stdout.reconfigure(encoding='utf8')
out=Path(sys.argv[1])
out.mkdir(exist_ok=True)
with sync_playwright() as pw:
    browser=pw.chromium.launch()
    p=browser.new_page(viewport={'width':1920,'height':1080})
    errors=[]
    p.on('pageerror',lambda err: (errors.append(err),print(err)))
    p.on('console',lambda msg: print(msg.text) if msg.type=='error' else None)
    def go(file):
        p.goto((Path(__file__).parent/file).resolve().as_uri())
        p.wait_for_timeout(200)
    def keys(*seq):
        for k in seq:
            p.keyboard.press(k)
            p.wait_for_timeout(60)
    def shot(name):
        p.wait_for_timeout(500)
        p.screenshot(path=out/(name+'.jpg'),quality=92)
    go('preview.html')
    p.wait_for_function('Array.from(document.images).slice(0,10).every(i=>i.complete && i.src)')
    assert p.evaluate('Array.from(document.images).slice(0,10).every(i=>i.naturalWidth>0)')
    shot('Cinema')
    keys('ArrowRight','ArrowRight','Enter','Escape')
    assert '2049' in p.locator('.focus').inner_text()
    keys('Escape','ArrowDown','ArrowDown','ArrowDown','Enter','ArrowDown','ArrowDown','Enter')
    assert 'Джаз' in p.locator('.focus').inner_text()
    shot('IPTV')
    keys('Enter','ArrowDown','Escape','Escape','Escape','ArrowDown','Enter')
    p.wait_for_selector('.tiles canvas')
    shot('Sources')
    keys('ArrowDown','ArrowDown','Enter')
    p.wait_for_selector('.tiles canvas')
    shot('Photo')
    keys('Enter')
    p.wait_for_selector('#screen canvas')
    assert not p.locator('#transport').count()
    keys('Space','ArrowRight','Enter')
    assert '2 из 78' in p.locator('#transport').inner_text()
    shot('Viewer')
    keys('Escape','Escape')
    assert 'Слайд-шоу папки' in p.locator('.focus').inner_text()
    keys('Escape','ArrowRight','Enter')
    assert p.locator('h1').inner_text()=='Camera'
    shot('Camera')
    keys('ArrowDown','ArrowDown','ArrowRight','ArrowRight','Enter')
    keys(*(['ArrowDown']*17))
    assert p.locator('.photo').count()<=15
    label=p.locator('.focus').inner_text()
    assert '76.jpg' in label,label
    keys('Enter','Escape')
    assert p.locator('.focus').inner_text()==label
    assert not errors,errors
    browser.close()
    print('Gallery OK')
