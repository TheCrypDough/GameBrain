import { mkdir,mkdtemp,readFile,rm,stat,writeFile } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { StudioError } from '../studio-fields.mjs';
import { streamLibraryZip } from '../library-zip.mjs';
import { blenderSceneWriter } from '../blender-scene.mjs';
import { createScanExporter } from '../splats/blender.mjs';
import { createMoonExport } from '../moon/export.mjs';
import { createClockExport } from '../tide-clock/export.mjs';
import { createPierExport } from '../pier/export.mjs';
import { checkAngles } from '../survey/check.mjs';
import { saveFilm } from './film-route.mjs';
import { renderPair,sendPreview } from './pair-render.mjs';
import { fit } from '../survey/frame.mjs';
import { exportPlan,placement } from './transfer.mjs';
import { sendLocationKit } from './location-package.mjs';
import { gameDocuments } from './package.mjs';
import { readSet } from './linked.mjs';
import { stampProps } from './prop-source.mjs';
import { sceneProject,filmSource,routeSource } from '../story-lab/engine/project.mjs';
import { threeProject } from '../story-lab/engine/three.mjs';
import { unityProject } from '../story-lab/engine/unity.mjs';
import { unrealProject } from '../story-lab/engine/unreal.mjs';

const script=fileURLToPath(new URL('../blender/layout.py',import.meta.url));
const captionFace='AtkinsonHyperlegible-Regular.ttf';
const typeFile=name=>readFile(new URL('../../third_party/atkinson-hyperlegible/'+name,import.meta.url));
const changed=()=>new StudioError('The saved plan or photo model changed. Reopen the layout and check this version.',409);
const failed=()=>new StudioError('The kit could not be prepared. Check Studio dependencies and free space, or try Lightweight.',409);

async function build(data){
  const worker=new Worker(new URL('./kit-worker.mjs',import.meta.url),{workerData:data,env:{},execArgv:[]});
  let timer;
  try{
    const docs=await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(failed()),45000);
      worker.once('message',resolve);
      worker.once('error',error=>reject(error.message==='Stage vertex limit'?
        new StudioError('Use Lightweight or Blockout for a USD stage with up to 320,000 vertices. The binary engine kit can carry a larger scene.',409):failed()));
      worker.once('exit',()=>reject(failed()));
    });
    return Object.fromEntries(Object.entries(docs).map(([name,v])=>[name,Buffer.from(v.buffer,v.byteOffset,v.byteLength)]));
  }finally{
    clearTimeout(timer);
    await worker.terminate();
  }
}

function creditLine(value){
  const credit=value?.trim();
  if(!credit||credit.length>1200||/[\x00-\x08\x0b-\x1f\x7f]/u.test(credit))
    throw new StudioError('Give the source and reuse terms for each model in up to 1,200 characters.');
  return credit;
}

function capture(places,p,key,plan,fields){
  if(fields.scan==='omit'&&fields.credit===undefined&&fields.partnerCredit===undefined)return {pins:[]};
  if(fields.scan!=='include' || !plan.anchor || fields.cleared!=='yes')
    throw new StudioError('Confirm you can export the aligned model from this layout.');
  const credit=creditLine(fields.credit);
  if(plan.anchor.pair){
    const other=creditLine(fields.partnerCredit);
    const pair=places.rooms.pair(p,key,plan.anchor);
    return {pair,pins:pair.pins,credit:'Joined photo model · rotated, cropped at the doorway and sampled in metres\nA · '+credit+'\nB · '+other+'\n'};
  }
  if(fields.partnerCredit!==undefined)throw changed();
  const record=places.reconstruction.get(p,key,plan.anchor.capture);
  let frame;
  try{frame=fit(record,plan.anchor);}
  catch{throw changed();}
  return {pin:record.pin,pins:[record.pin],scan:{...placement(frame),count:record.view.count,sha256:record.pin.sha256},credit:credit+'\n'};
}

