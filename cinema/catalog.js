'use strict';
const snapshots=new Map();
let database;
function db(){
  if(!database)database=new Promise((ok,fail)=>{
    const req=indexedDB.open('CinemaIndex',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('folders');
    req.onsuccess=()=>ok(req.result);
    req.onerror=()=>fail(req.error);
  });
  return database;
}
async function persisted(key,value){
  const database=await db();
  return new Promise((ok,fail)=>{
    const tx=database.transaction('folders',value===undefined?'readonly':'readwrite');
    const table=tx.objectStore('folders');
    const req=value===undefined?table.get(key):value===null?table.delete(key):table.put(value,key);
    tx.oncomplete=()=>ok(req.result);
    tx.onabort=()=>fail(tx.error);
  });
}
async function snapshot(id){
  if(!snapshots.has(id)&&!demo){
    try{const data=await persisted(id);if(data)snapshots.set(id,data)}catch(e){}
  }
  return snapshots.get(id);
}
async function storeIndex(id,data){
  if(data)snapshots.set(id,data);else snapshots.delete(id);
  if(!demo)try{await persisted(id,data)}catch(e){toast('Каталог доступен до закрытия приложения')}
}
function serviceReady(){
  return new Promise((ok,fail)=>SMB.ensureService(e=>e?fail(e):ok()));
}
function browse(host,id){
  return request(SMB.serviceBase()+'/dlna/browse',{control:'http://'+host+':8200/ctl/ContentDir',id});
}
function localHost(host){
  const parts=host.split('.');
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)&&
    parts.length===4&&parts.every(p=>/^(0|[1-9]\d{0,2})$/.test(p)&&+p<=255);
}
function addDLNA(){
  $('h1').textContent='Фото по DLNA';
  const address=field('IPv4 сервера',cfg.dlnaHost||cfg.mediaHost||cfg.vhost);
  actions('Keenetic · Browse Folders · порт 8200',[['Показать папки',()=>{
    const host=address.value.trim();
    if(!localHost(host))
      return toast('Введите локальный IPv4 сервера');
    visit(async()=>{
      const run=version;
      $('#status').textContent='Поиск папок…';
      if(!demo)await serviceReady();
      const roots=demo?[]:await browse(host,'64');
      if(run!==version)return;
      $('#status').textContent='';
      for(const folder of roots.filter(f=>f.isDir&&f.title.toLowerCase()!=='media')){
        const exists=cfg.photoSources.some(s=>s.dlna&&s.host===host&&s.name===folder.title);
        actions('',[[folder.title+(exists?'   ✓':'   ＋'),()=>{
          if(exists)return toast('Источник уже добавлен');
          cfg.photoSources.push({id:'d'+Date.now(),dlna:true,host,name:folder.title,path:'',share:'DLNA'});
          cfg.dlnaHost=host;save('config',cfg);refresh();toast('Источник добавлен. Для загрузки каталога нажмите «Обновить» в разделе «Фото».');
        }]]);
      }
      actions(rows.length?'':'Нет доступных папок',[['Перейти к фото',()=>openPage(4)],['Назад',back]]);
    });
  }]]);
}
async function buildAlbum(profile,run){
  let list,base=folderPath(profile.path);
  if(profile.dlna){
    await serviceReady();
    const root=(await browse(profile.host,'64')).find(r=>r.isDir&&r.title===profile.name);
    if(!root)throw Error('Missing root');
    base=root.id;
    list=id=>browse(profile.host,id);
  }else list=await connect(profile.id,profile);
  const seen=new Set();
  const old=snapshots.get(profile.id);
  const known=new Map(old?flatten([old]).map(f=>[fileKey(f),f]):[]);
  async function walk(id,name,relative=''){
    if(run!==version||seen.has(id))return null;
    seen.add(id);
    $('#status').textContent='Чтение папок · '+seen.size;
    const entries=await list(id);
    const node={name,dirs:[],files:[],count:0,videos:0};
    for(const entry of entries){
      if(run!==version)return null;
      const title=entry.title||entry.name;
      if(!title||title.startsWith('.'))continue;
      const path=profile.dlna?entry.id:id+'/'+title;
      if(entry.isDir){
        const child=await walk(path,title,relative+'/'+title);
        if(child&&child.count)node.dirs.push(child);
      }else{
        const url=entry.url||'';
        if(profile.dlna&&(!url.startsWith('http://'+profile.host+':8200/MediaItems/')||!/^\/MediaItems\/\d+\.\w+$/i.test(new URL(url).pathname)))continue;
        const clip=/\.(mp4|mov|m4v)$/i.test(url||title);
        if(!clip&&!photoFile.test(url||title))continue;
        const item={name:title,path,srv:profile.id,url,clip,album:name,art:entry.art||'',
          size:entry.size,relative:relative+'/'+title+(url?'.'+url.split('.').pop():'')};
        const previous=known.get(fileKey(item));
        if(previous&&previous.size===item.size)item.tags=previous.tags;
        if(demo&&!clip)item.tags={date:(2015+node.files.length%9)+'-05-12',country:['Италия','Испания','Египет'][name.length%3]};
        node.files.push(item);
      }
    }
    const compare=(a,b)=>order.compare(a.name,b.name);
    node.files.sort(compare);node.dirs.sort(compare);
    node.count=node.files.length;
    node.videos=node.files.filter(f=>f.clip).length;
    for(const d of node.dirs){node.count+=d.count;node.videos+=d.videos}
    return node;
  }
  return walk(base,profile.name);
}
async function updateAlbums(profiles){
  if(scanning)return;
  scanning=true;
  const run=version;
  let failed=0;
  try{
    for(const profile of profiles){
      if(run!==version)return;
      try{
        const node=await buildAlbum(profile,run);
        if(run===version&&node)await storeIndex(profile.id,node);
      }catch(e){failed++}
    }
    if(run===version){
      refresh();
      toast(failed?'Не обновлено источников — '+failed+'. Прежние каталоги сохранены.':'Каталог обновлён');
    }
  }finally{if(run===version)scanning=false}
}
function flatten(nodes,onlyVideo=false){
  const files=[];
  function append(node){
    for(const f of node.files)if(!onlyVideo||f.clip)files.push(f);
    node.dirs.forEach(append);
  }
  nodes.forEach(append);
  return files;
}
function cover(node){
  const first=node.files.find(f=>!f.clip);
  if(first)return first;
  let fallback=node.files[0];
  for(const d of node.dirs){
    const c=cover(d);
    if(c&&!c.clip)return c;
    if(!fallback)fallback=c;
  }
  return fallback;
}
function mediaAddress(f,mode){
  if(!f.url)return source(f,'p');
  if(mode==='video')return f.url;
  const resized=mode&&/\/MediaItems\/\d+\.jpg$/i.test(f.url);
  const url=resized?f.url.replace('/MediaItems/','/Resized/')+'?width='+
    (mode==='thumb'?'360,height=240':'1920,height='+mode):f.url;
  return SMB.serviceBase()+'/cinema/media?src='+encodeURIComponent(url);
}

