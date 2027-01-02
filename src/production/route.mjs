import { randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import {canConsultSpecialists} from '../specialist-roster.mjs';
import {pictureRoute} from './picture.mjs';
import {readerCode,readerFile} from './first-impression.mjs';
import {creditKeys} from './audience-review.mjs';
import { keys } from './plan.mjs';
import {starterKey} from './starter-crew.mjs';
import {pieceChoices} from './starters.mjs';
import {startPicture,playPicture,piecePictures} from './first-pass.mjs';
import { startTogether } from './opening.mjs';

const id='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const productionRoute=new RegExp(`^/studio/projects/(${id})/production(?:/(edit|start|first|name|audience)|/(${id})/(${id})(?:/(project|observe|packet|edit|audience|invitation|campaign|picture|setup|cast|passage))?)?$`);

function parse(raw){
  try{return JSON.parse(raw)}catch{throw new StudioError('Check the production plan.')}
}
function draft(saved){
  return {parent:saved.id,vision:saved.vision,outputs:saved.outputs.map(item=>({
    source:item.id,kind:item.kind,...Object.fromEntries(keys.map(key=>[key,item[key]]))
  }))};
}
function readNote(fields){
  const [proof,key,...extra]=fields.proof.split(':');
  if(extra.length||!proof||(proof==='external'?key!==undefined:(!key||fields.label)))
    throw new StudioError('Choose one proof.');
  return {...fields,proof,label:key??fields.label};
}

export async function serveProduction([,owner,editing,plan,piece,action],tools){
  const {store,request,response,query,formData,page,render,redirect,check}=tools;
  const plans=store.production,project=store.project(owner);
  const base='/studio/projects/'+owner+'/production',link=base+'/'+plan+'/'+piece;
  if(editing==='first'&&request.method==='GET')return playPicture(owner,tools);
  if(editing==='audience')return firstAudience(tools,{owner,project,base});
  if(action==='cast'){
    if(request.method==='GET'){
      if(query.size!==new Set(query.keys()).size||[...query.keys()].some(k=>!['from','take','before','older'].includes(k)))
        throw new StudioError('Choose one source and performance.');
      const cast=plans.cast.view(owner,plan,piece,Object.fromEntries(query));
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
      return page(response,render({project,base,link,cast}));
    }
    if(request.method!=='POST'||query.size)throw new StudioError('Keep a performance from Production casting.',405);
    const fields=await formData(request,2048,['from','take','target','name']);
    check();
    plans.cast.keep(owner,plan,piece,fields);
    return redirect(response,link+'/cast?from='+fields.from+'&take='+fields.take+'#use-cast');
  }
  if(action==='setup')return piecePictures(owner,plan,piece,tools);
  if(action==='picture')return pictureRoute(owner,plan,piece,tools);
  if(action==='invitation'){
    if(request.method!=='POST'||query.size)throw new StudioError('Review the invitation before downloading.',405);
    const fields=await formData(request,640,['draft','code','include']);
    check();
    const item=plans.open(owner,plan).outputs.find(o=>o.id===piece);
    if(!item||fields.include!=='yes'||!fields.draft)throw new StudioError('Review the exact wording of the invitation.');
    const {draft}=plans.audience.open(owner,piece,fields.draft);
    if(draft?.output_id!==piece||fields.code!==readerCode(draft))
      throw new StudioError('Return to the saved draft and check the invitation.',409);
    response.setHeader('Content-Type','text/html; charset=utf-8');
    response.setHeader('Content-Disposition','attachment; filename="first-impression-'+fields.code.slice(0,8)+'.html"');
    return response.end(readerFile(draft));
  }
  if(action==='audience'||action==='campaign')
    return audienceRoute(tools,{owner,plan,piece,action,project,base,link});
  if(query.has('starter')){
    const subject=query.get('starter'),key=starterKey(subject);
    const judge=query.get('judge');
    if(action||request.method!=='GET'||key.plan!==plan||key.piece!==piece||query.get('reply')===''||
      judge!==null&&(!judge||!query.get('reply')?.startsWith('mission.'))||
      query.size!==1+Number(query.has('reply'))+Number(judge!==null))throw new StudioError('Choose a first pass on this plan.');
    check();
    const selected=plans.output(owner,piece),latest=plans.latest(owner)?.id===plan;
    const advice=plans.starterDiscussion(owner,subject,query.get('reply'),judge);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'; frame-src 'self'");
    return page(response,render({project,selected,link,latest,advice,canPin:tools.canPinFirst}));
  }
  const thread=query.get('discussion');
  const before=query.get('before');
  const decision=query.get('decision'),reply=query.get('reply');
  const pair=query.has('compare')&&query.has('with')&&
    (query.size===2||decision&&query.size===3+Number(reply!==null)+Number(query.get('trial')==='1'));
  if(query.size&&!((pair||query.size===1&&(thread||before))&&request.method==='GET'&&piece&&!action))
    throw new StudioError('Open a single production plan.');
  if(editing==='name'){
    if(request.method!=='POST')throw new StudioError('Set a working title from the project home.',405);
    const fields=await formData(request,2400,['request','prior','title']);
    check();
    plans.name(owner,fields);
    return redirect(response,'/studio/projects/'+owner+'#pj-name');
  }
  if(editing==='first'){
    if(request.method!=='POST')throw new StudioError('Choose a starting point on your idea.',405);
    const fields=await formData(request,680,['id','revision','option'],['variation']);
    check();
    return redirect(response,startPicture(store,owner,fields));
  }
  if(editing==='start'){
    if(request.method!=='POST')throw new StudioError('Start a plan from your private idea.',405);
    const fields=await formData(request,3600,['id','seed','rule']);
    check();
    startTogether(store,owner,fields);
    return redirect(response,'/studio/projects/'+owner+'/idea#shared-plan');
  }
  const saved=plan?plans.open(owner,plan):plans.latest(owner);
  if(piece&&!saved.outputs.some(o=>o.id===piece))throw new StudioError('Choose a piece in this plan.',404);
  if(request.method==='GET'&&(!action||action==='edit')){
    const edit=!!editing||!saved||action==='edit';
    const focus=piece?saved.outputs.findIndex(r=>r.id===piece):0;
    const selected=edit?null:plans.output(owner,piece||saved.outputs[0].id);
    const trial=query.get('trial')==='1';
    const pictures=pair?plans.work.pair(owner,selected.id,query.get('compare'),query.get('with'),decision,reply):null;
    if(trial&&(!pictures?.meeting?.option||!pictures.available))
      throw new StudioError('Choose one change to preview on the active version.',404);
    const preview=pair?" blob:; worker-src 'self'; img-src blob:":"";
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'"+preview);
    const current=plans.history(owner);
    if(edit&&saved&&saved.id!==current[0]?.id)throw new StudioError('Edit the current production plan.',409);
    return page(response,render({base,project,saved,selected,current,focus,next:randomUUID(),hasIdea:!!store.studioIdea(owner),
      origin:plans.origin(owner),latest:saved?.id===current[0]?.id,
      sources:selected?plans.sources(owner,selected.id):null,
      retests:selected?plans.retests(owner,selected):null,
      work:selected?plans.work.list(owner,selected.id,before):null,
      ...(pictures??{comparison:null}),trial,
      feedback:selected?plans.feedback(owner,selected,thread):null,
      active:selected?.project?store.project(selected.project):project,
      editor:edit?{id:randomUUID(),parent:null,...(saved?draft(saved):plans.start(owner))}:null}));
  }
  if(request.method==='POST'&&!editing){
    if(!plan){
      const fields=await formData(request,768*1024,['data','focus']);
      check();
      const data=parse(fields.data);
      if(!/^(?:0|[1-9]\d?)$/u.test(fields.focus)||!Array.isArray(data?.outputs)||Number(fields.focus)>=data.outputs.length)
        throw new StudioError('Choose a piece to work on.');
      const result=plans.save(owner,data);
      const url=base+'/'+result.id+'/'+result.outputs[Number(fields.focus)].id;
      return response.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({url}));
    }
    if(action==='passage'){
      const {part}=await formData(request,64,['part']);
      check();
      const current=plans.latest(owner);
      if(current?.id!==plan)throw new StudioError('Reopen the current plan before trying a passage.',409);
      const row=current.outputs.find(o=>o.id===piece);
      if(!row||!part)throw new StudioError('Choose a piece and a passage from this plan.');
      const home='/studio/projects/'+(row.project??owner);
      const choices=pieceChoices(current,row,part).map(({label,summary,path})=>({label,summary,url:home+path}));
      return response.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({choices}));
    }
    if(action==='project'){
      const fields=await formData(request,64,['create']);
      check();
      if(fields.create!=='yes')throw new StudioError('Choose a separate project.');
      return redirect(response,'/studio/projects/'+plans.separate(owner,piece));
    }
    if(action==='observe'){
      const fields=await formData(request,24000,['id','stage','result','proof','where','label','observed','keep','next'],['retest','advice']);
      check();
      plans.record(owner,piece,readNote(fields));
      return redirect(response,link+'#observations');
    }
    if(action==='packet'){
      const {scope}=await formData(request,64,['scope']);
      check();
      if(!['exercise','creative'].includes(scope))throw new StudioError('Choose what to include.');
      const payload=plans.export(owner,piece,scope==='creative');
      const filename='gamebrain-'+scope+'-v'+payload.version+'.json';
      return response.writeHead(200,{'Content-Type':'application/json','Content-Disposition':'attachment; filename="'+filename+'"'})
        .end(JSON.stringify(payload,null,2)+'\n');
    }
  }
  throw new StudioError('Open the production plan.',405);
}

