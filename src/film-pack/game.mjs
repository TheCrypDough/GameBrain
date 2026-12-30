import {webBuildFingerprint} from '../web-build.mjs';
import {assembleCinematics,cinematicSource,cinematicScenes,maxCues,cinematicEvent} from '../game-cinematics.mjs';
import {StudioError,required} from '../studio-fields.mjs';
import {checkSources} from './selection.mjs';
import {gamePage} from './game-page.mjs';

function checkGame(store,p,key){
  const game=store.cinematicGames(p).find(g=>g.projectId+'/'+g.id===key);
  if(!game)throw new StudioError('Choose a saved browser game without live character bindings.',409);
  const {projectId,id}=game;
  const copy=store.revisionWebBuild(projectId,id).build;
  const previous=copy.cinematic;
  const revisionId=previous?.revisionId??id;
  const build=previous?store.revisionWebBuild(projectId,revisionId).build:copy;
  if(previous&&previous.fingerprint!==webBuildFingerprint(build))
    throw new StudioError('Reopen the original game before adding scenes.',409);
  return {game,build,projectId,revisionId,previous,fingerprint:webBuildFingerprint(copy)};
}

function selection(current,context,fields){
  if(fields.fingerprint!==context.fingerprint)throw new StudioError('Review this game version again.',409);
  const assignments=[];
  const replacing=new Set();
  const {previous,source}=context;
  const prior=previous?.cues??[];
  for(const [slot] of current.entries.entries()){
    if(!fields['when'+slot])continue;
    const event=cinematicEvent(fields,slot,source.events);
    if(replacing.has(event))throw new StudioError('Choose different actions. '+event+' already has a scene in this set.');
    const index=prior.findIndex(item=>item.event===event);
    if(index!==-1&&fields['replace'+index]!==event)
      throw new StudioError('Allow replacement of '+event+' or choose a different action.',409);
    assignments.push({event,slot});
    replacing.add(event);
  }
  if(!assignments.length)throw new StudioError('Choose a game action for at least one scene.');
  const retained=prior.filter(item=>!replacing.has(item.event));
  if(retained.length+assignments.length>maxCues)
    throw new StudioError('Keep at most '+maxCues+' game actions, including previous scenes.');
  const draft={title:current.title,entries:assignments.map(({slot})=>current.entries[slot])};
  return {assignments,retained,draft,label:required(fields.label,'Revision label',80)};
}

// Staging a render leaves both the database and current pins alone. Each
// retainRender removes its own temporary copy if any later step fails.
async function prepare(plan,host,save){
  const {store,libraryFiles,reviewMedia,check}=host;
  await checkSources(plan,host,check);
  const prepared=new Map();
  const queue=[...plan.sources];
  async function next(){
    check();
    if(!queue.length)return save(prepared);
    const [key,ref]=queue.shift();
    if(ref.kind==='pin'){
      prepared.set(key,{version:ref.media});
      return next();
    }
    const render=ref.id;
    const prior=store.library.savedRender(render,ref.media);
    if(prior){
      const version=store.library.version(prior.assetId,prior.versionId);
      await libraryFiles.verify(version);
      prepared.set(key,{render,version});
      return next();
    }
    const name=ref.type==='video/mp4'?'scene.mp4':'scene.webm';
    return reviewMedia.withVerified(ref.media,(handle,info)=>
      libraryFiles.retainRender(handle,info,ref.media,async snapshot=>{
        prepared.set(key,{render,version:snapshot,snapshot});
        return {versionId:snapshot.id,id:(await next()).id};
      },name));
  }
  return next();
}

