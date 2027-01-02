import {StudioError} from '../studio-fields.mjs';

export async function matchRoute([,p,id,v],tools){
  const {store,request,response,query,formData,render,page,check,redirect,libraryFiles}=tools;
  const root='/studio/projects/'+p,base=root+'/content/matches',project=store.project(p);
  const version=Number(v),path=id?base+'/'+id+'/'+v:base;
  if(request.method==='POST'&&id&&!query.size){
    const fields=await formData(request,12288,['request','intent','reason','picks','prior','earlier','later','asset'],['watch']);
    check();
    const note=store.matches.save(p,id,version,fields);
    const choices=fields.picks.split(',').map(value=>'set='+value);
    return redirect(response,path+'?'+choices.join('&')+'#decision-'+note);
  }
  if(request.method!=='GET')throw new StudioError('Open a shot comparison to continue.',405);
  if(id&&query.size===1&&query.has('crew')){
    const note=query.get('crew');
    const rows=store.matches.replies(p,note,id,version,project.media==='game');
    return tools.reply(response,{id:note,rows});
  }
  const picks=query.getAll('set');
  const use=query.get('use');
  if((query.has('use')?(!id||query.size!==1||!use):picks.length!==query.size)||(!id&&picks.length))throw new StudioError('Choose the reference sets from one board.');
  const data=id?store.matches.open(p,id,version,picks.length?picks:undefined,use):store.matches.index(p);
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; img-src 'self'; script-src 'self'; connect-src 'self'; media-src 'self'");
  return page(response,render({...data,root,base,path,project,canPlace:!!libraryFiles?.checkFootage,available:!!libraryFiles}));
}