function checkPins(pins,fresh){
  if(fresh.length!==pins.length||pins.some((v,i)=>v.id!==fresh[i].id||v.sha256!==fresh[i].sha256))throw changed();
}

export function createLayoutExporter({libraryFiles,executable,scratchRoot}){
  const writer=executable&&scratchRoot&&blenderSceneWriter(executable,script);
  let busy=false;
  // A tap can request both the first preview and the coverage check.
  // Share the same worker slot with one waiting companion on this layout.
  async function turn(kind,p,key){
    if(busy&&busy.p===p&&busy.key===key&&busy.kind!==kind&&!busy.waiting){
      busy.waiting=true;
      await busy.done.promise;
    }
    if(busy)throw new StudioError('A layout is in use. Try again in a moment.',409);
    const done=Promise.withResolvers();
    busy={p,key,kind,done};
    return ()=>{busy=false;done.resolve();};
  }
  async function preview({rooms,p,key,response,anchor,check}){
    const pair=rooms.pair(p,key,anchor);
    function recheck(){
      check();
      if(response.destroyed)throw changed();
      checkPins(pair.pins,rooms.pair(p,key,anchor).pins);
    }
    const finish=await turn('preview',p,key);
    try{
      recheck();
      const data=await renderPair(pair,libraryFiles,true,recheck);
      recheck();
      return sendPreview(response,data);
    }catch(e){
      if(e instanceof StudioError||response.headersSent||response.destroyed)throw e;
      throw failed();
    }finally{finish();}
  }
  async function native(documents,recheck,{pin,raw,tags,film=false}){
    const linked=!!tags;
    if(!writer)throw new StudioError('Configure Blender on this host, or download the engine kit alone.',409);
    await mkdir(scratchRoot,{recursive:true,mode:0o700});
    const scratch=await mkdtemp(join(scratchRoot,'layout-'));
    const options={flag:'wx',mode:0o600};
    try{
      for(const name of ['layout.glb','collision.glb','layout.json'])
        await writeFile(join(scratch,name),documents[name],options);
      if(film){
        for(const name of ['cut.json','Film.vtt','ferry.glb','school.glb','edit.json','cut2.json','layout2.json','layout2.glb','collision2.glb'])
          if(documents[name])await writeFile(join(scratch,name),documents[name],options);
        if(documents['edit.json']){
          await writeFile(join(scratch,captionFace),await typeFile(captionFace),options);
          await writeFile(join(scratch,'OFL.txt'),await typeFile('OFL.txt'),options);
        }
      }
      if(linked)await writeFile(join(scratch,'prop-tags.json'),JSON.stringify(tags),options);
      if(pin||raw){
        await writeFile(join(scratch,'CREDITS.txt'),documents['native/CREDITS.txt'],options);
        if(raw)await writeFile(join(scratch,'view.ply'),raw,options);
        else await pipeline(libraryFiles.archiveChunks(pin),createWriteStream(join(scratch,'view.ply'),{flags:'wx',mode:0o600}));
      }
      recheck();
      const file=join(scratch,linked?'Stage.blend':film?'Film.blend':'layout.blend');
      const version=await writer(scratch,file,linked?[file,'linked']:film?[file,documents['edit.json']?'sequence':'cut']:[file]);
      recheck();
      if(linked)Object.assign(documents,await readSet(scratch,JSON.parse(documents['layout.json']),version));
      else{
        if((await stat(file)).size>160*1024*1024)throw failed();
        documents[film?'Film.blend':'native/layout.blend']=await readFile(file);
      }
      return version;
    }catch(e){
      if(e instanceof StudioError)throw e;
      if(film)throw new StudioError('The Blender film could not be prepared. Check Blender on the Studio host and try again.',409);
      throw new StudioError(pin||raw?'Use Blender 5.3 with Gaussian splat support or export the kit alone.':
        'Could not create the Blender scene. Check the native editor or download the kit alone.',409);
    }finally{await rm(scratch,{recursive:true,force:true,maxRetries:4});}
  }
  async function download({store,p,key,response,fields,check,filmPrinter}){
    if(busy)throw new StudioError('One layout is exporting. Wait for it to finish and try again.',409);
    const {quality,time,source,digest,editor}=fields;
    if(!['blockout','fast','full'].includes(quality)||!['sunset','afternoon','blue','measured'].includes(time)||
      !['kit','blender','linked','page','usd','film'].includes(editor))throw new StudioError('Choose the scene, view and lighting again.');
    if(editor==='film'&&fields.confirm!=='yes')throw new StudioError('Confirm a private render to the Library first.');
    if((editor==='page'||editor==='film'?!['sea','flat'].includes(fields.coast):fields.coast!==undefined)||
      (editor==='page'?typeof fields.label!=='string':fields.label!==undefined)||
      editor!=='film'&&(fields.confirm!==undefined||fields.sound!==undefined))throw new StudioError('Check the walkthrough options.');
    const places=store.library.places;
    function current(){
      check();
      const saved=places.rooms.latest(p,key);
      if(response.destroyed||!saved||saved.id!==source||saved.sha256!==digest)throw changed();
      return saved;
    }
    const saved=current(),plan=exportPlan(saved.plan);
    if(time==='measured'&&!plan.daylight)throw new StudioError('Measure and save a sky on this layout first.',409);
    if(!plan.walls.length&&!plan.floors.length&&!plan.props.length)
      throw new StudioError('Add a wall, floor or furnishing first.');
    const sourceData=capture(places,p,key,saved.plan,fields);
    const {pin,pins,pair,credit}=sourceData;
    function recheck(){
      const latest=current();
      if(pins.length)checkPins(pins,capture(places,p,key,latest.plan,fields).pins);
    }
    busy=true;
    try{
      if(pin)await libraryFiles.verify(pin);
      const {raw,scan}=pair?await renderPair(pair,libraryFiles,false,recheck):sourceData;
      recheck();
      if(editor==='film'){
        const settings={time,quality,sound:fields.sound,coast:fields.coast==='sea'};
        return await saveFilm({store,p,key,saved,settings,filmPrinter,recheck,
          picture:{pin,pins,scan,raw,credit,libraryFiles}});
      }
      if(editor==='page'){
        const {packageVisit}=await import('./visit.mjs');
        const settings={time,quality,label:fields.label,coast:fields.coast==='sea'};
        const file=await packageVisit({plan,settings,scan,pin,raw,credit,libraryFiles});
        for(const v of pins)await libraryFiles.verify(v);
        recheck();
        response.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':file.length,
          'Content-Disposition':'attachment; filename="walkthrough-v'+saved.revision+'.html"','Cache-Control':'no-store'});
        return response.end(file);
      }
      const documents=await build({plan,quality,time,scan,stage:editor==='usd'});
      if(pins.length)documents['native/CREDITS.txt']=credit;
      if(raw)documents['native/view.ply']=raw;
      recheck();
      const linked=editor==='linked';
      const version=linked||editor==='blender'?await native(documents,recheck,{pin,raw,tags:linked?stampProps(saved):null}):null;
      Object.assign(documents,await gameDocuments(JSON.parse(documents['layout.json']),version,linked));
      for(const v of pins)await libraryFiles.verify(v);
      response.setHeader('Cache-Control','no-store');
      return await streamLibraryZip(response,libraryFiles,{
        filename:(linked?'linked-v':editor==='usd'?'stage-v':'layout-v')+saved.revision+'.zip',timestamp:saved.created,documents,recheck,
        files:pin?[{version:pin,path:'native/view.ply'}]:[]
      });
    }catch(e){
      if(e instanceof StudioError||response.headersSent)throw e;
      throw failed();
    }finally{busy=false;}
  }
  async function angles(request){
    const finish=await turn('angles',request.p,request.key);
    try{return await checkAngles(request,libraryFiles);}
    catch(error){
      if(error instanceof StudioError||request.response.destroyed)throw error;
      throw new StudioError('The photo check could not finish. Check your model pins and the saved layout.',409);
    }finally{finish();}
  }
  async function blenderFilm(saved,recheck,route){
    if(!writer)throw new StudioError('Configure Blender on the Studio host to make an editable film.',409);
    const source=route?await routeSource(route,build,recheck):await filmSource(saved,build);
    recheck();
    const version=await native(source,recheck,{film:true});
    if(route){
      const {durations,captions}=JSON.parse(source['edit.json']);
      return {'Film.blend':source['Film.blend'],'Film.vtt':source['Film.vtt'],'OFL.txt':await typeFile('OFL.txt'),'README.md':`# Edit the route you chose

Open Film.blend in Blender ${version} or a compatible version. **Film** is the master edit.
Press Space over the timeline to play. Home frames the strips. Channel 1 holds the 3D scenes.
Channel 2 holds ${captions.length} editable text strips. Mute that channel to see the film without captions.
The separate Film.vtt file and its Text Editor copy keep the original caption timing.
The film includes Atkinson Hyperlegible Regular by Braille Institute of America. See OFL.txt.

The edit runs at 24 fps for ${durations.reduce((a,b)=>a+b,0)} frames. Blender frame 1 is Studio frame 0.
${durations[1]?'Scene 2 begins at Blender frame '+(durations[0]+1)+'. Each 3D scene starts on its own frame 1.':'This choice ends in the first scene.'}
Use the scene selector to open a numbered set and the Animation workspace to change the camera.
In an interior, adjust the Soft fill area light to make the clue easier to see.
Return to Film to see your changes. F12 renders the current frame with the finished lighting.
This editable project is silent. Your other endings and private writing stay in Studio.
Look over every set and caption before sharing a copy.
`};
    }
    return {'Film.blend':source['Film.blend'],'Film.vtt':source['Film.vtt'],'README.md':`# Edit your film

Open Film.blend in Blender ${version} or a compatible version. Press Space in the 3D view to play.
The active camera follows the chosen film ending. The four timeline markers start each shot.
Blender frame 1 corresponds to Studio frame 0. The frame rate is 24 fps.

Use the camera view to adjust framing and the Graph Editor to change the keys.
Render a still with F12. The viewport uses simpler lighting than a render.
This scene is silent. The separate Film.vtt captions also appear in Blender’s Text Editor.
Your edits stay in this copy. Check the layout and on-screen words before sharing.
`};
  }
  async function scene({response,saved,recheck,engine='godot',linked,route}){
    if(busy)throw new StudioError('One layout is exporting. Wait for it to finish and try again.',409);
    busy=true;
    try{
      recheck();
      const prepare={
        godot:()=>sceneProject(saved,build,linked),three:()=>threeProject(saved,linked),
        unity:()=>unityProject(saved,build,linked),unreal:()=>unrealProject(saved,build,linked),blender:()=>blenderFilm(saved,recheck,route)
      };
      if(!Object.hasOwn(prepare,engine)||linked&&engine==='blender')throw new StudioError('Choose an available scene export.');
      const documents=await prepare[engine]();
      response.setHeader('Cache-Control','no-store');
      return await streamLibraryZip(response,libraryFiles,{filename:(linked||route?'paths-':'story-')+engine+'-v'+saved.version+'.zip',
        timestamp:saved.created,documents,files:[],recheck});
    }catch(error){
      if(error instanceof StudioError||response.headersSent)throw error;
      throw failed();
    }finally{busy=false}
  }
  const clock=writer&&createClockExport(executable,scratchRoot,turn);
  const pier=writer&&createPierExport(executable,scratchRoot,turn);
  const moon=writer&&createMoonExport(executable,scratchRoot,turn);
  const scan=writer&&createScanExporter(writer,scratchRoot,turn);
  const location=options=>sendLocationKit(options,{build,turn,writer,native,libraryFiles});
  return {download,preview,angles,scene,pier,clock,moon,scan,location,canBlend:!!writer};
}
