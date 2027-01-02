import {layouts,props} from '../figure/stage-dressing.mjs';
import {lights} from '../figure/recipe.mjs';
import {firstPhrase} from './crew.mjs';

const lead='art-assets-lead';
const stations={
  'environment-artist':['room','Dress a stage with a fresh layout.',Object.entries(layouts).map(([key,name])=>['Build the '+name.toLowerCase()+' on a soundstage.',key])],
  'prop-artist':['objects','Choose one distinct object on each side.',[
    ['barrier','window'],['window','barrier'],['door','clock'],['clock','door'],['tree','bench'],['post','tree'],
    ['books','lamp'],['lamp','books'],['console','crate'],['crate','console'],['table','plant'],['bench','post']
  ].map(([left,right])=>['Place the '+props[left].toLowerCase()+' on the left and the '+props[right].toLowerCase()+' on the right.',{left,right}])],
  'lighting-artist':['light','Make both sides visible.',Object.entries(lights).map(([key,name])=>['Use '+name.toLowerCase()+' lighting.',key])],
  'film-director':['camera','Frame the opening shot.',[
    ['Hold the entire set in a wide shot.','wide'],
    ['Move in slowly from a wide shot.','push'],
    ['Start close to the actor and pull back.','pull'],
    ['Look down from above and arc left.','arc']
  ]]
};
const crew=Object.keys(stations);
export function stageMenu(role){
  if(Object.hasOwn(stations,role))return stations[role][2].map(([instruction])=>instruction);
}

// Match replies only to their own role and mission. A recommendation is
// a selection from the server menu, never a program or a serialized set.
export function stagePlans(rows){
  const runs=new Map();
  for(const {mission,role,kind,author,body} of rows){
    if(kind!=='staging'||!Object.hasOwn(stations,role))continue;
    const [area,,menu]=stations[role];
    const lines=body.split('\n');
    const option=menu.find(([instruction])=>instruction===lines[1]);
    if(!option||lines.length!==3)continue;
    if(!runs.has(mission))runs.set(mission,{mission,picks:[]});
    const {picks}=runs.get(mission);
    if(!picks.some(item=>item.area===area))picks.push({area,author,reason:lines[0],text:option[0],value:option[1],next:lines[2]});
  }
  return Array.from(runs.values());
}

export const stageReview={
  label:'Stage direction',
  reference:'SELECT number AS version FROM story_preview WHERE project=? AND id=?',
  view(store,p,id){
    const row=store.storyPreviews.get(p,id);
    const clip=store.takes.get(p,row.take);
    const source=row.choice&&store.storyLab.open(p,row.choice);
    const actions=source&&store.storyLab.currentApproval(source,row.decision)&&[source.scene.left,source.scene.right];
    const shared=actions&&actions.every(x=>x.length<=120&&!/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(x));
    const context=shared?'Left action · '+actions[0]+'\nRight action · '+actions[1]:firstPhrase(row.passage);
    const assembly=[(clip.end_ms-clip.start_ms)/1000+' s film trim',shared?'Two player actions':'Two points of interest'];
    const question=[
      'Help me stage an opening. '+assembly.join(' · ')+'. You have no footage. Keep the timing.',
      'Art & Assets Lead, coordinate one set that reads clearly even on a phone.',
      'Environment, '+stations[crew[0]][1]+' Props, '+stations[crew[1]][1],
      'Lighting, '+stations[crew[2]][1]+' Film Director, '+stations[crew[3]][1],
      'Pass each decision to the next person and explain what I should look for.'
    ].join('\n');
    return {lead,crew,title:'Private stage',version:row.number,assembly,question,
      ...(context&&{direction:question+'\n'+context,selectionLabel:shared?'Include the two approved action names':'Include my opening sentence'}),
      link:'/content/takes/'+row.take+'/story?draft='+id+'#stage-opening',reopen:'Return to this stage',
      disclosure:'Start with the trim length and format. No media or story text is attached automatically. '+
        'Keep the suggested message and handoff order to try each proposal on Film stage. Edited questions get discussion only.'};
  }
};