// Keep the movie root separate from personal albums. Only this tree goes to TMDB.
async function movieFolders(host){
  await serviceReady();
  const root=(await browse(host,'64')).find(r=>r.isDir&&r.title.toLowerCase()==='media');
  if(!root)throw Error('Missing Media');
  const ids=new Map([['',root.id]]);
  return async dir=>{
    if(!ids.has(dir))throw Error('Unknown directory');
    const entries=await browse(host,ids.get(dir)),out=[];
    for(const entry of entries){
      if(entry.isDir){
        if(/^(blocklists|download|resume|torrents|watch|\..*)$/i.test(entry.title))continue;
        ids.set(dir+'/'+entry.title,entry.id);
        out.push({name:entry.title,isDir:true});
      }else if(entry.url&&entry.url.startsWith('http://'+host+':8200/MediaItems/')&&videoFile.test(entry.url)){
        const suffix=entry.url.slice(entry.url.lastIndexOf('.'));
        const name=entry.title+(videoFile.test(entry.title)?'':suffix);
        const size=Math.max(entry.width||0,entry.height||0);
        out.push({name,url:entry.url,added:parseInt(entry.url.split('/').pop(),10)||0,
          q:size>=3800?'4K':size>=1900?'FHD':size>=1280?'HD':''});
      }
    }
    return out;
  };
}
function movieRoot(){return cfg.mediaHost?'':root('v')}
function movieList(){return cfg.mediaHost?movieFolders(cfg.mediaHost):connect('v')}
