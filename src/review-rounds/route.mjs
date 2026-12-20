import { randomUUID } from 'node:crypto';
import { canConsultSpecialists } from '../specialist-roster.mjs';
import { StudioError } from '../studio-fields.mjs';

const uuid='[a-f0-9-]{36}';
export const reviewRoundRoute=new RegExp(`^/studio/projects/(${uuid})/review-rounds(?:/(${uuid}))?$`);

function methodView(store,p,current,selected){
  if(!current.plan){
    const options=store.rounds.methods.options(p);
    const card=selected?store.rounds.methods.choice(p,selected):null;
    return {options,selected:card};
  }
  const status=store.rounds.methods.status(p,current.id);
  if(status.guide){
    const {versionId}=status.guide;
    status.assigned=store.missions.consultations.guides(p,status.card.role).some(g=>g.id===versionId);
    try{status.pinned=store.library.reference(p,versionId).sha256===status.card.sha}
    catch(error){if(!(error instanceof StudioError&&error.status===404))throw error;status.pinned=false}
  }
  return status;
}

async function methodAction(methods,p,id,action,value,{request,response,formData,tools,root,redirect}){
  const names={offer:['stamp','title','when','steps','limit','original','share'],
    guide:['stamp','methodStamp','original','used','approved'],withdraw:['stamp']};
  const fields=await formData(request,24000,names[action]);
  tools.check();
  if(action==='offer')await methods.offer(p,id,value,fields,tools);
  else if(action==='guide')await methods.save(p,id,value,fields,tools);
  else methods.withdraw(p,id,value,fields.stamp);
  return redirect(response,root+'/'+id+(action==='withdraw'?'':'#review-'+value));
}

export async function serveRound(match,{
  request,response,store,formData,query,page,render,redirect,tools,dictate
}) {
  const [,p,id]=match;
  const {rounds}=store;
  const project=store.project(p);
  const base='/studio/projects/'+p;
  const root=base+'/review-rounds';
  const adjustment=id&&query.get('copy')==='1';
  const decisions=['offer','withdraw','guide'].flatMap(name=>query.getAll(name).map(value=>[name,value]));
  if(decisions.length&&(request.method!=='POST'||!id||adjustment||decisions.length!==1))
    throw new StudioError('Choose one method action on this round.');
  if(request.method==='GET'){
    const key=query.get('source');
    const candidate=query.get('candidate');
    const current=id?rounds.open(p,id,candidate||undefined):null;
    if(adjustment&&candidate)throw new StudioError('Return to the request before choosing a change.');
    const configured=tools.webBuilds&&tools.scratchRoot&&tools.libraryFiles;
    const copy=current?.plan&&configured?store.gameCopies.status(p,id):null;
    const offer=adjustment?await store.gameCopies.preview(p,id,tools):null;
    const methods=current&&!current.target&&!offer&&tools.libraryFiles?methodView(store,p,current,query.get('method')):null;
    const start=!id&&key?rounds.prepare(p,key):null;
    const listing=!id&&!start?rounds.list(p,query.get('page')??1):null;
    let screens;
    if (current?.target&&current.source.kind==='web'&&tools.webBuilds) {
      const pair=[current.source,current.target];
      if (!pair.some(s=>store.npcCards.revision(s.revision))) {
        screens=pair.map(({revision,label})=>({label,src:tools.screening(revision,store.revisionWebBuild(p,revision).build)}));
      }
    }
    const voice=Boolean(start&&dictate(response,true));
    const capture=Boolean(start&&start.source.kind!=='web'&&tools.workbenchFiles);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      `; media-src 'self'${voice?' blob:':''}; img-src 'self' blob:${voice?"; connect-src 'self'":''}${voice||capture||current?.target?"; script-src 'self'":''}${screens?"; frame-src 'self'":''}`);
    return page(response,render({project,base,root,start,current,copy,offer,methods,listing,screens,next:randomUUID(),voice,capture,
      ask:canConsultSpecialists(store.missions.scope(p))}));
  }
  if(request.method!=='POST') throw new StudioError('Open a round before saving.',405);
  if(decisions.length)return methodAction(rounds.methods,p,id,...decisions[0],{request,response,formData,tools,root,redirect});
  if(adjustment){
    const fields=await formData(request,2400,['id','stamp','change','label','approved']);
    tools.check();
    const revision=await store.gameCopies.run(p,id,fields,tools);
    return redirect(response,root+'/'+id+'?candidate=web-'+revision);
  }
  const slots=[1,2,3];
  if (!id){
    const fields=await formData(request,62000,['id','stamp','source','intent','strength','visual','feel','confirm'],
      slots.flatMap(n=>['finding','title','observed','expected'].map(name=>name+n)));
    tools.check();
    const problems=slots.flatMap(n=>{
      const {['finding'+n]:finding,['title'+n]:title,['observed'+n]:observed,['expected'+n]:expected}=fields;
      const typed=[title,observed,expected].some(t=>t?.trim());
      if (typed&&finding)throw new StudioError('Use a saved finding or write a new problem in each space.');
      if(finding)return [{finding}];
      return typed?[{title,observed,expected}]:[];
    });
    const round=await rounds.start(p,{...fields,problems},tools);
    return redirect(response,root+'/'+round);
  }
  const fields=await formData(request,33500,['action','stamp'],[
    'ready','primary','role','change','test','method','methodStamp','trial','candidate','visual','feel','kept','verdict','notes','confirm',
    ...slots.flatMap(n=>['result'+n,'note'+n])
  ]);
  tools.check();
  if (fields.action==='ready'){
    rounds.ready(p,id,fields);
    return redirect(response,root+'/'+id);
  }
  if (fields.action==='compare'){
    const results=slots.filter(n=>fields['result'+n]!==undefined||fields['note'+n]!==undefined);
    if(results.some((n,i)=>n!==i+1))throw new StudioError('Retest the findings in order.');
    const comparison=await rounds.compare(p,id,{...fields,
      results:results.map(n=>({result:fields['result'+n],notes:fields['note'+n]}))},tools);
    return redirect(response,root+'/'+id+'#review-'+comparison);
  }
  throw new StudioError('Select one step of this round.');
}