function audienceSaved(request,response,redirect,url){
  if(request.headers.accept==='application/json')return response.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({url}));
  return redirect(response,url);
}

async function firstAudience({store,request,response,query,formData,page,render,redirect,check},{owner,project,base}){
  const plans=store.production,desk=plans.audience;
  const here=base+'/audience';
  if(request.method==='GET'){
    const saved=plans.latest(owner);
    if(saved&&!query.size)return redirect(response,base+'/'+saved.id+'/'+(desk.recent(owner)??saved.outputs[0].id)+'/audience');
    if(saved)throw new StudioError('Open the saved production plan before choosing a piece.',409);
    const {plan,stamp}=desk.opening(owner);
    const selected=query.get('piece')??'0';
    if(query.size!==Number(query.has('piece'))||!/^(?:0|[1-9]\d?)$/u.test(selected)||!plan.outputs[+selected])
      throw new StudioError('Choose one piece from the current idea.');
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
    return page(response,render({base,project,here,row:plan.outputs[+selected],next:randomUUID(),
      firstAudience:{plan,stamp,id:randomUUID(),position:+selected},audience:{current:true}}));
  }
  if(request.method!=='POST'||query.size)throw new StudioError('Save a private plan and audience draft here.',405);
  const fields=await formData(request,24000,['plan','stamp','piece','id','audience','positioning','goal']);
  check();
  const {plan,piece,draft}=desk.first(owner,fields);
  return audienceSaved(request,response,redirect,base+'/'+plan+'/'+piece+'/audience?draft='+draft+'#audience-team');
}

