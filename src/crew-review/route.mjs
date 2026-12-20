import { StudioError } from '../studio-fields.mjs';
import { practice } from './choice.mjs';

const uuid='[a-f0-9-]{36}';
export const crewReviewRoute=new RegExp(`^/studio/projects/(${uuid})/crew-review(?:/(${uuid}|${practice.map(p=>p.id).join('|')}))?$`);

export async function serveCrewReview(match,{store,request,response,page,render,redirect,query,check,formData}) {
  const [,p,id]=match;
  const desk=store.missions.crewReview;
  const base='/studio/projects/'+p;
  const root=base+'/crew-review';
  const show=item=>page(response,render({base,root,item}));
  if (request.method==='GET') {
    if (id)return show(desk.open(p,id));
    return page(response,render({base,root,listing:desk.list(p,query.get('page')??'1')}));
  }
  if (request.method!=='POST'||!id) throw new StudioError('Choose a task in this project.',405);
  const tutorial=practice.some(item=>item.id===id);
  const fields=await formData(request,6800,['stamp','role','depth',...(tutorial?[]:['why','confirm'])]);
  check();
  if(tutorial)return show(desk.tryExample(p,id,fields));
  desk.rate(p,id,fields);
  return redirect(response,root+'/'+id);
}
