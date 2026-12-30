import {bodies,suits,moves,faces} from '../figure/recipe.mjs';
import {roleNames} from '../quest/costume.mjs';
import {playKinds} from './plan.mjs';

const actorPath=(p,take)=>'/studio/projects/'+p+'/actors/'+take;
const label=r=>r.name+' · v'+r.version;
const projectName=r=>r.home?'Original project · '+r.title:r.title;
const picker=(rows,current,e)=>rows.map(row=>`<option value="${row.id}"${row.id===current?' selected':''}>${e(row.label)}</option>`).join('');

export function castPage({base,link,cast},e){
  const {saved,selected,projects,target,source,performance:take,page,paged}=cast;
  const url=link+'/cast';
  const browse=url+'?from='+source.id;
  const takes=[...page.rows];
  if(take&&!takes.some(row=>row.id===take.id))takes.unshift(take);
  const choices=takes.map(row=>({id:row.id,label:label(row)}));
  const others=saved.outputs.filter(o=>o.id!==selected.id);
  return `<div class="pp pp-cast" data-production-cast>
    <nav class="pp-links" aria-label="Casting"><a href="${link}">← ${e(selected.name)}</a>
      <a href="/studio/projects/${target.id}/actors">Create a performance ↗</a>
      <a href="/studio/projects/${target.id}/workspace?job=wardrobe">Meet the wardrobe team ↗</a></nav>
    <div class="pp-between pp-heading"><h1>Cast a character</h1>${take?' <a class="pp-cast-jump" href="#cast-actions">Go to casting ↓</a>':''}<span class="pp-tag">Private · Plan v${saved.version}</span></div>
    <div class="pp-cast-pick">
      ${projects.length>1?`<form action="${url}" method="get"><label>Find a performance in
        <select name="from">${picker(projects.map(p=>({...p,label:projectName(p)})),source.id,e)}</select></label>
        <button>Browse</button></form>`:`<p>Using performances from <strong>${e(source.title)}</strong></p>`}
      ${take?`<form action="${url}" method="get"><input name="from" type="hidden" value="${source.id}">
        <label>Saved take<select name="take">${picker(choices,take.id,e)}</select></label><button>Show</button></form>`:''}
    </div>
    ${page.before||paged?`<nav class="pp-links" aria-label="More takes">
      ${paged?`<a href="${browse}">Newest takes</a>`:''}
      ${page.before?`<a href="${browse}&amp;before=${page.before}">Older takes →</a>`:''}</nav>`:''}
    ${take?`<div class="pp-cast-main">
      ${performancePreview(cast,browse,e)}
      <div class="pp-cast-right" id="cast-actions">
        <span class="pp-tag">Casting for</span><h2 class="pp-title">${e(selected.name)}</h2>
        ${assignment(cast,url,e)}
      </div>
    </div>`:`<section class="pp-block"><h2>${paged?'End of the list':'No performances here yet'}</h2>
      <p>Shape a character, choose a gesture and save a take. Return here to use the same performance on camera or in a game.</p>
      <nav class="pp-links"><a class="action" href="/studio/projects/${source.id}/actors" target="_blank" rel="noopener">Make a first take ↗</a>
        <a href="${browse}">Refresh takes</a></nav></section>`}
    ${others.length&&take?`<nav class="pp-links pp-cast-move" aria-label="Cast this take in another piece"><strong>Try this take in</strong>
      ${others.map(o=>`<a href="${base}/${saved.id}/${o.id}/cast?from=${source.id}&amp;take=${take.id}">${e(o.name)} →</a>`).join('')}</nav>`:''}
    </div>${take?'<script type="module" src="/production/cast.js"></script>':''}`;
}

