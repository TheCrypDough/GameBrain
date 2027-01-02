import {decisions,stages} from './takes.mjs';

const duration=ms=>String(ms/1000)+' s';
const status={gap:'Needs footage',keeper:'Review keeper',pin:'Pin missing',clip:'On board'};

export function overview({boards,counts,base,root},e){
  const lines=boards.map(b=>{
    const path=base+'/'+b.id+'/'+b.version;
    const n=b.rows.filter(r=>r.state==='clip').length;
    return `<li data-sequence>
      <div class="mc-bar">
        <a href="${path}" dir="auto" data-board-name>${e(b.title)} · v${b.version}</a>
        ${b.rows.length?`<span>${n}/${b.rows.length} with footage</span>`:
          `<a href="${root}/content/storyboards/${b.id}">Add the first shot →</a>`}
      </div>
      ${b.rows.length?`<details><summary>Shots · ${b.rows.length}</summary>
        <ol>${b.rows.map(r=>`<li data-status="${r.state}">
          <a href="${path}#shoot-${r.number}">
            <span><small>Shot ${r.number}${r.code?' · '+(r.slate||r.code):''}</small><bdi>${e(r.title)}</bdi></span>
            <span>${status[r.state]}<small>${r.logged} take${r.logged===1?'':'s'}${r.ms?' · '+duration(r.ms):''}</small></span>
          </a></li>`).join('')}</ol></details>`:''}
    </li>`;
  }).join('');
  return `<h1>Match shots</h1><section id="production" data-mc-production aria-label="Shoot progress">
    <h2>Shoot progress</h2>
    ${boards.length?`<p>Latest version of each storyboard. Open a sequence to check continuity or jump to a single shot.</p>
      <div class="mc-tally"><span><b>${counts.clips}/${counts.shots}</b> with pinned footage</span>
        <span><b>${duration(counts.ms)}</b> in trims</span><span><b>${counts.logged}</b> logged takes</span></div>
      <div class="mc-search" hidden>
        <label>Find a shot<input type="search" maxlength="120" autocomplete="off" placeholder="Board, shot name or code"></label>
        <label>Show<select><option value="">All shots</option>${Object.entries(status).map(([id,name])=>
          `<option value="${id}">${name}</option>`).join('')}</select></label>
        <button type="button" class="quiet">Clear</button>
      </div>
      <p role="status" data-mc-count></p>
      <ul class="mc-boards">${lines}</ul>`:
      `<p>Make a storyboard. When you add shots, you can track your performances and find changes in a character, costume or place.</p>
      <a class="action" href="${root}/content/storyboards">Start a storyboard</a>`}
  </section>`;
}

const numbered=(n,label)=>`<span class="mc-sr">Shot ${n} · </span>${label}`;

function next(view,s,board){
  const {shot,keeper,take,missingPin,logged}=s;
  const log=view.root+'/content/takes/'+view.board.id+'/'+view.board.version+'/'+shot.id;
  if(missingPin)return ['Pin missing','Find clip','/studio/library/assets/'+shot.video.asset_id+'#version-'+shot.video.id,'warn'];
  if(take&&take.latest!==take.revision)
    return ['Now '+decisions[take.status].toLowerCase(),'Read decision',log+'#decision-'+take.recent,'warn'];
  if(shot.video){
    if(take&&view.canPlace)return [take.slate,'Watch',log+'#watch-'+take.id,'clip'];
    return [take?.slate||'Attached clip','Open shot',board+'#shot-'+shot.id,'clip'];
  }
  if(keeper)return [stages[keeper.stage]+'\n'+keeper.slate,view.canPlace?'Keeper waiting':'Review keeper',log+'#take-'+keeper.id,'keep'];
  if(logged)return ['Needs footage',logged+' take'+(logged===1?'':'s'),log,'gap'];
  return [shot.still?'Still only':shot.standIn?'Stand-in':'Needs footage','Log a take',log,'gap'];
}

// Start on an empty shot without a keeper. The creator may pick any
// shot, including one already in the edit. Opening Canvas sends nothing.
export function invite(view,e){
  const {board:b,root,shots}=view;
  if(!shots.length)return '';
  const focus=shots.find(s=>!s.shot.video&&!s.keeper)||shots.find(s=>!s.shot.video)||shots[0];
  return `<form class="mc-invite" method="get" action="${root}/canvas">
    <label>Plan a shot with the crew
      <select name="studioWork">
        ${shots.map(s=>`<option value="shoot.${b.id}.${b.version}.${s.number}"${s===focus?' selected':''}>
          Shot ${s.number} · ${e(s.shot.title)}</option>`).join('')}
      </select></label>
    <button class="quiet">Draft a shot plan →</button>
    <small>Start with framing, continuity, asset reuse and ${view.project.media==='game'?'player control':'sound'}. You choose what to send.</small>
  </form>`;
}

export function progress(view,e){
  const {board:b,root,shots,changes}=view;
  if(!shots.length)return '';
  const board=root+'/content/storyboards/'+b.id+'/'+b.version;
  const clips=shots.filter(s=>s.shot.video&&!s.missingPin);
  const time=clips.reduce((n,{shot:{video:v}})=>n+v.end-v.start,0);
  const missing=shots.filter(s=>s.missingPin).length;
  const flags=new Map();
  for(const c of changes){
    const intent=c.history[0]?.intent;
    if(intent==='change')continue;
    const number=c.to.number;
    if(!flags.has(number))flags.set(number,[]);
    flags.get(number).push(`<a href="#match-${number}-${c.code}">${numbered(number,(intent==='fix'?'Repair ':'Check ')+c.code)}</a>`);
  }
  return `<section class="mc-progress" id="shoot" aria-labelledby="shoot-title">
    <div class="mc-bar"><h2 id="shoot-title">Shoot progress</h2>
      <span>Board v${b.version} · <b>${clips.length}/${shots.length}</b> with pinned footage · ${duration(time)}${missing?' · '+missing+' missing a pin':''}</span></div>
    <ol>${shots.map(s=>{
      const {number,shot}=s;
      const [state,label,href,kind]=next(view,s,board);
      return `<li id="shoot-${number}" data-progress="${kind}">
        <div><small>Shot ${number}${shot.video?' · '+duration(shot.video.end-shot.video.start):''}</small>
          <a href="${board}#shot-${shot.id}" dir="auto">${e(shot.title)}</a></div>
        <div><small>${state}</small><a href="${href}">${numbered(number,label)}</a></div>
        ${flags.has(number)?`<div class="mc-flags" data-selection>${flags.get(number).join('')}</div>`:''}
      </li>`;
    }).join('')}</ol>
    <div class="mc-links">
      ${view.canPlace&&(clips.length||shots.some(s=>s.keeper))?`<a class="action" href="${view.path}?keepers=1">${shots.some(s=>s.keeper)?'Screen keepers':'Screen board'} →</a>`:''}
      ${view.available&&clips.length>=2?'<button type="button" class="quiet" data-check-footage>Compare footage</button>':''}
      <a href="${board}/rehearse">${clips.length===shots.length?'Rehearse the sequence':'Rehearse missing shots'} →</a>
      ${clips.length===shots.length?`<a href="${board}#sequence-actions">Rough cut options →</a>`:''}
      ${view.latest!==b.version?`<a href="${view.base}/${b.id}/${view.latest}#shoot">Check keepers on v${view.latest} →</a>`:''}
    </div>
    ${shots.some(s=>s.keeper)?`<p>${view.canPlace?'Review a keeper to place it on a new board version. Check its original references before using it.':'Connect the private Library on this host to place a keeper.'}</p>`:''}
  </section>`;
}
