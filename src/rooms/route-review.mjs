import {StudioError} from '../studio-fields.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {routeLength,separation,trail,turn,limit} from './location-route.mjs';

const bad=()=>new StudioError('Choose a picture on this saved route.',404);
export function routeKey(subject){
  const match=subject.match(/^route\.([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})\.([1-9]\d{0,2})$/u);
  if(!match||Number(match[2])>limit)throw new StudioError('Choose the route picture to discuss.');
  return {id:match[1],picture:Number(match[2])};
}

const lightName={afternoon:'day',sunset:'sunset',blue:'dusk',lantern:'lantern'};
const position=v=>v.climb===null?'floor '+(v.level+1):'stairs '+(v.climb+1);

export const routeReview={
  label:'Location team',
  reference(db,p,{id,picture}){
    const row=db.prepare(`SELECT w.version,w.controls,c.record FROM location_walk w
      JOIN connected_place c ON c.id=w.source WHERE w.id=? AND c.project_id=?`).get(id,p);
    if(!row)return;
    const fields=JSON.parse(row.controls),stair=JSON.parse(row.record).stairs[fields.flight];
    if(picture<=routeLength(stair,fields.input))return {version:row.version};
  },
  view(store,p,{id,picture}){
    const {source,version,frames,fields}=store.locationWalks.forTeam(p,id);
    const at=picture-1,here=frames[at];
    if(!here)throw bad();
    const left=Math.max(0,at-12),right=Math.min(frames.length-1,at+12);
    const a=frames[left],b=frames[right],light=lightName[fields.light];
    const marks=trail(frames).map(m=>frames.indexOf(m)+1);
    const next=marks.find(n=>n>picture);
    const assembly=[
      'Picture '+picture+' of '+frames.length+' · 24 fps · '+position(here)+' · '+here.fov+'° horizontal · '+light+'.',
      'From picture '+(left+1)+' to '+(right+1)+' · '+position(a)+' to '+position(b)+
        ' · displacement '+separation(a,b).toFixed(2)+' m · rise '+(b.height-a.height).toFixed(2)+' m · turn '+turn(a.heading,b.heading).toFixed(1)+'°.',
      marks.length?marks.length+' route marks. '+(next?'Next mark at picture '+next+'.':'No later mark.'):'Free exploration. No route marks.'
    ];
    const context=['Rehearse a film move a player can take over. You have measurements only. Do not claim to have seen the set.',...assembly];
    const jobs={
      cinematographer:'Cinematographer, compare the framing to another field of view. What should stay visible as control changes hands?',
      'lighting-artist':'Lighting Artist, propose one change of light. Explain how to tell if it helps reveal the route.',
      'level-designer':'Level Designer, choose a landmark test. Tell the lighting artist what a player should find from here.',
      'playability-specialist':'Playability Specialist, propose one check for taking over on this picture and deciding where to go.'
    };
    const draft=reviewQuestions(context,jobs);
    draft.parts.route={picture,version,light,lens:here.fov,prior:left+1,after:right+1,next:next??null};
    return {title:'Route '+version+' · Picture '+picture,version,assembly,...draft,
      link:'/places/floors/'+source+'/direct/'+id+'#picture-'+picture,reopen:'Return to picture '+picture,
      disclosure:'The draft uses timing, floor numbers, relative movement, light and lens. No image, audio, location name, coordinates or model is attached. Separate replies each get one assignment. If you edit or hand off the request, the full draft goes to the chosen crew.'};
  }
};

export function routeAnswers(db,p,take){
  const start='route.'+take.id+'.';
  // A reply from a private consultation appears only after the creator
  // shares it on Canvas. Other versions of this same place stay separate.
  const replies=db.prepare(`SELECT t.specialist AS author,r.answer AS body,t.mission_id AS mission,d.subject
    FROM creative_discussion d JOIN mission m ON m.id=d.mission_id AND m.project_id=d.project_id
    JOIN mission_task t ON t.mission_id=m.id JOIN mission_run r ON r.task_id=t.id
    LEFT JOIN specialist_message c ON c.mission_id=m.id
    WHERE m.project_id=? AND d.subject GLOB ? AND d.version=?
      AND r.state='completed' AND r.answer IS NOT NULL AND (c.id IS NULL OR c.shared_at IS NOT NULL)
    ORDER BY m.rowid DESC,t.position LIMIT 12`).all(p,start+'*',take.version);
  return replies.map(({subject,...row})=>({...row,picture:routeKey(subject).picture}));
}
