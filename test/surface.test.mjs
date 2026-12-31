import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surfaceTrack} from '../src/bloodshot/surface.mjs';
import {printColor} from '../src/bloodshot/direct.mjs';
import {surfaceBox,trackingWindow} from '../src/bloodshot/follow-window.mjs';
import {validForeground,foregroundAt} from '../src/bloodshot/foreground.mjs';
import {cutFile} from '../src/bloodshot/surface-package.mjs';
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

test('an animated foreground blocks the film and the same action pixels, only inside the chosen frames',()=>{
  const rect=x=>[[x,30],[x+32,30],[x+32,112],[x,112]];
  const keys=[{at:2,points:rect(57)},{at:6,points:rect(73)}];
  const size={width:240,height:168,frames:8};
  assert.ok(validForeground(keys,size));
  assert.deepEqual(foregroundAt(keys,4),rect(65));
  assert.equal(foregroundAt(keys,1),null);
  assert.equal(foregroundAt(keys,7),null);
  assert.deepEqual(foregroundAt(keys,7,true),rect(73));
  const vertices=example().grid.reference;
  const patch=surfaceBounds(vertices,240,168);
  const {x,y,w,h}=patch;
  const mask=new Uint8Array(Math.ceil(w*h/8)),frame=new Uint8ClampedArray(w*h*4);
  const art={width:1,height:1,data:new Uint8Array([255,100,30,255])};
  const options={across:50,down:50,scale:100,opacity:100,shade:0};
  const pixel=(a,b)=>{
    const i=(b-y)*w+a-x;
    return [frame[i*4],(mask[i>>3]>>(i&7))&1];
  };
  for(let i=1;i<=7;i++){
    frame.fill(0);mask.fill(0);
    assert.ok(printInk(frame,patch,vertices,art,options,mask,foregroundAt(keys,i)));
    for(let a=49;a<192;a++){
      const hide=i>=2&&i<=6&&a>=57+(i-2)*4&&a<89+(i-2)*4;
      assert.deepEqual(pixel(a,77),hide?[0,0]:[255,1]);
    }
    assert.deepEqual(pixel(82,112),[255,1]);
  }
  frame.fill(0);mask.fill(0);
  assert.equal(printInk(frame,patch,vertices,art,options,mask,[[0,0],[240,0],[240,168],[0,168]]),false);
  assert.ok(!mask.some(Boolean)&&!frame.some(Boolean));
  const state={...size,foreground:keys,first:140,mark:143,fps:24,settings:options};
  const layers=cutFile(state,true);
  assert.deepEqual(layers.clips.at(-1),{id:'cover',src:'foreground',track:2,at:2,in:0,duration:5,fit:'stretch',audio:false});
  assert.deepEqual(layers.clips[1].matte,{clip:'cover',mode:'alpha',invert:true});
  assert.deepEqual(layers.media.foreground.commands.map(c=>c.at),[0,4]);
  assert.deepEqual(layers.media.foreground.commands[1].value[0],['M',73,30]);
  state.foreground=keys.slice(0,1);
  assert.equal(cutFile(state,true).clips.at(-1).duration,1);
  assert.equal(cutFile(state,true).media.foreground.commands[0][0],'M');
  assert.equal(cutFile(state,false).media.foreground,undefined);
});

test('only bounded, ordered foreground outlines that stay simple can be restored',()=>{
  const size={width:240,height:168,frames:24};
  const a={at:0,points:[[7,8],[130,8],[130,40],[7,40]]};
  const b={...a,at:6};
  for(const v of [null,[],[null],[{}],[a,b,a],[a,{...b,at:24}],[b,a],[a,a],
      [{...a,extra:1}],[{...a,at:0.5}],Array.from({length:17},(_,at)=>({...a,at})),
      [a,{...b,points:b.points.slice(0,3)}],
      ...[[[1,1],[2,2]],[[0,0],[1,-1],[3,10]],[[0,0],[1,1],[3,241]],[[0,0],[1,1],[1,1]],
        [[0,0],[1,1],[2,2]],[[1,1],[150,160],[1,150],[150,1]]].map(points=>[{at:0,points}]),
      // Same rectangle and winding, but the interpolated shape collapses at f3.
      [a,{...b,points:[...b.points.slice(2),...b.points.slice(0,2)]}]
    ])assert.equal(validForeground(v,size),false);
  assert.equal(validForeground([a,b],size),true);
});
