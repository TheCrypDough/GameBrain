import {StudioError} from '../studio-fields.mjs';
import {teamReplies,writingRoom,writingTeam} from './detail-team-page.mjs';
import {titlePicker} from './lettering-panel.mjs';
import {surfacePanel} from './surface-panel.mjs';
import {detailPanel} from './detail-panel.mjs';
import {reviewMoment,sourceChoices} from './review-moment.mjs';
import {shotOrder,crewLink} from './shot-brief.mjs';
import {clipStart} from './clip-page.mjs';
import {cameraPage,takePage} from './camera-page.mjs';
import {savedTake} from './take-route.mjs';
import {cropPage} from './crop-page.mjs';

const titleSource=pin=>pin.size>0&&pin.size<=96*1024*1024&&/\.mp4$/iu.test(pin.filename);

export async function servePlayable([,p,id,edit],{store,runner,libraryFiles,bloodshotPreview,playableClip,request,response,query,check,formData,reply,render,page}){
  const project=store.project(p),details=store.library.playable;
  response.setHeader('Cache-Control','private, no-store');
  if(id==='print'||id==='titles'){
    const titles=id==='titles';
    if(edit||query.size&&(!titles||!libraryFiles||query.size!==1||!query.has('clip')&&!query.has('movie')))
      throw new StudioError('Open a project from this device.');
    if(request.method!=='GET')throw new StudioError('The project file opens on your device.',405);
    const selected=query.get('clip')??query.get('movie');
    if(selected!==null){
      if(!/^[a-f0-9-]{36}$/u.test(selected))throw new StudioError('Select one pinned MP4.');
      const pin=store.library.videoSource(p,selected);
      const version=store.library.version(pin.asset_id,selected);
      if(version.preview!=='video/mp4'||!titleSource(pin))throw new StudioError('Choose a pinned MP4 up to 96 MiB.',409);
      if(query.has('movie')){
        check();
        return libraryFiles.serve(request,response,version,true);
      }
    }
    const pins=titles&&libraryFiles?store.library.videoSources(p).filter(titleSource):[];
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; media-src 'self' blob:");
    return page(response,render({project,artwork:true,reopen:titles?'titles':true,pins,selected}));
  }
  if(id==='endings'){
    if(edit||query.size)throw new StudioError('Open endings from the choice editor.');
    if(!libraryFiles||!playableClip)throw new StudioError('Enable local FFmpeg to make an ending.',409);
    if(request.method==='GET'){
      const choices=sourceChoices(store.library,p).map(({version_id,asset_id,title,label})=>({
        source:version_id,title,label,preview:'/studio/library/assets/'+asset_id+'/versions/'+version_id+'/preview'
      }));
      return reply(response,{choices});
    }
    if(request.method!=='POST')throw new StudioError('Choose an ending first.',405);
    const fields=await formData(request,2048,['source','first','last','rate','sound']);
    const result=await playableClip({store,p,response,fields,check,ending:true});
    if(result&&!response.destroyed){check();return reply(response,result);}
    return;
  }
  if(edit==='reframe'&&id==='new')throw new StudioError('Open a saved version.',404);
  const film=edit==='reframe';
  if(id==='new'||film){
    const openShot=libraryFiles&&id==='new'&&!edit&&request.method==='GET';
    const select=openShot&&playableClip;
    const artwork=!!select&&query.get('artwork')==='1'&&query.getAll('artwork').length===1;
    const pick=new URLSearchParams(query);
    if(artwork)pick.delete('artwork');
    const order=shotOrder(store,p,pick,artwork?'printmark':'clue',openShot);
    const moment=reviewMoment(store,p,pick,select);
    if(artwork&&pick.size&&!moment&&!order)throw new StudioError('Choose one moment from a pinned clip.');
    if(artwork&&!bloodshotPreview)throw new StudioError('Enable the local Bloodshot renderer on this Studio host to pin artwork.',409);
    if((edit&&!film)||query.size&&!order&&!moment&&!artwork||!libraryFiles||!playableClip&&!order)throw new StudioError('Enable local FFmpeg on the Studio host to prepare a shot.',409);
    const detail=edit==='reframe'?id:null;
    if(request.method==='GET'){
      response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
        "; script-src 'self'; connect-src 'self'; media-src 'self' blob:");
      if(detail)return page(response,render({project,film,framing:details.source(p,detail).row}));
      return page(response,render({project,order,artwork,start:playableClip?sourceChoices(store.library,p,moment):null,film,tracking:!!bloodshotPreview}));
    }
    if(request.method!=='POST')throw new StudioError('Open a pinned clip first.',405);
    const fields=detail?await formData(request,32*1024,[],['render','take']):
      await formData(request,32*1024,['source','frame','rate','length','area','sound','method'],['keep']);
    if(detail&&fields.take!==undefined){
      if(fields.render!==undefined)throw new StudioError('Choose one camera action.');
      const {track,media}=details.source(p,detail);
      const current=()=>{check();details.source(p,detail);};
      const saved=await store.library.reframes.start(libraryFiles,p,{kind:'detail',id:detail},track,fields.take,current,media);
      current();
      return reply(response,savedTake(p,saved));
    }
    const result=await playableClip({store,p,response,fields,check,detail});
    if(result&&!response.destroyed){check();return reply(response,result);}
    return;
  }
  const token=query.get('discussion');
  if(query.size&&(query.size!==1||!id||request.method!=='GET'||edit==='edit'||!token))
    throw new StudioError('Open a saved playable detail.');
  if(edit==='crew'){
    if(request.method!=='GET')throw new StudioError('Open the writing room to check replies.',405);
    return reply(response,teamReplies(details,p,id,token));
  }
  if(!edit&&request.method==='GET'){
    const active=id?details.open(p,id):null;
    const list=details.list(p,active?.detail_id);
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+
      "; script-src 'self'; connect-src 'self'; media-src blob:");
    if(token)details.discussion(p,id,token);
    const room=active?.pinned?writingRoom(store,runner,p,id,token):null;
    return page(response,render({project,active,list,room,canStart:!!(libraryFiles&&playableClip),cuts:id?store.sceneSets.cuts(p,id):[]}));
  }
  if(!edit||!['GET','POST'].includes(request.method))throw new StudioError('Open the saved detail to edit it.',405);
  if(!libraryFiles)throw new StudioError('Open the Studio host with its Library.',409);
  if(request.method==='POST'){
    const {keep}=await formData(request,32*1024,['keep']);
    check();
    const {media}=details.source(p,id);
    await libraryFiles.verify(media);
    check();
    const result=details.revise(p,id,keep);
    return reply(response,{...result,link:'/studio/projects/'+p+'/content/details/'+result.id});
  }
  const {row,media,track,positions,span}=details.source(p,id);
  const chunks=[];
  for await(const chunk of libraryFiles.archiveChunks(media)){
    check();
    chunks.push(chunk);
  }
  check();
  details.source(p,id);
  return reply(response,{...track,title:row.title,copy:row.copy,path:positions,span,movie:Buffer.concat(chunks).toString('base64')});
}

