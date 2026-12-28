import {StudioError} from '../studio-fields.mjs';

export async function serveCels([,p,id,before],tools){
  const {request,response,store,query,page,render,reply,formData,check}=tools;
  const project=store.project(p);
  const from=query.get('from');
  if(query.size&&(!from||query.size!==1||before||request.method!=='GET'))throw new StudioError('Choose an action from this project.');
  if(request.method==='GET'){
    if(before)return reply(response,store.cels.page(p,Number(before)));
    const view=store.cels.view(p,id,from);
    const look=store.looks.current(p)?.look;
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; img-src 'self' blob:");
    return page(response,render({project,view,palette:look?.palette??[]}));
  }
  if(id||before||request.method!=='POST')throw new StudioError('Save from the drawing desk.',405);
  const {data}=await formData(request,3*1024*1024,['data']);
  let payload;
  try{payload=JSON.parse(data);}catch{throw new StudioError('Check this action.');}
  check();
  const {clip,...head}=store.cels.save(p,payload);
  return reply(response,head);
}
