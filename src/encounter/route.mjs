import {exportEncounter} from './export.mjs';
import {options} from './rules.mjs';
import {StudioError} from '../studio-fields.mjs';

export async function serveEncounter([,p,id,action,before],tools){
  const {request,response,store,query,page,render,reply,formData,check}=tools;
  const project=store.project(p);
  const actor=query.get('actor'),workflow=query.get('from');
  const guard=query.get('guard');
  if(guard!==null){
    if(request.method!=='GET'||!id||before||action||query.size!==1||!options.guard[1].map(String).includes(guard))
      throw new StudioError('Choose a guard window for this saved encounter.');
  }else if(query.size&&(request.method!=='GET'||id||before||query.size!==Number(actor!==null)+Number(workflow!==null)))
    throw new StudioError('Choose an actor or an encounter workflow.');
  if(action)return exportEncounter(p,id,action,tools);
  if(request.method==='GET'){
    if(before)return reply(response,store.encounters.page(p,Number(before)));
    const view=store.encounters.view(p,id,actor,workflow);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'");
    view.built=id?store.encounters.built(p,id):null;
    view.canBuild=!!tools.webBuilds;
    if(guard!==null)view.alternative=Number(guard);
    if(id)view.runs=store.replays.history(p,id);
    return page(response,render({project,view}));
  }
  if(request.method!=='POST'||id||before)throw new StudioError('Save a draft in Encounter Studio.',405);
  const {data}=await formData(request,12288,['data']);
  let body;
  try{body=JSON.parse(data);}catch{throw new StudioError('Check the encounter settings.');}
  check();
  const saved=store.encounters.save(p,body);
  return reply(response,{id:saved.id,version:saved.version},201);
}
