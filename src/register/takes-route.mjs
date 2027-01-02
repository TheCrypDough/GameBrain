import {StudioError} from '../studio-fields.mjs';

export async function takeRoute([,p,board,version,shot,id,action],tools){
  const {store,request,response,query,page,render,formData,check,redirect,libraryFiles}=tools;
  const project=store.project(p),takes=store.takes;
  const root='/studio/projects/'+p,base=root+'/content/takes';
  const anchor=board?{board,version:Number(version),shot}:null;
  const path=board?base+'/'+board+'/'+version+'/'+shot:base;
  const back=row=>base+'/'+row.board+'/'+row.version+'/'+row.shot+'#take-'+row.id;
  const available=!!libraryFiles?.checkFootage;
  if(query.size&&!(request.method==='GET'&&board&&query.size===1&&(query.get('reference')||query.get('finish'))))
    throw new StudioError('Choose one shot and one reference set.');
  if(request.method==='GET'&&!id){
    const data=board?takes.open(p,anchor,query.get('reference'),query.get('finish')):takes.index(p);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; media-src 'self'; script-src 'self'; connect-src 'self'");
    return page(response,render({...data,root,base,path,project,available}));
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
  return redirect(response,back(await takes.log(p,anchor,fields,verify,check)));
}
