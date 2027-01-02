import {StudioError} from '../studio-fields.mjs';
import {checkFilmTime} from '../film-feedback.mjs';
import {verifyCaptions} from '../captions.mjs';
import {captionTrack,e,layout,momentPlayer} from '../studio-pages.mjs';
import {downloadFilm} from './export.mjs';
import {downloadTest,reviewBuild} from './game.mjs';
import {filmReply,filmSource,gameReply,readReturn,saveReturn} from './reply.mjs';

export async function measuredFilm(store,reviewMedia,p,id,check){
  if(!reviewMedia)throw new StudioError('The private preview is unavailable.',404);
  const video=store.revisionPreview(p,id);
  const source=store.content.comparisonPreview(p,id);
  let measurement;
  if(source.render)await reviewMedia.verify(video.media);
  else measurement=await reviewMedia.measureVideo(source);
  checkFilmTime(source,'0',measurement);
  const durationMs=Math.ceil((source.render?.duration??measurement.duration)*1000);
  if(durationMs>86400000)throw new StudioError('Choose a video of up to 24 hours.');
  check();
  return {...video,measurement,durationMs};
}

export function feedbackForm(action,button='Review feedback'){
  return `<form method="post" action="${action}" enctype="multipart/form-data">
    <label>Feedback file<input type="file" name="file" accept=".json,application/json"></label>
    <label>Or paste feedback text<textarea name="text" rows="4" maxlength="8192" spellcheck="false"></textarea></label>
    <button class="quiet">${button}</button>
  </form>`;
}

function returnPanel(path,reply,play=false){
  if(!reply)return `<section class="panel" id="return">
    <h2>Bring feedback back</h2>
    <p>Choose the ${play?'player':'viewer'}’s small JSON file or paste the complete reply. You can ${play?'try the same version':'replay the moment'} before saving.</p>
    ${feedbackForm(path+'/read')}</section>`;
  const {data,playback}=reply;
  return `<section class="panel" id="check">
    <h2>Review feedback</h2><p class="cue-change">${e(playback)}</p>
    <blockquote class="prose" dir="auto">${e(data.observation)}</blockquote>
    <p>This is a self-reported observation. The copy code matches. You cannot verify the sender or ${play?'play session':'playback'} from this file.</p>
    <form method="post" action="${path}/save">
      <input type="hidden" name="reply" value="${e(JSON.stringify(data))}">
      <button class="action">Save private Canvas note</button></form>
    <p>This places the feedback in your project conversation. It does not ask the crew, count a guest ${play?'playtest':'screening'} or change the ${play?'build':'cut'}.</p>
    <a href="${path}#return">Discard and open another reply</a>
  </section>`;
}
const rootFor=base=>base.replace('/revisions/','/finish?revision=');
function desk({path,base,film,source,reply}){
  const edition=source.slice(0,12),preview=base+'/preview';
  const player=reply?`<video class="review-video" controls playsinline preload="metadata"
    aria-label="Original cut" src="${preview}/media"${reply.data.muted?' muted':''}>${captionTrack(film.captions,preview+'/captions',reply.data.captions)}</video>`:'';
  return layout('Offline screening',`<div data-review-copy>
    <div class="hero"><a href="${preview}">← Preview · ${e(film.label)}</a>
      <h1>Offline screening</h1>
      <p>Copy ${edition} · <a href="${rootFor(base)}">Finish &amp; share</a> · <a href="${base}/first-screening">Temporary invitation</a></p></div>
    <div class="detail-grid studio-grid">
      ${reply?`<section><h2>Marked at ${(reply.data.ms/1000).toFixed(3)} s</h2>
        ${momentPlayer(player,reply.data.ms)}<script src="/film-moment.js" defer></script></section>`:`<section class="panel" id="send-copy">
        <h2>Take the movie with you</h2>
        <p>Download the original ${film.media.type==='video/mp4'?'MP4':'WebM'} (${Math.ceil(film.media.size/1024).toLocaleString('en-US')} KiB)${film.captions?' and the saved captions':''} with a small offline player.</p>
        <ol><li>Extract the ZIP. Keep all the files together.</li>
        <li>Open <b>Watch.html</b> in a browser. Mark a moment and prepare feedback.</li>
        <li>Return the small feedback file or text to this screen.</li></ol>
        <p>The copy does not expire. Check your rights to share the entire file, including any embedded metadata. Studio leaves project notes and sign-in details out.</p>
        <form method="post" action="${path}/download"><button class="action" name="format" value="zip">Download screening ZIP</button></form>
      </section>`}
      ${returnPanel(path,reply)}
    </div></div>`,'studio');
}

