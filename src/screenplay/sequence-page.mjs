import {gaps} from './sequence-plan.mjs';

const sum=(n,word)=>n+' '+word+(n===1?'':'s');
const short=text=>text.length>155?(text.slice(0,152).toWellFormed()+'…'):text;
const frameName=format=>format==='portrait'?'Vertical':'Wide';

export function sequencePage(project,{sequence:view,url,next},e){
  const {id,decision,version,chosen,scenes,cuts,limits}=view;
  const root='/studio/projects/'+project.id,script=url+'?script='+id;
  const jump=(s,part)=>script+'#scene-'+s.key+(part&&part.end-part.start<=900?'.'+part.start+'.'+part.end:'');
  const dir=(s,part)=>root+'/story-lab/short?path='+['script',decision,s.key,part.start,part.end].join('.');
  const link=(to,label)=>`<a href="${e(to)}" target="_blank" rel="noopener">${e(label)} ↗</a>`;
  const all=scenes.flatMap(s=>s.parts.flatMap(part=>part.boards));
  const ready=board=>board.current&&board.movies.some(m=>m.ready);
  const screenable=s=>s.parts.some(part=>part.boards.some(ready));
  const models=scenes.map(({number,parts})=>({number,parts:parts.map(({start,end,boards})=>({start,end,
    boards:boards.map(({id,current,movies})=>({id,current,movies:movies.filter(m=>current&&m.ready)}))}))}));
  const config={url,script:id,decision,request:next,scenes:models,limits};
  const movieNames=new Map();
  for(const board of all)for(const m of board.movies)movieNames.set(m.id,board.title+' · '+m.label);
  function boardLinks(b){
    const base=root+'/content/storyboards/'+b.id+'/1';
    return `<div class="sq-board"><bdi>${e(b.title)}</bdi> · ${b.lengths.reduce((a,n)=>a+n)}f · ${frameName(b.format)}
      ${!b.current?'<small>Earlier approval · review only</small>':''}
      <div class="sq-actions">
        ${link(base+'#film-timing','Shot timing')}
        ${b.current?link(base+'/reel','Film rehearsal')+link(b.adjust?base+'#film-timing':root+'/film-stage?board='+b.stage,b.adjust?'Adjust for stage':'Stage in 3D'):''}
      </div>
      ${b.performances.map(s=>link(root+'/actors/'+s.take+'/stage/'+s.id,(s.rendered?'Revisit ':'Render ')+s.label)).join('')}
      ${b.movies.filter(m=>m.problem).map(m=>link('/studio/library/assets/'+m.asset+'#version-'+m.id,m.label+' · '+m.problem)).join('')}
    </div>`;
  }
  function piece(s,part,i){
    const {start,end,boards}=part;
    const first=s.body.slice(0,start).split('\n').length,last=s.body.slice(0,end).split('\n').length;
    const lines=first===last?'Line '+first:'Lines '+first+'–'+last;
    const movies=boards.flatMap(b=>b.current?b.movies.filter(m=>m.ready).map(m=>({b,m})):[]);
    return `<section class="sq-part">
      <div class="sq-between"><span>${lines}</span>
        ${link(jump(s,part),'Show in script')}</div>
      <p class="sq-lines" dir="auto">${e(short(s.body.slice(start,end).trim()))}</p>
      ${movies.length?`<div class="sq-media">
        <button type="button" class="sq-preview" data-sq-preview aria-label="Preview movie">
          <video aria-hidden="true" preload="metadata" muted playsinline></video><span></span>
        </button><div><label>Movie for scene ${s.number}${s.parts.length>1?', part '+(i+1):''}
        <select data-sq-pick>
          <option value="">Leave out of this cut</option>
          ${movies.map(({b,m},i)=>`<option value="${m.id}" data-board="${e(b.title)}">${i+1} · ${e(b.title)} · ${e(m.label)} · ${frameName(m.format)} · ${m.frames}f</option>`).join('')}
        </select></label></div></div>`:''}
      <details ${!movies.length?'open':''}><summary>${sum(boards.length,'shot board')} · ${movies.length?sum(movies.length,'movie'):'No available movie'}</summary>
        ${boards.map(boardLinks).join('')}
      </details></section>`;
  }
  function scene(s){
    const open=gaps(s.body,s.parts.filter(part=>part.boards.some(b=>b.current)));
    const covered=s.parts.some(part=>part.boards.some(b=>b.current));
    const canDirect=decision&&!s.stale;
    const status=s.stale?'Check chapter':screenable(s)?'Footage ready':covered?'Needs footage':'Needs a board';
    return `<article id="sq-scene-${s.number}" data-sq-scene="${s.number}">
      <div class="sq-between"><span>Scene ${String(s.number).padStart(2,'0')}</span>
        <span class="sq-state" data-ready="${screenable(s)}">${canDirect?status:'Review only'}</span></div>
      <h2 dir="auto">${e(s.heading||'Untitled scene')}</h2>
      ${s.stale?'<p>The chapter approval changed. Review this scene in the script before using its footage.</p>':''}
      ${s.parts.map((part,i)=>piece(s,part,i)).join('')}
      ${!canDirect?link(jump(s),'Open scene'):!open.length?'':`<div class="sq-gaps">
        <strong>${covered?'Lines without a board':'Start from the script'}</strong>
        ${open.map(part=>{
          const direct=part.end-part.start<=900;
          return `<div><p dir="auto">${e(short(s.body.slice(part.start,part.end)))}</p>
            <div class="sq-actions">${direct?link(dir(s,part),'Direct these lines'):''}
            ${link(jump(s,part),direct?'Read in script':'Choose up to 900 characters in script')}</div></div>`;
        }).join('')}
      </div>`}
    </article>`;
  }
  const available=scenes.filter(screenable).length;
  const jumpBack=chosen&&chosen!==id?url+'?script='+chosen:script+'#production';
  return `<div class="sq-desk" data-sq="${e(JSON.stringify(config))}">
    <nav class="sq-actions" aria-label="Sequence tools">
      <a href="${script}">← Screenplay · v${version}</a>
      ${cuts.length?'<a href="#cuts">Saved cuts</a>':''}
      ${available?'<a href="#assemble">Review selection</a>':''}
    </nav>
    <header>
      <span class="sq-kicker">Screenplay sequence · ${decision?'In production':'Saved version'} · Private</span>
      <h1 dir="auto">${e(view.title)}</h1>
      <p>${sum(scenes.length,'scene')} · ${sum(all.filter(b=>b.current).length,'current board')} · ${available} with pinned footage</p>
      ${decision?'<p>Follow the script from top to bottom. Choose one movie per passage, or direct the lines that still need a board.</p>':
        `<p>Choose a production version to direct scenes and edit their footage. <a href="${jumpBack}">${chosen?'Open the chosen version':'Review this script'}</a></p>`}
    </header>
    <nav aria-label="Jump to a scene" class="sq-strip">${scenes.map(s=>`<a href="#sq-scene-${s.number}" data-ready="${screenable(s)}" aria-label="Scene ${s.number} · ${e(s.heading)}">${String(s.number).padStart(2,'0')}</a>`).join('')}</nav>
    <div class="sq-layout">
      <div class="sq-scenes">${scenes.map(scene).join('')}</div>
      <aside id="assemble">
        ${available?`<form data-sq-form>
          <div class="sq-between"><h2>Your cut</h2><span>24 fps</span></div>
          <div class="sq-actions">
            <button type="button" class="quiet" data-sq-fill>Fill empty choices</button>
            <button type="button" class="quiet" data-sq-clear>Clear</button>
          </div>
          <p>Fill prefers filmed performances, then rehearsals in the same shape. You can change each pick.</p>
          <ol data-sq-list></ol>
          <p class="sq-total" data-sq-total aria-live="polite"></p>
          <button type="button" class="quiet" data-sq-watch>Watch selection</button>
          <label>Private cut title<input type="text" maxlength="100" required data-sq-title value="Sequence · v${version}"></label>
          <label class="sq-check"><input type="checkbox" data-sq-split> Split movies into shots</label>
          <div data-sq-note role="status"></div>
          <button class="action" type="submit" data-sq-save disabled>Make editable cut →</button>
          <p>Opens in Content Studio. This leaves the boards, movies and earlier edits alone.</p>
        </form>`:`<section><h2>From scene to cut</h2><p>Direct a few lines with the film crew. Rehearse a board or perform it on Film stage. Save the movie to the project Library and reopen this sequence.</p><p>Only pinned movies from the chosen version can go into a cut.</p></section>`}
      </aside>
    </div>
    ${cuts.length?`<section id="cuts"><h2>Saved cuts</h2>
      <p>These are the original picks. A later edit in Content Studio may use other clips.</p>
      ${cuts.map(c=>`<div class="sq-cut"><a href="${root}/content/cuts/${c.cut}">${e(c.title)} →</a>
        <details><summary>${sum(c.picks.length,'movie')}${c.split?' · Split into shots':''}${c.active?'':' · Earlier approval'}</summary>
        <ol>${c.picks.map(v=>`<li>${e(movieNames.get(v)||'Earlier movie')}</li>`).join('')}</ol></details></div>`).join('')}
    </section>`:''}
    <dialog data-sq-player aria-labelledby="sq-playing">
      <div class="sq-between"><h2 id="sq-playing"></h2><button type="button" class="quiet" data-sq-close>Close</button></div>
      <video playsinline controls preload="none"></video>
      <p data-sq-info role="status"></p>
      <div class="sq-actions"><button class="quiet" data-sq-prev>Previous</button><button class="quiet" data-sq-next>Next</button></div>
    </dialog>
  </div>${available?'<script type="module" src="/screenplay/sequence-client.mjs"></script>':''}`;
}
