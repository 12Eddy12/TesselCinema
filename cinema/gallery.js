'use strict';
let grid=null;
function interval(){return cfg.seconds||6}
function changeInterval(){
  const times=[3,6,10,15,30];
  cfg.seconds=times[(times.indexOf(interval())+1)%times.length];
  save('config',cfg);
}
function options(){
  return [
    ['Интервал · '+interval()+' с',()=>{changeInterval();refresh()}],
    [cfg.mix?'⇄ Вперемешку':'→ По порядку',()=>{cfg.mix=!cfg.mix;save('config',cfg);refresh()}],
    [cfg.hd?'Full HD':'Оригинал',()=>{cfg.hd=!cfg.hd;save('config',cfg);refresh()}]
  ];
}
async function photos(){
  $('h1').textContent='Фото и видео';
  const profiles=cfg.photoSources,run=version,nodes=[];
  for(const p of profiles){
    let node=await snapshot(p.id);
    if(demo&&!node){node=await buildAlbum(p,run);if(node)snapshots.set(p.id,node)}
    if(run!==version)return;
    nodes.push(node||{name:p.name,dirs:[],files:[],count:0,videos:0,missing:true});
  }
  if(!demo&&profiles.length){
    try{
      await serviceReady();
      for(const p of profiles){
        if(run!==version)return;
        if(!p.dlna&&snapshots.has(p.id))try{await connect(p.id,p)}catch(e){if(run===version)toast('Не удалось подключить '+p.name)}
      }
    }catch(e){if(run===version)toast('Источник недоступен. Показан сохранённый каталог.')}
  }
  if(run!==version)return;
  $('#status').textContent=demo?'Демо':'';
  if(nodes.length){
    actions('',[['▶  Вся библиотека',()=>startAll(nodes)],...options()]);
    actions('',[['Мое видео · '+nodes.reduce((n,d)=>n+d.videos,0),()=>videosOnly(nodes)],['Обновить',()=>updateAlbums(profiles)],['Источники альбомов',()=>visit(manageSources)],['Мои фотографии',()=>visit(()=>memories(nodes))]]);
    tiles(nodes,[],(_,i)=>visit(()=>album(profiles[i],[])));
  }else visit(manageSources,false);
}
function startAll(nodes){
  const files=flatten(nodes);
  if(!files.length)return toast('Обновите каталог фотографий');
  slides(files,null,true);
}
function videosOnly(nodes){
  const files=flatten(nodes,true);
  if(!files.length)return toast('Видео не найдено');
  visit(()=>{
    $('h1').textContent='Мое видео · '+files.length;
    actions('',[['▶  Смотреть все',()=>slides(files,null,true)],...options()]);
    tiles([],files);
  });
}
function album(profile,trail){
  const root=snapshots.get(profile.id);
  let node=root;
  for(const name of trail)node=node&&node.dirs.find(d=>d.name===name);
  $('h1').textContent=node?node.name:profile.name;
  if(!node)return actions('Загрузите каталог с сервера',[['Обновить',()=>updateAlbums([profile])],['Назад',back]]);
  $('#status').textContent=(node.count-node.videos)+' фото   ·   '+node.videos+' видео';
  actions('',[['▶  Слайд-шоу папки',()=>startAll([node])],...options()]);
  const controls=[['Мое видео · '+node.videos,()=>videosOnly([node])],['Обновить источник',()=>updateAlbums([profile])]];
  controls.push(['Подборки и рамка',()=>visit(()=>memories([node]))]);
  if(node.files.length)controls.unshift(['Только этот альбом',()=>slides(node.files,null,true)]);
  actions('',controls);
  tiles(node.dirs,node.files,d=>visit(()=>album(profile,trail.concat(d.name))));
}
function tiles(dirs,files,open){
  const items=dirs.concat(files),start=rows.length;
  const container=el(panel,'div',null,'tiles');
  const count=Math.ceil(items.length/5);
  shell.classList.add('gallery');
  let first=0;
  for(let i=0;i<count;i++)rows.push(new Array(Math.min(5,items.length-i*5)));
  const visible=new Map();
  grid=()=>{
    const target=Math.max(0,y-start);
    first=Math.max(target-2,Math.min(first,target));
    for(const [i,s] of visible){
      if(i>=first&&i<first+3){s.style.top=(i-first)*256+'px';continue}
      s.querySelectorAll('.art').forEach(n=>{n.ticket=null;lazy.unobserve(n)});
      s.remove();visible.delete(i);rows[start+i].fill(null);
    }
    for(let i=first;i<Math.min(count,first+3);i++){
      if(visible.has(i))continue;
      const s=el(container,'section'),row=el(s,'div',null,'row');
      visible.set(i,s);s.style.top=(i-first)*256+'px';
      items.slice(i*5,i*5+5).forEach((item,j)=>{
        const k=i*5+j,dir=k<dirs.length;
        const b=rows[start+i][j]=el(row,'button',null,dir?'card photo album':'card photo');
        b.onclick=()=>{
          y=start+i;x=j;side=false;focus();
          if(dir)open(item,k);else slides(files,k-dirs.length,false);
        };
        const box=el(b,'div',null,'art'),image=dir?cover(item):item;
        if(image&&image.clip){
          const ext=/\.(mp4|mov|m4v)$/i.exec(image.url||image.name);
          el(box,'strong','▶  '+(ext?ext[1].toUpperCase():'Видео'));
        }else if(image){box.photo=image;lazy.observe(box)}
        else el(box,'strong','Альбом');
        if(dir)el(box,'b',item.missing?'Обновить':(item.count-item.videos)+' фото · '+item.videos+' видео');
        el(b,'label',item.name);
      });
    }
  };
  grid();
}
