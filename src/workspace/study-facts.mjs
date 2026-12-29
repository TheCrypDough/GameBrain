import {studies,verify as rules} from '../rule-lab/checks.mjs';
import {sheets,verify as motion} from '../exposure/sheets.mjs';
import {sets,rehearse} from '../set-lab/plan.mjs';
import {differences} from './study-pair.mjs';
import {workflows} from './workflows.mjs';
import {departments} from './staff-store.mjs';
import {StudioError} from '../studio-fields.mjs';
import {optionLimit} from './precise.mjs';
import {briefLimit} from './suggest.mjs';

const questions={
  puzzle:'Which setup gives a first-time player a fair first move? Do not give away a solution.',
  tactics:'Which board makes it easier to see danger and plan the first move without removing the trade-off?',
  squad:'Which gate schedule gives the player time to see and react to a recall?',
  survival:'Which supply plan makes the optional purchase tempting while keeping a return possible?',
  runmap:'Which route makes the difference between a temporary pickup and a permanent reward clearer?',
  racing:'Which checkpoint rule is easiest to learn while still preventing shortcuts?',
  toonacting:'Which timing makes the reaction land without sliding the fixed point?',
  animecut:'Which timing sells the burst of motion on the smaller drawing budget?',
  featurepose:'Which timing lets us read the change of mind before the body follows?',
  claytake:'Which timing gives the physical action more weight while keeping the take practical to shoot?',
  paperjoint:'Which timing makes the handoff read without losing contact at the joint?',
  spritegrid:'Which timing or pivot keeps the movement readable and steady at game size?',
  titlemove:'Which treatment makes the title easiest to read before the exit?',
  vstage:'Which camera move fits the wall and gives the shot more depth?',
  platefit:'Which placement would look more grounded? Name what you would verify against the photo on my device.',
  lowmesh:'Which mesh meets the triangle target while preserving a readable silhouette at play distance?',
  futurekit:'Which visual motif makes the destination clearer even with the signs off?'
};

// Include only measurements that can be produced from the controls.
// Never forward a solution, attempt, project brief, file or pixel here.
function measured(key,trial){
  const v=trial.settings;
  if(Object.hasOwn(sheets,key))return v.total+'f at '+v.fps+' fps, '+trial.seconds.toFixed(2)+'s, '+trial.cells.length+' exposures';
  switch(key){
    case 'lowmesh': return trial.scene.count+' triangles, target '+v.budget;
    case 'vstage': return trial.caption;
    case 'platefit': return 'Ground point '+v.x+'% across, '+v.y+'% down';
    case 'futurekit': return trial.caption;
    case 'puzzle': return v.initial.length+' lights, minimum presses '+trial.stats[2][1];
    case 'tactics': case 'survival': return trial.title;
    case 'squad': return trial.stats[1][1]+' across, '+trial.stats[2][1]+' recalled';
    case 'runmap': return v.rooms+' rooms, detour '+trial.stats[2][1];
    case 'racing': return 'Laps '+trial.stats[0][1]+', ignored '+trial.stats[1][1]+', resets '+trial.stats[2][1];
  }
}

const privateWords=new Set(['thought','text','reward','keeps']);
function options(key,fields,a,b){
  const rows=differences(fields,a.settings,b.settings).filter(row=>row.name!=='attempt').map(row=>{
    const name=row.name;
    const describe=value=>row.label+' '+(privateWords.has(name)?JSON.stringify(value):value||'(none)');
    return {name,label:row.label,A:describe(row.A),B:describe(row.B),personal:privateWords.has(name)};
  });
  if(rows.length)rows.push({name:'measurement',label:'Measured result',A:measured(key,a),B:measured(key,b)});
  return rows;
}

export function studyFacts(key,pair){
  const rule=Object.hasOwn(studies,key),set=Object.hasOwn(sets,key);
  const def=rule?studies[key]:set?sets[key]:sheets[key];
  const verify=rule?rules:set?rehearse:motion;
  let a,b;
  try{
    if(!pair||Object.keys(pair).sort().join(' ')!=='A B')throw new Error();
    a=verify(key,pair.A);
    b=verify(key,pair.B);
  }catch{throw new StudioError('Check both versions before asking the crew.');}
  if(!a.ok||!b.ok)throw new StudioError('Both puzzles need a reachable goal and at least one move.');
  const rows=options(key,def.fields,a,b);
  if(!rows.length)throw new StudioError(key==='puzzle'?'Change the puzzle setup. Attempts stay private.':'Make a change before starting a comparison.');
  return {pair:{A:a.settings,B:b.settings},rows,title:def.title};
}

export function casting(key){
  const {lead,jobs}=workflows.get(key);
  const team=jobs.map(([id])=>id);
  const roster=departments.map(({name,people})=>({name,people:people.map(({id,name})=>({id,name}))}));
  return {roster,team:[...new Set([...team,lead])],selected:[team[0],team.at(-1)],
    question:questions[key],optionLimit,briefLimit};
}