function playDesk({path,base,game,reply}){
  const edition=game.source.slice(0,12),play=base+'/play';
  const kind={movie:'Playable movie',level:'Game with cinematics',story:'Playable scene',game:'Game'}[game.kind];
  return layout('Offline playtest',`<div data-play-copy>
    <div class="hero"><a href="${play}">← Play · ${e(game.label)}</a>
      <h1>Offline playtest</h1><p>${kind} · Copy ${edition} · <a href="${rootFor(base)}">Finish &amp; share</a></p></div>
    <div class="detail-grid studio-grid">
      ${reply?`<section class="panel"><h2>Try the same build</h2>
        <p>Open this version and try what the player described. This reply records their description, without a replay or a save file.</p>
        <a class="action" target="_blank" rel="noopener noreferrer" href="${play}">Play in a new tab ↗</a></section>`:`<section class="panel" id="send-copy">
        <h2>Give someone a turn</h2>
        <p>Send a private copy they can play without an account or a connection to your Studio.</p>
        <ol><li>Extract the ZIP. Keep the two files together.</li>
        <li>Open <b>Feedback.html</b> on a computer. Play in a new tab.</li>
        <li>Return to the form. Pick a moment in play, write a note and send the small file or text back to you.</li></ol>
        <p>The copy does not expire. Check your right to share the entire build, including any embedded media, hidden endings and credits. The form sends nothing automatically.</p>
        <form method="post" action="${path}/download"><button class="action" name="format" value="zip">Download playtest ZIP</button></form>
      </section>`}
      ${returnPanel(path,reply,true)}
    </div></div>`,'studio');
}

export async function reviewRoute([,p,id,mode,op],{store,request,response,reviewMedia,webBuilds,formData,page,redirect,check},located){
  const root='/studio/projects/'+p,base=root+'/revisions/'+id,path=base+'/'+mode,play=mode==='play-copy';
  if(play&&!webBuilds)throw new StudioError('The private game is unavailable.',404);
  if(!play&&!reviewMedia)throw new StudioError('The private preview is unavailable.',404);
  if(!op&&request.method==='GET'){
    if(play)return page(response,playDesk({path,base,game:reviewBuild(store,p,id)}));
    const film=store.revisionPreview(p,id);
    return page(response,desk({path,base,film,source:filmSource(id,film)}));
  }
  if(!op||request.method!=='POST')throw new StudioError('Use the offline review controls.',405);
  const text=op==='read'?(located??await readReturn(request)):op==='save'?(await formData(request,32768,['reply'])).reply:null;
  if(op==='download'&&(await formData(request,128,['format'])).format!=='zip')throw new StudioError('Choose the review ZIP.');
  check();
  let reply,render;
  if(play){
    const game=reviewBuild(store,p,id);
    if(op==='download')return downloadTest(response,store,p,webBuilds,game,check);
    reply=gameReply(text,game.source);
    await webBuilds.verify(game.build);
    check();
    render=()=>playDesk({path,base,game,reply});
  }else{
    const film=await measuredFilm(store,reviewMedia,p,id,check);
    const source=filmSource(id,film);
    if(film.captions)verifyCaptions(film.captions);
    if(op==='download')return downloadFilm(response,reviewMedia,film,source,check);
    reply=filmReply(text,source,film.durationMs,film.captions);
    render=()=>desk({path,base,film,source,reply});
  }
  if(op==='save'){
    const note=saveReturn(store,p,id,reply);
    return redirect(response,root+'/canvas?note='+note);
  }
  if(!play)response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; media-src 'self'; script-src 'self'");
  return page(response,render());
}
