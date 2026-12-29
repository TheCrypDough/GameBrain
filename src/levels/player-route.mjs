import {StudioError} from '../studio-fields.mjs';
import {castingOptions} from './actor.mjs';

export async function servePlayer(p,project,tools){
  const {request,response,store,query,page,render,reply,formData,check}=tools;
  const book=store.players;
  const designer=query.get('designer'),workflow=query.get('from');
  if(request.method==='GET'){
    if(query.has('morePlayers'))return reply(response,book.choices(p,Number(query.get('morePlayers'))));
    if(query.has('actions')){
      const source=book.open(p,query.get('actions'));
      return reply(response,castingOptions(store,p,source.actor));
    }
    if(designer==='')throw new StudioError('Open a player from this project.');
    const view=book.view(p,designer==='new'?null:designer,workflow);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'");
    return page(response,render({project,view:{performance:view}}));
  }
  if(request.method!=='POST'||designer!=='new')throw new StudioError('Save from the player desk.',405);
  const {data}=await formData(request,8192,['data']);
  let body;
  try{body=JSON.parse(data);}catch{throw new StudioError('Check the player settings.');}
  check();
  const saved=book.save(p,body);
  return reply(response,{id:saved.id},201);
}
