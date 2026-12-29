import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {fieldList} from '../workspace/contribution.mjs';
import {craftId} from '../workspace/crafts/index.mjs';
import {workflows} from '../workspace/workflows.mjs';
import {identify,transfer} from './media.mjs';

const key='designsheet',group=workflows.get(key);

// Only the matching, validated crafts in this project. No prompt, file
// location, discussion, provider details or other assignment travels here.
function directions(store,p,from,pinned){
  const {entry,threads}=store.workflows.details(p,from);
  if(entry.plan.key!==key)throw new StudioError('Open a visual development workflow in this project.',409);
  const roles=new Set(group.jobs.map(([role])=>role));
  const runs=[];
  if(pinned&&!threads.some(t=>t.mission===pinned))
    threads.push(...store.workflows.details(p,from,pinned).threads);
  for(const thread of threads){
    if(!thread.mission)continue;
    const people=[];
    for(const task of thread.tasks){
      const {contribution,role}=task;
      if(!contribution||!roles.has(role)||contribution.shape!==craftId(role))continue;
      const fields=fieldList(contribution.shape).map(([id,label])=>({
        label,value:contribution.fields[id],fixed:!!contribution.held?.includes(id)
      }));
      const received=task.sources?.filter(r=>r.fixed).map(({author,label,value})=>({author,label,value}));
      people.push({role,fields,received});
    }
    if(people.length)runs.push({id:thread.mission,people});
  }
  return {id:from,version:entry.version,runs};
}

function available(store,p,previous){
  const {before,rows}=store.actors.page(p,previous);
  return {before,rows:rows.map(({id,name,version})=>({id,name,version}))};
}

export async function serveSheets([,p,save,id,source],tools){
  const {store,request,response,query,libraryFiles,render,page}=tools;
  const project=store.project(p);
  if(save||source)return transfer(p,id,tools);
  if(id&&query.size)throw new StudioError('Open a saved sheet without new options.');
  if(request.method!=='GET')throw new StudioError('Open Design sheets in the project.',405);
  if(query.size===1&&query.has('actor')){
    const selected=store.actors.open(p,query.get('actor'));
    const {name,...data}=selected.data;
    return tools.reply(response,{data});
  }
  if(query.size===1&&(query.has('earlier')||query.has('before'))){
    const value=query.get('earlier')??query.get('before');
    if(!/^[1-9][0-9]{0,15}$/u.test(value)||!Number.isSafeInteger(Number(value)))
      throw new StudioError('Choose an earlier performance.');
    return tools.reply(response,query.has('before')?store.designSheets.page(p,Number(value)):
      available(store,p,Number(value)));
  }
  const record=id?store.designSheets.open(p,id):null;
  const from=record?.workflow??query.get('from');
  if(query.size&&(query.size!==1||!from||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(from)))
    throw new StudioError('Choose one visual development workflow.');
  const artists=group.jobs.map(([role,job])=>({role,name:findSpecialist(role).name,job}));
  const crew=from?directions(store,p,from,record?.mission):null;
  const imageOptions=libraryFiles?store.coverTrials.options(p):[];
  const latest=store.looks.current(p);
  const select=row=>row&&{id:row.id,version:row.version,name:row.look.name,grade:row.look.grade,palette:row.look.palette};
  const active=select(latest);
  const pinned=record?.look?select(store.looks.open(p,record.look)):null;
  const saved=record?{...identify(record),mission:record.mission,settings:record.settings}:null;
  const archive={saved,pinned,recent:store.designSheets.page(p),enabled:!!libraryFiles};
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; connect-src 'self'; img-src 'self' blob:");
  return page(response,render({project,artists,crew,active,archive,imageOptions,performers:available(store,p)}));
}
