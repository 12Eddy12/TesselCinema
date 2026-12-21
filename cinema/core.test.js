const test=require('node:test'), assert=require('node:assert/strict');
const {playlist,move,scan,photoFile,orientation}=require('./core');
test('M3U: groups, quoted commas, relative URLs, music first',()=>{
  const rows=playlist('\ufeff#EXTM3U\r\n#EXTINF:-1 group-title="TV, HD",News\r\nnews.m3u8\n#EXTINF:-1,Live\n#EXTGRP:Музыка\nhttps://example.org/live\nfile:///bad','https://example.org/a/list');
  assert.deepEqual(rows.map(r=>r.name),['Live','News']);
  assert.equal(rows[1].url,'https://example.org/a/news.m3u8');
  assert.equal(rows[1].group,'TV, HD');
  assert.deepEqual(playlist('#EXTM3U\n'),[]);
});
test('remote: ragged rows, menu, boundaries',()=>{
  const rows=[[1,2,3],[1]];
  assert.deepEqual(move(rows,0,2,'ArrowDown'),[1,0]);
  assert.deepEqual(move(rows,1,0,'ArrowLeft'),[1,-1]);
  assert.deepEqual(move(rows,0,2,'ArrowRight'),[0,2]);
});
test('recursive albums: natural order and unreachable subfolder',async()=>{
  const tree={'':['10','2','bad'].map(name=>({name,isDir:true})),
    '/2':[{name:'10.JPG'},{name:'1.png'},{name:'skip.txt'}],
    '/10':[{name:'nested',isDir:true}],'/10/nested':[{name:'2.jpg'}]};
  const data=await scan(async path=>{if(!tree[path])throw Error();return tree[path]},'',photoFile);
  assert.deepEqual(data.files.map(f=>f.path),['/2/1.png','/2/10.JPG','/10/nested/2.jpg']);
  assert.deepEqual(data.failed,['/bad']);
});
test('EXIF rotation and truncated JPEG',()=>{
  const bytes=Buffer.from('ffd8ffe1002245786966000049492a0008000000010012010300010000000600000000000000','hex');
  assert.equal(orientation(Uint8Array.from(bytes).buffer),6);
  assert.equal(orientation(new ArrayBuffer(3)),1);
});

const {inspectMovie,videoFrame,sequence}=require('./media');
test('Pixel: 64-bit mdat, two empty tracks before video, no duplicate turn',async()=>{
  function box(type,...parts){
    const b=Buffer.concat([Buffer.alloc(8),...parts]);
    b.writeUInt32BE(b.length);b.write(type,4);
    return b;
  }
  const header=Buffer.alloc(16);
  header.writeUInt32BE(1);header.write('mdat',4);
  const end=2**32+4096;
  header.writeBigUInt64BE(BigInt(end),8);
  const empty=box('trak',box('tkhd',Buffer.alloc(84)));
  const h=Buffer.alloc(96);
  h[0]=1;h.writeInt32BE(65536,56);h.writeInt32BE(-65536,64);
  h.writeUInt32BE(1920*65536,88);h.writeUInt32BE(1080*65536,92);
  const tail=box('moov',empty,empty,box('trak',box('tkhd',h)));
  const info=await inspectMovie((p,n)=>{
    assert(p===0||p>=end);
    const b=p===0?header:tail.subarray(p-end);
    return new DataView(b.buffer,b.byteOffset,n);
  });
  assert.deepEqual(info,{width:1920,height:1080,rotation:90});
  assert.deepEqual(videoFrame(info,960,1080),{fw:608,fh:1080,width:608,height:1080,rotate:0});
  assert.deepEqual(videoFrame(info,1920,1080),{fw:608,fh:1080,width:1080,height:608,rotate:90});
  assert.deepEqual(videoFrame(info,1080,1920),{fw:608,fh:1080,width:608,height:1080,rotate:0});
  assert.deepEqual(videoFrame({width:1080,height:1920,rotation:0},1080,1920),{fw:608,fh:1080,width:608,height:1080,rotate:0});
});
test('shuffle visits every item once and preserves the selected first slide',()=>{
  const mixed=sequence(596,88,true);
  assert.equal(mixed[0],88);
  assert.equal(new Set(mixed).size,596);
  assert.deepEqual(sequence(3,null,false),[0,1,2]);
});
const {correction,photoSize}=require('./core');
test('EXIF correction prioritizes actual axes over native probe; fit after rotation',()=>{
  const header={width:4032,height:3024,exif:6};
  assert.equal(correction(header,4032,3024,true),6);
  assert.equal(correction(header,3024,4032,false),1);
  assert.deepEqual(photoSize(4032,3024,true,1920,1080),[810,1080]);
  assert.deepEqual(photoSize(3840,2160,true,1920,1080),[608,1080]);
  assert.deepEqual(photoSize(4032,3024,false,1920,1080),[1440,1080]);
  assert.deepEqual(photoSize(4032,3024,false,1280,720),[960,720]);
});
