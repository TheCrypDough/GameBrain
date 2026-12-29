import {readMultipartForm} from '../multipart-form.mjs';
import {required,StudioError} from '../studio-fields.mjs';
import {maxBytes,inspectMix} from './pcm.mjs';
export {inspectMix};

const moviePrint=async(p,{store,libraryFiles,filmPrinter,formData,request,response,check})=>{
  if(!filmPrinter?.soundMovie)throw new StudioError('Enable local film printing on this Studio host.',409);
  const data=await formData(request,1024,['movie','mix','frames','fps']);
  if(!/^[1-9]\d{0,3}$/u.test(data.frames)||!/^[1-9]\d?$/u.test(data.fps))
    throw new StudioError('Choose a whole frame count and frame rate.');
  const frames=Number(data.frames),fps=Number(data.fps);
  const sources=()=>({
    movie:store.library.videoSource(p,data.movie),
    mix:store.library.soundEditSource(p,data.mix)
  });
  const originals=sources(),stop=new AbortController();
  const cancel=()=>stop.abort();
  response.once('close',cancel);
  try{
    const pinned=await filmPrinter.soundMovie({libraryFiles,...originals,frames,fps,signal:stop.signal,check,
      save:async file=>{
        const [saved]=await libraryFiles.retainGeneratedFiles([file],([copy])=>{
          check();
          return [store.library.saveSoundMovie(p,{...sources(),frames,fps},copy)];
        });
        return saved;
      }});
    await libraryFiles.verify(store.library.version(pinned.assetId,pinned.versionId));
    check();
    return response.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(pinned));
  }finally{
    response.off('close',cancel);
  }
};

const target=version=>'/studio/library/assets/'+version.asset_id+'/versions/'+version.version_id+'/preview';
const clip=v=>({id:v.version_id,name:v.title+' · '+v.label,url:target(v),bytes:v.size});
const team=[
  ['supervising-sound-editor','Spot the turn'],['dialogue-editor','Protect the voice'],
  ['adr-supervisor','Consider a pickup'],['foley-artist','Place the contact'],
  ['spatial-audio-designer','Move the listener'],['audio-mixer','Compare the balance']
];

export function soundCrew(store,p,id){
  if(!id||!/^[a-f0-9-]{36}$/u.test(id))throw new StudioError('Choose a sound editorial workflow.');
  const {entry,threads}=store.workflows.details(p,id);
  if(entry.plan.key!=='soundpost')throw new StudioError('Choose a sound editorial workflow.',409);
  const groups=[];
  for(const {mission,state,tasks} of threads){
    if(!mission||state!=='ready'||tasks.some(t=>t.state!=='completed'))continue;
    const seats=team.map(([role])=>tasks.find(t=>t.role===role&&t.contribution?.shape==='craft-'+role));
    if(seats.some(t=>!t))continue;
    groups.push(seats.map(({specialist,contribution:c},i)=>({
      role:specialist,step:team[i][1],lines:Object.entries(c.fields).filter(([k])=>k!=='handoff')
        .map(([k,value])=>({value,fixed:!!c.held?.includes(k),review:k==='check'}))
    })));
  }
  return {id,groups};
}

export async function serveSoundEdit(match,context){
  const {store,libraryFiles,filmPrinter,request,response,query,page,render,check}=context;
  const [,p,save]=match;
  const project=store.project(p);
  if(request.method==='GET'&&!save){
    const team=query.has('from')?soundCrew(store,p,query.get('from')):null;
    const audio=store.content.filmScores(p).map(clip);
    const video=store.library.videoSources(p).map(clip);
    let guide=null;
    if(query.has('movie')){
      const id=query.get('movie');
      guide=video.find(v=>v.id===id);
      if(!guide)throw new StudioError('Pin that movie to this project first.',409);
    }
    response.setHeader('Permissions-Policy','microphone=(self), camera=(), display-capture=()');
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; worker-src 'self'; media-src 'self' blob:; connect-src 'self'");
    return page(response,render({project,team,audio,video,guide,levels:store.levels.page(p).rows,canPin:!!libraryFiles,canPrint:!!filmPrinter?.soundMovie}));
  }
  if(request.method!=='POST'||!save)throw new StudioError('Open Sound edit in this project.',405);
  if(!libraryFiles)throw new StudioError('Connect Library storage first.',409);
  if(save==='print')return moviePrint(p,context);
  const form=await readMultipartForm(request,{fileLimit:maxBytes,wrongForm:'Choose a sound edit.',
    tooLarge:'Keep the mix within 30 seconds.',unreadable:'Read the mix again.'});
  const audio=form.get('mix');
  if([...form.keys()].length!==2||!form.has('title')||audio?.type!=='audio/wav'||audio.size>maxBytes)
    throw new StudioError('Send one mix and its title.');
  const title=required(form.get('title'),'Mix title',100);
  const bytes=Buffer.from(await audio.arrayBuffer()),duration=inspectMix(bytes);
  check();
  const [pinned]=await libraryFiles.retainGeneratedSet([{filename:'sound-edit.wav',bytes}],([file])=>{
    check();
    return [store.library.saveSoundEdit(p,{title,duration},file)];
  });
  await libraryFiles.verify(store.library.version(pinned.assetId,pinned.versionId));
  return response.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(pinned));
}
