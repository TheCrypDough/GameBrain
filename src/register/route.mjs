import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';

export async function registerRoute([,p,id,action],tools){
  const {store,request,response,page,redirect,check,render,formData,libraryFiles}=tools;
  const project=store.project(p),register=store.assetRegister;
  const root='/studio/projects/'+p,base=root+'/content/register';
  if(request.method==='POST'&&!id){
    const fields=await formData(request,8192,['request','mode','prior','role','name','state','file','cue']);
    check();
    const saved=register.save(p,fields.file==='plan'?{...fields,file:''}:fields);
    return redirect(response,base+'/'+saved.id+'#selected');
  }
  if(request.method!=='GET')throw new StudioError('Method not allowed.',405);
  const selected=id?register.get(p,id):null;
  const history=selected?register.history(p,id):[];
  if(action&&id!==history[0].id)throw new StudioError('Choose a current entry before editing.',409);
  const pins=store.references.pins(p);
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; img-src 'self'; media-src 'self'");
  return page(response,render({project,root,base,selected,history,mode:action??'add',pins,preview:!!libraryFiles,
    rows:register.list(p),uses:register.uses(p),request:randomUUID()}));
}
