'use strict';
function countryAt(lat,lon){
  const x=lon*10000,y=lat*10000;
  for(const [name,x0,y0,x1,y1,rings] of window.cinemaMap||[]){
    if(x<x0||x>x1||y<y0||y>y1)continue;
    let inside=false;
    for(const ring of rings){
      for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
        const a=ring[i+1],b=ring[j+1];
        if((a>y)!==(b>y)&&x<(ring[j]-ring[i])*(y-a)/(b-a)+ring[i])inside=!inside;
      }
    }
    if(inside)return name;
  }
  return '';
}
function dateKey(raw){
  const m=/(?:^|\D)((?:19|20)\d\d)[:._-]?(\d\d)[:._-]?(\d\d)(?!\d)/.exec(raw||'');
  if(!m)return '';
  const day=m.slice(1).join('-'),d=new Date(day+'T00:00:00Z');
  return isFinite(+d)&&d.toISOString().slice(0,10)===day?day:'';
}
// Only date and country leave this function. Do not retain coordinates.
function photoTags(buffer){
  const d=new DataView(buffer);
  const tags={date:'',country:''};
  try{
    if(d.getUint16(0)!==0xffd8)return tags;
    for(let p=2;p+4<=d.byteLength&&d.getUint8(p)===255;){
      const marker=d.getUint8(p+1);
      if(marker===255){p++;continue}
      const len=d.getUint16(p+2),end=p+2+len;
      if(len<2||marker===218||marker===217)break;
      if(marker===225&&len>=16&&d.getUint32(p+4)===0x45786966&&d.getUint16(p+8)===0){
        const base=p+10,v=new DataView(buffer,base,end-base);
        const le=v.getUint16(0)===0x4949;
        const u16=i=>v.getUint16(i,le),u32=i=>v.getUint32(i,le);
        if(u16(2)!==42)break;
        function entry(dir,tag){
          if(!dir)return;
          const n=u16(dir);
          for(let i=0;i<n;i++){
            const offset=dir+2+i*12;
            if(u16(offset)===tag)return offset;
          }
        }
        function pointer(dir,tag){
          const e=entry(dir,tag);return e?u32(e+8):0;
        }
        function ascii(dir,tag){
          const e=entry(dir,tag);
          if(!e||u16(e+2)!==2)return '';
          const n=u32(e+4),start=n<=4?e+8:u32(e+8);
          let s='';
          for(let i=0;i<Math.min(n,32)&&v.getUint8(start+i);i++)s+=String.fromCharCode(v.getUint8(start+i));
          return s;
        }
        const main=u32(4),sub=pointer(main,34665);
        tags.date=dateKey(ascii(sub,36867))||dateKey(ascii(sub,36868));
        const gps=pointer(main,34853);
        if(gps){
          function coord(tag){
            const e=entry(gps,tag);
            if(!e||u16(e+2)!==5||u32(e+4)!==3)return NaN;
            const start=u32(e+8);
            const rational=i=>u32(start+i)/u32(start+i+4);
            return rational(0)+rational(8)/60+rational(16)/3600;
          }
          const ns=ascii(gps,1),ew=ascii(gps,3);
          const lat=coord(2),lon=coord(4);
          if(/^[NS]$/.test(ns)&&/^[EW]$/.test(ew)&&lat<=90&&lon<=180)
            tags.country=countryAt(ns==='S'?-lat:lat,ew==='W'?-lon:lon);
        }
        break;
      }
      p=end;
    }
  }catch(e){}
  return tags;
}
function fileKey(f){return JSON.stringify([f.srv,f.relative||f.path])}
function photoDate(f){return f.tags&&f.tags.date||dateKey(f.name)}
function anniversary(files,today=new Date()){
  const suffix=[today.getMonth()+1,today.getDate()].map(n=>('0'+n).slice(-2)).join('-');
  return files.filter(f=>photoDate(f).slice(5)===suffix&&+photoDate(f).slice(0,4)<today.getFullYear());
}
async function headerTags(f){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),12000);
  try{
    const url=mediaAddress(f);
    const last=Math.min(f.size||65536,65536)-1;
    const r=await fetch(url,{headers:{Range:'bytes=0-'+last},signal:ctrl.signal});
    if(r.status!==206){if(r.body)r.body.cancel();throw Error()}
    return photoTags(await r.arrayBuffer());
  }finally{clearTimeout(timer)}
}
async function indexPhotos(files,again=false){
  if(scanning)return;
  const run=version;
  scanning=true;
  const changed=new Set();
  let errors=0;
  try{
    if(!demo&&!window.cinemaMap)await new Promise((ok,fail)=>{
      const script=document.createElement('script');
      script.onload=ok;script.onerror=fail;script.src='countries.js';document.head.appendChild(script);
    });
    const pending=files.filter(f=>(again||!f.tags)&&/\.jpe?g$/i.test(f.url||f.name));
    for(let i=0;i<pending.length&&run===version;i++){
      const f=pending[i];
      $('#status').textContent='EXIF · '+(i+1)+' / '+pending.length+'   ↩ Отмена';
      try{
        const tags=demo?f.tags||{}:await headerTags(f);
        if(run!==version)break;
        f.tags=tags;changed.add(f.srv);
      }catch(e){errors++}
    }
    if(run===version)toast(errors?'Не прочитано файлов · '+errors:'Даты и страны обновлены');
  }catch(e){toast('Не удалось открыть локальную карту')}
  finally{
    for(const id of changed)if(snapshots.has(id))await storeIndex(id,snapshots.get(id));
    if(run===version){scanning=false;refresh()}
  }
}
function collection(title,files){
  $('h1').textContent=title;
  if(!files.length)return actions('Нет фотографий в этой подборке',[['Назад',back]]);
  actions('',[['▶  Слайд-шоу',()=>slides(files,null,true)],...options()]);
  tiles([],files);
}
function grouped(files,key,child){
  const groups=new Map();
  for(const file of files){
    const value=key(file)||'';
    if(!groups.has(value))groups.set(value,[]);
    groups.get(value).push(file);
  }
  const keys=Array.from(groups.keys()).sort((a,b)=>!a?1:!b?-1:/^\d/.test(a)?order.compare(b,a):order.compare(a,b));
  const names=keys.map(k=>({name:k||'Дата неизвестна',files:groups.get(k),dirs:[],videos:0,count:groups.get(k).length}));
  if(!names.length)return actions('Нет данных. Запустите чтение EXIF.',[['Назад',back]]);
  tiles(names,[],(d,i)=>visit(()=>child(d,keys[i])));
}
function timeline(files){
  $('h1').textContent='Хронология';
  grouped(files,f=>photoDate(f).slice(0,4),(year,k)=>{
    if(!k)return collection(year.name,year.files);
    $('h1').textContent=k;
    grouped(year.files,f=>photoDate(f).slice(0,7),month=>collection(month.name,month.files));
  });
}
function memories(nodes){
  $('h1').textContent='Мои фотографии';
  const files=flatten(nodes).filter(f=>!f.clip).sort((a,b)=>order.compare(photoDate(b),photoDate(a)));
  if(!files.length)return actions('Обновите каталог фотографий',[['Назад',back]]);
  const liked=files.filter(f=>photoStars[fileKey(f)]),day=anniversary(files);
  const located=files.filter(f=>f.tags&&f.tags.country);
  actions('',[['Хронология',()=>visit(()=>timeline(files))],['В этот день · '+day.length,()=>visit(()=>collection('В этот день',day))]]);
  actions('',[['По странам · '+located.length,()=>visit(()=>{
    $('h1').textContent='Страны';
    grouped(located,f=>f.tags.country,d=>collection(d.name,d.files));
  })],['★ Избранные · '+liked.length,()=>visit(()=>collection('Избранные',liked))]]);
  actions('',[['Фоторамка · все фото',()=>slides(files,null,true,true)],['Фоторамка · избранные',()=>liked.length?slides(liked,null,true,true):toast('Добавьте фотографии через OK → ☆')]]);
  actions('',[[cfg.fade===false?'Переходы · выкл':'Переходы · плавные',()=>{cfg.fade=cfg.fade===false;save('config',cfg);refresh()}],
    [cfg.musicUrl?(cfg.silent?'Музыка · выкл':'Музыка · вкл'):'Настроить музыку',()=>{
      if(!cfg.musicUrl)return openPage(5);
      cfg.silent=!cfg.silent;save('config',cfg);refresh();
    }]]);
  actions('Метаданные · '+files.filter(f=>f.tags).length+' из '+files.length,[['Прочитать EXIF новых фото',()=>indexPhotos(files)],['Перечитать все',()=>indexPhotos(files,true)]]);
  el(panel,'small','Читаются заголовки JPEG. Даты и страны сохраняются на ТВ. Координаты остаются на устройстве.');
}
function musicState(s,enabled){
  if(!cfg.musicUrl||cfg.silent||demo||s.noAudio)return;
  if(!enabled){if(s.audio)s.audio.pause();return}
  if(!s.audio){
    s.audio=new Audio(cfg.musicUrl);s.audio.loop=true;
    s.audio.onerror=()=>{if(show===s){s.noAudio=true;if(!s.frame)toast('Музыка недоступна')}};
  }
  if(s.audio.paused)s.audio.play().catch(e=>{
    if(show===s&&e.name!=='AbortError'){s.noAudio=true;if(!s.frame)toast('Музыка недоступна')}
  });
}
function displayPhoto(canvas){
  const old=overlay.querySelectorAll('canvas');
  for(let i=0;i<old.length-1;i++)old[i].remove();
  const previous=old[old.length-1];
  overlay.appendChild(canvas);
  if(!previous)return;
  if(cfg.fade===false){previous.remove();return}
  canvas.classList.add('fade');
  setTimeout(()=>previous.remove(),450);
}
