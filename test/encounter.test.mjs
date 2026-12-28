import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {expectedShape} from '../src/workspace/deliverable.mjs';
import {craftId} from '../src/workspace/crafts/index.mjs';
import {initial,options,fresh,advance,begin,span,input,ended,readEncounter} from '../src/encounter/rules.mjs';
import {earlierEncounter} from '../src/encounter/roles.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';

function tick(s,c,n){
  for(let i=0;i<n;i++)advance(s,c);
}

test('each tempo and pattern has a fair dodge and defense, the final guard frame counts and repeats cannot score twice',()=>{
  for(const pattern of options.pattern[1])for(const warning of options.warning[1])for(const guard of options.guard[1]){
    const c=readEncounter({...initial,pattern,warning,guard,goal:5});
    const s=fresh();
    begin(s,c);
    for(let i=0;i<5;i++){
      assert.equal(span(s,c),warning+(i?0:30));
      assert.equal(s.target.includes(s.x),true);
      if(i%2){
        tick(s,c,warning-guard);
        assert.ok(input(s,c,'guard'));
        assert.ok(!input(s,c,'guard'));
        tick(s,c,guard);
        assert.equal(s.result,'Guarded');
      }else{
        const safe=[0,1,2].find(lane=>!s.target.includes(lane));
        const n=span(s,c);
        while(s.x!==safe){
          assert.ok(input(s,c,s.x>safe?'left':'right'));
          tick(s,c,9);
        }
        tick(s,c,n-s.frame);
      }
      assert.equal(s.phase,'impact');
      tick(s,c,c.impact);
      assert.equal(s.health,3);
      assert.ok(input(s,c,'counter'));
      assert.ok(!input(s,c,'counter'));
      assert.equal(s.points,i+1);
      tick(s,c,c.recovery);
    }
    assert.equal(s.phase,'win');
    assert.ok(ended(s));
  }
});

test('early and late actions do not rescue a hit, and damage applies only once per attack',()=>{
  const c=initial,s=fresh();
  begin(s,c);
  for(let turn=0;turn<3;turn++){
    const n=span(s,c);
    tick(s,c,n-c.guard-1);
    assert.ok(input(s,c,'guard'));
    tick(s,c,c.guard+1);
    assert.equal(input(s,c,'guard'),false);
    tick(s,c,c.impact);
    assert.equal(s.health,2-turn);
    assert.equal(input(s,c,'counter'),false);
    tick(s,c,c.recovery);
  }
  assert.equal(s.phase,'loss');
  assert.equal(s.points,0);
  for(const [id,job] of Object.entries(earlierEncounter)){
    assert.equal(expectedShape('combat',id,job),craftId(id));
    assert.equal(expectedShape('combat',id,job+' Custom task.'),'piece');
  }
});

test('upgrading from 187 preserves the chosen actor, encounter, retry identity, forks and revisions across recovery',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-encounter-'));
  t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  const home=join(root,'home'),archive=join(root,'archive'),other=join(root,'restore'),db=join(home,'studio.sqlite');
  await mkdir(home);
  const old=openStudio(db),project=()=>old.createProject({media:'game',title:'A crew',creator:'Studio',description:'Private'});
  const p=project(),q=project();
  const actor=old.actors.save(p,{id:randomUUID(),data:defaultFigure,design:null,workflow:null,previous:null}).id;
  old.close();
  const former=new DatabaseSync(db);
  former.exec('DROP TABLE stage_choice; DROP TABLE stage_assignment; DROP TABLE performance_scene; DROP TABLE encounter_clip; DROP TABLE encounter_focus; DROP TABLE encounter_replay; DROP TABLE figure_atlas; DROP TABLE encounter_build; DROP TABLE encounter_take; PRAGMA user_version=187;');
  former.close();
  const s=openStudio(db);
  const body={id:randomUUID(),previous:null,copied:null,workflow:null,actor,data:initial,sources:[]};
  const one=s.encounters.save(p,body);
  assert.deepEqual(s.encounters.save(p,body),one);
  assert.throws(()=>s.encounters.save(p,{...body,actor:null}),{status:409});
  assert.throws(()=>s.encounters.save(q,{...body,id:randomUUID()}),{status:404});
  assert.throws(()=>s.encounters.open(q,one.id),{status:404});
  const next=()=>({...body,id:randomUUID(),previous:one.id,data:{...initial,goal:4}});
  const two=s.encounters.save(p,next());
  assert.equal(two.version,2);
  assert.throws(()=>s.encounters.save(p,next()),{status:409});
  for(const bad of [{goal:'2'},{guard:0},{title:'  '},{extra:'text'},{creature:'constructor'}]){
    assert.throws(()=>s.encounters.save(p,{...body,id:randomUUID(),data:{...initial,...bad}}),{status:400});
  }
  const fork=s.encounters.save(p,{...body,id:randomUUID(),copied:one.id});
  assert.notEqual(fork.battle,one.battle);
  assert.equal(fork.copied,one.id);
  assert.deepEqual(s.encounters.page(q).rows,[]);
  s.close();
  assert.equal((await backupStudio(home,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,other);
  const copy=openStudio(join(other,'studio.sqlite'));
  try{
    assert.deepEqual(copy.encounters.open(p,two.id),two);
    assert.deepEqual(copy.encounters.view(p,one.id,null,null).cast[0].data,defaultFigure);
    assert.deepEqual(copy.encounters.open(p,fork.id),fork);
  }finally{copy.close();}
});
