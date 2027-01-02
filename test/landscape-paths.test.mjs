import test from 'node:test';
import assert from 'node:assert/strict';
import {firstMove,moveFields,opening,planMove,worldOpening,playableOpening} from '../src/landscape/move-design.mjs';
import {cameraFrames,readShots} from '../src/landscape/shots.mjs';
import {landSettings,originalLand,landKind} from '../src/landscape/plan.mjs';
import {createGrid,landscapePlants} from '../src/landscape/grid.mjs';
import {arrival,bearing,survey} from '../src/landscape/traversal.mjs';

test('a four-second opening frames mountain lookouts and lands on the starting view for every move',()=>{
  for(const landform of ['mountains','coast','hills']){
    const land={...originalLand,landform,weather:'flurry',relief:'high'};
    const plan=landSettings(land),grid=createGrid(plan),plants=landscapePlants(grid,plan);
    const site=survey(grid,plan,plants),player=arrival(site);
    const point=site.route[landform==='mountains'?1:0];
    for(const travel of Object.keys(moveFields.travel[1])){
      const shots=playableOpening(site,landform,travel);
      assert.deepEqual(shots,worldOpening(grid,plan,plants,travel));
      const film=cameraFrames({frame:{clock:4},shots},site);
      assert.equal(film.length,96);
      assert.equal(film[48].index,1);
      assert.equal(shots[0].aim.east,point.east);
      assert.equal(shots[0].aim.north,point.north);
      if(landform==='mountains'){
        assert.ok(film[48].view.pitch>-10);
        assert.ok(film[48].view.up>player.up+50);
      }
      for(const key of ['east','north','up','heading','pitch'])
        assert.ok(Math.abs(film.at(-1).view[key]-player[key])<1e-8);
    }
  }
});

test('automatic staging aims at the selected stop across low, steep and flooded ground',()=>{
  for(const landform of ['hills','mountains','coast']){
    const land={...originalLand,landform,seed:93,relief:'high',tide:'flood'};
    const plan=landSettings(land),grid=createGrid(plan);
    const site=survey(grid,plan,landscapePlants(grid,plan));
    const recipe={kind:landKind,land,frame:{clock:2,turn:45,tilt:45,distance:240},shots:opening(site)};
    const film=cameraFrames(recipe,site);
    assert.equal(film.length,216);
    assert.equal(film[72].index,1);
    assert.equal(film[144].view.lens,35);
    assert.equal(film[215].view.lens,24);
    assert.ok(JSON.stringify(recipe,null,2).length<4096);
    for(const subject of Object.keys(moveFields.subject[1])){
      for(const travel of Object.keys(moveFields.travel[1])){
        for(const direction of Object.keys(moveFields.direction[1])){
          const shot=planMove(site,{...firstMove,subject,travel,direction,lens:'85',seconds:'1'});
          for(const {view} of cameraFrames({...recipe,shots:[shot]},site)){
            assert.ok(view.up>=Math.max(site.water,site.ground(view.east,view.north))+.64);
            assert.ok(view.east>=-254&&view.east<=254&&view.north>=-254&&view.north<=254);
            assert.ok(Math.abs(view.heading-(bearing(view,shot.aim)+360)%360)<.0001);
          }
        }
      }
    }
    assert.throws(()=>readShots({shots:[{...recipe.shots[0],aim:{east:'NaN'}}]}));
    assert.throws(()=>planMove(site,{...firstMove,subject:'other'}));
  }
});
