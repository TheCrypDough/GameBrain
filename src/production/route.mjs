import { randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { keys } from './plan.mjs';
import { startTogether } from './opening.mjs';

const id='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const productionRoute=new RegExp(`^/studio/projects/(${id})/production(?:/(edit|start|name)|/(${id})/(${id})(?:/(project|observe|packet|edit))?)?$`);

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
  const thread=query.get('discussion');
  if(query.size&&!(query.size===1&&thread&&request.method==='GET'&&piece&&!action))
    throw new StudioError('Open a single production plan.');
  if(editing==='name'){
    if(request.method!=='POST')throw new StudioError('Set a working title from the project home.',405);
    const fields=await formData(request,2400,['request','prior','title']);
    check();
    plans.name(owner,fields);
    return redirect(response,'/studio/projects/'+owner+'#pj-name');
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
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
    const current=plans.history(owner);
    if(edit&&saved&&saved.id!==current[0]?.id)throw new StudioError('Edit the current production plan.',409);
    return page(response,render({base,project,saved,selected,current,focus,next:randomUUID(),hasIdea:!!store.studioIdea(owner),
      origin:plans.origin(owner),latest:saved?.id===current[0]?.id,
      sources:selected?plans.sources(owner,selected.id):null,
      retests:selected?plans.retests(owner,selected):null,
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
