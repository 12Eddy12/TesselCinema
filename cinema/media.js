'use strict';
// Byte offsets within an ISO BMFF box; skip mdat by its declared size.
function boxAt(view,p){
  let size=view.getUint32(p),header=8;
  const type=String.fromCharCode(...new Uint8Array(view.buffer,view.byteOffset+p+4,4));
  if(size===1){
    size=view.getUint32(p+8)*4294967296+view.getUint32(p+12);
    header=16;
  }
  if(size<header||!Number.isSafeInteger(size))throw Error('Invalid box length');
  return {type,size,header};
}
async function inspectMovie(read){
  let requests=0;
  async function search(start,end,level){
    for(let p=start;p+8<=end&&requests++<128;){
      const b=boxAt(await read(p,Math.min(end-p,16)),0);
      if(p+b.size>end)return null;
      const body=p+b.header;
      if(b.type===['moov','trak'][level]){
        const found=await search(body,p+b.size,level+1);
        if(found)return found;
      }else if(level===2&&b.type==='tkhd'){
        const v=await read(body,Math.min(96,b.size-b.header));
        const m=v.getUint8(0)===1?52:40;
        if(v.byteLength<m+44)return null;
        const width=v.getUint32(m+36)/65536,height=v.getUint32(m+40)/65536;
        if(!width||!height)return null;
        const rotation=Math.round(Math.atan2(v.getInt32(m+4),v.getInt32(m))*2/Math.PI)*90;
        return {width,height,rotation};
      }
      p+=b.size;
    }
    return null;
  }
  return search(0,Number.MAX_SAFE_INTEGER,0);
}
function videoFrame(meta,w,h,sw=1920,sh=1080){
  // The track defines the display ratio. Decoder dimensions only tell us
  // whether the hardware already applied the quarter turn.
  const track=meta&&meta.width&&meta.height;
  const swap=track&&Math.abs(meta.rotation)===90;
  const rotate=swap&&((w>h)===(meta.width>meta.height))?meta.rotation:0;
  const dw=track?(swap?meta.height:meta.width):w;
  const dh=track?(swap?meta.width:meta.height):h;
  const scale=Math.min(sw/dw,sh/dh);
  const fw=Math.round(dw*scale),fh=Math.round(dh*scale);
  return {fw,fh,width:rotate?fh:fw,height:rotate?fw:fh,rotate};
}
function sequence(n,start,mixed){
  const indices=Array.from({length:n},(_,i)=>i);
  if(!mixed)return indices;
  for(let i=n-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [indices[i],indices[j]]=[indices[j],indices[i]];
  }
  if(start!=null){
    const i=indices.indexOf(start);
    [indices[i],indices[0]]=[indices[0],indices[i]];
  }
  return indices;
}
if(typeof module!=='undefined')module.exports={inspectMovie,videoFrame,sequence};
