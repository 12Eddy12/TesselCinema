'use strict';
const filters={1:{},2:{}};
const soundPrefs=()=>read('audio');
function firstSeen(files,previous,now){
  const prior=new Map((previous||[]).map(f=>[f.path,f.seen||1]));
  for(const f of files)f.seen=prior.get(f.path)||now;
  return files.sort((a,b)=>b.seen-a.seen||(b.added||0)-(a.added||0)||order.compare(a.path,b.path));
}
function quality(f){
  if(f.q)return f.q;
  const m=f.name.match(/2160|4k|uhd|1080|720|480|576/i);
  if(!m)return '';
  return /2160|4k|uhd/i.test(m[0])?'4K':m[0]==='1080'?'FHD':m[0]==='720'?'HD':'SD';
}
// Also classify files restored from an older local index, without rescanning the NAS.
function episodeInfo(f){
  const dir=f.dir||'',leaf=dir.split('/').pop();
  const season=leaf.match(/^(?:season|сезон|s)[ ._-]*(\d{1,2})$|^(\d{1,2})[ ._-]*сезон$/i);
  const parent=season?dir.split('/').slice(-2,-1)[0]:leaf;
  const g=f.g;
  if(g&&g.kind==='tv'&&g.episode!=null){
    const generic=/^(?:season|сезон|s)[ ._-]*\d+$/i.test(g.title);
    return generic&&parent?{...g,title:parent}:g;
  }
  const name=f.name.replace(/\.[^.]+$/,'').replace(/[._]+/g,' ');
  const explicit=name.match(/(?:^|\s)(?:сезон\s*(\d+)|(\d+)\s*сезон)\s*[- ]*(?:серия\s*(\d+)|(\d+)\s*серия)/i);
  const numbered=name.match(/^(?:e|серия\s*)?(\d{1,3})(?:\D|$)/i);
  if(!explicit&&!season&&!f.tv)return;
  const title=(explicit&&name.slice(0,explicit.index).trim())||parent;
  if(!title||/^(?:сериалы|series|tv shows|media)$/i.test(title))return;
  return {kind:'tv',title,year:null,season:explicit?+(explicit[1]||explicit[2]):season?+(season[1]||season[2]):1,
    episode:explicit?+(explicit[3]||explicit[4]):numbered?+numbered[1]:null};
}
function seriesId(f){
  const g=episodeInfo(f);
  return g?(g.title.replace(/[._\s]+/g,' ').trim()+'|'+(g.year||'')).toLowerCase():'';
}
function episodeOrder(a,b){
  const ga=episodeInfo(a),gb=episodeInfo(b);
  return ga.season-gb.season||(ga.episode==null?Infinity:ga.episode)-(gb.episode==null?Infinity:gb.episode)||order.compare(a.name,b.name);
}
function nextEpisode(f,files){
  const key=seriesId(f);
  if(!key)return;
  const sorted=files.filter(other=>seriesId(other)===key).sort(episodeOrder);
  const i=sorted.findIndex(other=>other.path===f.path);
  if(i<0)return;
  const current=episodeInfo(f);
  return sorted.slice(i+1).find(other=>{
    const g=episodeInfo(other);
    return current.episode==null||g.season!==current.season||g.episode!==current.episode;
  });
}
function groupedTitles(files,resume=false){
  const result=[],groups=new Map();
  for(const f of files){
    const id=seriesId(f);
    if(!id){result.push(f);continue}
    if(!groups.has(id)){
      const group={...f,representative:f,episodes:[],resume};
      groups.set(id,group);result.push(group);
    }
    groups.get(id).episodes.push(f);
  }
  return result;
}
function seriesCaption(group){
  const count=group.episodes.length;
  const seasons=new Set(group.episodes.map(f=>episodeInfo(f).season));
  return 'Сезонов: '+seasons.size+'   ·   Серий: '+count;
}
function openTitle(f){
  if(!f.episodes||f.resume)return playVideo(f.representative||f);
  const episodes=f.episodes.slice().sort(episodeOrder);
  const last=episodes.filter(e=>historyMap[e.path]).sort((a,b)=>historyMap[b.path].time-historyMap[a.path].time)[0];
  const target=last&&historyMap[last.path].pos>=historyMap[last.path].total*.96?nextEpisode(last,episodes)||last:last||episodes[0];
  const seasons=Array.from(new Set(episodes.map(e=>episodeInfo(e).season)));
  let season=episodeInfo(target).season;
  function seasonPage(){
    const sample=f.representative,m=sample.meta||sample;
    shell.classList.add('hero');
    heroFill({title:m.show||episodeInfo(sample).title,rating:m.rating,year:m.year||(sample.g&&sample.g.year),genres:m.genres,plot:m.plot,extra:seriesCaption(f)});
    const items=episodes.filter(e=>episodeInfo(e).season===season);
    $('#status').textContent='Серий: '+items.length;
    for(let i=0;i<seasons.length;i+=5){
      actions('',seasons.slice(i,i+5).map(n=>[(n===season?'●  ':'')+(n===0?'Спецвыпуски':'Сезон '+n),()=>{
        season=n;visit(seasonPage,false,[Math.ceil(seasons.length/5),0]);
      }]));
    }
    for(const item of items){
      const g=episodeInfo(item),h=historyMap[item.path];
      const status=h&&h.total?(h.pos>=h.total*.96?'✓':'▶ '+Math.floor(h.pos/h.total*100)+'%'):'';
      const name=item.meta&&item.meta.show&&item.meta.title!==item.meta.show?item.meta.title:item.name;
      const row=section();
      const b=wire(el(row,'button',null,'episode'),()=>playVideo(item));
      el(b,'strong',g.episode==null?'Эпизод':'Серия '+g.episode);
      const text=el(b,'span',name);
      if(!demo&&!item.meta&&g.episode!=null&&Tmdb.enabled()){
        b.loadArt=()=>{
          lazy.unobserve(b);
          metaFor(item).then(m=>{
            if(b.isConnected&&m&&m.title&&m.title!==m.show)text.textContent=m.title;
          });
        };
        lazy.observe(b);
      }
      el(b,'small',[quality(item),status].filter(Boolean).join('   ·   '));
      if(h&&h.total){
        if(h.pos>=h.total*.96)b.classList.add('seen');
        else el(b,'i').style.width=Math.max(1,Math.floor(h.pos/h.total*100))+'%';
      }
    }
  }
  const index=episodes.filter(e=>episodeInfo(e).season===season).indexOf(target);
  visit(seasonPage,true,[Math.ceil(seasons.length/5)+index,0]);
}
function completed(p){
  if(player!==p||p.next)return;
  const next=!p.items&&library&&nextEpisode(p.f,library);
  if(!next)return stop(true);
  p.next=next;
  remember(p,true);
  let seconds=8;
  const tick=()=>{
    if(p!==player)return;
    if(!seconds)return advance(p);
    toast('Следующая серия через '+seconds+' с   ·   '+next.name+'   ·   OK  Сейчас    ↩  Отмена',0);
    seconds--;p.timer=setTimeout(tick,1000);
  };
  tick();
}
function advance(p){
  if(p!==player)return;
  const next=p.next;
  stop(true,true);play(next);
}
function audioTracks(api){
  const list=[];
  for(const t of api.getTotalTrackInfo()){
    if(t.type!=='AUDIO')continue;
    let data={};
    try{data=JSON.parse(t.extra_info)||{}}catch(e){}
    const lang=String(data.language||data.Language||data.track_lang||data.lang||'').toLowerCase();
    const codec=data.fourCC||data.codec||'';
    const name=data.title||data.track_name||'';
    list.push({index:t.index,lang,codec,name,slot:list.length});
  }
  return list;
}
function chooseTrack(tracks,pref,sameFile){
  if(!pref)return;
  const matching=tracks.filter(t=>pref.lang?t.lang===pref.lang:sameFile&&t.slot===pref.slot);
  return matching.find(t=>t.name===pref.name&&t.codec===pref.codec&&t.slot===pref.slot)||
    matching.find(t=>t.name&&t.name===pref.name)||matching.find(t=>t.codec===pref.codec)||matching[0];
}
function audioKey(f){return seriesId(f)||f.path}
function restoreAudio(p){
  if(p!==player||p.items)return;
  try{
    const pref=soundPrefs()[audioKey(p.f)];
    const track=chooseTrack(audioTracks(p.api),pref,pref&&pref.file===p.f.path);
    if(track)p.api.setSelectTrack('AUDIO',track.index);
  }catch(e){}
}
function audioMenu(p,key){
  if(!p.tracks){
    p.tracks=audioTracks(p.api);
    if(!p.tracks.length){p.tracks=null;return toast('Нет доступных дорожек')}
    let index;
    try{index=p.api.getCurrentStreamInfo().find(t=>t.type==='AUDIO').index}catch(e){}
    p.track=Math.max(0,p.tracks.findIndex(t=>t.index===index));
  }else if(key==='Back'){p.tracks=null;return toast('')}
  else if(key==='Enter'){
    const selected=p.tracks[p.track];
    p.tracks=null;
    clearTimeout(p.soundTimer);
    p.api.setSelectTrack('AUDIO',selected.index);
    const prefs=soundPrefs();
    prefs[audioKey(p.f)]={...selected,file:p.f.path};
    save('audio',prefs);
    return toast('Звук · '+(selected.lang||selected.slot+1));
  }else p.track=(p.track+(['ArrowLeft','ArrowUp'].includes(key)?-1:1)+p.tracks.length)%p.tracks.length;
  const t=p.tracks[p.track];
  toast('Звук  ◀ '+(p.track+1)+' / '+p.tracks.length+' ▶    '+[t.lang,t.name,t.codec].filter(Boolean).join(' · ')+'     OK  Выбрать     ↩  Отмена',0);
}

