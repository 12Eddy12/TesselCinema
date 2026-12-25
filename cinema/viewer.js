'use strict';
function slides(files,start,auto,frame=false){
  if(!files.length)return;
  show={files,auto,frame,order:sequence(files.length,start,cfg.mix),i:cfg.mix?0:start||0,bad:0,panel:false,button:1};
  toast('');shell.hidden=true;overlay.hidden=false;
  step(0);
}
function releaseSlide(s){
  clearTimeout(s.timer);clearTimeout(s.watch);
  s.token=null;
  if(s.ctl){s.ctl.abort();s.ctl=null}
  if(s.video){
    const v=s.video;
    v.onerror=v.onended=v.onplaying=v.onwaiting=v.onpause=null;
    window.removeEventListener('resize',s.fit);
    v.onresize=v.onloadedmetadata=null;
    v.pause();v.removeAttribute('src');v.load();v.parentNode.remove();s.video=null;
  }
}
function schedule(s){
  clearTimeout(s.timer);
  if(s.auto&&s.ready&&!s.video)s.timer=setTimeout(()=>step(1),interval()*1000);
}
function panelUpdate(s){
  const old=$('#transport');
  if(old)old.remove();
  if(!s.panel)return;
  const bar=el(overlay,'div',null,'transport');bar.id='transport';
  const f=s.files[s.order[s.i]];
  el(bar,'div',f.album+'   /   '+f.name+'　　　 '+(s.i+1)+' из '+s.files.length);
  const playing=s.video?!s.video.paused:s.auto;
  const labels=['◀  Назад',playing?'Ⅱ  Пауза':'▶  Пуск','Вперёд  ▶',interval()+' с','Скрыть'];
  if(!f.clip)labels.push(photoStars[fileKey(f)]?'★ Убрать':'☆ Добавить');
  if(s.button>=labels.length)s.button=1;
  labels.forEach((label,i)=>{
    const b=el(bar,'button',label,i===s.button?'focus':'');
    b.onclick=()=>{s.button=i;viewerKey('Enter')};
  });
}
function viewerKey(key){
  const s=show;
  if(key==='Enter'&&!s.panel){s.panel=true;return panelUpdate(s)}
  if(s.panel&&['ArrowLeft','ArrowRight'].includes(key)){
    const count=s.files[s.order[s.i]].clip?5:6;
    s.button=(s.button+(key==='ArrowLeft'?count-1:1))%count;
    return panelUpdate(s);
  }
  if(key==='Enter'){
    if(s.button===0||s.button===2)return step(s.button-1);
    if(s.button===3){changeInterval();schedule(s);return panelUpdate(s)}
    if(s.button===5){
      const id=fileKey(s.files[s.order[s.i]]);
      if(photoStars[id])delete photoStars[id];else photoStars[id]=true;
      save('favoritePhotos',photoStars);return panelUpdate(s);
    }
    if(s.button===4){s.panel=false;return panelUpdate(s)}
  }
  if(['ArrowLeft','ArrowUp','Prev'].includes(key))return step(-1);
  if(['ArrowRight','ArrowDown','Next'].includes(key))return step(1);
  const playing=s.video?(s.ready?!s.video.paused:!s.paused):s.auto;
  s.auto=key==='Play'||(key!=='Pause'&&!playing);
  if(s.video){
    s.paused=!s.auto;
    if(s.auto&&s.video.readyState)s.video.play().catch(()=>{});
    else if(!s.auto)s.video.pause();
  }else{musicState(s,s.auto);schedule(s)}
  panelUpdate(s);
}
async function movieInfo(file,signal){
  let total=Number.MAX_SAFE_INTEGER,offset=0,buf=new ArrayBuffer(0);
  return inspectMovie(async(pos,n)=>{
    if(pos+n>total)throw Error('End of file');
    if(pos<offset||pos+n>offset+buf.byteLength){
      const end=Math.min(total-1,pos+(offset===0&&!buf.byteLength?15:32767));
      const res=await fetch(mediaAddress(file),{headers:{Range:'bytes='+pos+'-'+end},signal});
      const range=/^bytes (\d+)-(\d+)\/(\d+)$/i.exec(res.headers.get('Content-Range')||'');
      if(res.status!==206||!range||+range[1]!==pos||+range[2]>end){
        if(res.body)res.body.cancel();
        throw Error('Range unavailable');
      }
      total=+range[3];offset=pos;
      buf=await res.arrayBuffer();
    }
    return new DataView(buf,pos-offset,n);
  });
}
function startClip(s,f,valid,fail,ready){
  overlay.querySelectorAll('canvas').forEach(n=>n.remove());
  const frame=el(overlay,'div',null,'clip-frame');
  const v=s.video=el(frame,'video');
  panelUpdate(s);
  v.setAttribute('playsinline','');
  v.style.visibility='hidden';
  const ctl=s.ctl=new AbortController();
  const timeout=setTimeout(()=>ctl.abort(),6000);
  const metadata=movieInfo(f,ctl.signal).catch(()=>null).finally(()=>clearTimeout(timeout));
  const arm=()=>{clearTimeout(s.watch);s.watch=setTimeout(fail,23000)};
  v.onloadedmetadata=async()=>{
    const info=await metadata;
    if(!valid())return;
    const fit=()=>{
      if(!valid()||!v.videoWidth||!v.videoHeight)return;
      const sw=overlay.clientWidth,sh=overlay.clientHeight;
      const {fw,fh,width,height,rotate}=videoFrame(info,v.videoWidth,v.videoHeight,sw,sh);
      Object.assign(frame.style,{width:fw+'px',height:fh+'px',
        left:Math.round((sw-fw)/2)+'px',top:Math.round((sh-fh)/2)+'px'});
      v.width=width;v.height=height;
      v.style.setProperty('width',width+'px','important');
      v.style.setProperty('height',height+'px','important');
      Object.assign(v.style,{left:Math.round((fw-width)/2)+'px',top:Math.round((fh-height)/2)+'px',
        transform:rotate?'rotate('+rotate+'deg)':'none',visibility:'visible'});
    };
    s.fit=v.onresize=fit;window.addEventListener('resize',fit);fit();
    if(!s.paused)v.play().catch(fail);
  };
  v.onwaiting=()=>{if(valid()&&!s.paused)arm()};v.onpause=()=>{if(valid()){clearTimeout(s.watch);panelUpdate(s)}};
  v.onplaying=()=>{if(valid()){clearTimeout(s.watch);ready();panelUpdate(s)}};
  v.onended=()=>{if(valid()&&s.auto)step(1);else if(valid())panelUpdate(s)};
  v.onerror=fail;arm();v.src=mediaAddress(f,'video');
}
function step(delta){
  const s=show;
  releaseSlide(s);
  const token=s.token={};
  s.ready=false;s.paused=false;
  const n=s.files.length;
  s.i=(s.i+delta+n)%n;
  const file=s.files[s.order[s.i]];
  const valid=()=>show===s&&s.token===token;
  function failed(){
    if(!valid())return;
    releaseSlide(s);
    if(++s.bad>=n){stop();toast('Не удалось открыть фотографии или видео');return}
    s.timer=setTimeout(()=>{if(show===s)step(delta<0?-1:1)},100);
  }
  function ready(){
    if(!valid()||s.ready)return;
    s.bad=0;s.ready=true;
    schedule(s);panelUpdate(s);
    const next=s.files[s.order[(s.i+1)%n]];
    if(n>1&&!next.clip)s.next={file:next,data:picture(next).catch(()=>null)};
  }
  panelUpdate(s);
  const preload=s.next;s.next=null;
  musicState(s,s.auto&&!file.clip);
  if(file.clip)return startClip(s,file,valid,failed,ready);
  const image=preload&&preload.file===file?preload.data:picture(file);
  image.then(canvas=>{
    if(!valid())return;
    if(!canvas)return failed();
    displayPhoto(canvas);
    ready();
  }).catch(failed);
}