async function audienceRoute({store,runner,request,response,query,formData,page,render,redirect,check},{owner,plan,piece,action,project,base,link}){
  const plans=store.production,desk=plans.audience;
  const saved=plans.open(owner,plan),row=saved.outputs.find(o=>o.id===piece);
  if(!row)throw new StudioError('Choose a piece in this plan.',404);
  const thread=query.get('discussion');
  if(query.size&&!(query.size===(thread?2:1)&&query.has('draft')&&request.method==='GET'&&action==='audience'))
    throw new StudioError('Open a single audience draft.');
  const here=link+'/audience';
  if(request.method==='GET'&&action==='audience'){
    const audience=desk.open(owner,piece,query.get('draft'),thread);
    if(audience.draft?.output_id===piece){
      audience.review=desk.review(owner,audience.draft.id);
      const scope=store.missions.scope(owner);
      if(canConsultSpecialists(scope)&&typeof runner?.validateTask==='function'&&
        (runner.specialistTextConfigured??runner.localTextConfigured)!==false)
        audience.access={scope:scope.id,auto:scope.mode==='yolo',request:randomUUID()};
    }
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
    return page(response,render({base,project,here,link,saved,row,audience,next:randomUUID(),target:store.project(audience.target)}));
  }
  if(request.method==='POST'){
    if(action==='campaign'){
      const data=await formData(request,1000,['head','draft','version','target','action']);
      check();
      desk.use(owner,piece,data);
      return redirect(response,here+'?draft='+data.draft+'#campaign');
    }
    const fields=await formData(request,24000,['id','prior','source','audience','positioning','goal'],creditKeys);
    check();
    const id=desk.save(owner,piece,fields);
    const url=here+'?draft='+id+'#campaign';
    return audienceSaved(request,response,redirect,url);
  }
  throw new StudioError('Open the audience workspace.',405);
}
