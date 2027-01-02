import {changesBetween} from './appearances.mjs';

function element(tag,text){
  const node=document.createElement(tag);
  node.textContent=text;
  return node;
}

function appearance(shot,rows,direction){
  const side=element('div','');
  side.append(element('b','Shot '+shot.number));
  for(const row of rows){
    const state=element('span',row.name+' · '+row.state+' · '+row.item.code+' v'+row.revision);
    state.dir='auto';
    side.append(state);
    if(direction){
      const cue=element('small',row.item.cue||'No cue');
      cue.dir='auto';
      side.append(cue);
    }
    if(!row.pinned)side.append(element('small','Original reference file unavailable'));
  }
  return side;
}

export function screenCheck(root,slots,selection,watch){
  const findings=root.querySelector('[data-findings]'),brief=root.querySelector('[data-report]');
  findings.replaceChildren();
  brief.textContent='';
  if(!selection.length)return;
  const shots=selection.map(row=>({
    row,number:row.dataset.slot,groups:new Map(JSON.parse(row.dataset.looks))
  }));
  const changes=changesBetween(shots);
  const unknown=shots.filter(s=>!s.groups.size).map(s=>s.number);
  const count=shots.length-unknown.length;
  brief.textContent=(changes.length?'Reference changes · '+changes.length:
    count>=2?'No changes found in repeated references':'Check the footage')+
    (unknown.length?' · No registered look for shot'+(unknown.length===1?' ':'s ')+unknown.join(', '):'');
  if(!changes.length)return;
  const compare=new URL(location.pathname,location.href);
  for(const row of slots)compare.searchParams.append('set',selection.includes(row)?row.dataset.set:'');
  for(const {code,reason,from,to,previous,group} of changes){
    const check=element('details','');
    const label=code+' · Shots '+from.number+' → '+to.number;
    const link=element('a','Compare plans ↗');
    link.href=compare.href+'#match-'+to.number+'-'+code;
    link.target='_blank';
    link.rel='noopener';
    link.setAttribute('aria-label','Compare plans in a new tab for '+label);
    const pair=element('button','Watch both shots');
    pair.className='quiet';
    pair.type='button';
    pair.addEventListener('click',()=>watch([from.row,to.row]));
    const actions=element('div','');
    actions.className='mc-links';
    actions.append(pair,link);
    const direction=reason==='Direction changed';
    check.append(element('summary',label+' · '+reason),
      appearance(from,previous,direction),appearance(to,group,direction),actions);
    findings.append(check);
  }
  findings.prepend(element('small','From the logged plans. Watch the two shots to check what actually changed on screen.'));
}
