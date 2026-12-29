import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceStride,followEye,strideState} from '../src/landscape/stride.mjs';
import {arrival,changeFlight,survey,floorAt,face,travel} from '../src/landscape/traversal.mjs';
import {createGrid,landscapePlants} from '../src/landscape/grid.mjs';
import {landSettings,originalLand} from '../src/landscape/plan.mjs';
import {sampleEnvironment} from '../src/environment-sampler.mjs';

test('a third person camera clears an uphill bank while a stride follows travel, not time',()=>{
  const site={start:{east:0,north:0,z:0},ground:(x,y)=>-y*.63,water:-11,clear:()=>true,
    route:[{east:0,north:76,z:0,name:'Meet'}]};
  const player=arrival(site),step=strideState(player);
  player.onFoot=true;
  const lens=followEye(player,site,24,false);
  assert.ok(lens.up>site.ground(lens.east,lens.north));
  assert.ok(lens.north<0&&followEye(player,site,24,true).north>0);
  site.clear=(x,y)=>y>-2;
  assert.ok(followEye(player,site,24,false).north>-2);
  const from={...player};
  const walk={forward:1,right:0,lift:0,boost:false};
  travel(player,site,{currentEast:0,currentNorth:0},walk,.2);
  advanceStride(step,player,from,.2,walk);
  assert.equal(step.pose,'walk');
  assert.equal(step.distance,player.north);
  step.acting=true;
  advanceStride(step,player,player,.2,walk);
  assert.equal(step.acting,false);
  assert.equal(step.pose,'still');
  changeFlight(player,site);
  advanceStride(step,player,player,0,{});
  assert.equal(step.pose,'glide');
  site.ground=()=>-16;
  changeFlight(player,site);
  const face=step.face;
  advanceStride(step,player,{...player,east:player.east+.24},.2,{});
  assert.equal(step.face,face);
  assert.equal(step.pose,'swim');
});

test('landscape flight reaches all three stops over dry, flooded and steep land',()=>{
  for(const landform of ['hills','mountains','coast'])for(const seed of [0,123,2147483647]){
    const plan=landSettings({...originalLand,landform,seed,tide:seed===123?'ebb':'flood',relief:'high'});
    const grid=createGrid(plan),trees=landscapePlants(grid,plan);
    const site=survey(grid,plan,trees);
    assert.deepEqual(site.route,survey(grid,plan,trees).route);
    const player=arrival(site);
    assert.equal(site.clear(player.east,player.north,.38),true);
    changeFlight(player,site);
    const seen=[];
    for(let i=0;i<400&&player.index<3;i++){
      face(player,site);
      const event=travel(player,site,sampleEnvironment(plan.profile,i/5),{forward:1,right:0,lift:-1,boost:true},.2);
      if(event)seen.push(event);
      assert.ok(player.up>site.ground(player.east,player.north));
    }
    assert.deepEqual(seen,site.route.map(r=>r.name));
  }
});

test('landscape footing uses the actual mesh, blocks trunks, and swims with the current',()=>{
  const grid={samples:2,step:1,heights:[0,1,2,10]};
  assert.equal(floorAt(grid,0,0),1.5);
  assert.equal(floorAt(grid,.25,-.25),5.75);
  const site={start:{east:0,north:0,z:0,delta:0},ground:()=>0,clear:x=>x<.45,water:-.5,
    route:[{east:42,north:0,z:0,name:'Test'}]};
  const player=arrival(site);
  const weather={time:0,currentEast:1,currentNorth:0,waveHeight:1};
  const walk={forward:1,right:0,lift:0,boost:false};
  travel(player,site,weather,walk,.2);
  assert.ok(player.east<.45);
  assert.equal(player.blocked,'Tree ahead');
  changeFlight(player,site);
  travel(player,site,weather,walk,.2);
  changeFlight(player,site);
  assert.equal(player.flying,true);
  site.clear=()=>true;
  site.ground=()=>-8;
  changeFlight(player,site);
  assert.ok(player.swimming);
  const from=player.east;
  travel(player,site,weather,{...walk,forward:0},.2);
  assert.ok(player.east>from);
  assert.ok(player.up>site.water);
});
