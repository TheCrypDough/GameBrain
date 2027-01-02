import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {levelKind} from '../levels/kinds.mjs';
import {studies} from '../rule-lab/checks.mjs';
import {playExercise} from './play-exercise.mjs';
import {genreTeams} from '../workspace/genre-teams.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {preparedChoices} from './starters.mjs';
import {variations,starterName,starterSubject} from './variation.mjs';
import {levelSpecialist} from './choice-roles.mjs';
import {choiceResult} from './choice-exercise.mjs';

const departments={
  scene:[
    ['look-development-artist','style','Keep one expression easy to read.'],
    ['lighting-artist','light','Reveal the face without flattening the scene.'],
    ['cinematographer','format','Keep the subject in frame through a cut.']
  ],
  drawing:[
    ['cel-animator','kind','Make the action clear from the silhouette.'],
    ['editor','step','Give the movement a readable rhythm.'],
    ['colorist','theme','Make the gesture stand out against the background.']
  ],
  landscape:[
    ['weather-systems-specialist','weather','Give the journey atmosphere while keeping the route visible.'],
    ['lighting-artist','light','Help the player read the terrain from a distance.'],
    ['foliage-physics-specialist','wind','Give the wind a direction the eye can follow.']
  ]
};

const token=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
function requireStarter(ok,status=400){
  if(!ok)throw new StudioError('Open a first pass on the matching plan and piece.',status);
}
export function starterKey(subject){
  const [type,plan,piece,starter,stamp,...extra]=typeof subject==='string'?subject.split('.'):[];
  requireStarter(type==='starter'&&token.test(plan)&&token.test(piece)&&/^[a-z]{2,12}$/u.test(starter??'')&&
    /^[a-f0-9]{32}$/u.test(stamp??'')&&!extra.length);
  return {plan,piece,starter};
}

export function starterPath(subject,reply){
  const {plan,piece}=starterKey(subject);
  return '/production/'+plan+'/'+piece+'?starter='+subject+(reply?'&reply='+encodeURIComponent(reply):'')+'#try-starter';
}

function gameRoles({genre,kind},changes){
  const fields=[...new Set(changes.map(c=>c.field))];
  const specialist=kind==='level'?levelSpecialist(genre):genreTeams.find(t=>t.key===genre).role;
  return [
    [specialist,fields[0],'Make the central decision more interesting.'],
    ['gameplay-designer',fields[1]??fields[0],'Give a player a reason to try a different approach.'],
    ['playability-specialist',fields.length>2?fields.slice(2):fields,'Help a first-time player learn from one attempt.']
  ];
}

// Reuse the level specialists' own descriptions so a distance in tiles
// is understood as detection range, for instance, not the map size.
function explain({kind,genre},candidates){
  if(kind!=='level')return '';
  const rows=Object.values(levelKind(genre).contract.forms).flat();
  return [...new Set(candidates.map(c=>c.field))].map(field=>{
    const [,label,,hint]=rows.find(row=>row[0]===field);
    return label.split(' · ')[0]+' — '+hint.split(' Pick ')[0]+' ';
  }).join('');
}

function assignments(choice){
  const changes=variations(choice.preview);
  // A chroma key needs untreated color. Ask about clean edges instead
  // of asking Look Development to suggest an unavailable grade.
  const {kind,plan}=choice.preview;
  const roles=kind==='scene'&&plan.set==='key'?
    [['compositor',['light','format'],'Keep the moving silhouette clear of the green edge.'],...departments.scene.slice(1)]:
    departments[kind]??gameRoles(choice.preview,changes);
  const asks={},menus={},exercises={};
  for(const [role,fields,job] of roles){
    const candidates=changes.filter(c=>[fields].flat().includes(c.field));
    requireStarter(candidates.length,409);
    // No pitch, character names, images, files or project data here.
    // Only allowlisted setting labels and values become a crew question.
    const entries=candidates.map(c=>({label:c.proposal??c.summary,key:c.key}));
    const choices=new Map();
    for(const {label} of entries){
      const [start,end]=label.split(' → ');
      if(!choices.has(start))choices.set(start,[]);
      choices.get(start).push(end);
    }
    const menu=Array.from(choices,([start,ends])=>start+' → '+ends.join(' / ')).join('. ');
    asks[role]=findSpecialist(role).name+' · '+job+' '+explain(choice.preview,candidates)+menu+'.';
    menus[role]=entries;
    if(choice.preview.genre)exercises[role]=Object.fromEntries(candidates.map(c=>[c.summary,playExercise(choice.preview,c)]));
  }
  const assembly=[choice.label,...Object.keys(asks).map(role=>findSpecialist(role).name)];
  const request=reviewQuestions([
    choice.label+' · Suggest one change. Read each line as original → alternatives.',
    ...(kind==='rules'?[studies[choice.preview.genre].help]:[]),
    choice.preview.genre?'Choose a first attempt or a boundary test. Studio will attach the matching rule and exercise.':
    'You only have settings. Give one reason and a check I can try. Do not claim to have seen or played the piece.'
  ],asks);
  request.parts.starter=Object.fromEntries(Object.entries(menus).map(([role,options])=>[role,options.map(c=>c.label)]));
  if(choice.preview.genre)request.parts.exercises=exercises;
  return {request,assembly,menus};
}

