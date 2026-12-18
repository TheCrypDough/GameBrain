import { bellFile, listeningScene } from './cast/gust.mjs';
import { byteRange } from './private-media.mjs';
import { composerPage, sketchesPage } from './score-page.mjs';
import { scoreSketch, instruments, melodyText } from './score-sketch.mjs';
import { motifFile, scoreFile } from './score-output.mjs';
import { StudioError } from './studio-fields.mjs';

function sendMusic(request,response,side,kind,bytes,name='score') {
  const size=bytes.length;
  const range=byteRange(request.headers.range,size);
  response.setHeader('Accept-Ranges','bytes');
  if(range===false) {
    response.writeHead(416,{'Content-Range':'bytes */'+size});
    return response.end();
  }
  const {start,end}=range??{start:0,end:size-1};
  if(range) response.setHeader('Content-Range',`bytes ${start}-${end}/${size}`);
  response.setHeader('Content-Type',kind==='mid'?'audio/midi':'audio/wav');
  response.setHeader('Content-Disposition',(kind==='mid'?'attachment':'inline')+
    '; filename="'+name+'-'+side+'.'+kind+'"');
  response.setHeader('Content-Length',end+1-start);
  response.writeHead(range?206:200);
  response.end(request.method==='HEAD'?undefined:bytes.subarray(start,end+1));
}

export function serveMotif(target,{request,response,store}) {
  if (!['GET','HEAD'].includes(request.method))throw new StudioError('Open a score recording.',405);
  const [,projectId,id,side,kind]=target;
  const pair=store.missions.consultations.motif(projectId,id);
  return sendMusic(request,response,side,kind,motifFile(pair,side,kind),'motif');
}

export async function serveScore(target,{request,response,url,store,runner,libraryFiles,missionDispatch,checkSession,formData,page,redirect}) {
  const [,projectId,id,asset,side,kind]=target;
  const {scores}=store.missions;
  const {method}=request;
  const project=store.project(projectId);
  const base='/studio/projects/'+projectId;
  const path=base+'/content/score';
  const handoff=url.searchParams.get('handoff');
  if(url.searchParams.size && (id || url.searchParams.size!==1 || !handoff)) {
    throw new StudioError('Open one crew handoff.');
  }
  if(!id) {
    const configured=runner.localTextConfigured!==false && typeof runner.validateTask==='function';
    if(method==='GET') return page(response,composerPage(project,configured?store.missions.scope(projectId):null,
      scores.recent(projectId),handoff && scores.handoff(projectId,handoff),missionDispatch));
    if(method==='POST') {
      if(!configured) throw new StudioError('Configure a local text model for the Score Composer.',409);
      const input=await formData(request,8192,['scopeId','requestId','brief',...(handoff?['reply','stamp']:[])]);
      checkSession();
      const saved=scores.plan(projectId,{...input,handoff},(task,input)=>runner.validateTask(task,input));
      return redirect(response,base+'/missions/'+saved);
    }
  } else {
    const job=scores.proposal(projectId,id);
    if(side && (method==='GET' || method==='HEAD')) {
      return sendMusic(request,response,side,kind,scoreFile(job.params,side,kind));
    }
    if(!asset && method==='GET') {
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
        "; media-src 'self'; script-src 'self'");
      return page(response,sketchesPage(project,job,Boolean(libraryFiles),store.missions.consultations.recentPanels(projectId)));
    }
    if(asset==='library' && method==='POST') {
      if(!libraryFiles) throw new StudioError('Configure the Studio Library on the host.',409);
      const fields=await formData(request,160,['stamp','side']);
      checkSession();
      if(!['A','B'].includes(fields.side) || fields.stamp!==job.stamp) throw new StudioError('Reopen the score and choose a take.',409);
      const music=scoreSketch(job.params);
      const take=music[fields.side];
      const saved=await libraryFiles.retainScore(scoreFile(job.params,fields.side,'wav'),snapshot=>{
        checkSession();
        if(scores.proposal(projectId,id).stamp!==job.stamp) throw new StudioError('The score changed. Check the take again.',409);
        const title='Score '+fields.side+' · '+music.key+' · '+instruments[take.instrument].title;
        const label=melodyText(take)+' · '+job.params.rhythm+' · '+job.stamp.slice(0,8);
        return store.library.saveScore(projectId,{title,label},snapshot);
      });
      await libraryFiles.verify(store.library.version(saved.assetId,saved.versionId));
      return redirect(response,'/studio/library/assets/'+saved.assetId+'#version-'+saved.versionId);
    }
    if(asset==='scene' && (method==='GET' || method==='POST')) {
      const action=path+'/'+id+'/scene';
      if(method==='POST') {
        const fields=await formData(request,128,['stamp']);
        checkSession();
        if(fields.stamp!==job.stamp) throw new StudioError('Reopen both takes to refresh the rehearsal.',409);
      }
      const layers={placement:'score',
        a:scoreFile(job.params,'A','wav').toString('base64'),
        b:scoreFile(job.params,'B','wav').toString('base64')};
      if(method==='GET') {
        response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'");
        return page(response,listeningScene({back:path+'/'+id,action,stamp:job.stamp},layers,{marker:'',checks:'',note:''}));
      }
      const file=await bellFile(layers);
      checkSession();
      response.setHeader('Content-Type','text/html; charset=utf-8');
      response.setHeader('Content-Disposition','attachment; filename="second-bell-score.html"');
      return response.end(file);
    }
  }
  throw new StudioError('Open a score sketch first.',405);
}
