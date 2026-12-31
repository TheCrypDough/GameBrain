import { randomUUID } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { downloadRecording } from './bloodshot.mjs';
import { downloadEdit } from './exchange.mjs';
import { parseCue } from './store.mjs';
import { captionGroups, changedRanges } from './timeline.mjs';

export async function serveRecordingEdit([,projectId,words,id,action],tools){
  const {store,libraryFiles,request,response,query,formData,redirect,page,render,recordingEditor,bloodshotPreview,check}=tools;
  const project=store.project(projectId),edits=store.library.edits;
  const base='/studio/projects/'+projectId+'/content/recordings';
  const json=(status,value)=>response.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(value));
  if(action==='bloodshot'&&id&&!words&&request.method==='POST'&&query.size===1&&query.get('lettering')==='1'){
    const {stamp}=await formData(request,256,['stamp']);
    check();
    const saved=edits.ready(projectId,id,stamp);
    if(!saved.output?.pinned||!saved.receipt)throw new StudioError('Render and pin this version first.',409);
    response.setHeader('Cache-Control','private, no-store');
    return json(200,{frames:true,cues:captionGroups(saved.edit)});
  }
  if(query.size&&(action||words||request.method!=='GET'||query.size!==1||!query.get(id?'cue':'source')))
    throw new StudioError('Open a pinned video or a single review cue.');
  if(!action&&!words&&request.method==='GET'){
    const pins=edits.pins(projectId);
    const source=query.get('source');
    if(source&&!pins.some(f=>f.id===source&&f.kind==='video'))throw new StudioError('Pin this video first.',409);
    const saved=id?edits.open(projectId,id):null;
    const history=saved?edits.history(projectId,id):[];
    const priorId=saved?.parent||saved?.origin_id;
    const previous=priorId?edits.open(projectId,priorId):null;
    const cue=query.has('cue')?parseCue(query.get('cue'),previous?changedRanges(previous.edit,saved.edit):[]):null;
    if(cue&&(!previous.output?.pinned||!saved.output?.pinned))throw new StudioError('Pin both renders before comparing.',409);
    const copies=id?edits.copies(projectId,id):[];
    const shotCopy=id?edits.shots.origin(projectId,saved):null;
    const decisions=id?edits.decisions(projectId,id):[];
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; media-src 'self'"+(bloodshotPreview?" blob:":"")+"; connect-src 'self'; font-src 'self'");
    return page(response,render({project,pins,source,saved,previous,history,copies,decisions,cue,shotCopy,latest:edits.list(projectId),
      canPreview:!!bloodshotPreview,canRender:!!recordingEditor,canLabel:!!recordingEditor?.canLabel,canListen:!!recordingEditor?.listen,canCheck:!!recordingEditor?.channels,canSpeak:!!recordingEditor?.transcribe,next:randomUUID()}));
  }
  if(request.method==='POST'){
    if(words){
      if(!recordingEditor?.transcribe)throw new StudioError('Enable local speech recognition on this Studio host first.',409);
      const {source,fps,offset}=await formData(request,256,['source','fps','offset']);
      if(!/^\d{2}$/u.test(fps)||!/^[-]?\d{1,6}$/u.test(offset))throw new StudioError('Check the recording timing.');
      check();
      const result=await recordingEditor.transcribe({edits,projectId,source,fps:Number(fps),offset:Number(offset),check});
      check();
      return json(200,{words:result});
    }
    if(!id){
      const fields=await formData(request,5*1024*1024,['data']);
      check();
      let data;
      try{data=JSON.parse(fields.data)}catch{throw new StudioError('Review the edits and save again.')}
      const saved=edits.save(projectId,data);
      return request.headers.accept==='application/json'?json(201,{id:saved.id}):redirect(response,base+'/'+saved.id+'#print');
    }
    if(action==='listen'||action==='channels'){
      if(!recordingEditor?.[action])throw new StudioError('Enable local FFmpeg on this Studio host to hear a preview.',409);
      const {stamp,at}=await formData(request,256,['stamp','at']);
      if(!/^(?:0|[1-9]\d{0,5})$/u.test(at))throw new StudioError('Choose a frame from this edit.');
      check();
      const pcm=await recordingEditor[action]({edits,projectId,id,stamp,at:Number(at),check});
      check();
      return response.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':pcm.length,
        'Cache-Control':'private, no-store'}).end(pcm);
    }
    if(action==='render'){
      const {stamp,review}=await formData(request,256,['stamp','review']);
      if(!recordingEditor)throw new StudioError('Enable local FFmpeg on this Studio host to render.',409);
      if(review!=='yes')throw new StudioError('Review the changes and rights before rendering.');
      check();
      await recordingEditor.render({edits,projectId,id,stamp,check});
      check();
      return redirect(response,base+'/'+id+'#print');
    }
    if(action==='candidates'){
      const {stamp}=await formData(request,256,['stamp']);
      check();
      edits.candidates(projectId,id,stamp);
      return redirect(response,base+'/'+id+'#shorts');
    }
    if(action==='decide'){
      const fields=await formData(request,6144,['id','stamp','previous','window','choice','reason'],['cue']);
      check();
      const parts=fields.window.split('-');
      if(parts.length!==2)throw new StudioError('Choose one changed range.');
      const current=edits.ready(projectId,id,fields.stamp);
      const prior=current.parent||current.origin_id;
      if(!prior||!libraryFiles||!current.output)throw new StudioError('Review the first render and this one.',409);
      const other=edits.ready(projectId,prior,fields.previous);
      if(!other.output)throw new StudioError('Review both renders first.',409);
      for(const item of [current,other])await libraryFiles.verify(item.output);
      check();
      edits.decide(projectId,id,{...fields,from:parts[0],to:parts[1]});
      return redirect(response,base+'/'+id+(fields.cue?'#review-'+fields.id:'#preference'));
    }
    if(action==='bloodshot'){
      const fields=await formData(request,32*1024,['stamp','sound'],['captions','first','until','cues','cueAt','balance','mixPack','mark','follow','keep']);
      return downloadRecording(response,libraryFiles,edits,projectId,id,fields,check,bloodshotPreview,store.library.playable);
    }
    if(action==='package'||action==='cut'){
      const {stamp}=await formData(request,256,['stamp']);
      check();
      if(action==='package')return downloadEdit(response,libraryFiles,edits,projectId,id,stamp,check);
      const saved=edits.ready(projectId,id,stamp);
      if(!libraryFiles||!saved.output)throw new StudioError('Render the recording before using it in a cut.',409);
      await libraryFiles.verify(saved.output);
      check();
      const cut=store.content.fromRecordingEdit(projectId,id,stamp);
      return redirect(response,'/studio/projects/'+projectId+'/content/cuts/'+cut);
    }
  }
  throw new StudioError('Open a recording edit to continue.',405);
}