function resolve(db,owner,subject){
  const {plan,piece,starter}=starterKey(subject);
  const saved=db.prepare('SELECT version,vision FROM production_plan WHERE project_id=? AND id=?').get(owner,plan);
  requireStarter(saved,404);
  saved.outputs=db.prepare('SELECT id,spec FROM production_output WHERE plan_id=? ORDER BY position').all(plan)
    .map(row=>({id:row.id,...JSON.parse(row.spec)}));
  const output=saved.outputs.find(o=>o.id===piece);
  requireStarter(output&&!['book','other'].includes(output.kind),404);
  let choice=preparedChoices(saved,output).find(c=>starterName(c)===starter);
  // A previously discussed skyline stays on that original starter.
  if(choice?.preview.study?.place&&starterSubject(plan,piece,choice)!==subject)
    choice=preparedChoices(saved,output,undefined,true).find(c=>starterName(c)===starter);
  requireStarter(choice&&starterSubject(plan,piece,choice)===subject,404);
  return {choice,version:saved.version};
}

export function starterDiscussion(db,owner,subject,reply=null){
  const {choice,version}=resolve(db,owner,subject);
  const {request,menus,assembly}=assignments(choice);
  const post=discussionFor(db,owner,subject,version,reply);
  const suggestions=post?.replies.map(row=>{
    const options=row.testRole&&Object.hasOwn(menus,row.testRole)&&menus[row.testRole];
    const result=options&&choiceResult(row.body,request.parts.starter[row.testRole]);
    const option=result&&options.find(o=>o.label===result.side);
    const test=option&&request.parts.exercises?.[row.testRole]?.[result.side];
    if(test&&(test.fact!==result.why||![test.first,test.boundary].includes(result.check)))return row;
    return option?{...row,...result,key:option.key,exercise:!!test}:row;
  })??[];
  const review={...request,title:choice.label+' · First pass',version,assembly,link:starterPath(subject),
    reopen:'Try the suggestions',disclosure:'The team gets the settings listed here. No pitch, pictures or saved games. Keep this question and ask for separate replies to try each suggestion on your first pass. Edited questions still work as discussion.'};
  return {review,post,suggestions,subject,choice};
}

// Resolve only a selected Try line from an actual first-pass exercise.
// The project, menu digest, role, submitted answer and task must all agree.
// Notes and exercises stay ordinary passages. Neither the author nor the
// model can provide raw control names or a replacement editor document.
export function starterSettings(db,p,{missionId,quotes},kind){
  const link=db.prepare(`SELECT subject,version FROM creative_discussion
    WHERE project_id=? AND mission_id=? AND subject GLOB 'starter.*'`).get(p,missionId);
  if(!link)return;
  let source;
  try{source=starterDiscussion(db,p,link.subject,'mission.'+missionId);}
  catch(error){
    // A retired template can still be read as a conversation.
    if(error instanceof StudioError)return;
    throw error;
  }
  const {preview}=source.choice;
  if(preview.kind!==kind||source.review.version!==link.version)return;
  const menu=variations(preview);
  const settings=quotes.map(q=>{
    const row=source.suggestions.find(r=>r.sourceTask===q.postId&&r.key);
    if(!row||q.index!==0||q.line!=='Try · '+row.side)return null;
    const change=menu.find(entry=>entry.key===row.key);
    if(!change)return null;
    const {field,patch}=change;
    return {field,value:field==='style'?patch.style.source:patch[field]};
  });
  if(!settings.some(Boolean))return;
  const take=kind==='level'?{type:'game',genre:preview.genre,data:preview.data,labels:[]}:
    {type:'film',frame:0,plan:preview.plan,a:preview.a,b:preview.b};
  return {take,settings};
}

export const starterReview={
  label:'First pass',
  reference:resolve,
  view:(store,owner,subject)=>store.production.starterDiscussion(owner,subject).review
};
