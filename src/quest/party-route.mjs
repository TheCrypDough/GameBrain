import {settings} from './party-roles.mjs';
import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';

const id='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
export const partyRoute=new RegExp(`^/studio/projects/(${id})/parties/(quest|play|work|review)/(${id})(?:/(live|[1-9][0-9]{0,15}))?$`);

function snapshot(room,seats){
  const {id,group,step,feed}=room;
  return {group,step,feed,occupied:seats.occupied(id,group.heroes.length)};
}
async function live(p,id,tools){
  const {store,request,response,formData,check,session,seats}=tools;
  const send=(data,status=200)=>response.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(data));
  const fields=await formData(request,512,['op'],['seat','token','expect','message','action']);
  check();
  const parties=store.parties,room=parties.open(p,id);
  const {op,token,action,message}=fields;
  const args=Object.keys(fields).sort().join(',');
  if(op==='watch'&&args==='op')return send(snapshot(room,seats));
  if(!/^[0-3]$/u.test(fields.seat)||Number(fields.seat)>=room.group.heroes.length)
    throw new StudioError('Choose a seat in this party.');
  const seat=Number(fields.seat);
  let retained=false;
  try{
    if(op==='take'&&args==='op,seat'){
      const lease=seats.take(id,seat,session,room.rules.hold*1000);
      return send({...snapshot(room,seats),token:lease});
    }
    if(op==='release'&&args==='op,seat,token'){
      seats.release(id,seat,session,token);
      return send(snapshot(room,seats));
    }
    if(op==='stay'&&args==='op,seat,token'){
      seats.check(id,seat,session,token);
      return send(snapshot(room,seats));
    }
    if(op==='move'&&args==='action,expect,message,op,seat,token'&&/^(?:0|[1-9][0-9]{0,3})$/u.test(fields.expect)){
      seats.check(id,seat,session,token);
      retained=true;
      const result=parties.act(p,id,{seat,action,message,expect:Number(fields.expect)});
      return send(snapshot(result,seats));
    }
  }catch(error){
    if(error instanceof StudioError&&error.status===409)
      return send({...snapshot(room,seats),retained,notice:error.message},409);
    throw error;
  }
  throw new StudioError('Choose a party action.');
}

export async function serveParty([,p,mode,id,part],tools){
  const {store,request,response,formData,check,page,render,redirect,query,seats}=tools;
  if(mode==='review'&&!part&&request.method==='GET'){
    let through=null,point=null;
    if(query.size){
      if(query.size!==2||!['move','through'].every(k=>/^(?:0|[1-9][0-9]{0,3})$/u.test(query.get(k))))
        throw new StudioError('Choose one move within the recording.');
      through=Number(query.get('through'));point=Number(query.get('move'));
    }
    const base='/studio/projects/'+p+'/parties';
    const record=store.parties.recording(p,id,through,point);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; style-src-attr 'none'");
    return page(response,render({project:store.project(p),base,record}));
  }
  const from=query.get('from');
  if(query.size&&(mode!=='quest'||request.method!=='GET'||query.size!==1||!from))
    throw new StudioError('Choose one private party.');
  const base='/studio/projects/'+p+'/parties';
  const parties=store.parties;
  if(request.method==='POST'){
    if(mode==='play'&&part==='live')return live(p,id,tools);
    if(mode==='work'&&!part){
      const {key}=await formData(request,125,['key']);
      check();
      const level=parties.starter(p,id,key);
      return redirect(response,base+'/quest/'+level.id+'?from='+id);
    }
    if(mode==='quest'&&!part){
      const fields=await formData(request,3200,['key','size'],['workflow','sources','stock','share','tie','hold','feed','probe']);
      check();
      if(!/^[234]$/u.test(fields.size))throw new StudioError('Choose two, three or four seats.');
      let proposal;
      if(Object.keys(fields).length>2){
        const data={};
        for(const [key,[label,values]] of Object.entries(settings)){
          data[key]=values.find(v=>String(v)===fields[key]);
          if(data[key]===undefined)throw new StudioError('Choose '+label+'.');
        }
        let sources;
        try{sources=JSON.parse(fields.sources);}catch{throw new StudioError('Check the party credits.');}
        proposal={workflow:fields.workflow||null,sources,data};
      }
      const room=parties.create(p,id,fields.key,Number(fields.size),proposal);
      return redirect(response,base+'/play/'+room.id);
    }
  }
  if(request.method==='GET'){
    const project=store.project(p);
    if(mode==='work'&&part!=='live'){
      const menu=parties.menu(p,id,part?Number(part):undefined);
      return page(response,render({project,base,menu,next:randomUUID()}));
    }
    if(mode==='quest'&&part!=='live'){
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
        "; script-src 'self'; connect-src 'self'");
      const view=parties.history(p,id,part?Number(part):undefined);
      return page(response,render({project,base,next:randomUUID(),crew:parties.source(p,from),...view}));
    }
    if(mode==='play'&&!part){
      const room=parties.open(p,id);
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
        "; script-src 'self'; connect-src 'self'; style-src-attr 'none'");
      return page(response,render({project,base,saved:room.saved,room,live:snapshot(room,seats)}));
    }
  }
  throw new StudioError('Choose a private party.',405);
}
