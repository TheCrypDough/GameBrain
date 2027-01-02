import {reviewQuestions} from '../review-questions.mjs';
import {reviewAnswers} from '../review-answers.mjs';
import {choiceResult} from '../production/choice-exercise.mjs';
import {crafts} from '../screenplay/breakdown-exercise.mjs';
import {kinds} from '../references/codes.mjs';
import {readView} from './look.mjs';

const categories=new Map(Object.values(kinds));
const seconds=n=>(n/1000).toFixed(3)+' s';
function crew(code,game){
  const specialist=crafts[code][0];
  return {
    'continuity-editor':'Continuity Editor, choose one way to distinguish a mistake from a deliberate change.',
    [specialist]:categories.get(code)+' specialist, pick one detail to check before replacing anything.',
    'film-director':'Film Director, propose a different way to stage the same beat while preserving the performance.',
    ...(specialist==='editor'?{'asset-librarian':'Asset Librarian, choose a source or reuse check before another take.'}:
      {editor:'Editor, isolate this beat. How could we check the edit before a reshoot?'}),
    ...(game&&{'playability-specialist':'Playability Specialist, choose a watch and skip test at the return to control.'})
  };
}

// The crew picks a named comparison. Only Studio computes the positions,
// using the immutable board and trims. A planned change may have no clips.
function choices({from,to},note){
  const a=from.number,b=to.number;
  const length=s=>s.shot.video?s.shot.video.end-s.shot.video.start:0;
  const x=length(from),y=length(to);
  if(!x||!y)return {Plans:{why:'At least one shot has no clip. Compare the two reference sets before shooting.'}};
  const pair=(t,u)=>[a,b,t,u,'pair',50,'-','-'].join('/');
  const views={};
  const offer=(name,watch,why)=>{
    const {t,u}=readView(watch);
    if(Object.values(views).some(v=>v.t===t&&v.u===u))return;
    views[name]={t,u,watch,why};
  };
  if(note.watch)offer('Marked',note.watch,'These are the two moments the creator marked on this decision.');
  offer('Edges',pair(x-1,0),b===a+1?'Compare the outgoing and incoming poses at the cut.':
    'The detail returns after a gap. Compare its last and first possible positions on either side.');
  const ta=Math.min(250,Math.floor(x/2)),tb=Math.min(250,Math.floor(y/2));
  offer('Inside',pair(x-1-ta,tb),'Step inside both shots to check whether the change lasts beyond the edges.');
  return views;
}
function describe(plan){
  const {change,note,intent}=plan;
  const {from,to}=change;
  const code=note.asset.slice(0,2);
  const views=choices(change,note);
  const cues=Object.fromEntries(Object.entries(views).map(([label,v])=>[label,v.why]));
  const gap=to.number-from.number-1;
  const assembly=[
    categories.get(code)+' · '+change.reason+' · Decision '+note.revision+' · '+intent,
    'Board v'+note.version+' · Shot '+from.number+' to shot '+to.number+' · '+gap+' intervening shot'+(gap===1?'':'s')+'.',
    ...Object.entries(views).map(([key,v])=>key+' · '+(v.watch?
      'A +'+seconds(v.t)+' and B +'+seconds(v.u)+' from their trim starts. ':'')+v.why)
  ];
  return {code,cues,views,assembly};
}

export const continuityReview={
  label:'Continuity check',
  reference:'SELECT revision AS version FROM shot_match_note WHERE project_id=? AND id=?',
  view(store,p,id){
    const plan=store.matches.decision(p,id),{note}=plan;
    const {code,cues,assembly}=describe(plan);
    const jobs=crew(code,store.project(p).media==='game');
    const draft=reviewQuestions(['Suggest one private rehearsal. You have no media or notes. Do not claim a result or change a decision.',...assembly],jobs);
    draft.parts.continuity={code,cues};
    const query=new URLSearchParams(JSON.parse(note.picks).map(s=>['set',s]));
    return {...draft,title:categories.get(code)+' · Continuity decision',version:note.revision,assembly,
      link:'/content/matches/'+note.board+'/'+note.version+'?'+query+'#decision-'+note.id,
      reopen:'Return to this comparison',
      disclosure:'Shares the category, type of change, decision, shot positions and timing. No titles, codes, reasons, files or prompts. Separate replies get one job each. Editing the draft or handing it off shares the full question.'};
  }
};

export function continuityAnswers(db,p,plan,game){
  const {code,views}=describe(plan);
  const {note,change}=plan,jobs=crew(code,game);
  const canPlay=!change.from.missingPin&&!change.to.missingPin;
  return reviewAnswers(db,p,'continuity.'+note.id,note.revision).map(({author,body,role,kind})=>{
    const result=kind==='continuity'&&Object.hasOwn(jobs,role)&&choiceResult(body,Object.keys(views));
    if(!result)return {author,body};
    const {side,check,why}=result,watch=views[side].watch;
    return {author,side,check,why,...(canPlay&&watch&&{watch})};
  });
}
