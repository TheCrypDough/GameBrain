import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {packHarbor} from './pack.mjs';

const id='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
export const harborRoute=new RegExp(`^/studio/projects/(${id})/harbor(?:/(${id})(?:/(start|build))?|/voyage/(${id})(?:/(live))?)?$`);

function number(value){
  if(!/^(?:0|[1-9]\d{0,5})$/u.test(value))throw new StudioError('Use a whole number.');
  return Number(value);
}
function helmInput(input){
  if(!['0','1'].includes(input))throw new StudioError('Choose a boat.');
  return Number(input);
}
function stateOf(round,helms){
  const {events,state}=round;
  return {events:events.map(({helm,action,at})=>({helm,action,at})),state,occupied:helms.occupied(round.id)};
}

async function live(owner,key,tools){
  const {store,request,response,formData,check,session,helms}=tools;
  const send=(data,code=200)=>response.writeHead(code,{'Content-Type':'application/json'}).end(JSON.stringify(data));
  const fields=await formData(request,512,['op'],['helm','token','action','expect','id']);
  check();
  const game=store.harbor,r=game.round(owner,key);
  const {op,token}=fields;
  const grab=Object.keys(fields).sort().join(',');
  try{
    if(op==='watch'&&grab==='op')return send(stateOf(r,helms));
    const helm=helmInput(fields.helm);
    if(op==='take'&&grab==='helm,op'){
      if(r.state.status!=='sailing')throw new StudioError('Begin a new voyage.',409);
      const lease=helms.take(key,helm,session);
      return send({...stateOf(r,helms),token:lease});
    }
    if(op==='leave'&&grab==='helm,op,token'){
      helms.release(key,helm,session,token);
      return send(stateOf(r,helms));
    }
    if(op==='stay'&&grab==='helm,op,token'){
      helms.check(key,helm,session,token);
      return send(stateOf(r,helms));
    }
    if(op==='act'&&grab==='action,expect,helm,id,op,token'){
      helms.check(key,helm,session,token);
      const result=game.act(owner,key,{id:fields.id,helm,action:fields.action,expect:number(fields.expect)});
      return send(stateOf(result,helms));
    }
    throw new StudioError('Choose a voyage action.');
  }catch(err){
    if(err instanceof StudioError&&err.status===409){
      let retained=false;
      if(token&&fields.helm!==undefined){
        try{retained=!!helms.check(key,Number(fields.helm),session,token)}catch{}
      }
      return send({...stateOf(r,helms),retained,message:err.message},409);
    }
    throw err;
  }
}

export async function serveHarbor([,owner,world,operation,voyage,isLive],tools){
  const {store,request,response,formData,check,redirect,query,render,page,webBuilds,helms}=tools;
  const base='/studio/projects/'+owner+'/harbor';
  const project=store.project(owner),game=store.harbor;
  if(project.media!=='game')throw new StudioError('Choose a game project.',409);
  if(query.size)throw new StudioError('Open one voyage.');
  if(request.method==='GET'&&!operation&&!isLive){
    const saved=voyage?game.round(owner,voyage):null;
    const versions=saved?[]:game.history(owner);
    const selected=saved?saved.world:world?game.open(owner,world):versions[0];
    const built=selected&&game.built(owner,selected.id);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; style-src-attr 'none'");
    return page(response,render({project,base,versions,selected,round:saved&&{id:voyage,...stateOf(saved,helms)},
      rounds:selected&&!saved?game.rounds(owner,selected.id):[],canBuild:!!webBuilds,built,
      next:randomUUID(),start:randomUUID()}));
  }
  if(request.method==='POST'){
    if(isLive)return live(owner,voyage,tools);
    if(!world&&!voyage){
      const {id,parent,title,west,east,seed,tide,light}=await formData(request,3400,
        ['id','parent','title','west','east','seed','tide','light']);
      check();
      const record=game.save(owner,{id,parent:parent||null,config:{title,west,east,seed:number(seed),tide:number(tide),light}});
      return redirect(response,base+'/'+record.id);
    }
    if(operation==='start'){
      const {key}=await formData(request,120,['key']);
      check();
      const run=game.launch(owner,world,key);
      return redirect(response,base+'/voyage/'+run.id);
    }
    if(operation==='build'){
      if(!webBuilds)throw new StudioError('Enable local web builds on this Studio host.',409);
      const {solo}=await formData(request,64,['solo']);
      check();
      if(solo!=='yes')throw new StudioError('Confirm the solo version.');
      const saved=game.open(owner,world);
      const prior=game.built(owner,world);
      if(prior)await webBuilds.verify(store.revisionWebBuild(owner,prior).build);
      const revision=prior||await packHarbor(saved.config,webBuilds,build=>{
        check();
        return game.build(owner,world,build);
      });
      check();
      return redirect(response,'/studio/projects/'+owner+'/revisions/'+revision+'/play');
    }
  }
  throw new StudioError('Choose a harbor or a saved voyage.',405);
}
