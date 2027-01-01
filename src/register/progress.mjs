import {decisions,stages} from './takes.mjs';

const duration=ms=>String(ms/1000)+' s';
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
    <div class="mc-links"><a href="${board}/rehearse">${clips.length===shots.length?'Rehearse the sequence':'Rehearse missing shots'} →</a>
      ${clips.length===shots.length?`<a href="${board}#sequence-actions">Rough cut options →</a>`:''}
      ${view.latest!==b.version?`<a href="${view.base}/${b.id}/${view.latest}#shoot">Check keepers on v${view.latest} →</a>`:''}
    </div>
    ${shots.some(s=>s.keeper)?`<p>${view.canPlace?'Review a keeper to place it on a new board version. Check its original references before using it.':'Connect the private Library on this host to place a keeper.'}</p>`:''}
  </section>`;
}
