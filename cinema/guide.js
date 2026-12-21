'use strict';
let guide=new Map(),guideTime=0;
function xmlTime(raw){
  const m=/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?\s*(?:([+-])(\d\d)(\d\d)|UTC|GMT|Z)?$/i.exec((raw||'').trim());
  if(!m)return NaN;
  const offset=m[7]?(m[7]==='-'?-1:1)*(Number(m[8])*60+Number(m[9])):0;
  return Date.UTC(+m[1],m[2]-1,+m[3],+m[4],+m[5]-offset,+(m[6]||0));
}
function xmlText(str){
  return str.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(amp|quot|apos|lt|gt|#\d+|#x[\da-f]+);/gi,(_,code)=>{
    if(code[0]==='#')return String.fromCodePoint(code[1]==='x'?parseInt(code.slice(2),16):+code.slice(1));
    return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[code];
  }).trim();
}
function attr(text,key){
  const m=new RegExp('\\b'+key+'\\s*=\\s*(["\\x27])(.*?)\\1','i').exec(text);
  return m?xmlText(m[2]):'';
}
function parseGuide(xml,channels,now){
  const norm=s=>s.toLowerCase().replace(/[\s._-]+/g,'');
  const ids=new Set(),names=new Map(),byId=new Map(),out=new Map();
  const channel=/<channel\b([^>]*)>([\s\S]*?)<\/channel>/gi;
  let m;
  while((m=channel.exec(xml))){
    const id=attr(m[1],'id');ids.add(id);
    const display=/<display-name\b[^>]*>([\s\S]*?)<\/display-name>/gi;
    let d;
    while((d=display.exec(m[2]))){
      const name=norm(xmlText(d[1]));
      names.set(name,names.has(name)&&names.get(name)!==id?null:id);
    }
  }
  for(const c of channels){
    const id=ids.has(c.tvg)?c.tvg:names.get(norm(c.alias||''))||names.get(norm(c.name))||c.tvg;
    if(!id)continue;
    if(!byId.has(id))byId.set(id,[]);
    out.set(c.url,byId.get(id));
  }
  const prog=/<programme\b([^>]*)>([\s\S]*?)<\/programme>/gi;
  while((m=prog.exec(xml))){
    const list=byId.get(attr(m[1],'channel'));
    if(!list)continue;
    const start=xmlTime(attr(m[1],'start')),stop=xmlTime(attr(m[1],'stop'));
    if(!Number.isFinite(start)||start<now-86400000||start>now+86400000||stop<=now)continue;
    const title=/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(m[2]);
    if(title)list.push({start,stop,title:xmlText(title[1])});
  }
  for(const list of byId.values()){
    list.sort((a,b)=>a.start-b.start);
    list.forEach((v,i)=>{if(!v.stop)v.stop=list[i+1]?list[i+1].start:v.start+3600000});
  }
  return out;
}
function programmes(channel,now=Date.now()){
  const items=guide.get(channel.url)||[];
  const current=items.find(i=>i.start<=now&&i.stop>now);
  const next=items.find(i=>i.start>now);
  const describe=i=>new Date(i.start).toTimeString().slice(0,5)+' '+i.title;
  return [current&&describe(current),next&&'Далее '+describe(next)].filter(Boolean).join('   ·   ');
}
async function loadGuide(list){
  if(!cfg.epg||demo||Date.now()-guideTime<1800000)return;
  const url=cfg.epg,ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),16000);
  try{
    const res=await fetch(url,{signal:ctrl.signal});
    if(!res.ok||Number(res.headers.get('content-length'))>16777216)throw Error();
    let xml='';
    if(res.body&&res.body.getReader){
      const reader=res.body.getReader(),decoder=new TextDecoder();
      let bytes=0;
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        bytes+=value.length;
        if(bytes>16777216){reader.cancel();throw Error()}
        xml+=decoder.decode(value,{stream:true});
      }
      xml+=decoder.decode();
    }else xml=await res.text();
    if(!/<tv\b/i.test(xml))throw Error();
    if(channels!==list||cfg.epg!==url)return;
    guide=parseGuide(xml,list,Date.now());guideTime=Date.now();updateGuide();
  }catch(e){if(page===3&&!player)toast('Телепрограмма недоступна. Каналы доступны.')}
  finally{clearTimeout(timer)}
}
function updateGuide(){
  if(page!==3)return;
  for(const el of panel.querySelectorAll('.epg'))el.textContent=programmes(el.channel);
}
setInterval(updateGuide,60000);
