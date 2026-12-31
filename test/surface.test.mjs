import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surfaceTrack} from '../src/bloodshot/surface.mjs';
import {printColor} from '../src/bloodshot/direct.mjs';
import {surfaceBox,trackingWindow} from '../src/bloodshot/follow-window.mjs';
import {surfaceBounds,printInk} from '../src/bloodshot/surface-ink.mjs';

function example(){
  const reference=Array.from({length:25},(_,i)=>[48+i%5*36,12+Math.floor(i/5)*36]);
  const row=(frame,status)=>({frame,status,reason:null,vertices:structuredClone(reference),
    confidence:Array(25).fill(1),matches:0,inliers:0,support:1,min_area_ratio:1});
  return {version:1,model:'surface',from:0,to:3,reference_frame:1,width:240,height:168,
    grid:{rows:5,cols:5,coordinates:'pixel_centers_0_based',order:'row_major_top_down',diagonal:'tl_br',reference},
    frames:[row(0,'tracked'),row(1,'reference'),{frame:2,status:'lost',reason:'texture',
      vertices:null,confidence:Array(25).fill(0),matches:0,inliers:0,support:0,min_area_ratio:null}]};
}

test('a surface stops at the selected placement and only uses pixel centers inside the picture',()=>{
  const project={rate:'24',size:[240,168],clips:[{at:0,duration:24,track:0},{at:24,duration:38,track:0},
    {at:29,duration:8,track:1},{at:41,duration:5,video:false,track:2}]};
  const result=trackingWindow(project,40,'1000,1000,20,surface');
  assert.deepEqual(result,{first:37,until:62,method:'surface',fps:24,mark:40,frames:25,roi:[111,39,128,128]});
  assert.deepEqual(surfaceBox(1280,720,0,0,48),[0,0,346,346]);
  assert.equal(trackingWindow(project,40,'1000,1000,20,surface,keep'),undefined);
});

test('the grid belongs to this exact reference and treats a lost surface as missing',()=>{
  const open=value=>surfaceTrack(value,{first:14,mark:15,frames:3,roi:[48,12,144,144]},[240,168]);
  assert.deepEqual(open(example()),example());
  for(const change of [v=>v.reference_frame=0,v=>v.to++,v=>v.grid.cols++,v=>v.grid.reference[0][0]++,
      v=>v.frames[1].vertices[8][1]++,v=>v.frames[0].vertices[3][1]=600,v=>v.frames[2].confidence[12]=.2,
      v=>v.frames[2].reason='unknown',v=>v.frames[0].support=NaN,v=>v.frames[0].min_area_ratio=.01]){
    const data=example();change(data);assert.throws(()=>open(data));
  }
});

test('transparent texels preserve the original and moving grid edges never receive a double coat',()=>{
  const vertices=example().grid.reference;
  const art={width:2,height:1,data:new Uint8Array([255,100,30,128,0,0,0,0])};
  const options={across:50,down:50,scale:100,opacity:100,shade:0};
  const frame=new Uint8ClampedArray(240*168*4);
  const pixel=(x,y)=>frame[(y*240+x)*4];
  printInk(frame,{x:0,y:0,w:240,h:168},vertices,art,options);
  assert.equal(pixel(48,48),128);
  assert.equal(pixel(84,84),128);
  assert.equal(pixel(100,87),128);
  assert.equal(pixel(130,87),0);
  assert.equal(pixel(60,32),0);
  assert.equal(Math.max(...new Set(frame)),128);
  assert.equal(surfaceBounds(null,240,168),undefined);
  assert.deepEqual(surfaceBounds(vertices,130,138),{x:48,y:12,w:82,h:126});
  frame.fill(0);
  vertices[12][0]+=24;
  printInk(frame,{x:0,y:0,w:240,h:168},vertices,art,options);
  assert.equal(pixel(130,87),128);
  assert.equal(pixel(151,87),0);
});

test('surface movies fill missing SD and HD color tags without overwriting the camera profile',()=>{
  const small={width:768,height:432};
  assert.deepEqual(printColor(small),['-colorspace','smpte170m','-color_trc','bt709','-color_primaries','bt709']);
  assert.equal(printColor({...small,rotation:90})[1],'bt709');
  assert.deepEqual(printColor({...small,colorTags:{matrix:'bt709',transfer:'smpte170m',primaries:'bt709'}}),[]);
  assert.deepEqual(printColor({...small,colorTags:{transfer:'smpte2084'}}),[]);
});
