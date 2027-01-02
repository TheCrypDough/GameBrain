import {authorStory} from '../worlds/preview-route.mjs';
import {draftCue,fromPin,includesCue} from './from-pin.mjs';
import {StudioError} from '../studio-fields.mjs';

export async function takeRoute([,p,board,version,shot,id,action],tools){
  const {store,request,response,query,page,render,formData,check,redirect,libraryFiles}=tools;
  const project=store.project(p),takes=store.takes;
  const root='/studio/projects/'+p,base=root+'/content/takes';
  if(action==='story'&&(request.method==='GET'||query.size))return authorStory(p,id,tools);
  if(action==='rehearse'||action==='story'){
    if(!tools.trial)throw new StudioError('Connect the Library and local render host to play a take.',409);
    return tools.trial(p,id,tools,action==='story');
  }
  const anchor=board?{board,version:Number(version),shot}:null;
  const path=board?base+'/'+board+'/'+version+'/'+shot:base;
  const back=row=>base+'/'+row.board+'/'+row.version+'/'+row.shot+'#take-'+row.id;
  const available=!!libraryFiles?.checkFootage;
  if(request.method==='GET'&&board&&!id&&query.size===1&&query.has('crew')){
    return tools.reply(response,takes.replies(p,anchor,query.get('crew')));
  }
  const linked=query.has('from')&&!id;
  const cue=query.has('take');
  if(linked&&(!available||cue&&(!board||request.method!=='GET')))
    throw new StudioError('Open this moment from the private Library.',409);
  const source=linked?fromPin(store,p,query):null;
  if(!linked&&query.size&&!(request.method==='GET'&&board&&query.size===1&&(query.get('reference')||query.get('finish'))))
    throw new StudioError('Choose one shot and one reference set.');
  if(request.method==='GET'&&!id){
    const data=board?takes.open(p,anchor,query.get('reference'),query.get('finish')):takes.index(p);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; media-src 'self'; script-src 'self'; connect-src 'self'"+(tools.trial?"; frame-src 'self'":''));
    const suggestion=cue?draftCue(data.rows,anchor,source,query.get('take')):null;
    return page(response,render({...data,root,base,path,project,available,canTry:!!tools.trial,source:cue?null:source,suggestion}));
  }
  if(request.method==='POST'&&source&&!board){
    const fields=await formData(request,20000,['requestId','title','format','intent','name','picture']);
    check();
    store.library.videoSource(p,source.clip);
    const b=store.storyboards.create(p,fields,null,false,{title:fields.name,picture:fields.picture});
    const first=store.storyboards.get(p,b,1).shots[0];
    return redirect(response,base+'/'+b+'/1/'+first.id+'?from='+source.token+'#log');
  }
  if(request.method!=='POST'||!board&&!id)throw new StudioError('Use the take log to continue.',405);
  const verify=(...args)=>libraryFiles.checkFootage(...args);
  if(action==='review'){
    const fields=await formData(request,10000,['request','expected','decision','mark','note']);
    check();
    return redirect(response,back(takes.review(p,id,fields)));
  }
  if(!available)throw new StudioError('Connect the private Library on this host first.',409);
  if(action==='place'){
    const fields=await formData(request,512,['request','review','expected']);
    check();
    const used=await takes.place(p,id,fields,verify,check);
    return redirect(response,root+'/content/storyboards/'+used.board+'/'+used.version+'#shot-'+used.shot);
  }
  const fields=await formData(request,20000,['request','reference','file','stage','start','end','delta'],['finish']);
  check();
  const row=await takes.log(p,anchor,fields,verify,check);
  const url=includesCue(row,source)&&!row.review?
    path+'?from='+source.token+'&take='+row.id+'#take-'+row.id:back(row);
  return redirect(response,url);
}
