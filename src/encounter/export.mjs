import {StudioError,required} from '../studio-fields.mjs';
import {defaultFigure,readFigure} from '../figure/recipe.mjs';
import {standalone} from '../figure/portable.mjs';
import {encounterContent} from './page.mjs';
import {readEncounter} from './rules.mjs';

// The exported game has no route back to Studio. Even its title is
// derived from a known creature, not the private name of the take.
export function encounterHTML(settings,actor){
  const data=readEncounter(settings),player={...readFigure(actor??defaultFigure),name:'Player'};
  data.title=data.creature;
  return standalone('encounter',escape=>encounterContent({view:{data,player},portable:true},escape));
}

export async function exportEncounter(p,id,action,tools){
  const {request,response,store,formData,reply,check,webBuilds}=tools;
  const download=action==='play.html';
  if(request.method!==(download?'GET':'POST'))throw new StudioError('Use the controls on a saved encounter.',405);
  const saved=store.encounters.open(p,id);
  const game=()=>encounterHTML(saved.data,saved.actor?store.actors.open(p,saved.actor).data:null);
  if(download){
    const content=Buffer.from(await game());
    check();
    response.setHeader('Content-Type','text/html; charset=utf-8');
    response.setHeader('Content-Disposition','attachment; filename="GameBrain-encounter.html"');
    response.setHeader('Content-Length',content.length);
    return response.end(content);
  }
  if(!webBuilds)throw new StudioError('Enable browser builds on this Studio host.',409);
  const {data}=await formData(request,2048,['data']);
  let body;
  try{body=JSON.parse(data);}catch{throw new StudioError('Give the revision a name.');}
  if(!body||Object.keys(body).length!==1||typeof body.label!=='string'||!body.label.isWellFormed()||/\p{Cc}/u.test(body.label))
    throw new StudioError('Give the revision a short name on one line.');
  const label=required(body.label,'Revision name',80);
  check();
  const prior=store.encounters.built(p,id);
  if(prior){
    const previous=store.revisionWebBuild(p,prior);
    if(previous.label!==label)throw new StudioError('This version has a build. Reopen it from the encounter.',409);
    await webBuilds.verify(previous.build);
    check();
    return reply(response,{id:prior});
  }
  const content=Buffer.from(await game());
  check();
  const revision=await webBuilds.assemble([{path:'index.html',content}],build=>{
    check();
    return store.encounters.build(p,id,label,build);
  });
  return reply(response,{id:revision},201);
}
