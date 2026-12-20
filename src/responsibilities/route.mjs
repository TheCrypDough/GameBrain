import { randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';

const uuid='[a-f0-9-]{36}';
export const responsibilityRoute=new RegExp(`^/studio/projects/(${uuid})/(?:responsibilities|missions/(${uuid})/responsibility)$`);

export async function serveResponsibility(match, {
  store,request,response,formData,check,render,page,redirect,libraryFiles,webBuilds,reviewMedia,query
}) {
  const [,p,m]=match;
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
