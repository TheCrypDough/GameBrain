import { randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';

const uuid='[a-f0-9-]{36}';
export const responsibilityRoute=new RegExp(`^/studio/projects/(${uuid})/(?:responsibilities|missions/(${uuid})/responsibility(?:/(leads)(?:/(${uuid}))?)?)$`);

export async function serveResponsibility(match, {
  store,request,response,formData,check,render,page,redirect,libraryFiles,webBuilds,reviewMedia,query,runner,dispatch
}) {
  const [,p,m,leads,id]=match;
  if (leads) return serveLeads({p,m,id,duty:'/studio/projects/'+p+'/missions/'+m+'/responsibility',
    store,request,response,formData,check,render,page,redirect,query,dispatch,runner});
  const base='/studio/projects/'+p;
  const project=store.project(p);
  const crew=store.missions.responsibilities;
  const link=id=>base+'/missions/'+id+'/responsibility';
  if (request.method==='GET') {
    const number=query.get('page')??'1';
    const item=m?crew.open(p,m,number):null;
    const index=m?null:crew.list(p,number);
    const pins=item?.contract?[]:store.library.projectAssets(p).map(({title,label,version_id})=>({title,label,version_id}));
    return page(response,render({base,project,item,index,pins,link,next:randomUUID()}));
  }
  if (request.method!=='POST') throw new StudioError('Open a crew responsibility to continue.',405);
  const fields=await formData(request,15000,['action'],[
    'stamp','id','title','lead','outcome','success','trigger','notices','days','evidence','confirm','note'
  ]);
  check();
  if (fields.action==='assign') {
    if (fields.evidence?.startsWith('asset/')) {
      fields.version=fields.evidence.slice(6);
      fields.evidence='asset';
    }
    const id=crew.assign(p,{...fields,mission:m});
    return redirect(response,link(id));
  }
  if (!m) throw new StudioError('Open the responsibility first.',404);
  if (['pause','resume','renew'].includes(fields.action)) crew.change(p,m,fields);
  else await crew.check(p,m,fields,{confirm:check,libraryFiles,webBuilds,reviewMedia});
  return redirect(response,link(m)+'#status');
}

async function serveLeads({p,m,id,duty,store,request,response,formData,check,render,page,redirect,query,dispatch,runner}) {
  const desk=store.missions.twoLeads;
  const root=duty+'/leads';
  const target=id?root+'/'+id:root;
  if (request.method==='GET') {
    const view=desk.open(p,m,id,query.get('page')??'1');
    const available=(view.settings?.plans??[]).map(({model})=>
      Boolean(runner?.validateTask&&(runner.specialistTextConfigured??runner.localTextConfigured)&&
        (runner.roleModelAvailable?.(model)??(!runner.needsRoleModel||model))));
    return page(response,render({duty,root,target,view,dispatch,available,base:'/studio/projects/'+p,next:randomUUID()}));
  }
  if (request.method!=='POST') throw new StudioError('Open a brief to continue.',405);
  const f=await formData(request,23000,['action','stamp'],id?[
    'first','second','source','arepeated','ainvented','atest','brepeated','binvented','btest','note','allow'
  ]:['id','other','checkpoint','correction','approved']);
  check();
  if (!id && f.action==='save') return redirect(response,root+'/'+desk.save(p,m,f));
  if (!id) throw new StudioError('Choose a saved brief first.',404);
  if (f.action==='practice') {
    desk.practice(p,m,id,f);
    return redirect(response,target+'#exercise');
  }
  if (f.action==='assess') {
    desk.assess(p,m,id,f);
    return redirect(response,target+'#'+f.source);
  }
  if (f.action==='draft') {
    if (!dispatch || !runner?.validateTask || !(runner.specialistTextConfigured??runner.localTextConfigured)) {
      throw new StudioError('Named specialist planning is unavailable on this host.',409);
    }
    const mission=desk.draft(p,m,id,f,(task,input)=>runner.validateTask(task,input));
    return redirect(response,'/studio/projects/'+p+'/missions/'+mission);
  }
  throw new StudioError('Choose an action on this brief.');
}
