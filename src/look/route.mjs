import {StudioError} from '../studio-fields.mjs';

export async function serveLook([,p,version,entry,before],tools){
  const {request,response,store,libraryFiles,query,page,render,reply,check,formData}=tools;
  const project=store.project(p),book=store.looks;
  if(query.size)throw new StudioError('Open a look from the project.');
  if(request.method==='GET'){
    if(entry)return reply(response,book.open(p,entry));
    if(before)return reply(response,book.page(p,Number(before)));
    const view=book.view(p,version);
    const images=libraryFiles?store.coverTrials.options(p):[];
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; img-src 'self' blob:; media-src blob:");
    return page(response,render({project,view,images}));
  }
  if(version||entry||before||request.method!=='POST')throw new StudioError('Save as a new look.',405);
  const {data}=await formData(request,16384,['data']);
  let payload;
  try{payload=JSON.parse(data);}catch{throw new StudioError('Check the visual direction.');}
  check();
  return reply(response,book.save(p,payload));
}
