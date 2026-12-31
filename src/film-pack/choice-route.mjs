import {choicePage} from './choice-page.mjs';
import {checkSources} from './selection.mjs';
import {StudioError} from '../studio-fields.mjs';

function invalid(){
  return new StudioError('Open a saved choice and select a film for each ending.');
}

export async function serveChoice(view,host){
  const {current,project,base,edit}=view;
  const {request,response,query,store,formData,check,page,redirect,json,nativeFilmExport}=host;
  const p=project.id;
  const id=view.detail??query.get('detail');
  if(!id||query.size!==(current?0:1))throw invalid();
  const desk=store.sceneSets;
  const row=store.library.playable.open(p,id);
  const items=()=>desk.options(p).filter(c=>c.kind==='pin'?host.libraryFiles:host.reviewMedia);
  response.setHeader('Cache-Control','private, no-store');
  if(request.method==='GET'){
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; media-src 'self'; connect-src 'self'");
    const options=items(),first=options.find(c=>c.kind==='pin'&&c.id===row.version_id);
    const history=current?desk.history(p,current.series):[];
    return page(response,choicePage(view,row,options,first,history,!!nativeFilmExport));
  }
  if(request.method!=='POST')throw new StudioError('Open this movie to play it.',405);
  const fields=await formData(request,4096,edit?['action','found','missed','title']:['action']);
  if(fields.action!=='play'&&!(edit&&fields.action==='save'))throw invalid();
  check();
  const draft=edit?desk.choiceDraft(p,id,fields):current;
  const plan=desk.plan(p,current?.id??null,draft);
  await checkSources(plan,host,check);
  if(fields.action==='save'){
    const saved=desk.save(p,current?.id??null,draft,null,id);
    return redirect(response,base+'/'+saved);
  }
  // The clip and both ending paths are reconstructed on the server.
  // Only the selected footage and public caption cues enter this preview.
  const decision=desk.decision(p,id,plan.entries);
  const urls=new Map(items().map(row=>[row.source,row.url]));
  for(const [index,key] of ['opening','found','missed'].entries()){
    const {source,event}=plan.entries[index];
    const url=urls.get(source);
    if(!url)throw new StudioError('Check the pinned media and this film version.',409);
    const {captions}=plan.sources.get(source);
    const clip=decision[key]={url,event};
    if(captions)clip.captions={language:captions.language,lines:captions.cues.map(({start,end,text})=>({startMs:start,endMs:end,text}))};
  }
  return json(response,decision);
}