function combine(context,proposal,plan,prepared,store){
  const {source,projectId}=context;
  const scenes=cinematicScenes(store,projectId,{cues:proposal.retained});
  const pendingVideos=new Map(),tracks=new Map();
  const cues=[...proposal.retained];
  for(const old of cues){
    const pin=store.library.videoSource(projectId,old.versionId,{optional:true});
    if(!pin||pin.sha256!==old.sha256)
      throw new StudioError('Re-pin the original clip at '+old.event+' or replace it in this copy.',409);
    tracks.set(old.versionId,old.scene?.captions?.sha256??'');
  }
  for(const [i,{event}] of proposal.assignments.entries()){
    const row=plan.entries[i];
    const ref=plan.sources.get(row.source);
    const {version}=prepared.get(row.source);
    const {id}=version;
    const track=ref.captions?.sha256??'';
    if(tracks.has(id)&&tracks.get(id)!==track)
      throw new StudioError('The same video would play with two different caption settings. Use the finished cut for both actions.',409);
    tracks.set(id,track);
    pendingVideos.set(id,version);
    if(ref.kind==='render')scenes.set(id,{durationSeconds:ref.durationSeconds,captions:ref.captions});
    cues.push({event,versionId:id,returnCue:row.returnCue});
  }
  const fields={label:proposal.label,fingerprint:source.fingerprint};
  for(const [i,cue] of cues.entries()){
    fields['clip'+i]=cue.versionId;
    if(source.kind==='custom'){
      fields['when'+i]='custom';
      fields['event'+i]=cue.event;
    }else if(source.events.has('move')&&cue.event.startsWith('move-')){
      fields['when'+i]='move';
      fields['move'+i]=cue.event.slice(5);
    }else fields['when'+i]=cue.event;
  }
  return {pendingVideos,fields,previous:{cues},scenes};
}

async function connect(current,context,proposal,host){
  const {store,webBuilds,libraryFiles,check}=host;
  const {game,projectId}=context;
  const {draft,assignments}=proposal;
  const plan=store.sceneSets.plan(current.project,null,draft);
  const {id}=await prepare(plan,host,async prepared=>{
    const links=combine(context,proposal,plan,prepared,store);
    const id=await assembleCinematics({...context,...links,store,webBuilds,libraryFiles},
      (label,build)=>store.sceneSets.keepGame({game,current,assignments,prepared,label,build},()=>{
        check();
        const fresh=checkGame(store,current.project,projectId+'/'+game.id);
        if(fresh.fingerprint!==context.fingerprint)throw new StudioError('Review this game version again.',409);
        store.sceneSets.plan(current.project,null,draft);
        const trailer=store.announcements.details(projectId).published?.trailerId;
        for(const {version} of prepared.values()){
          if(version.id===trailer&&!store.library.videoSource(projectId,version.id,{optional:true}))
            throw new StudioError('This clip was a public trailer. Review the announcement before restoring it.',409);
        }
      }));
    return {id};
  });
  return id;
}

export async function useInGame(current,base,host){
  const {store,webBuilds,libraryFiles,query,page,check,request,response,formData,redirect}=host;
  if(!webBuilds||!libraryFiles)throw new StudioError('Open Studio with browser build and Library storage.',409);
  if(!['GET','POST'].includes(request.method))throw new StudioError('Open the saved scene set.',405);
  const key=query.get('game');
  const context=checkGame(store,current.project,key);
  const {projectId,build,previous}=context;
  context.source=await cinematicSource(webBuilds,build,previous?.kind);
  check();
  if(request.method==='GET'){
    const clips=store.sceneSets.options(current.project).filter(item=>item.kind!=='render'||host.reviewMedia);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; media-src 'self'");
    return page(response,gamePage({base,current,clips,...context}));
  }
  const {events}=context.source;
  const expected=['label','fingerprint'];
  for(const [slot] of current.entries.entries()){
    expected.push('when'+slot);
    if(events.has('move'))expected.push('move'+slot);
    if(events.has('custom'))expected.push('event'+slot);
  }
  const fields=await formData(request,12288,expected,(previous?.cues??[]).map((_,i)=>'replace'+i));
  check();
  const proposal=selection(current,context,fields);
  const id=await connect(current,context,proposal,host);
  return redirect(response,'/studio/projects/'+projectId+'/canvas?revision='+id);
}
