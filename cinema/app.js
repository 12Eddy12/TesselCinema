'use strict';
const $=s=>document.querySelector(s);
const shell=$('#shell'), panel=$('article'), overlay=$('#screen'), demo=window.demo;
const menus=['Главная','Фильмы','Сериалы','IPTV','Фото','Настройки'];
const icons=[
'M3 11L12 3L21 11V21H15V14H9V21H3Z',
'M3 4H21V20H3ZM7 4V20M17 4V20M3 9H7M3 15H7M17 9H21M17 15H21',
'M2 7H22V20H2ZM5 3H19M10 11L15 14L10 17Z',
'M2 5H22V18H2ZM8 22H16M12 18V22M8 1L12 5L16 1',
'M3 3H21V21H3ZM3 17L9 11L14 16L17 13L21 17M15 8H17',
'M4 6H20M4 12H20M4 18H20M9 3V9M15 9V15M8 15V21'];
const read=k=>demo?{}:JSON.parse(localStorage.getItem(k)||'{}');
const save=(k,v)=>{if(!demo)localStorage.setItem(k,JSON.stringify(v))};
let cfg=read('config'), historyMap=read('progress'), stars=read('stars');
const photoStars=read('favoritePhotos');
const Settings={get:k=>k==='showMeta'||cfg[k]}, I18n={current:()=>'ru-RU'};
let page=0,nav=0,side=false,y=0,x=0,rows=[],stack=[],version=0,library,channels;
let player=null,show=null,noticeTimer,scanning=false;
function el(parent,tag,text,cls){
  const n=document.createElement(tag);
  if(text!=null)n.textContent=text;
  if(cls)n.className=cls;
  parent.appendChild(n);
  return n;
}
function toast(msg,ms=3000){
  clearTimeout(noticeTimer);
  $('#notice').hidden=!msg;
  $('#notice').textContent=msg;
  if(ms)noticeTimer=setTimeout(()=>toast('',0),ms);
}
function clock(){
  const d=new Date();
  $('time').textContent=d.toTimeString().slice(0,5);
  el($('time'),'small',d.toLocaleDateString('ru-RU',{weekday:'short',day:'numeric',month:'long'}));
}
clock();setInterval(clock,15000);
const buttons=menus.map((title,i)=>{
  const b=el($('nav'),'button');
  b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[i]+'"/></svg>';
  el(b,'span',title);
  b.onclick=()=>openPage(i);
  return b;
});
// Details and blurred art of the focused title, Lampa style.
const hero=$('#hero');
let heroShown=false,backdropTimer;
function heroFill(h){
  heroShown=true;
  const [title,meta,plot]=hero.children;
  title.textContent=h.title||'';
  meta.textContent='';
  if(h.rating)el(meta,'b','★ '+h.rating,'rate');
  if(h.q)el(meta,'b',h.q);
  for(const text of [h.year,(h.genres||[]).slice(0,3).join(', '),h.extra])if(text)el(meta,'span',text);
  plot.textContent=h.plot||'';
  if(h.img!==undefined)backdrop(h.img);
}
function backdrop(img){
  clearTimeout(backdropTimer);
  backdropTimer=setTimeout(()=>{
    const layer=$('#backdrop'),old=layer.querySelector('canvas.on');
    if(img&&img.isConnected&&!img.naturalWidth&&img.getAttribute('src'))return img.addEventListener('load',()=>{if(img.closest('.focus'))backdrop(img)},{once:true});
    if(old&&img&&old.source===img.src)return;
    if(old){old.classList.remove('on');setTimeout(()=>old.remove(),700)}
    if(!img||!img.naturalWidth)return;
    // A tiny canvas scaled to the full screen is a cheap blur on the TV.
    const c=el(layer,'canvas'),w=img.naturalWidth,h=Math.min(img.naturalHeight,w*.8);
    c.width=40;c.height=32;c.source=img.src;
    try{c.getContext('2d').drawImage(img,0,(img.naturalHeight-h)*.3,w,h,0,0,40,32)}catch(e){return c.remove()}
    void c.offsetWidth;
    c.classList.add('on');
  },160);
}
function railScroll(row,n){
  const start=n.offsetLeft-row.firstChild.offsetLeft,size=n.offsetWidth+24;
  if(start<row.scrollLeft)row.scrollLeft=start;
  else if(start+size>row.scrollLeft+row.clientWidth)row.scrollLeft=start+size-row.clientWidth;
}
function focus(){
  document.querySelectorAll('.focus').forEach(n=>n.classList.remove('focus'));
  if(!rows.length)side=true;
  y=Math.min(y,Math.max(rows.length-1,0));
  if(rows.length)x=Math.min(x,rows[y].length-1);
  if(grid)grid();
  const n=side?buttons[nav]:rows[y][x];
  n.classList.add('focus');
  shell.classList.toggle('side',side);
  if(shell.classList.contains('hero')){
    const card=!side&&n.hero?n:!heroShown&&panel.querySelector('.card');
    if(card&&card.hero)heroFill(card.hero());
  }
  if(!side){
    const box=n.closest('section');
    if(n.parentNode.classList.contains('rail'))railScroll(n.parentNode,n);
    if(grid)return;
    if(box.offsetTop-panel.scrollTop<panel.offsetTop+12 || box.offsetTop+box.offsetHeight-panel.scrollTop>panel.offsetTop+panel.clientHeight)
      panel.scrollTop=box.offsetTop-panel.offsetTop-12;
  }
}
let current;
function reset(title){
  shell.classList.remove('gallery','hero');
  heroShown=false;
  grid=null;
  scanning=false;
  version++;
  lazy.disconnect();
  panel.textContent='';panel.scrollTop=0;rows=[];
  $('h1').textContent=title;
  $('#status').textContent=demo?'Демо':'';
  buttons.forEach((b,i)=>b.classList.toggle('active',i===page));
}
function visit(fn,push=true,at=[0,0]){
  if(push)stack.push([current,[y,x]]);
  current=fn;[y,x]=at;side=false;
  reset(menus[page]);
  const id=version;
  Promise.resolve().then(fn).catch(()=>{
    if(id===version){
      panel.textContent='';rows=[];
      actions('Источник недоступен. Проверьте подключение и настройки.',[['Повторить',refresh],['Настройки',()=>openPage(5)]]);
    }
  }).finally(()=>{if(id===version)focus()});
}
function refresh(){visit(current,false,[y,x])}
function openPage(i){
  stack=[];nav=page=i;
  visit([videos,videos,videos,iptv,photos,settings][page],false);
}
function back(){
  if(show&&show.panel){show.panel=false;return panelUpdate(show)}
  if(scanning){scanning=false;version++;$('#status').textContent='';return}
  if(show||player)return stop();
  if(stack.length){const [fn,at]=stack.pop();return visit(fn,false,at)}
  if(!side){side=true;nav=page;return focus()}
  if(page)return openPage(0);
  if(window.tizen)tizen.application.getCurrentApplication().exit();
}
function section(title){
  const s=el(panel,'section');
  if(title)el(s,'h2',title);
  rows.push([]);
  return el(s,'div',null,'row');
}
function wire(b,fn){
  const r=rows.length-1,c=rows[r].push(b)-1;
  b.onclick=()=>{y=r;x=c;side=false;focus();fn()};
  return b;
}
function actions(title,items){
  const row=section(title);
  for(const [label,fn] of items)wire(el(row,'button',label),fn);
}
function field(label,value,secret=false){
  const row=section();
  row.className='field';
  el(row,'span',label);
  const input=el(row,'input');
  input.type=secret?'password':'text';input.value=value||'';
  input.autocomplete='off';
  wire(input,()=>input.focus());
  return input;
}
const smbLabels={host:'Сервер SMB',share:'Ресурс',path:'Папка',user:'Пользователь',pass:'Пароль'};
if(!cfg.photoSources){
  cfg.photoSources=demo?demo.sources:[];
  if(cfg.phost||cfg.pshare){
    const legacy={name:'Альбомы',id:'p'};
    for(const k in smbLabels){
      legacy[k]=cfg['p'+k]||'';
      delete cfg['p'+k];
    }
    cfg.photoSources.push(legacy);
  }
}
function manageSources(){
  if(page===4&&!stack.length&&cfg.photoSources.length)return visit(photos,false);
  $('h1').textContent='Фото';
  const sources=cfg.photoSources;
  sources.forEach((s,i)=>{
    actions(i?'':'Источники альбомов',[
      ['▸  '+s.name,()=>visit(()=>album(s,[]))],
      [s.dlna?'Убрать':'Изменить',()=>visit(()=>s.dlna?actions('Убрать источник из списка?',[
        ['Отмена',back],['Убрать',()=>{cfg.photoSources=cfg.photoSources.filter(p=>p!==s);save('config',cfg);storeIndex(s.id,null);back()}]
      ]):editSource(s))]
    ]);
    const row=panel.lastChild.lastChild;
    row.classList.add('source');
    el(row.firstChild,'small',s.share+folderPath(s.path));
  });
  actions(sources.length?'':'Выберите папку на сетевом диске',[['＋  Добавить источник SMB',()=>visit(()=>editSource())],['＋  Добавить DLNA',()=>visit(addDLNA)]]);
}
function editSource(original){
  $('h1').textContent=original?'Изменить источник':'Новый источник фото';
  const fields={name:field('Название',original&&original.name)};
  for(const k in smbLabels)fields[k]=field(smbLabels[k],original&&original[k],k==='pass');
  fields.path.placeholder='Путь внутри ресурса или пусто для корня';
  const storeSources=photoSources=>{
    if(original)storeIndex(original.id,null);
    const next={...cfg,photoSources};
    save('config',next);cfg=next;
    back();
  };
  const controls=[['Сохранить',()=>{
    const s={id:original?original.id:'p'+Date.now()};
    for(const k in fields)s[k]=k==='pass'?fields[k].value:fields[k].value.trim();
    if(!s.name||!s.host||!s.share)return toast('Укажите название, сервер и ресурс');
    if(/[\\/:]/.test(s.host+s.share)||/^[a-z]:|^[\\/]{2}/i.test(s.path)||s.path.split(/[\\/]/).some(v=>v==='..'||v==='.'))
      return toast('Введите сервер и ресурс отдельно, а папку — без буквы диска');
    s.path=folderPath(s.path).slice(1);
    const all=cfg.photoSources;
    if(all.some(a=>a!==original&&a.name.toLowerCase()===s.name.toLowerCase()))return toast('Такое название уже есть');
    storeSources(original?all.map(a=>a===original?s:a):all.concat(s));
  }],['Отмена',back]];
  if(original)controls.push(['Убрать из списка',()=>visit(()=>{
    actions('Убрать «'+original.name+'» из списка? Файлы останутся на диске.',[
      ['Отмена',back],['Убрать',()=>{stack.pop();storeSources(cfg.photoSources.filter(a=>a!==original))}]
    ]);
  })]);
  actions('Пароль сохраняется локально на ТВ без шифрования',controls);
}
function settings(){
  actions('',[['Фото  ·  Источники альбомов',()=>visit(manageSources)]]);
  const fields={};
  fields.mediaHost=field('Видео · DLNA Media',cfg.mediaHost);
  fields.mediaHost.placeholder='IPv4 Keenetic или пусто для SMB';
  for(const k in smbLabels)fields['v'+k]=field('Видео · '+smbLabels[k],cfg['v'+k],k==='pass');
  fields.tmdbKey=field('Ключ TMDB',cfg.tmdbKey,true);
  fields.epg=field('IPTV · XMLTV',cfg.epg,true);
  fields.musicUrl=field('Музыка · URL аудио',cfg.musicUrl,true);
  fields.url=field('IPTV · URL плейлиста',cfg.url,true);
  actions('Данные сохраняются локально на ТВ без шифрования', [['Сохранить',()=>{
    const next={...cfg};
    for(const k in fields)next[k]=k.endsWith('pass')?fields[k].value:fields[k].value.trim();
    if(next.mediaHost&&!localHost(next.mediaHost))return toast('Введите локальный IPv4 для DLNA');
    if([next.url,next.epg,next.musicUrl].some(v=>v&&!/^https?:\/\//i.test(v)))return toast('Введите URL с http:// или https://');
    save('config',next);cfg=next;videoConnected=false;library=channels=null;guide.clear();guideTime=0;filters[1]={};filters[2]={};Tmdb.keyChanged();
    toast(demo?'Демо · изменения не сохраняются':'Настройки сохранены');
    openPage(0);
  }]]);
}
function root(id){return folderPath(cfg[id+'path'])}
function folderPath(value){const path=(value||'').replace(/\\/g,'/').replace(/^\/+|\/+$/g,'');return path?'/'+path:''}
async function request(url,body,text=false){
  const ctl=new AbortController(), timer=setTimeout(()=>ctl.abort(),18000);
  try{
    const res=await fetch(url,{signal:ctl.signal,...(body?{method:'POST',body:JSON.stringify(body)}:{})});
    if(!res.ok)throw Error();
    if(text)return await res.text();
    const data=await res.json();
    if(!data.ok)throw Error();
    return data.entries;
  }finally{clearTimeout(timer)}
}
async function connect(id,profile){
  if(demo)return demo.list;
  await new Promise((ok,fail)=>SMB.ensureService(e=>e?fail(e):ok()));
  const body={id,port:445};
  for(const k of ['host','share','user','pass'])body[k]=(profile?profile[k]:cfg[id+k])||'';
  body.anonymous=!body.user;
  await request(SMB.serviceBase()+'/smb/connect',body);
  return dir=>request(SMB.serviceBase()+'/smb/list?srv='+id+'&path='+encodeURIComponent(dir));
}
function videoConfigured(){
  if(demo || cfg.mediaHost || (cfg.vhost&&cfg.vshare))return true;
  actions('Добавьте источник видео по SMB или DLNA',[['Открыть настройки',()=>openPage(5)]]);
  return false;
}
const lazy=new IntersectionObserver(entries=>{
  for(const e of entries){
    if(e.target.photo){
      if(e.isIntersecting)thumbnail(e.target,e.target.photo);
      else{
        e.target.ticket=null;
        const c=e.target.querySelector('canvas');
        if(c)c.remove();
      }
      continue;
    }
    if(!e.isIntersecting){
      if(e.target.poster){e.target.poster.offscreen=true;e.target.poster.removeAttribute('src')}
      continue;
    }
    if(e.target.poster)e.target.poster.offscreen=false;
    e.target.loadArt();
  }
},{root:panel,rootMargin:'130px'});

function cards(title,items,click,photo=false,rail=false){
  const per=rail?items.length:photo?5:7;
  if(!photo&&items.length)shell.classList.add('hero');
  for(let i=0;i<items.length;i+=per){
    const row=section(i?'':title);
    if(rail)row.classList.add('rail');
    items.slice(i,i+per).forEach((f,j)=>{
      const b=wire(el(row,'button',null,photo?'card photo':'card'),()=>click(f,i+j));
      const art=el(b,'div',null,'art');
      const label=el(b,'label',f.episodes?episodeInfo(f).title:f.title||f.name),sub=el(b,'small','');
      el(art,'strong',label.textContent);
      const img=el(art,'img');
      art.poster=img;
      img.onerror=()=>{img.removeAttribute('src')};
      if(photo){img.remove();art.photo=f;lazy.observe(art);return}
      const q=quality(f);
      if(q)el(art,'b',q);
      const badge=el(art,'em');
      const h=historyMap[f.path];
      const pct=f.pct||(h&&h.pos/h.total);
      if((!f.episodes||f.resume)&&pct&&pct<.96)el(art,'progress').value=pct;
      let info={};
      b.hero=()=>({title:label.textContent,rating:info.rating,q,year:info.year||f.year||(f.g&&f.g.year),genres:info.genres||f.genres,plot:info.plot||f.plot,
        extra:f.episodes&&!f.resume?seriesCaption(f):f.left||(f.g&&f.g.episode?'Сезон '+f.g.season+' · Серия '+f.g.episode:''),img});
      function paint(m){
        info=m;
        label.textContent=m.show||(f.episodes?episodeInfo(f).title:m.title||f.title||f.name);
        sub.textContent=f.episodes&&!f.resume?seriesCaption(f):[m.year,f.g&&f.g.episode?'Сезон '+f.g.season+' · Серия '+f.g.episode:'',f.left].filter(Boolean).join('   ·   ');
        badge.hidden=!m.rating;
        if(m.rating)badge.textContent='★ '+m.rating;
        if(m.art)poster(img,m.art);
        if(b.classList.contains('focus'))heroFill(b.hero());
      }
      img.addEventListener('load',()=>{if(b.classList.contains('focus'))backdrop(img)});
      paint({year:f.year||(f.g&&f.g.year),rating:f.rating});
      art.loadArt=()=>{
        if(demo)return paint(f);
        metaFor(f.representative||f).then(m=>{if(m&&b.isConnected&&!img.offscreen)paint(m)});
      };
      lazy.observe(art);
    });
  }
}
function source(f,id){return demo?f.art:SMB.streamUrl(f.path,f.srv||id)}
let videoConnected=false;
async function playVideo(f){
  if(!demo&&!f.url&&!videoConnected){
    const run=version;
    if(scanning)return;
    scanning=true;$('#status').textContent='Подключение SMB…';
    try{await connect('v');if(run===version)videoConnected=true}
    catch(e){if(run===version)toast('Не удалось подключиться к SMB. Нажмите OK для повтора.');return}
    finally{if(run===version){scanning=false;$('#status').textContent=''}}
    if(run!==version)return;
  }
  play(f);
}
let updatingVideos=false;
function updateVideos(){library=null;updatingVideos=true;refresh()}
async function videos(){
  if(!videoConfigured())return;
  const id=version;
  const saved=!library&&!demo?await snapshot('videos'):null;
  if(id!==version)return;
  if(!library&&!demo&&!updatingVideos){
    if(saved&&saved.mediaHost===cfg.mediaHost&&saved.host===cfg.vhost&&saved.share===cfg.vshare&&saved.root===root('v')&&saved.user===cfg.vuser){
      library=saved.files;
    }
  }
  if(!library&&!demo&&!updatingVideos){
    actions('Каталог ещё не загружен',[['Обновить',updateVideos],['Папки',()=>visit(()=>folder(movieRoot()))]]);
    return;
  }
  if(!library){
    updatingVideos=false;
    $('#status').textContent='Чтение медиатеки…';
    const data=demo?demo.videos:await scan(await movieList(),movieRoot(),videoFile,()=>version===id);
    if(id!==version)return;
    if(data.failed.length)throw Error();
    videoConnected=!cfg.mediaHost;
    library=data.files.map(f=>{
      const g=Tmdb.guess(f.name,f.dir);
      return {...f,g,title:f.title||(g&&g.title),tv:f.tv||(g&&g.kind==='tv')||/сериалы|series|tv shows|(?:^|\/)(?:сезон|season|s)[ ._-]*\d+(?:$|\/)/i.test(f.dir)};
    }).sort((a,b)=>b.added-a.added);
    if(!demo){
      const old=saved&&saved.mediaHost===cfg.mediaHost&&saved.host===cfg.vhost&&saved.share===cfg.vshare&&saved.root===root('v')&&saved.user===cfg.vuser?saved.files:[];
      const details=new Map(old.map(f=>[f.path,f.meta]));
      library.forEach(f=>{f.meta=details.get(f.path)});
      firstSeen(library,old,Date.now());
      await storeIndex('videos',{files:library,mediaHost:cfg.mediaHost,host:cfg.vhost,share:cfg.vshare,root:root('v'),user:cfg.vuser});
    }
    if(id!==version)return;
    $('#status').textContent=demo?'Демо':'';
  }
  for(const item of library){
    const info=episodeInfo(item);
    if(info&&info!==item.g){
      item.tv=true;item.g=info;item.title=info.title;
      if(item.meta&&!item.meta.show)delete item.meta;
    }
  }
  if(!page){
    const recent=library.filter(f=>{
      const h=historyMap[f.path];return f.pct||(h&&h.pos>0&&h.pos<h.total*.96);
    }).sort((a,b)=>demo?0:historyMap[b.path].time-historyMap[a.path].time);
    if(recent.length)cards('Продолжить просмотр',groupedTitles(recent,true).slice(0,20),openTitle,false,true);
    cards('Недавно добавленные',groupedTitles(library).slice(0,20),openTitle,false,true);
  }else{
    const items=library.filter(f=>!!f.tv===(page===2));
    const visible=groupedTitles(filtered(items,filters[page]));
    actions('',[['Фильтры · '+visible.length+' из '+groupedTitles(items).length,()=>visit(()=>filterMenu(items))],['Обновить',updateVideos]]);
    cards('',visible,openTitle);
  }
  actions(rows.length?'':'Видео не найдено',[['Папки',()=>visit(()=>folder(movieRoot()))],['Обновить',updateVideos]]);
}
async function folder(dir,existing){
  $('h1').textContent=dir||'Папки';
  const id=version,list=existing||await movieList(), entries=await list(dir);
  if(id!==version)return;
  for(const f of entries){
    const path=dir+'/'+f.name;
    if(f.isDir)actions('',[['▸  '+f.name,()=>visit(()=>folder(path,list))]]);
    else if(videoFile.test(f.name))actions('',[[f.name,()=>play({...f,path})]]);
  }
  if(!rows.length)actions('Папка пуста',[['Назад',back]]);
}

async function iptv(){
  if(!demo&&!cfg.url)return actions('Добавьте URL плейлиста M3U или M3U8',[['Настройки',()=>openPage(5)]]);
  const id=version;
  const local=!demo&&read('checkedPlaylist');
  const useLocal=local&&local.source===cfg.url&&local.m3u;
  if(!channels){
    const data=demo?demo.channels:playlist(useLocal?local.m3u:await request(cfg.url,null,true),cfg.url);
    if(id!==version)return;
    channels=data;
  }
  if(useLocal)$('#status').textContent='Проверенные · '+channels.length;
  loadGuide(channels);
  const query=field('Поиск каналов','');
  const find=()=>visit(()=>stationList(channels.filter(c=>c.name.toLowerCase().includes(query.value.trim().toLowerCase()))));

  actions('',[['Найти',find],['★ Избранное',()=>visit(()=>stationList(channels.filter(c=>stars[c.url])))],[useLocal?'Все каналы · '+channels.length:'Обновить',()=>{if(useLocal)return visit(()=>stationList(channels));channels=null;guideTime=0;refresh()}]]);
  const musical=channels.filter(c=>music.test(c.group+' '+c.name));
  const science=channels.filter(c=>/наука|познав|documentary|education|science|nature|discovery|national geographic|animal planet/i.test(c.group+' '+c.name));
  const picks=[];
  if(musical.length)picks.push(['♫ Музыка · '+musical.length,()=>visit(()=>stationList(musical))]);
  if(science.length)picks.push(['Наука и природа · '+science.length,()=>visit(()=>stationList(science))]);
  if(picks.length)actions('',picks);
  const groups=Array.from(new Set(channels.map(c=>c.group))).filter(g=>!useLocal||!['Наука и природа','Музыка'].includes(g)).sort((a,b)=>Number(music.test(b))-Number(music.test(a)));
  if(!channels.length)return actions('В плейлисте нет доступных каналов',[['Настройки',()=>openPage(5)]]);
  groups.forEach((g,i)=>actions(i?'':'Группы',[[g+'　·　'+channels.filter(c=>c.group===g).length,()=>visit(()=>stationList(channels.filter(c=>c.group===g)))]]));
}
function stationList(items){
  if(!items.length)return actions('Каналов нет',[['Назад',back]]);
  items.forEach((c,i)=>{actions(i?'':c.group,[[c.name,()=>play(c,items,i)],[stars[c.url]?'★ В избранном':'☆ В избранное',()=>{
    if(stars[c.url])delete stars[c.url];else stars[c.url]=true;
    save('stars',stars);refresh();
  }]]);
    const button=rows[i][0];
    button.classList.add('station');
    const logo=el(button,'i',c.name.replace(/[^\p{L}\p{N} ]/gu,'').split(' ').filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase()||'TV');
    logo.style.background='hsl('+(Array.from(c.name).reduce((h,ch)=>h*31+ch.charCodeAt(0)>>>0,7)%360)+',45%,38%)';
    button.insertBefore(logo,button.firstChild);
    el(button,'small',programmes(c),'epg').channel=c;
  });
}
function remember(p,done=false){
  if(!p||p.items||demo)return;
  if(done&&(!p.total||!p.pos)){delete historyMap[p.f.path];save('progress',historyMap);return}
  if(!p.total||!p.pos)return;
  historyMap[p.f.path]={time:Date.now(),pos:done?p.total:p.pos,total:p.total};
  save('progress',historyMap);
}
function stop(done=false,switching=false){
  toast('');
  if(show){
    releaseSlide(show);
    if(show.audio){show.audio.onerror=null;show.audio.pause();show.audio.removeAttribute('src');show.audio.load()}
    show=null;
  }
  const p=player;player=null;
  if(p){
    clearTimeout(p.timer);clearTimeout(p.soundTimer);
    remember(p,done||!!p.next);
    try{p.api.stop()}catch(e){}
    try{p.api.close()}catch(e){}
  }
  overlay.textContent='';overlay.hidden=true;shell.hidden=false;
  if(switching)return;
  if(p&&!p.items&&!demo&&(!stack.length||panel.querySelector('.episode')))refresh();
  else focus();
}
function play(f,items,i){
  if(player)stop(false,true);
  shell.hidden=true;
  const api=window.webapis&&webapis.avplay;
  const p=player={api,f,items,i};
  if(demo){
    overlay.hidden=false;
    el(overlay,'p','Демо　▶　'+(f.title||f.name)+'　　 ↩　Назад');
    return;
  }
  toast('Загрузка　'+f.name,0);
  const fail=()=>{
    if(player!==p)return;
    if(!p.items&&!f.url)videoConnected=false;
    stop();
    toast(items?'Канал недоступен. Выберите другой канал.':'Не удалось открыть поток. Проверьте источник или формат.');
  };
  p.timer=setTimeout(fail,25000);
  try{
    api.open(f.url||source(f,'v'));
    api.setDisplayRect(0,0,1920,1080);
    api.setDisplayMethod('PLAYER_DISPLAY_MODE_LETTER_BOX');
    api.setListener({
      onerror:fail,
      onstreamcompleted:()=>completed(p),
      oncurrentplaytime:t=>{
        if(player!==p||items)return;
        p.pos=t;
        if(!p.total)p.total=api.getDuration();
        if(!p.saved||Date.now()-p.saved>5000){remember(p);p.saved=Date.now()}
      }
    });
    api.prepareAsync(()=>{
      if(player!==p)return;
      clearTimeout(p.timer);
      try{
        const h=!items&&historyMap[f.path];
        api.play();
        if(h&&h.pos<h.total*.96)try{api.seekTo(h.pos)}catch(e){}
        if(!items)p.soundTimer=setTimeout(()=>restoreAudio(p),250);
        toast(items?[f.name,programmes(f)].filter(Boolean).join(' · '):f.name+'    ↑ Звук');
      }catch(e){fail()}
    },fail);
  }catch(e){fail()}
}
function control(key){
  const toggle=['Enter','Play','Pause','Toggle',' '].includes(key);
  const delta=['ArrowLeft','ArrowUp','Prev'].includes(key)?-1:1;
  if(player&&player.next){
    if(toggle)return advance(player);
    if(key==='Back'||key==='Stop')stop(true);
    return;
  }
  if(player&&!player.items&&key!=='Stop'&&(player.tracks||key==='ArrowUp')){
    try{audioMenu(player,key)}catch(e){player.tracks=null;toast('Выбор звука недоступен')}
    return;
  }
  if(key==='Stop'&&show)return stop();
  if(key==='Back'||key==='Stop')return back();
  if(scanning||(!rows.length&&!side&&!player&&!show))return;
  if(show)return viewerKey(key);
  if(player){
    const {api,items,i}=player;
    try{
      if(toggle){
        if(key==='Pause'||(key!=='Play'&&api.getState()==='PLAYING'))api.pause();else api.play();
        toast(api.getState()==='PAUSED'?'Ⅱ Пауза':'▶');
      }else if(items){
        const n=(i+delta+items.length)%items.length;
        y=n;play(items[n],items,n);
      }else if(delta<0)api.jumpBackward(10000);else api.jumpForward(10000);
    }catch(e){toast('Команда недоступна')}
    return;
  }
  if(toggle){
    if(side)return openPage(nav);
    const b=rows[y][x];
    if(b.tagName==='INPUT')b.focus();else b.click();
    return;
  }
  if(side){
    if(key==='ArrowRight'&&rows.length)side=false;
    if(key==='ArrowUp')nav=Math.max(0,nav-1);
    if(key==='ArrowDown')nav=Math.min(5,nav+1);
  }else if(rows.length){
    [y,x]=move(rows,y,x,key);
    if(x<0){side=true;x=0;nav=page}
  }
  focus();
}
const codes={10009:'Back',27:'Back',8:'Back',415:'Play',19:'Pause',10252:'Toggle',413:'Stop',427:'Next',428:'Prev',13:'Enter',37:'ArrowLeft',38:'ArrowUp',39:'ArrowRight',40:'ArrowDown'};
document.addEventListener('keydown',e=>{
  const key=codes[e.keyCode]||e.key;
  if(e.target.tagName==='INPUT'){
    if(![10009,27,13,65376,65385,38,40].includes(e.keyCode))return;
    e.target.blur();e.preventDefault();
    if([38,40].includes(e.keyCode))control(key);
    return;
  }
  if(!Object.values(codes).includes(key)&&key!==' ')return;
  e.preventDefault();control(key);
});
if(window.tizen)for(const key of ['MediaPlay','MediaPause','MediaPlayPause','MediaStop','ChannelUp','ChannelDown']){
  try{tizen.tvinputdevice.registerKey(key)}catch(e){}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&(show||player))stop()});
openPage(0);
