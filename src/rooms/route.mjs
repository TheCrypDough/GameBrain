import { StudioError } from '../studio-fields.mjs';

const uid='[a-f0-9-]{36}';
export const roomRoute=new RegExp(`^/studio/projects/(${uid})/places/(design|${uid})/layout(?:/(${uid}))?$`);

export async function serveRoom([,p,key,id],{store,formData,request,response,check,page,render}){
  const project=store.project(p),rooms=store.library.places.rooms;
  const base='/studio/projects/'+p+'/places';
  const site=rooms.scope(p,key),path=base+'/'+key+'/layout';
  function data(value,status=200){
    response.writeHead(status,{'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify(value));
  }
  if(request.method==='POST'&&!id){
    try{
      const {parent,record}=await formData(request,2*1024*1024,['parent','record']);
      check();
      return data({version:rooms.save(p,key,parent,record),history:rooms.history(p,key)});
    }catch(e){
      if(!(e instanceof StudioError))throw e;
      return data({error:e.message},e.status);
    }
  }
  if(request.method!=='GET')throw new StudioError('Open a room plan.',405);
  if(id)return data(rooms.latest(p,key,id));
  const pictures=rooms.sources(p,key).map(v=>({pin:v.version,role:v.role,title:v.note||v.title,
    url:'/studio/library/assets/'+v.asset_id+'/versions/'+v.version+'/preview'}));
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
    "; script-src 'self'; img-src 'self'; connect-src 'self'; style-src-attr 'none'");
  return page(response,render({site,project,path,back:site?base+'/'+key:base,
    state:{pictures,version:rooms.latest(p,key),history:rooms.history(p,key),practice:!site}}));
}