export function performancePreview({source,performance:take},browse,e,query=''){
  const d=take.data;
  return `<section class="pp-cast-screen">
    <div class="pp-between"><h2>${e(label(take))}</h2><a href="${actorPath(source.id,take.id)}">Open original ↗</a></div>
    <p>${e([bodies[d.body][0],suits[d.suit],moves[d.motion][0],faces[d.face]].join(' · '))}</p>
    <canvas hidden data-cast-view="${e(JSON.stringify(d))}" aria-label="Performance preview"></canvas>
    <div class="pp-cast-controls" hidden>
      <button type="button" data-reel>Play</button><button type="button" data-closeup aria-pressed="false">Close-up</button>
      <label>Turn<input type="range" data-turn min="-180" max="180" value="20"></label>
    </div>
    <p data-cast-fallback role="status">Preview requires WebGL 2. You can still choose this take.</p>
    ${take.latest!==take.id?`<p>This is an earlier version. <a href="${browse?browse+'&amp;take='+take.latest:actorPath(source.id,take.latest)+'/audition'+query}">See the latest take →</a></p>`:''}
  </section>`;
}

function settingsForCast(options,piece,actor,browse,e){
  if(!options?.rows.length&&!options?.older)return '';
  const [first,...rest]=options.rows;
  function option(row){
    const title=row.title===row.label?row.label:row.title+' · '+row.label;
    return `<a data-recast-save="${row.id}" href="${row.href}?recast=${piece}.${row.id}.${actor}">
      <strong>${e(title)} →</strong>
      <span>${e(row.detail)} · Plan v${row.planVersion}</span>
    </a>`;
  }
  return `<section id="recast" class="pp-recast">
    <h3>Try in saved work</h3>
    <p>Open a version and choose the part. You can rehearse before saving.</p>
    ${options.older?`<a href="${browse}#recast">Latest saves</a>`:''}
    ${first?option(first):''}
    ${rest.length?`<details ${options.older?'open':''}><summary>More saved versions</summary>
      ${rest.map(option).join('')}</details>`:''}
    ${options.before?`<a href="${browse}&amp;older=${options.before}#recast">Earlier saves →</a>`:''}
  </section>`;
}

function assignment({source,selected,target,performance,local,options},url,e){
  const root='/studio/projects/'+target.id;
  if(!local)return `<p>You can change the local take without changing the original.</p>
    <form action="${url}" method="post" data-cast-keep>
      <input type="hidden" name="from" value="${source.id}"><input type="hidden" name="take" value="${performance.id}">
      <input type="hidden" name="target" value="${target.id}">
      <label>Name in this project<input required maxlength="80" name="name" placeholder="e.g. The signal keeper"></label>
      <p>The look, clothes, poses, movement and lighting travel. Portraits, crew notes and recordings stay with the original.</p>
      <button class="action">Keep a local take</button>
    </form>`;
  const actor=actorPath(target.id,local.id);
  return `<div id="use-cast">
    ${source.id!==target.id?`<p>Local copy · <strong>${e(label(local))}</strong></p>`:''}
    ${settingsForCast(options,selected.id,local.id,url+'?from='+source.id+'&amp;take='+performance.id,e)}
    <a class="action" data-cast-lead href="${actor}/stage?startPiece=${selected.id}">Lead on Film stage →</a>
    ${playKinds.includes(selected.kind)?`<form action="${root}/levels" method="get" data-cast-quest>
      <input type="hidden" name="piece" value="${selected.id}"><input type="hidden" name="genre" value="quest">
      <input type="hidden" name="performer" value="${local.id}">
      <label>Role in a new RPG quest<select name="role">
        ${Object.entries(roleNames).map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select></label>
      <button>Try in a quest →</button>
      <p>The role supplies movement. The character brings their appearance and clothes.</p></form>`:''}
    <p>Only saving in the editor adds a scene or level to this piece.</p>
    <nav class="pp-links" aria-label="Work on this performance">
      <a href="${actor}/audition?piece=${selected.id}" data-cast-audition>Direct an audition</a>
      <a href="${actor}">Edit performance</a><a href="${actor}/game">Play solo</a>
      <a href="${actor}/sprites">Make sprites</a></nav>
  </div>`;
}
