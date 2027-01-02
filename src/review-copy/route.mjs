import {StudioError} from '../studio-fields.mjs';
import {checkFilmTime} from '../film-feedback.mjs';
import {verifyCaptions} from '../captions.mjs';
import {captionTrack,e,layout,momentPlayer} from '../studio-pages.mjs';
import {downloadFilm} from './export.mjs';
import {filmReply,filmSource,readReturn,saveReturn} from './reply.mjs';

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

function returnPanel(path,reply){
  if(!reply)return `<section class="panel" id="return">
    <h2>Bring feedback back</h2>
    <p>Choose the viewer’s small JSON file or paste the complete reply. You can replay the moment before saving.</p>
    <form method="post" action="${path}/read" enctype="multipart/form-data">
      <label>Feedback file<input type="file" name="file" accept=".json,application/json"></label>
      <label>Or paste feedback text<textarea name="text" rows="4" maxlength="8192" spellcheck="false"></textarea></label>
      <button class="quiet">Review feedback</button>
    </form></section>`;
  const {data,playback}=reply;
  return `<section class="panel" id="check">
    <h2>Review feedback</h2><p class="cue-change">${e(playback)}</p>
    <blockquote class="prose" dir="auto">${e(data.observation)}</blockquote>
    <p>This is a self-reported observation. The copy code matches. You cannot verify the sender or playback from this file.</p>
    <form method="post" action="${path}/save">
      <input type="hidden" name="reply" value="${e(JSON.stringify(data))}">
      <button class="action">Save private Canvas note</button></form>
    <p>This places the feedback in your project conversation. It does not ask the crew, count a guest screening or change the cut.</p>
    <a href="${path}#return">Discard and open another reply</a>
  </section>`;
}
function desk({path,base,film,source,reply}){
  const edition=source.slice(0,12),preview=base+'/preview';
  const player=reply?`<video class="review-video" controls playsinline preload="metadata"
    aria-label="Original cut" src="${preview}/media"${reply.data.muted?' muted':''}>${captionTrack(film.captions,preview+'/captions',reply.data.captions)}</video>`:'';
  return layout('Offline screening',`<div data-review-copy>
    <div class="hero"><a href="${preview}">← Preview · ${e(film.label)}</a>
      <h1>Offline screening</h1>
      <p>Copy ${edition} · <a href="${base}/first-screening">Use a temporary invitation instead</a></p></div>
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

export async function reviewRoute([,p,id,op],{store,request,response,reviewMedia,formData,page,redirect,check}){
  const root='/studio/projects/'+p,base=root+'/revisions/'+id,path=base+'/review-copy';
  if(!reviewMedia)throw new StudioError('The private preview is unavailable.',404);
  if(!op&&request.method==='GET'){
    const film=store.revisionPreview(p,id);
    return page(response,desk({path,base,film,source:filmSource(id,film)}));
  }
  if(!op||request.method!=='POST')throw new StudioError('Use the offline screening controls.',405);
  const text=op==='read'?await readReturn(request):op==='save'?(await formData(request,32768,['reply'])).reply:null;
  if(op==='download'&&(await formData(request,128,['format'])).format!=='zip')throw new StudioError('Choose the screening ZIP.');
  check();
  const film=await measuredFilm(store,reviewMedia,p,id,check);
  const source=filmSource(id,film);
  if(film.captions)verifyCaptions(film.captions);
  if(op==='download')return downloadFilm(response,reviewMedia,film,source,check);
  const reply=filmReply(text,source,film.durationMs,film.captions);
  if(op==='save'){
    const note=saveReturn(store,p,id,reply);
    return redirect(response,root+'/canvas?note='+note);
  }
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; media-src 'self'; script-src 'self'");
  return page(response,desk({path,base,film,source,reply}));
}
