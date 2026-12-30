import {StudioError} from '../studio-fields.mjs';

export async function serveDirectorCue(p,id,{store,request,response,query,formData,check,reply,page,render}){
  if(query.size)throw new StudioError('Choose one Director rehearsal.');
  const project=store.project(p);
  if(id){
    if(request.method!=='GET')throw new StudioError('Open the saved rehearsal.',405);
    const link=store.directorCues.open(p,id);
    const chapter=store.manuscript.open(p,link.take.passage.revision);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
    return page(response,render({project,base:'/studio/projects/'+p+'/story-lab',link,chapter}));
  }
  if(request.method!=='POST')throw new StudioError('Choose a frame in a linked storyboard.',405);
  const {data}=await formData(request,4900,['data']);
  let input;
  try{input=JSON.parse(data);}catch{throw new StudioError('Choose a frame and an approved scene.');}
  check();
  const link=store.directorCues.save(p,input);
  return reply(response,{id:link.id});
}
