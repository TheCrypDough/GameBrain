import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {firstDeskFields,continuityFields,earlierDraft,momentScene} from './sketch.mjs';
import {directLocation} from './location.mjs';
import {sharedRule} from '../production/opening.mjs';
import {crewOffer} from '../manuscript/crew-route.mjs';
import {referenceFilm} from './cut-route.mjs';
import {choiceOrigin,nextBrief} from './continuation.mjs';

// Only a first discussion carries three named contributions and a sentence
// from the creator. Keep the risk, rationale and other option in the rail.
function rehearsalBrief(idea,{storyAnchor:line},{storyDraft,goal}){
  if(!line||typeof line!=='string'||!idea.body.includes(line)||!storyDraft)return;
  const {book,film,game}=storyDraft;
  if(![book,film,game].every(part=>typeof part==='string'&&part.trim()===part&&part.length>0))return;
  const proposal=`Book · ${book}\nFilm · ${film}\nGame · ${game}`;
  if(proposal!==goal)return;
  const brief=`From my pitch · ${line}\n\nCrew proposal\n${proposal}`;
  if(brief.length<=1100&&brief.isWellFormed()&&!/[\x00-\x08\x0b-\x1f\x7f]/u.test(brief))return brief;
}

// A private reading rail. Keep the source material outside all forms, in
// particular when the same project has a separate interactive film plan.
export function momentSources(store,p,idea){
  if(!idea)return [];
  const items=[{title:'Your original idea',body:idea.body}];
  const rule=sharedRule(store.production.latest(p));
  if(rule)items.push(rule);
  const note=store.ideaDirectionNote(p,idea.plan_id);
  if(note)items.push({title:'My direction',body:note});
  for(const [id,topic] of [[idea.plan_mission,'Plan'],[idea.intro_mission,'First discussion']]){
    if(!id)continue;
    const mission=store.missions.details(p,id);
    if(mission.stale)continue;
    const completed=mission.tasks.filter(t=>t.run_state==='completed');
    for(const task of completed.filter(t=>t.lead_proposal)){
      const advice=JSON.parse(task.lead_proposal);
      items.push({title:topic+' · '+task.specialist,body:advice.rationale});
      advice.options.forEach((option,i)=>items.push({
        title:topic+' · '+(i===advice.recommendation-1?'Recommendation':'Alternative'),
        ...(id===idea.intro_mission && option.storyDraft && {experiment:i,starter:rehearsalBrief(idea,advice,option)}),
        body:[option.title,option.goal,option.tradeoff,...(advice.storyAnchor?['From your pitch · '+advice.storyAnchor]:[])].join('\n\n')}));
    }
    for(const task of completed.filter(t=>t.answer&&!t.lead_proposal))
      items.push({title:topic+' · '+task.specialist,body:task.answer});
  }
  return items;
}

export const roomMarks=Object.freeze({source:'tide',light:'sunset',control:'3',left:'4',right:'2'});
export function momentSet(){return directLocation(null,null,roomMarks).set}

export async function serveMoment(p,tools){
  const {store,request,response,query,formData,check,redirect,page,render}=tools;
  const project=store.project(p),root='/studio/projects/'+p,base=root+'/story-lab';
  if(request.method==='GET'){
    if(query.size&&!(query.size===1&&(query.has('view')||query.has('crew')||query.has('after')||query.has('opening'))))throw new StudioError('Open one idea.');
    const crewId=query.get('crew');
    if(crewId!==null&&!/^[0-9a-f]{8}(?:-[a-f0-9]{4}){3}-[0-9a-f]{12}$/u.test(crewId))
      throw new StudioError('Choose a saved crew discussion.');
    const after=crewId?store.missions.sceneCrew.deskOrigin(p,crewId):query.get('after');
    const prior=after===null?null:choiceOrigin(store.storyLab.open,p,after,!!crewId);
    const filmRef=query.has('opening')?referenceFilm(store,p,query.get('opening')):null;
    const idea=prior||filmRef?null:store.studioIdea(p,query.get('view'));
    if(query.has('view')&&!idea)throw new StudioError('Open a version in this project.',404);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'"+(filmRef?"; media-src 'self'":""));
    return page(response,render({project,root,base,next:randomUUID(),moment:true,filmReady:!!tools.filmPrinter?.ready,
      filmRef,set:momentSet(),offer:crewOffer(p,null,tools,false,after),crewId,prior,
      home:filmRef?filmRef.home:prior?base+'/'+prior.id+(prior.current?'/paths':'#review'):idea?root+'/idea'+(idea.secondary?'?view='+idea.direction:''):null,
      sources:filmRef?filmRef.directions:prior?[{title:'The earlier decision',body:nextBrief(prior),
        ...(prior.current&&{starter:nextBrief(prior),withCharacter:nextBrief(prior,true)})}]:momentSources(store,p,idea)}));
  }
  if(request.method!=='POST'||query.size)throw new StudioError('Open the rehearsal desk before saving.',405);
  const {id,after,...input}=await formData(request,29000,['id',...firstDeskFields],[...continuityFields,'after','openingCut']);
  check();
  let scene;
  try{
    const earlier=continuityFields.every(key=>!Object.hasOwn(input,key));
    scene=momentScene(earlier?earlierDraft(input):input);
  }catch(error){throw new StudioError(error.message)}
  const saved=store.storyLab.save(p,{id,parent:null,fact:null,scene,after},input.setting==='tide'?roomMarks:undefined);
  const target=base+'/'+saved.id;
  if(request.headers.accept==='application/json')
    return response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({location:target}));
  return redirect(response,target);
}
