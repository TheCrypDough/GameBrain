import {StudioError} from '../studio-fields.mjs';
import {matchingMoon,moonSet,downloadMoon} from '../moon/study.mjs';
import {printRehearsal} from './reel-job.mjs';
import {endingLinks} from '../story-lab/ending-links.mjs';
import {parseMixSubject,reviewMix} from './mix-review.mjs';
import {downloadListeningCopy} from './listening-copy.mjs';
import {filmClock} from '../director/clock.mjs';
import {filmCaptions} from '../story-lab/film.mjs';
import {readChoices,clipFields} from './reel-clip.mjs';
import {isPierBoard} from '../first-hour.mjs';
import {showMiniature,miniatureSource} from '../pier/miniature.mjs';

const token='[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const reelRoute=new RegExp(`^/studio/projects/(${token})/content/storyboards/(${token})/1/reel(?:/(render|progress|place|listen|cues|take|camera|view|miniature|sounds|set|workshop|example|choices))?$`);

export async function serveReel([,p,id,op],tools){
  const {store,request,response,query,formData,page,redirect,render,filmPrinter,libraryFiles,check}=tools;
  const root='/studio/projects/'+p,boardPath=root+'/content/storyboards/'+id,base=boardPath+'/1/reel';
  const {chapterReels:reels,chapterFilms:films,storyboards,motion,reelCamera:camera}=store;
  const board=storyboards.get(p,id,1);
  const source=films.origin(p,id,1);
  if(!source)throw new StudioError('Choose a timed three-shot storyboard.',404);
  const timing=filmClock(source.frames);
  const get=request.method==='GET',key='reel-'+id;
  const available=!!(filmPrinter?.ready&&filmPrinter.chapter&&libraryFiles);
  if(op==='choices'){
    if(!get)throw new StudioError('Method not allowed.',405);
    if(!source.standalone)throw new StudioError('Open a standalone film.',409);
    if(query.size!==1||!query.has('print'))throw new StudioError('Choose one saved rehearsal.');
    reels.verified(p,id,query.get('print'));
    const choices=store.storyLab.independentChoices(p);
    return response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(choices));
  }
  let listening;
  if(get&&!op&&query.has('listen')){
    const ending=query.has('ending'),discuss=query.has('discussion');
    if(ending&&discuss||query.size!==(discuss||ending?2:1))throw new StudioError('Choose one listening mark.');
    const subject=query.get('listen'),mark=parseMixSubject(subject);
    if(mark.board!==id)throw new StudioError('Choose this film’s sound comparison.',409);
    const links=ending?await endingLinks(p,tools,mark,query.get('ending')):null;
    if(ending)check();
    const review=reviewMix(reels,p,mark);
    listening={...mark,check:review.check,links,subject,post:reels.discussion(p,subject,query.get('discussion'))};
  }else if(query.size&&!(get&&!op&&query.size===1&&query.has('print')))throw new StudioError('Open one rehearsal.');
  if(op==='set'){
    const recheck=()=>{
      check();
      if(response.destroyed)throw new StudioError('The download closed.',409);
      if(!tools.tour||!isPierBoard(id,films.origin(p,id,1)))throw new StudioError('Open the original tour storyboard.',404);
    };
    if(request.method!=='POST')throw new StudioError('Method not allowed.',405);
    await formData(request,32,[]);
    recheck();
    if(!tools.layoutExporter?.pier)throw new StudioError('Start the tour with Blender enabled.',409);
    return tools.layoutExporter.pier({p,key:id,response,recheck});
  }
  if(op==='miniature'||op==='sounds'){
    if(!tools.tour||!isPierBoard(id,source))throw new StudioError('Open the original tour storyboard.',404);
    if(!get)throw new StudioError('Method not allowed.',405);
    return showMiniature(request,response,op==='sounds');
  }
  if(get&&!op){
    const history=reels.history(p,id);
    const version=listening?.a??query.get('print');
    const selected=version===null?history[0]:history.find(row=>row.versionId===version);
    if(!selected&&version!==null)throw new StudioError('Choose a rehearsal from this board.',404);
    const latest=storyboards.get(p,id).version;
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; img-src 'self'; media-src 'self'");
    const clips=camera.clips(p);
    const scenes=available&&filmPrinter.print?camera.choices(p,source):[];
    const videos=store.library.videoSources(p).map(({version_id:id,asset_id:assetId,title,label})=>({id,assetId,title,label,camera:clips.has(id)}));
    const example=tools.tour&&isPierBoard(id,source);
    const moon=tools.tour&&matchingMoon({store,p,id,source,history,selected});
    return page(response,render({root,boardPath,base,board,source,timing,history,selected,latest,available,scenes,example,moon,listening,
      workshop:!!(tools.tour&&tools.layoutExporter?.moon&&libraryFiles&&moonSet(store,p,id,selected?.versionId)),canCopy:!!libraryFiles,
      intake:!!filmPrinter?.take,images:motion.images(p),videos,effects:reels.effects(p)}));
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
  if(request.method!=='POST'||!['render','place','listen','take','camera','view','workshop','example'].includes(op))throw new StudioError('Method not allowed.',405);
  const current=()=>{
    check();
    if(response.destroyed)throw new StudioError('The screening disconnected. Reopen the board.',409);
    if(films.origin(p,id,1)?.changed!==false)throw new StudioError('Check the original chapter approval.',409);
  };
  if(op==='view'){
    const fields=await formData(request,160,['take','review']);
    current();
    if(!available||!filmPrinter.print)throw new StudioError('Enable local film rendering on this host.',409);
    const plan=camera.view(p,id,fields);
    response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
    return response.end(JSON.stringify(plan));
  }
  if(op==='camera'){
    const fields=await formData(request,256,['take','review','shot','from']);
    current();
    if(!available||!filmPrinter.print)throw new StudioError('Enable local film rendering on this host.',409);
    const job=camera.plan(p,id,fields);
    const confirm=()=>{
      current();
      if(job.stamp!==camera.plan(p,id,fields).stamp)throw new StudioError('Reopen this game scene.',409);
    };
    let row=camera.find(p,job);
    if(row){
      row.reused=true;
    }else{
      [row]=await filmPrinter.print({key,source:'camera',plan:job.plan,range:job.range,check:confirm,
        save:(file,report)=>libraryFiles.retainGeneratedFiles([file],([copy])=>{
          confirm();
          return [camera.save(p,id,fields,copy,report)];
        })});
    }
    const {assetId,versionId:version,title,label,reused}=row;
    if(reused)await libraryFiles.verify({id:version,size:row.size,sha256:row.sha256});
    confirm();
    response.setHeader('Content-Type','application/json');
    return response.end(JSON.stringify({assetId,id:version,title,label,reused,kind:'video',camera:true,
      frames:job.range.total,audio:false}));
  }
  if(op==='take'||op==='example'){
    const example=op==='example';
    if(example){
      await formData(request,32,[]);
      if(!tools.tour||!isPierBoard(id,source))throw new StudioError('Open the original tour storyboard.',404);
    }
    current();
    if(!available||!example&&!filmPrinter.take)throw new StudioError('Enable local film rendering on this host.',409);
    async function save(file,name){
      current();
      const [row]=await libraryFiles.retainGeneratedFiles([file],async ([copy])=>{
        current();
        if(example&&(copy.sha256!==file.digest||copy.size!==file.size))throw new StudioError('Check the bundled example film.',409);
        const saved=store.library.saveChapterMedia(p,name,copy,file);
        if(saved.reused)await libraryFiles.verify({id:saved.versionId,size:copy.size,sha256:copy.sha256});
        return [saved];
      });
      const {assetId,versionId:version,title,label,reused}=row;
      return {assetId,id:version,title,label,reused,kind:file.filename==='camera.png'?'image':'video',
        frames:file.frames,audio:file.audio};
    }
    const data=example?await save(await miniatureSource(),'One place at the pier'):
      await filmPrinter.take({request,key:'take-'+id,check:current,save});
    current();
    response.setHeader('Content-Type','application/json');
    return response.end(JSON.stringify(data));
  }
  if(op==='workshop'){
    if(!tools.tour)throw new StudioError('Open the original Studio tour.',404);
    const {version}=await formData(request,128,['version']);
    return downloadMoon({store,p,id,version,layoutExporter:tools.layoutExporter,libraryFiles,response,current});
  }
  if(op==='listen'){
    const fields=await formData(request,256,['a','b']);
    current();
    if(!libraryFiles)throw new StudioError('Open a Studio with a private Library.',409);
    return downloadListeningCopy({reels,p,id,fields,libraryFiles,response,check:current});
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
  const fields=await formData(request,1024,['still1','still2','still3'],[...clipFields,'quality']);
  const choices=readChoices(fields);
  current();
  if(!available)throw new StudioError('Enable local film rendering on this host.',409);
  const job=reels.plan(p,id,choices,fields.quality);
  const film=await printRehearsal({store,p,id,job,filmPrinter,libraryFiles,current});
  return redirect(response,base+'?print='+film.versionId+'#film');
}
