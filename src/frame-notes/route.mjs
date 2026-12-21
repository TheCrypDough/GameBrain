import {StudioError} from '../studio-fields.mjs';

export async function serveFrameNotes([,p,movie,review],tools){
  const {store,libraryFiles,request,response,query,page,formData,check,render}=tools;
  const project=store.project(p),book=store.frameNotes;
  if(query.size)throw new StudioError('Choose a project video or saved review.');
  if(request.method==='GET'){
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; media-src 'self'; connect-src 'self'");
    if(!movie)return page(response,render({project,videos:book.list(p)}));
    const view=book.open(p,movie,review);
    if(!libraryFiles)throw new StudioError('Connect the project Library to watch this movie.',409);
    await libraryFiles.verify(view.file);
    check();
    return page(response,render({project,...view}));
  }
  if(request.method!=='POST'||!movie||review)throw new StudioError('Use the video to save another review.',405);
  if(!libraryFiles)throw new StudioError('Connect the project Library to save a review.',409);
  const {data}=await formData(request,2*1024*1024,['data']);
  let payload;
  try{payload=JSON.parse(data);}catch{throw new StudioError('Check your notes and try again.');}
  check();
  await libraryFiles.verify(book.file(p,movie));
  check();
  const {id}=book.save(p,movie,payload);
  return response.writeHead(201,{'Content-Type':'application/json'}).end(JSON.stringify({id}));
}
