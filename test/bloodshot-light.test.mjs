import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchLight,paintTrial,readTrial,shotLook} from '../src/bloodshot/shot-color.mjs';
import {reelRange} from '../src/bloodshot/reel.mjs';
import {previewFrames} from '../src/bloodshot/preview.mjs';
import {colorCube,gradePixels} from '../src/look/grade.mjs';
import {frameColors} from '../src/look/frame-colors.mjs';
import {stillDirection} from '../src/look/still-direction.mjs';

test('a fresh look samples the adjusted palette and exactly reproduces one light pass on the untouched B',()=>{
  const source=new Uint8ClampedArray([20,15,10,255,200,190,33,255,124,52,91,255,30,70,90,255,33,168,21,255]);
  const trial={light:-11,warmth:7,number:2};
  const look=stillDirection(source,trial);
  assert.equal(look.name,'Shot 2 · Light study');
  assert.equal(look.primary,'custom');
  assert.equal(look.grade.tint,0);
  assert.equal(look.direction,'');
  const expected=new Uint8ClampedArray(source.length);
  paintTrial(source,expected,shotLook(-11,7));
  assert.deepEqual(look.palette,frameColors({data:expected}).scene);
  assert.deepEqual(gradePixels(source,5,1,look),expected);
  assert.equal(colorCube(look),colorCube(shotLook(-11,7)));
  const original=stillDirection(source,{light:0,warmth:0,number:2});
  assert.equal(original.name,'Shot 2 · Palette study');
  assert.deepEqual(gradePixels(source,5,1,original),source);
  for(const patch of [{number:0},{number:1.5},{light:27},{warmth:-21},{light:0,warmth:null}]){
    assert.throws(()=>stillDirection(source,{...trial,...patch}));
  }
});

test('a motion comparison shares one bounded adjusted budget across manual, color and full treatments',async()=>{
  const {fits,identity,movieFile}=await import('../src/bloodshot/reel-choices.mjs');
  const size=1024*1024;
  const version={id:'V',version:4};
  const color={version,number:2},treatment={...color,full:true};
  const record=(scene,mb)=>[identity(scene),{scene,bytes:mb*size}];
  const movies=new Map([['base',{bytes:96*size}],record({},60),record(color,20),record(treatment,15)]);
  assert.equal(movies.size,4);
  assert.equal(fits(movies,size),true);
  assert.equal(fits(movies,size+1),false);
  assert.equal(movieFile(treatment,{first:3,until:8}),'shot-2_f3-f7_full-look-v4.mp4');
  movies.set('other',{scene:{},bytes:1});
  assert.equal(fits(movies,1),false);
});

test('an in-motion review shows both sides when possible and caps long shots at thirty seconds',()=>{
  const around=(frame,choice)=>reelRange({fps:24,total:1400,at:15,length:900,frame},choice);
  assert.deepEqual(around(15,'6'),{first:0,until:144,start:15,end:144});
  assert.deepEqual(around(914,'shot'),{first:195,until:915,start:195,end:915});
  assert.deepEqual(around(898,'12'),{first:754,until:1042,start:754,end:915});
  assert.deepEqual(reelRange({fps:30,total:7,at:6,length:1,frame:6},'shot'),{first:6,until:7,start:6,end:7});
});

test('the correction window follows a placement, clips to both ends and excludes other preview modes',()=>{
  const project={rate:'24',clips:[
    {track:0,src:'a',at:0,duration:48},{track:0,src:'b',at:48,duration:72},
    {track:0,src:'a',at:120,duration:36},{track:1,src:'voice',at:0,duration:156}]};
  const trial=(values={})=>previewFrames(project,{first:'40',until:'133',gradeFrame:'120',light:'4',warmth:'-9',...values});
  assert.deepEqual(trial().correction,{look:shotLook(4,-9),start:80,end:93});
  assert.equal(trial({gradeFrame:'119'}).correction.end,80);
  assert.equal(trial({gradeFrame:'40'}).correction.start,0);
  assert.equal(trial({gradeFrame:'47'}).correction.end,8);
  assert.equal(trial({first:'120',until:'121'}).correction.end,1);
  for(const invalid of [{first:undefined},{gradeFrame:'39'},{gradeFrame:'133'},{gradeFrame:'01'},
    {warmth:'9.1'},{light:'-0'},{light:'4e1'},{warmth:'-21'},{light:'26'},{light:'4;echo'},
    {warmth:'0',light:'0'},{gradeFrame:undefined},{warmth:undefined},{light:undefined},{light:4},
    {frameA:'13'},{frameB:'25'},{captions:'include'},{keep:'try'},{follow:'path'},{mark:'120'}])
    assert.throws(()=>trial(invalid),{status:400});
});

test('a brightness suggestion uses middle tones and stops at a half step',()=>{
  assert.deepEqual(matchLight({a:100,b:100}),{light:0,limited:false});
  assert.deepEqual(matchLight({a:125,b:100}),{light:16,limited:false});
  assert.deepEqual(matchLight({a:125,b:40}),{light:25,limited:true});
  assert.deepEqual(matchLight({a:55,b:180}),{light:-25,limited:true});
  for(const n of [11,241,0,255,NaN,'20',undefined]){
    assert.equal(matchLight({a:n,b:60}),null);
    assert.equal(matchLight({a:60,b:n}),null);
  }
  for(const [l,w] of [[26,0],[-25.1,0],[0,-21],['0',0],[NaN,0],[0,false],[0,Infinity],[0,.5]])
    assert.throws(()=>shotLook(l,w),RangeError);
});

test('the trial grades the original, counts newly clipped pixels once and exports the same curve',()=>{
  const pixels=[0,0,1,255,250,253,250,255,80,80,80,255,128,128,128,255];
  const input=new Uint8ClampedArray(pixels),out=new Uint8ClampedArray(pixels.length);
  assert.equal(paintTrial(input,out,shotLook(0,0)),0);
  assert.deepEqual([...out],pixels);
  assert.equal(paintTrial(input,out,shotLook(25,0)),.25);
  assert.equal(out[8],113);
  assert.equal(paintTrial(input,out,shotLook(0,10)),.5);
  assert.equal(paintTrial(new Uint8ClampedArray([0,0,0,255]),new Uint8ClampedArray(4),shotLook(0,10)),0);
  assert.deepEqual([...out.slice(8,12)],[87,81,73,255]);
  assert.deepEqual([...input],pixels);
  const reading=readTrial(out.slice(8,12));
  assert.deepEqual(reading.colorB,[87,81,73]);
  assert.equal(Math.round(reading.b),82);
  const rows=colorCube(shotLook(0,10),3).trim().split('\n');
  assert.equal(rows.length,32);
  const middle=rows[5+13].split(' ').map(x=>Number(x)*255);
  for(let c=0;c<3;c++)assert.ok(Math.abs(middle[c]-out[12+c])<1);
});
