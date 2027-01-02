import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {inflateSync} from 'node:zlib';
import {snowAt,openingClock,landKind,landSettings,readLand,originalLand,landFields} from '../src/landscape/plan.mjs';
import {createGrid,landscapePlants} from '../src/landscape/grid.mjs';
import {heightmap} from '../src/landscape/heightmap.mjs';
import {parseEnvironment,sampleEnvironment} from '../src/environment-sampler.mjs';
import {buildFoliage} from '../src/environment-foliage.mjs';

// terrain-raster.py generate_elevation → np.rint, north row first, network byte order.
const rasters=[
  ['coast',318,'9b65784fdd31dc21657c2ea03c7f63fc23561395df1423fc8caffbda3d75a64e'],
  ['hills',0,'08621d15d7d612f4c9fefe32b0fb8fc70ce1771b7a443c643403e64b9de05399'],
  ['mountains',2147483647,'a6fab18cdf37d5b57254d4c264bc6166eb7f8e614349a97e11b2662c8b7ec441']
];
test('the landscape preview and its PNG preserve every terrain sample in the native recipe',async()=>{
  for(const [landform,seed,digest] of rasters){
    const grid=createGrid(landSettings({...originalLand,landform,seed}));
    const png=Buffer.from(await (await heightmap(grid)).arrayBuffer());
    assert.equal(png.readUInt32BE(16),257);
    assert.equal(png.readUInt32BE(20),257);
    assert.equal(png[24],16);
    assert.equal(png[25],0);
    const rows=inflateSync(png.subarray(41,41+png.readUInt32BE(33)));
    const hash=createHash('sha256');
    for(let y=0;y<257;y++){
      assert.equal(rows[y*515],0);
      hash.update(rows.subarray(y*515+1,(y+1)*515));
    }
    assert.equal(hash.digest('hex'),digest);
    assert.equal(grid.height(-256,256),grid.heights[0]);
    assert.equal(grid.height(256,-256),grid.heights.at(-1));
  }
});
test('plant roots in the preview match the forest sent to a game and clear the waterline',()=>{
  const plan=landSettings(originalLand),grid=createGrid(plan),plants=landscapePlants(grid,plan);
  assert.ok(plants.length>50);
  const tile={receipt:{grid:grid.grid},samples:grid};
  const game=buildFoliage([{tile,model:'terrain.glb'}],plan.water,plan.profile.seed,[]);
  assert.deepEqual(JSON.parse(game.bytes).groups[0].plants,plants);
  assert.deepEqual(landscapePlants(grid,{...plan,woodland:false}),[]);
  for(const [,,,height] of plants)assert.ok(height>plan.water);
});
test('snow varies with the shared clock without turning into rain in the water timeline',()=>{
  const snow=weather=>landSettings({...originalLand,weather,bearing:'north',wind:'fresh'});
  const flurry=snow('flurry'),blizzard=snow('blizzard');
  assert.equal(snowAt(snow('fair'),5),0);
  assert.equal(openingClock({weather:'flurry'}),4);
  for(const plan of [flurry,blizzard]){
    assert.ok(plan.profile.keyframes.every(frame=>frame.rain===0));
    const state=sampleEnvironment(plan.profile,8);
    assert.ok(state.windDriftNorth>80&&state.windDriftEast===0);
    assert.equal(snowAt(plan,8),plan.snow[1]);
    assert.equal(snowAt(plan,80),plan.snow[2]);
  }
  assert.ok(Math.abs(snowAt(flurry,4)-.32)<1e-9);
  assert.ok(snowAt(flurry,16)<snowAt(flurry,8));
  assert.equal(snowAt(blizzard,16),1);
  assert.ok(sampleEnvironment(blizzard.profile,16).visibility<60);
});

test('only known recipe controls load and every menu choice makes an editable weather take',()=>{
  for(const [key,[,menu]] of Object.entries(landFields)){
    for(const value of menu?Object.keys(menu):[0,2147483647]){
      const file={kind:landKind,land:{...originalLand,[key]:value}};
      const {profile}=landSettings(readLand(file));
      const parsed=parseEnvironment(JSON.stringify(profile));
      assert.deepEqual(parsed,JSON.parse(JSON.stringify(profile)));
      if(value==='storm')assert.ok(sampleEnvironment(parsed,16).rain>sampleEnvironment(parsed,0).rain);
    }
    for(const value of ['__proto__',{},null,-1,2147483648]){
      assert.throws(()=>readLand({kind:landKind,land:{...originalLand,[key]:value}}));
    }
  }
  assert.throws(()=>readLand({kind:landKind,land:{...originalLand,ignored:'ignored'}}));
});
