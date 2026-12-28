import {StudioError} from '../studio-fields.mjs';
import {defaultFigure} from '../figure/recipe.mjs';

function selection(query,name){
  const value=query.get(name);
  if(!query.size)return null;
  if(query.size!==1||!value||!/^(?:0|[1-9]\d{0,14})$/u.test(value))throw new StudioError('Choose a recorded moment.');
  return Number(value);
}

export async function serveReplay([,p,take,id,action],tools){
  const {request,response,store,query,check,page,formData,render,reply}=tools;
  const project=store.project(p),replays=store.replays;
  if(request.method==='GET'&&!action){
    if(!id){
      store.encounters.open(p,take);
      return reply(response,replays.history(p,take,selection(query,'before')??undefined));
    }
    const {summary,data,game,reviews}=replays.open(p,take,id);
    const tick=selection(query,'tick')??0;
    if(tick>data.last)throw new StudioError('Choose a moment inside the run.');
    const player=game.actor?store.actors.open(p,game.actor).data:defaultFigure;
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; img-src 'self' blob:");
    return page(response,render({project,summary,data,game,player,reviews,tick}));
  }
  if(request.method!=='POST'||query.size||!!id!==!!action)throw new StudioError('Use the saved playtest controls.',405);
  const {data}=await formData(request,action?1024:24576,['data']);
  let body;
  try{body=JSON.parse(data);}catch{throw new StudioError('Check the recorded controls.');}
  check();
  return reply(response,{id:action?replays.prepare(p,take,id,body):replays.save(p,take,body)},201);
}
