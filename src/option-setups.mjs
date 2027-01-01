import {StudioError} from './studio-fields.mjs';
import {stageSetup,stageSuggestions} from './figure/pitch.mjs';
import {readStage,shot} from './figure/stage.mjs';
import {levelKind} from './levels/kinds.mjs';
import {levelSetup} from './levels/pitch.mjs';
import {preferredLevel} from './workspace/opening-crew.mjs';

// The two editors and the comparison use the same transformations. These
// are the creator's tryouts, separate from what the planning team wrote.
export const openings={
  cues:['From the proposal','Look for the first thing that draws your eye.'],
  hold:['Hold the wide shot','Let the viewer search the whole space without a camera move.'],
  push:['Push to a close-up','Watch the first performer’s reaction instead of the surroundings.'],
  arc:['Arc past the action','Use the changing background to judge depth and movement.'],
  dolly:['Dolly zoom','Keep the performer framed while the background changes scale.']
};
const shots={
  hold:{view:'stage',size:'room',move:'fixed',lens:28,focus:'deep'},
  push:{view:'a',size:'close',move:'in',lens:85,focus:'shallow'},
  arc:{view:'stage',size:'full',move:'right',lens:40,height:'low',focus:'soft'},
  dolly:{view:'a',size:'medium',move:'fixed',lens:35,endLens:85,focus:'deep'}
};
export const rehearsalGames={scroll:'Platformer',stealth:'Stealth',shooter:'First person',
  quest:'RPG quest',voxel:'Voxel island',life:'Household'};

// One variable per test. Keep the rest of the proposal constant so the
// creator can see what caused a different reaction.
export const playTests={
  scroll:['pace','Run at 5 tiles/s','Run at 9 tiles/s',5,9,'Can you still line up the last jump?'],
  stealth:['exposure','1.5 s to be spotted','0.5 s to be spotted',1.5,.5,'Can you recover after a patrol sees you?'],
  shooter:['motion','Stationary targets','Quick targets','Still','Quick','Can you lead the moving target?'],
  life:['supply','Start with two supplies','Start empty',2,0,'Will the household be ready to meet?'],
  voxel:['relief','Low hills','High peaks','Low hills','High peaks','How soon can you see a way through?'],
  quest:['cost','Craft for two','Craft for four',2,4,'Does the second visit feel worth the cost?']
};
function words({option,lines}){
  if(!option)throw new StudioError('Choose an option from the team review.',409);
  return [option.title,...lines];
}
export function openingView(first,choice){
  if(!Object.hasOwn(openings,choice))throw new StudioError('Choose an opening shot.');
  return choice==='cues'?first:{...shot('stage',first.frames),...shots[choice]};
}
export function openingSetup(source,choice='cues'){
  if(!Object.hasOwn(openings,choice))throw new StudioError('Choose an opening shot.');
  const text=words(source).join('\n');
  const result=stageSetup(text,source.option.room);
  const first=result.plan.shots[0];
  if(choice==='cues'){
    // A single framing note can define the opening. Leave contradictory
    // cues to the creator and let stageSetup keep its final close-up.
    const cues=stageSuggestions(text);
    for(const control of ['size','focus']){
      const values=cues.filter(([key])=>key===control).map(([,value])=>value);
      if(values.length===1&&values[0]!=='close')first[control]=values[0];
    }
    result.plan=readStage(result.plan,!!result.b);
    return result;
  }
  result.plan.shots[0]=openingView(first,choice);
  result.plan=readStage(result.plan,!!result.b);
  result.labels.push(openings[choice][0]);
  return result;
}
export function optionGenre(source){
  return words(source).map(preferredLevel).find(key=>Object.hasOwn(rehearsalGames,key))??'scroll';
}
export function gameSetup(source,genre,choice='cues'){
  const kind=levelKind(genre);
  if(!kind||!['cues','first','second'].includes(choice))throw new StudioError('Choose a level test.');
  const start=levelSetup(genre,words(source).join('\n'));
  if(choice==='cues')return start;
  const [key,,,a,b]=playTests[genre];
  const data=kind.readLevel({...start.data,[key]:choice==='first'?a:b});
  const labels=Object.keys(kind.options).filter(k=>k===key||data[k]!==kind.initial[k]).map(k=>kind.options[k][0]+' · '+data[k]);
  return {data,genre,labels};
}