// A small disk LRU. Each poster is a separate blob, never a base64 string in settings.
let posterChain=Promise.resolve(),posterIndex;
function diskPoster(url,blob){
  const task=posterChain.then(async()=>{
    if(!posterIndex)posterIndex=await persisted('poster-list')||[];
    const index=posterIndex.findIndex(p=>p.url===url);
    if(!blob&&index<0)return null;
    if(blob&&blob.size>1200000)return null;
    const value=blob||await persisted('art:'+url);
    if(!value)return null;
    if(index>=0)posterIndex.splice(index,1);
    posterIndex.push({url,bytes:value.size});
    let size=posterIndex.reduce((n,p)=>p.bytes+n,0);
    while(size>12582912||posterIndex.length>80){
      const old=posterIndex.shift();size-=old.bytes;
      await persisted('art:'+old.url,null);
    }
    if(blob)await persisted('art:'+url,blob);
    await persisted('poster-list',posterIndex);
    return value;
  });
  posterChain=task.catch(()=>null);
  return posterChain;
}
const posterQueue=[],pendingPosters=new Map();
let busyPosters=0;
function pumpPosters(){
  while(busyPosters<3&&posterQueue.length){
    const job=posterQueue.shift();
    busyPosters++;
    (async()=>{
      let blob=await diskPoster(job.url);
      if(!blob&&job.images.some(img=>img.isConnected&&!img.offscreen)){
        const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),10000);
        try{
          const r=await fetch(job.url,{signal:ctrl.signal});
          if(r.ok){blob=await r.blob();if(blob.type.startsWith('image/'))await diskPoster(job.url,blob)}
        }catch(e){}finally{clearTimeout(timer)}
      }
      for(const img of job.images){
        if(!img.isConnected||img.offscreen)continue;
        if(!blob){img.src=job.url;continue}
        const url=URL.createObjectURL(blob);
        img.addEventListener('load',()=>URL.revokeObjectURL(url),{once:true});
        img.addEventListener('error',()=>URL.revokeObjectURL(url),{once:true});
        img.src=url;
      }
    })().finally(()=>{pendingPosters.delete(job.url);busyPosters--;pumpPosters()});
  }
}
function poster(img,url){
  if(demo){img.src=url;return}
  if(!pendingPosters.has(url)){
    const job={url,images:[]};
    pendingPosters.set(url,job);posterQueue.push(job);
  }
  pendingPosters.get(url).images.push(img);pumpPosters();
}
let metaSave;
function metaFor(f){
  return new Promise(ok=>{
    if(demo||!Tmdb.enabled()||!f.g||(f.meta&&f.meta.plot!=null))return ok(f.meta);
    const ref=library;
    Tmdb.details(f.g,m=>{
      if(!m||library!==ref)return ok(library===ref?f.meta:null);
      f.meta={title:m.title,show:m.show,year:m.year,genres:m.genres,rating:m.rating,art:m.art,plot:String(m.plot||'').slice(0,320)};
      clearTimeout(metaSave);
      metaSave=setTimeout(()=>{
        const data=snapshots.get('videos');
        if(data&&data.files===ref)storeIndex('videos',data);
      },450);
      ok(f.meta);
    });
  });
}
function valuesFor(f,k){
  const m=f.meta||f;
  if(k==='genre')return m.genres&&m.genres.length?m.genres:['Без жанра'];
  return [String((k==='year'?m.year||(f.g&&f.g.year):quality(f))||'Неизвестно')];
}
function filtered(items,selected){
  return items.filter(f=>Object.keys(selected).every(k=>!selected[k]||valuesFor(f,k).includes(selected[k])));
}
function filterMenu(items){
  const selected=filters[page];
  for(const [key,name] of [['genre','Жанр'],['year','Год'],['quality','Качество']]){
    actions('',[[name+' · '+(selected[key]||'Все'),()=>visit(()=>{
      const options=new Set();
      for(const f of items)valuesFor(f,key).forEach(v=>options.add(v));
      const values=['',...Array.from(options).sort(order.compare)];
      for(let i=0;i<values.length;i+=4)actions(i?'':name,values.slice(i,i+4).map(v=>[v||'Все',()=>{selected[key]=v;back()}]));
    })]]);
  }
  actions('',[['Показать · '+groupedTitles(filtered(items,selected)).length,()=>{stack[stack.length-1][1]=[0,0];back()}],
    ['Сбросить',()=>{filters[page]={};refresh()}]]);
  if(!demo&&Tmdb.enabled())actions('',[['Загрузить жанры и годы из TMDB',async()=>{
    scanning=true;
    const id=version;
    try{
      for(let i=0;i<items.length&&id===version;i++){
        $('#status').textContent=(i+1)+' / '+items.length+' · ↩ Отмена';
        await metaFor(items[i]);
      }
    }finally{if(id===version)refresh()}
  }]]);
  else if(!demo)el(panel,'small','Для загрузки жанров добавьте ключ TMDB. Год и качество определяются также по имени файла.');
}