export function playablePage({project,active,list,room,cuts,start,tracking,artwork,reopen,pins,selected,canStart,film,framing,shot,takes,cameraTeam,crop,choices,order},e){
  const content='/studio/projects/'+e(project.id)+'/content',base=content+'/details';
  if(reopen==='titles')return titlePicker(content,pins,selected,e);
  if(reopen)return `<article class="dt-desk qs" data-print-open data-artwork>
    <a class="back" href="${content}">← Content Studio</a>
    <section data-print-picker>
      <h1>Open a print project</h1>
      <p>Use an original GameBrain print ZIP. The shot opens on this device. You can change the print or the endings without tracking again.</p>
      <label>Editable print ZIP<input type="file" accept=".zip,application/zip"></label>
      <button type="button" class="quiet" hidden>Cancel</button>
      <p role="status"></p>
      <p>Save a new ZIP before closing to keep your changes. The original file stays as it was.</p>
    </section>
    ${surfacePanel(true)}
    <script type="module" src="/bloodshot/surface-resume.mjs"></script>
  </article>`;
  if(crop)return cropPage(content,crop,e);
  if(framing)return cameraPage(base,framing,e);
  if(film)return takePage(content,shot,takes,start,tracking,canStart,e,clipStart,cameraTeam?writingTeam(cameraTeam,e):'',choices,order);
  if(start)return clipStart(content,start,tracking,e,false,'',order,artwork);
  if(order)return `<article class="dt-desk">${crewLink(content,order,false,e)}<h1>Make a playable shot</h1>
    <p>Enable local FFmpeg on the Studio host to start with a pinned video.</p></article>`;
  function title(row){
    const inherited=row.from_version?' · from v'+row.from_version:'';
    const kind=row.origin.kind==='camera'?'Camera take':row.origin.kind==='library'?'Pinned video':row.origin.kind==='recording'?'Recording':'Film cut';
    return `<span>v${row.version}${inherited} · ${kind} · ${e(row.saved.slice(0,10))}</span>`;
  }
  function entry(row){
    const selected=active?.id===row.id;
    const link=selected?`<strong aria-current="page">${e(row.title)} · Open</strong>`:
      `<a href="${base}/${e(row.id)}">${e(row.title)}</a>`;
    return `<li><div>${link} ${title(row)}</div>
      <p>${e(row.copy.prompt)}</p>
      <dl><dt>Found</dt><dd>${e(row.copy.found)}</dd><dt>Passed by</dt><dd>${e(row.copy.missed)}</dd></dl>
      ${!row.pinned?'<p>Clip unpinned</p>':''}</li>`;
  }
  const rows=`<ol class="dt-saved">${list.map(entry).join('')}</ol>`;
  if(!active)return `<article class="dt-desk">
    <a class="back" href="${content}">← Content Studio</a>
    <h1>Playable details</h1><p>Let the audience spot a moving clue or miss it. Each scene keeps the clip and every version of the choice.</p>
    ${canStart?`<p><a class="action" data-start-detail href="${base}/new">Start with a pinned video</a></p>`:
      '<p>Enable local FFmpeg on the Studio host to start with a pinned video.</p>'}
    <details${list.length||canStart?'':' open'}><summary>Make a scene from footage</summary>
      <p>Open a <a href="${content}">film cut</a> or a <a href="${content}/recordings">rendered recording</a> in Bloodshot. Mark a frame, choose <b>Ask about this frame</b>, then <b>Inspect picture and sound</b>.</p>
      <p>Choose <b>Follow a detail</b>, tap a subject and track it. Check the path, write the two outcomes and save in Studio. New tracks need local Bloodshot previews on the host.</p></details>
    ${list.length?rows:'<p>No scenes saved here yet.</p>'}</article>`;
  const asset='/studio/library/assets/'+e(active.asset_id)+'#version-'+e(active.version_id);
  return `<article class="dt-desk" data-detail-desk data-link="${base}/${e(active.id)}">
    <a class="back" href="${base}">← Playable details</a>
    <h1>${e(active.title)}</h1>
    <p>${title(active)} · <a href="${asset}">Original clip</a>
      ${active.origin.kind==='camera'?` · <a data-dt-take href="${content}/reframe/${e(active.origin.id)}">Open the saved framing</a>`:''}</p>
    ${active.pinned?`<p><a data-film-both class="quiet" href="${content}/scenes?detail=${e(active.id)}">Film both endings</a> · Choose clips for the saved words and path in v${active.version}.</p>`:''}
    ${active.pinned&&canStart?`<p><a class="quiet" data-dt-reframe href="${base}/${e(active.id)}/reframe">Reframe this clip</a> · Make a clean video with the saved motion.</p>`:''}
    ${cuts.length?`<details><summary>Filmed choices · ${cuts.length}</summary><ul>
      ${cuts.map(c=>`<li><a href="${content}/scenes/${e(c.id)}">${e(c.title)} · v${c.number}</a></li>`).join('')}
    </ul></details>`:''}
    ${active.pinned?`<p data-detail-load role="status">Opening the saved clip…</p>
      ${writingTeam(room,e)}
      ${detailPanel(true)}
      <script type="module" src="/bloodshot/detail-desk.mjs"></script>`:
      `<p>Open the <a href="${asset}">exact Library version</a> and pin it to this project to edit the scene again.</p>`}
    <h2>Version history</h2>
    <p>Open any version to try a different path or ending. Saving keeps the version you started from.</p>
    ${rows}
  </article>`;
}
