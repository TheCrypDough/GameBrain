import {productions} from './passes.mjs';
import {lookPass,suggestedPass,mixedTitle,styleSeats} from './ensemble.mjs';
import {visualPlan,controls,stops} from './profiles.mjs';

function node(tag,text){
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}
export function direct(root,get,look,download){
  const names=JSON.parse(get('crafts').dataset.crafts),project=root.dataset.root.slice(0,-5);
  const choice=get('production'),list=get('crew-seats'),handoff=get('handoff');
  let chosen,record,lastKey;
  choice.add(new Option(mixedTitle,'blend'));
  for(const [key,pass] of Object.entries(productions))choice.add(new Option(pass.title,key));
  choice.onchange=()=>{
    chosen=choice.value||undefined;
    if(location.hash)history.replaceState(null,'',location.pathname+location.search);
    update(record);
  };
  function select(key){
    if(key!=='blend'&&!Object.hasOwn(productions,key))return false;
    chosen=key;choice.value=key;
    root.querySelector('[data-pane="crew"]').click();
    return true;
  }
  select(location.hash.slice(1));
  window.addEventListener('hashchange',()=>{
    if(select(location.hash.slice(1)))update(record);
  });
  // Two entry points for each person. Open separately so even unsaved
  // color and monitor changes stay in this tab. Never put look text in URLs.
  function showArtists(active){
    const wrap=get('artists');
    wrap.hidden=!!chosen&&active!=='blend';
    wrap.replaceChildren();
    if(wrap.hidden)return;
    for(const {part,label,role,key} of styleSeats(look)){
      const cell=node('div',''),by=node('a',names[role].name+' ↗'),team=node('a','Team ↗');
      by.href=project+'/team/'+role;
      team.href=project+'/workspace?job='+key;
      team.setAttribute('aria-label','Open the workflow with '+names[role].name+' in a new tab');
      by.setAttribute('aria-label','Talk to '+names[role].name+' in a new tab');
      for(const link of [by,team]){link.target='_blank';link.rel='noopener';}
      cell.append(node('small',part+' · '+label),by,team);
      wrap.append(cell);
    }
  }
  function update(current){
    record=current;
    const recommended=suggestedPass(look);
    choice.options[0].textContent='Suggested · '+lookPass(recommended,look).title;
    choice.options[1].hidden=recommended==='blend'&&chosen!=='blend';
    const key=chosen??recommended;
    const {lead,goal,jobs,test}=lookPass(key,look);
    showArtists(key);
    if(lastKey!==key)get('all-assignments').open=get('artists').hidden;
    lastKey=key;
    get('team-count').textContent='All assignments · '+(1+jobs.length)+' people';
    get('crew-title').textContent=goal;
    get('test').textContent=test;
    list.replaceChildren();
    for(const [i,[id,work]] of [[lead,'Set the order and brief each person.'],...jobs].entries()){
      const role=names[id],item=node('li',''),link=node('a',role.name);
      link.href=project+'/team/'+id;
      link.target='_blank';
      link.rel='noopener';
      const badge=node('span',i?String(i).padStart(2,'0'):'Lead');
      const info=node('details','');
      info.append(node('summary',role.title),node('p',role.check));
      item.append(badge,link,node('p',work),info);list.append(item);
    }
    get('crew-note').textContent=current?
      'v'+current.version+' · Review this draft in Canvas before sending.':
      'Save this look to link the discussion to this version.';
    handoff.hidden=!current;
    get('save-crew').hidden=!!current;
    if(current)handoff.href=project+'/canvas?studioWork=look'+key+'.'+current.id;
    else handoff.removeAttribute('href');
  }

  // A self-contained, printable direction sheet with no scripts, URLs, pin
  // identifiers or source frames. Keep all creator strings in text nodes.
  get('sheet').onclick=()=>{
    const doc=document.implementation.createHTMLDocument('GameBrain · Visual direction');
    const {body,head}=doc;
    const charset=node('meta','');charset.setAttribute('charset','utf-8');head.prepend(charset);
    const policy=node('meta','');policy.httpEquiv='Content-Security-Policy';
    policy.content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";head.append(policy);
    doc.documentElement.lang='en';
    head.append(node('style',`body{max-width:780px;margin:5vmin auto;padding:0 4vw 3em;color:#17231f;font:16px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
      h1,h2{line-height:1.18}h1{font-size:2.5em;margin:.15em 0}h2{margin:1.25em 0 .6em;border-bottom:1px solid #aaa;padding-bottom:.25em}
      h3{margin:.6em 0 .15em}p{margin:.25em 0 .7em;white-space:pre-wrap}small{color:#3d554d}
      section{break-inside:avoid}ol{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:4px}
      li{flex:1;min-width:5em;font:14px/1.6 monospace}li div{height:3.5rem;print-color-adjust:exact}
      @media print{body{font-size:10pt;margin:auto;padding:0}h2,h3{break-after:avoid}}`));
    const plan=visualPlan(look),job=lookPass(chosen??suggestedPass(look),look);
    body.append(node('small','GAMEBRAIN   /   PRIVATE VISUAL DIRECTION   /   '+(record?'v'+record.version:'Working copy')),
      node('h1',look.name||'Untitled'),node('p',plan.heading));
    const ramp=node('ol','');
    look.palette.forEach((color,i)=>{
      const item=node('li',stops[i]),chip=node('div','');
      chip.style.backgroundColor=color;
      item.prepend(chip);item.append(node('br',''),color);ramp.append(item);
    });
    body.append(ramp);
    const add=(label,bodyText,detail)=>{
      if(!bodyText)return;
      const section=node('section','');
      section.append(node('h3',label),node('p',bodyText));
      if(detail)section.append(node('small',detail));
      body.append(section);
    };
    add('Creator direction',plan.direction);
    add('Avoid',plan.avoid);
    add('Design',plan.shape);
    add('Light and surfaces',[plan.surface,plan.accent].filter(Boolean).join(' '));
    add('Performance',plan.motion);
    add('World',plan.context);
    add('Frame grade',Object.entries(controls).map(([id,[label]])=>label+' '+look.grade[id]).join(' · '));
    body.append(node('h2',job.title));
    add('Lead · '+names[job.lead].name,job.goal);
    for(const [i,[id,task]] of job.jobs.entries())add((i+1)+' · '+names[id].name,task,names[id].check);
    add('Check together',job.test);
    body.append(node('small','Proposed assignments only. This sheet includes your written direction and exclusions.'));
    download(new Blob(['<!doctype html>\n'+doc.documentElement.outerHTML],{type:'text/html;charset=utf-8'}),'gamebrain-look-crew.html');
  };
  return update;
}
