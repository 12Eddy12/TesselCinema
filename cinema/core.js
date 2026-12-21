'use strict';
const order = new Intl.Collator('ru',{numeric:true,sensitivity:'base'});
const music = /музык|муз тв|music|mtv|хит|клип/i;
function playlist(raw,base){
  const items=[];
  let name='', group='',tvg='',alias='';
  for(let line of raw.split(/\r?\n/)){
    line=line.trim();
    if(!line) continue;
    if(/^#EXTINF:/i.test(line)){
      const m=line.match(/group-title\s*=\s*"([^"]*)"/i);
      group=m?m[1]:'';
      tvg=(line.match(/tvg-id\s*=\s*"([^"]*)"/i)||[])[1]||'';
      alias=(line.match(/tvg-name\s*=\s*"([^"]*)"/i)||[])[1]||'';
      name=line.replace(/^(?:"[^"]*"|[^",])*,/,'').trim();
    }else if(/^#EXTGRP:/i.test(line)) group=line.slice(8).trim();
    else if(!line.startsWith('#')){
      try{
        const url=new URL(line,base);
        if(/^(https?|rtsp):$/.test(url.protocol))
          items.push({tvg,alias,name:name||'Канал '+(items.length+1),group:group||'Другие',url:url.href});
      }catch(e){}
      name=group=tvg=alias='';
    }
  }
  const rank=c=>Number(music.test(c.group+' '+c.name));
  return items.sort((a,b)=>rank(b)-rank(a));
}

const photoFile=/\.(jpe?g|png|webp|bmp)$/i;
const videoFile=/\.(mp4|mkv|mov|avi|ts|m2ts|webm|m4v|mpg|mpeg|wmv)$/i;
async function scan(list,root,pattern,active=()=>true){
  const files=[], failed=[], pending=[root];
  while(pending.length && active()){
    const dir=pending.pop();
    let entries;
    try{entries=await list(dir)}
    catch(e){failed.push(dir);continue}
    for(const item of entries){
      if(!item.name || /^[.]|[\\/]/.test(item.name)) continue;
      const path=dir+'/'+item.name;
      if(item.isDir) pending.push(path);
      else if(pattern.test(item.name)) files.push({...item,path,dir});
    }
  }
  files.sort((a,b)=>order.compare(a.path,b.path));
  return {files,failed};
}

function move(rows,y,x,key){
  if(key==='ArrowLeft') x--;
  if(key==='ArrowRight') x++;
  if(key==='ArrowUp') y--;
  if(key==='ArrowDown') y++;
  y=Math.max(0,Math.min(rows.length-1,y));
  return [y,Math.max(-1,Math.min(rows[y].length-1,x))];
}
if(typeof module!=='undefined') module.exports={playlist,scan,photoFile,move};

// Read TIFF orientation and the encoded dimensions from the same JPEG blob.
function jpegInfo(buffer){
  const d=new DataView(buffer);
  const info={width:0,height:0,exif:1};
  if(d.byteLength<4||d.getUint16(0)!==0xffd8)return info;
  for(let p=2;p+4<=d.byteLength&&d.getUint8(p)===255;){
    const tag=d.getUint8(p+1);
    if(tag===255){p++;continue}
    const len=d.getUint16(p+2),end=p+2+len;
    if(len<2||end>d.byteLength||tag===218||tag===217)break;
    if(tag>=192&&tag<=195&&len>=7){
      info.height=d.getUint16(p+5);info.width=d.getUint16(p+7);
    }
    if(tag===225&&len>=16&&d.getUint32(p+4)===0x45786966&&d.getUint16(p+8)===0){
      const t=p+10,le=d.getUint16(t)===0x4949;
      const dir=t+d.getUint32(t+4,le);
      if((le||d.getUint16(t)===0x4d4d)&&d.getUint16(t+2,le)===42&&dir>=t+8&&dir+2<=end){
        const count=d.getUint16(dir,le);
        for(let i=0;i<count;i++){
          const e=dir+2+12*i;
          if(e+12>end)break;
          if(d.getUint16(e,le)!==274||d.getUint16(e+2,le)!==3||d.getUint32(e+4,le)!==1)continue;
          const value=d.getUint16(e+8,le);
          if(value>=1&&value<=8)info.exif=value;
          break;
        }
      }
    }
    p=end;
  }
  return info;
}
function orientation(buffer){return jpegInfo(buffer).exif}
function correction(info,w,h,native){
  if(info.exif>=5&&info.width&&info.height&&info.width!==info.height){
    return (w>h)===(info.width>info.height)?info.exif:1;
  }
  return native?1:info.exif;
}
function photoSize(w,h,swap,sw,sh){
  const dw=swap?h:w,dh=swap?w:h;
  const scale=Math.min(1,sw/dw,sh/dh);
  return [Math.max(1,Math.round(dw*scale)),Math.max(1,Math.round(dh*scale))];
}
if(typeof module!=='undefined')Object.assign(module.exports,{orientation,jpegInfo,correction,photoSize});
