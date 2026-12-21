'use strict';
// A synthetic 2×1 JPEG with EXIF 6 is reported as 1×2 by auto-rotating decoders.
const nativeExif=new Promise(resolve=>{
  const probe=new Image();
  probe.onload=()=>resolve(probe.naturalWidth===1&&probe.naturalHeight===2);
  probe.onerror=()=>resolve(false);
  probe.src='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/4QAiRXhpZgAATU0AKgAAAAgAAQESAAMAAAABAAYAAAAAAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACP/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AP7//2Q==';
});
// Decode a single full-size thumbnail source at a time. Keep only a reduced
// canvas on the page, and release it when it leaves the visible rows.
let queue=Promise.resolve();
function thumbnail(box,file){
  const ticket=box.ticket={};
  const valid=()=>box.isConnected&&box.ticket===ticket;
  queue=queue.then(async()=>{
    if(!valid())return;
    try{
      const canvas=await picture(file,true);
      if(valid())box.appendChild(canvas);
    }catch(e){}
  });
}
async function picture(file,thumb=false){
  const mode=thumb?'thumb':cfg.hd?1080:0;
  if(file.url&&mode){
    try{
      const image=await decodePicture(file,thumb,mode);
      if(mode===1080&&image.decodedWidth===809&&image.decodedHeight===1080)return await decodePicture(file,thumb,1008);
      return image;
    }catch(e){}
  }
  return decodePicture(file,thumb,0);
}
async function decodePicture(file,thumb,mode){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),16000);
  let url;
  try{
    const res=await fetch(mediaAddress(file,mode),{signal:controller.signal});
    if(!res.ok)throw Error();
    const blob=await res.blob();
    const img=new Image();
    url=URL.createObjectURL(blob);
    await new Promise((ok,fail)=>{img.onload=ok;img.onerror=fail;img.src=url});
    const iw=img.naturalWidth,ih=img.naturalHeight;
    let o=1;
    if(blob.type==='image/jpeg'||/\.jpe?g$/i.test(file.url||file.name)){
      const info=jpegInfo(await new Response(blob.slice(0,262144)).arrayBuffer());
      o=correction(info,iw,ih,await nativeExif);
    }
    const swap=o>=5,canvas=document.createElement('canvas');
    const sw=thumb?420:overlay.clientWidth||shell.clientWidth;
    const sh=thumb?420:overlay.clientHeight||shell.clientHeight;
    const [dw,dh]=photoSize(iw,ih,swap,sw,sh);
    canvas.width=dw;canvas.height=dh;
    canvas.decodedWidth=iw;canvas.decodedHeight=ih;
    const w=swap?dh:dw,h=swap?dw:dh;
    const matrix=[[1,0,0,1],[-1,0,0,1],[-1,0,0,-1],[1,0,0,-1],
      [0,1,1,0],[0,1,-1,0],[0,-1,-1,0],[0,-1,1,0]][o-1];
    const ctx=canvas.getContext('2d');
    ctx.translate(canvas.width/2,canvas.height/2);
    ctx.transform(...matrix,0,0);
    ctx.drawImage(img,-w/2,-h/2,w,h);
    return canvas;
  }finally{
    clearTimeout(timer);
    if(url)URL.revokeObjectURL(url);
  }
}
