import {StudioError} from '../studio-fields.mjs';
import {filmClock} from '../director/clock.mjs';
import {filmCaptions} from '../story-lab/film.mjs';
import {readChoices,clipFields} from './reel-clip.mjs';

const token='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const reelRoute=new RegExp(`^/studio/projects/(${token})/content/storyboards/(${token})/1/reel(?:/(render|progress|place|cues|take))?$`);

export async function serveReel([,p,id,op],tools){
  const {store,request,response,query,formData,page,redirect,render,filmPrinter,libraryFiles,check}=tools;
  const root='/studio/projects/'+p,boardPath=root+'/content/storyboards/'+id,base=boardPath+'/1/reel';
  const {chapterReels:reels,chapterFilms:films,storyboards,motion}=store;
  const board=storyboards.get(p,id,1);
  const source=films.origin(p,id,1);
  if(!source)throw new StudioError('Choose a three-shot chapter storyboard.',404);
  const timing=filmClock(source.frames);
  const get=request.method==='GET',key='reel-'+id;
  const available=!!(filmPrinter?.ready&&filmPrinter.chapter&&libraryFiles);
  if(query.size&&!(get&&!op&&query.size===1&&query.has('print')))throw new StudioError('Open one rehearsal.');
  if(get&&!op){
    const history=reels.history(p,id);
    const selected=query.has('print')?history.find(row=>row.versionId===query.get('print')):history[0];
    if(!selected&&query.has('print'))throw new StudioError('Choose a rehearsal from this board.',404);
    const latest=storyboards.get(p,id).version;
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; img-src 'self'; media-src 'self'");
    const videos=store.library.videoSources(p).map(({version_id:id,asset_id:assetId,title,label})=>({id,assetId,title,label}));
    return page(response,render({root,boardPath,base,board,source,timing,history,selected,latest,available,intake:!!filmPrinter?.take,images:motion.images(p),videos}));
  }
  if(get&&op==='progress'){
    response.setHeader('Content-Type','application/json');
    return response.end(JSON.stringify(filmPrinter?.progress?.(key)??null));
  }
  if(get&&op==='cues'){
    const shots=board.shots.map((s,i)=>({...timing[i],line:s.picture}));
    return response.writeHead(200,{'Content-Type':'text/vtt; charset=utf-8',
      'Content-Disposition':'attachment; filename="picture-cues.vtt"'}).end(filmCaptions({shots}));
  }
  if(request.method!=='POST'||!['render','place','take'].includes(op))throw new StudioError('Method not allowed.',405);
  const current=()=>{
    check();
    if(response.destroyed)throw new StudioError('The screening disconnected. Reopen the board.',409);
    if(films.origin(p,id,1)?.changed!==false)throw new StudioError('Check the original chapter approval.',409);
  };
  if(op==='take'){
    current();
    if(!available||!filmPrinter.take)throw new StudioError('Enable local film rendering on this host.',409);
    const data=await filmPrinter.take({request,key:'take-'+id,check:current,async save(file,name){
      const [row]=await libraryFiles.retainGeneratedFiles([file],async ([copy])=>{
        current();
        const saved=store.library.saveChapterMedia(p,name,copy,file);
        if(saved.reused)await libraryFiles.verify({id:saved.versionId,size:copy.size,sha256:copy.sha256});
        return [saved];
      });
      const {assetId,versionId:version,title,label,reused}=row;
      return {assetId,id:version,title,label,reused,kind:file.filename==='camera.png'?'image':'video',
        frames:file.frames,audio:file.audio};
    }});
    current();
    response.setHeader('Content-Type','application/json');
    return response.end(JSON.stringify(data));
  }
  if(op==='place'){
    const {version}=await formData(request,256,['version']);
    current();
    const film=reels.get(p,id,version);
    if(!film?.pinned||!libraryFiles)throw new StudioError('Pin this exact rehearsal in the Library first.',409);
    await libraryFiles.verify({id:version,sha256:film.sha256,size:film.size});
    current();
    const placed=reels.place(p,id,version);
    return redirect(response,boardPath+'/'+placed+'#sequence-actions');
  }
  const choices=readChoices(await formData(request,768,['still1','still2','still3'],clipFields));
  current();
  if(!available)throw new StudioError('Enable local film rendering on this host.',409);
  const job=reels.plan(p,id,choices);
  let film=reels.find(p,id,job.stamp);
  if(film){
    await libraryFiles.verify({id:film.versionId,sha256:film.sha256,size:film.size});
    current();
  }else{
    [film]=await filmPrinter.chapter({p,key,job,studio:motion,libraryFiles,check:current,save:(file,report)=>{
      current();
      return libraryFiles.retainGeneratedFiles([file],([snapshot])=>{
        current();
        return [reels.save(p,id,job,snapshot,report)];
      });
    }});
  }
  return redirect(response,base+'?print='+film.versionId+'#film');
}
