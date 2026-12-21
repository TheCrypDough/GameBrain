import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';

export async function serveCoverTrials([,p,id],tools){
  const {store,libraryFiles,request,response,query,formData,check,page,render}=tools;
  const project=store.project(p),book=store.coverTrials;
  if(query.size)throw new StudioError('Open a cover comparison inside this project.');
  if(!libraryFiles)throw new StudioError('Connect this Studio Library first.',409);
  async function verify(cards){
    const seen=new Set();
    for(const [i,image] of book.files(p,cards).entries()){
      if(seen.has(image.id))continue;
      try{await libraryFiles.readImage(image);}
      catch(e){
        if(e instanceof StudioError)throw new StudioError('Check the original Library file for option '+String.fromCharCode(65+i)+'.',409);
        throw e;
      }
      seen.add(image.id);
    }
    check();
  }
  if(request.method==='GET'){
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; img-src 'self'");
    if(id)await verify(book.open(p,id).cards);
    const trial=id?book.open(p,id):null;
    const from=trial&&store.frameNotes.chosenFrame(p,trial);
    return page(response,render({project,trial,from,images:book.options(p),
      history:book.list(p),next:randomUUID()}));
  }
  if(request.method!=='POST'||id)throw new StudioError('Save the choice as a new comparison.',405);
  const {data}=await formData(request,32768,['data']);
  let value;
  try{value=JSON.parse(data);}catch{throw new StudioError('Check your comparison.');}
  check();
  await verify(value?.cards);
  const saved=book.save(p,value);
  return response.writeHead(201,{'Content-Type':'application/json'}).end(JSON.stringify({id:saved.id}));
}
