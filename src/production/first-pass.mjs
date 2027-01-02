import {createHash,randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {formats,suggestOutputs,playKinds} from './plan.mjs';
import {downloadStarter} from './portable-start.mjs';
import {ideaProduction} from './opening.mjs';
import {starterSubject,changePicture,separateVariation,variationSummary,variations} from './variation.mjs';
import {preparedChoices} from './starters.mjs';
import {tripPanel} from '../landscape/trip-page.mjs';
import {tips as challenges} from '../rule-lab/pitch.mjs';
import {controls} from '../rule-lab/play-page.mjs';
import {front} from '../figure/inside-markup.mjs';
import {standalonePage} from '../figure/portable.mjs';
import {previewLevel,servePlayer} from '../canvas-rehearsal.mjs';
import {levelKind} from '../levels/kinds.mjs';

// Keep book and shared-format starts (including the optional continuity
// rule for animation) on their dedicated production form.
function proposal(idea){
  if(!idea?.body||idea.direction||idea.intro_mission)return;
  const outputs=suggestOutputs(idea.body,'content');
  const [piece]=outputs;
  if(outputs.length!==1||['other','book','animation','feature','stopmotion'].includes(piece.kind))return;
  const current={vision:idea.body,outputs};
  const choices=preparedChoices(current,{...piece,id:'first'});
  const revision=createHash('sha256').update(JSON.stringify([idea.project_id,idea.brief_id,current,choices])).digest('hex');
  return {current,choices,revision};
}

const tips={
  ...challenges,
  scene:'Stand-ins show timing, color and framing. Step inside to try two paths. Change the cast in Film stage.',
  drawing:'Try one character’s poses. Hold a drawing longer in Cel Studio.',
  landscape:'Take control mid-shot to explore on foot.',
  scroll:'Try the first jump. Change the gap or the jump height in Level Studio.',
  shooter:'Find the first clear line of sight. Play the course in Level Studio.',
  quest:'Follow the path to a meeting. Try giving a different answer.',
  life:'Pick a routine. Can you reach the next room before time runs out?',
  stealth:'Find cover and watch the patrol. When is it safe to move?',
  voxel:'Find a landmark on the map and try to reach it on foot.'
};

export function firstPictures(store,idea){
  const draft=proposal(idea);
  if(!draft)return;
  const {current,choices,revision}=draft;
  return {rows:settings(store,choices),revision,id:randomUUID(),title:formats[current.outputs[0].kind]};
}

function settings(store,choices,home,source){
  return choices.map(choice=>{
    const {label,summary,preview,path}=choice;
    let picture=preview;
    if(preview.kind==='scene'){
      const {a,b,plan}=preview;
      const figures=[store.filmStage.standIn('a',a).data];
      if(b)figures.push(store.filmStage.standIn('b',b).data);
      picture={kind:'scene',plan,figures};
    }
    const menu=variations(preview);
    const subject=source&&starterSubject(source.plan,source.piece,choice,menu);
    const changes=menu.map(option=>{
      const revised={...preview,[option.part]:{...preview[option.part],...option.patch}};
      return {...option,summary:option.summary??variationSummary(revised),...(home&&{href:home+variationPath(path,option.key)})};
    });
    return {label,summary,picture,...(source&&{subject,team:source.link+'?starter='+subject}),
      ...(changes.length&&{changes}),tip:preview.drive?'Hold Go or W to follow the gates. Choose Review run to cut a movie.':tips[preview.genre??preview.kind],...(home&&{href:home+path})};
  });
}

export function variationPath(path,key){
  return path.replace(/([?&](?:startPiece|piece)=[^&]+)/u,'$1~'+key);
}
function selected(index,choices){
  const [i,change]=separateVariation(index);
  const choice=/^(?:0|[1-9]\d?)$/u.test(i)&&choices[i];
  if(!choice)throw new StudioError('Choose one of the suggested editors.');
  return changePicture(choice.preview,change);
}
async function tryGame(preview,response,read){
  if(preview?.kind==='level')return previewLevel(preview.data,levelKind(preview.genre),response,read);
  if(preview?.kind!=='rules')throw new StudioError('Choose one game to play.');
  // No film triggers, external scripts or linked media in an idea preview.
  const player=await standalonePage('challenge',e=>controls(preview.game,e));
  return servePlayer(player,response,read);
}

const downloadKind=query=>query.has('offline')?'offline':query.has('godot')?'godot':null;

// Read exactly one active piece on demand. A book opens in Manuscript.
// Private planning text stays here even if the player has a linked project.
export function piecePictures(owner,plan,piece,{store,request,response,query,check}){
  const offline=downloadKind(query);
  if(request.method!=='GET'||query.size&&!(query.size===1&&(query.has('option')||offline)))
    throw new StudioError('Choose a single piece to preview.');
  function read(){
    check();
    const saved=store.production.latest(owner);
    if(saved?.id!==plan)throw new StudioError('Reopen the idea to preview the current plan.',409);
    const row=saved.outputs.find(r=>r.id===piece);
    if(!row||['book','other'].includes(row.kind))throw new StudioError('Choose a visual piece.',404);
    const choices=preparedChoices(saved,row);
    if(!query.size)return {row,choices};
    const index=query.get(offline||'option');
    return selected(index,choices);
  }
  if(offline)return downloadStarter(store.filmStage,response,read,offline);
  const result=read();
  if(query.size)return tryGame(result,response,read);
  const {row,choices}=result,home='/studio/projects/'+(row.project??owner);
  const rows=settings(store,choices,home,{plan,piece,link:'/studio/projects/'+owner+'/production/'+plan+'/'+piece});
  response.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'});
  return response.end(JSON.stringify({title:formats[row.kind],rows}));
}

function currentDraft(store,p,{id,revision,option}){
  const draft=proposal(store.studioIdea(p)),latest=store.production.latest(p);
  if(!draft||draft.revision!==revision||latest&&latest.id!==id)
    throw new StudioError('Reopen your idea and check the current plan before starting.',409);
  return {...draft,preview:selected(option,draft.choices)};
}

// Regenerate a starter from the current proposal. The frame never accepts
// level data, a named player script, a creator's title, or a saved game.
// Rebuild a single visual piece from the current suggestion. A URL cannot
// supply a pitch, editor settings, or the ID of another project's piece.
function tryProposal(p,{store,query,response,check}){
  const offline=downloadKind(query),play=!!offline||query.has('option');
  if(query.size!==2+Number(play)||!query.has('piece')||!(/^(0|[1-9]\d?)$/u.test(query.get('piece'))))
    throw new StudioError('Choose one of the suggested pieces.');
  function read(){
    check();
    const idea=store.studioIdea(p);
    const draft=ideaProduction(idea);
    if(!draft||idea.intro_mission||store.production.latest(p)||draft.seed!==query.get('proposal'))
      throw new StudioError('Reopen the current idea to see its latest plan.',409);
    const row=draft.outputs[Number(query.get('piece'))];
    if(!row||['book','other'].includes(row.kind))throw new StudioError('Choose a visual piece.',404);
    const choices=preparedChoices({vision:idea.body,outputs:draft.outputs},{...row,id:'preview'});
    return play?selected(query.get(offline||'option'),choices):{row,choices};
  }
  if(offline)return downloadStarter(store.filmStage,response,read,offline);
  const result=read();
  if(play)return tryGame(result,response,read);
  const rows=settings(store,result.choices);
  response.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store'});
  return response.end(JSON.stringify({title:formats[result.row.kind],rows}));
}

export function playPicture(p,tools){
  const {store,query,response,check}=tools;
  if(query.has('proposal'))return tryProposal(p,tools);
  const offline=downloadKind(query);
  if(query.size!==2||!query.has('revision')||!offline&&!query.has('option'))
    throw new StudioError('Choose one preview from this idea.');
  const fields={revision:query.get('revision'),option:query.get(offline||'option')};
  const read=()=>{
    check();
    return currentDraft(store,p,fields).preview;
  };
  if(offline)return downloadStarter(store.filmStage,response,read,offline);
  return tryGame(read(),response,read);
}

export function startPicture(store,p,fields){
  const {id,option,variation}=fields;
  if(!/^(?:0|[1-9]\d?)$/u.test(option))throw new StudioError('Choose a starting point.');
  const draft=currentDraft(store,p,fields);
  if(variation)changePicture(draft.preview,variation);
  const saved=store.production.save(p,{id,parent:null,...draft.current});
  const [piece]=saved.outputs;
  // On a repeated form, respect the current destination of a linked piece.
  const target=piece.project??p;
  const path=preparedChoices(saved,piece)[option].path;
  return '/studio/projects/'+target+(variation?variationPath(path,variation):path);
}

export function sharedPictures(outputs,proposal){
  const pieces=outputs?.flatMap((row,index)=>['book','other'].includes(row.kind)?[]:[{index,label:formats[row.kind]}]);
  if(!pieces?.length)return;
  return {shared:true,levels:outputs.some(row=>playKinds.includes(row.kind)),proposal,pieces};
}

export function picturePlayers(pass,e){
  if(!pass)return '';
  const level=pass.shared?pass.levels:pass.rows.some(row=>['level','rules'].includes(row.picture.kind));
  const game=level?`<dialog class="ip-game" data-ip-game aria-labelledby="ip-level">
    <div><strong id="ip-level"></strong><button type="button" data-ip-back>Back to idea</button></div>
    <div data-ip-player></div>
  </dialog>`:'';
  const inside=`<template data-step-inside>
    <dialog class="ip ip-pitch" aria-labelledby="ip-shot-title">
      <header><h2 id="ip-shot-title">Step inside</h2><button type="button" data-exit-shot>Back to idea</button></header>
      <p>Play the first shot or take control now. Tap a destination to walk there, then confirm. These are rehearsal choices.</p>
      ${front()}
    </dialog>
  </template>`;
  return game+inside+tripPanel(e,null,'idea')+'<script type="module" src="/production/first-picture.js"></script>';
}

export function picturePanel(base,pass,e,canPin=false){
  if(!pass)return '';
  const {rows=[],id,revision,title='',shared}=pass;
  const picks=pass.proposal?`<label data-ip-trial${pass.pieces.length===1?' hidden':''}><span>Preview a piece</span>
      <select data-ip-pick>${pass.pieces.map(({label,index})=>`<option value="${index}" data-ip-url="${base}/production/first?proposal=${pass.proposal}&amp;piece=${index}">${e(label)}</option>`).join('')}</select>
    </label>`:'';
  const content=`<div class="ip-monitor" data-guide-clear>
      <div class="ip-picture" data-ip-frame hidden></div>
      <div class="ip-controls" data-ip-controls hidden>
        <button type="button" data-ip-play>Play</button>
        <input type="range" min="0" step="1" value="0" data-ip-scrub aria-label="Preview frame">
        <span data-ip-clock></span>
        <button type="button" data-ip-try hidden></button>
        <button type="button" data-ip-alternate hidden></button>
      </div>
      <p data-ip-message role="status"></p>
      <details data-ip-movie hidden>
        <summary>Make a video</summary>
        <p>Silent preview. Use the slider above to mark the first and last frames you want to keep.</p>
        <p data-ip-movie-cut aria-live="polite"></p>
        <div class="ip-trim">
          <button type="button" class="quiet" data-ip-movie-first>Start here</button>
          <button type="button" class="quiet" data-ip-movie-last>End here</button>
          <button type="button" class="quiet" data-ip-movie-full>Full clip</button>
        </div>
        <button type="button" class="action" data-ip-movie-make>Render video</button>
        <button type="button" class="quiet" data-ip-movie-stop hidden>Cancel</button>
        <progress aria-label="Frames rendered" data-ip-movie-progress hidden></progress>
        <small data-ip-movie-note role="status"></small>
        <a class="action" data-ip-movie-file hidden>Download video</a>
        ${canPin?`<details data-ip-library hidden>
          <summary>Continue in Studio</summary>
          <div data-ip-pin-fields>
            <p data-ip-destination></p>
            <label>Shot title<input data-ip-name maxlength="80" autocomplete="off" placeholder="A turn in the light"></label>
            <small data-ip-ref role="status"></small>
            <button type="button" class="quiet" data-ip-mark>Use current frame</button>
            <small>Pin the finished video, title, timing and checksum on your Studio host. Your pitch and notes stay here.</small>
            <button type="button" class="action" data-ip-retain>Pin to Library</button>
          </div>
          <p data-ip-kept role="status"></p>
          <div class="ip-after">
            <a hidden target="_blank" rel="noopener" data-ip-open-assembly>Start a cut ↗</a>
            <a hidden target="_blank" rel="noopener" data-ip-open-take>Log a take ↗</a>
            <a hidden target="_blank" rel="noopener" data-ip-open-film>Reframe ↗</a>
            <a hidden target="_blank" rel="noopener" data-ip-open-play>Follow a detail ↗</a>
            <a hidden target="_blank" rel="noopener" data-ip-open-link>Library ↗</a>
          </div>
        </details>`:''}
      </details>
      <details data-ip-report hidden>
        <summary>Compare paths</summary>
        <p data-ip-next></p>
        <small>Check this draft first. Nothing is sent here.</small>
        <blockquote data-ip-for-note></blockquote>
        <div data-ip-copy></div>
        <button type="button" class="quiet" data-ip-clear>Clear local results</button>
        <small>These results last only on this page. Clearing them leaves any copied notes alone.</small>
      </details>
    </div>
    <div class="ip-next" data-guide-clear>
      ${picks}
      <label${pass.starter?' hidden':''}><span data-ip-title>${e(title)} · Start in</span>
        <select name="option" data-ip-choice>${rows.map((entry,i)=>`<option value="${i}"${entry.picture?.kind==='landscape'?' data-ip-landscape':''} data-setup="${e(JSON.stringify(entry))}">${e(entry.label)}</option>`).join('')}</select>
      </label>
      ${pass.proposal?`<div class="ip-decide" data-ip-trial>
        <a class="action" href="#shared-plan">Review the plan ↓</a>
        <small>Try a starter here. Save the plan below to edit it. Nothing goes to the crew.</small>
      </div>`:''}
      ${shared?'':'<button type="submit" class="action">Save plan and open editor →</button><small>Private draft. Previewing here leaves the plan and crew untouched.</small>'}
      <div class="ip-variations" data-ip-variations hidden>
        <label>Try a variation
          <select data-ip-variation name="variation" disabled></select>
        </label>
        <button type="button" data-ip-compare class="quiet" hidden>Show original</button>
        ${pass.starter?'<button type="button" data-ip-end class="quiet" hidden>End comparison</button>':''}
        <small data-ip-look aria-live="polite"></small>
        ${shared&&!pass.starter?'<a data-ip-team hidden>Try with the team →</a>':''}
      </div>
      <div aria-live="polite">
        <p data-ip-summary></p>
        <p data-ip-tip></p>
      </div>
      <div data-ip-portable>
        <button type="button" class="quiet" data-ip-download disabled>Download offline</button>
        <button type="button" class="quiet" data-ip-godot hidden disabled>Download Godot project</button>
        <small role="status" data-ip-download-note></small>
      </div>
    </div>`;
  if(shared)return `<div class="ip-start" data-saved-picture hidden>${content}</div>`;
  return `<form class="ip-start" data-first-picture method="post" action="${base}/production/first" aria-label="First pass">
    <input type="hidden" name="id" value="${id}">
    <input type="hidden" name="revision" value="${revision}">
    ${content}
  </form>`;
}
