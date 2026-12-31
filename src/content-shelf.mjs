import {picturePass} from './assembly/picture-pass.mjs';

const root=document.querySelector('[data-cs-home]');
const get=name=>root.querySelector('[data-cs-'+name+']');

function directory(){
  const input=get('filter'),status=get('match');
  const jump=get('jump');
  if(get('edit')){jump.href=get('edit').href;jump.textContent='Edit in Bloodshot';}
  if(get('options'))jump.textContent='Bloodshot · Sound and color';
  const groups=[...root.querySelectorAll('[data-cs-group]')];
  let previous;
  const clean=value=>value.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function filter(){
    const query=clean(input.value);
    if(query&&!previous)previous=groups.map(g=>g.open);
    let count=0;
    for(const [i,section] of groups.entries()){
      const tags=section.dataset.topics+' '+section.querySelector('summary').firstChild.textContent;
      const list=[...section.querySelectorAll('a')];
      for(const link of list){
        const keywords=clean(tags+' '+(link.dataset.search??'')+' '+link.textContent+' '+link.getAttribute('href').split('/').slice(4).join(' '));
        link.hidden=!!query&&!query.split(' ').every(q=>keywords.includes(q));
      }
      section.hidden=!list.some(link=>!link.hidden);
      if(!section.hidden){count++;section.querySelector('[data-cs-team]').hidden=false;}
      if(query)section.open=!section.hidden;
      else if(previous)section.open=previous[i];
    }
    if(!query)previous=null;
    status.textContent=!query?'':!count?'No matches. Try a shorter name or clear the search.':
      count===1?'One department matches.':count+' departments match.';
  }
  get('search').hidden=false;
  input.oninput=filter;
  filter();
}

directory();
if(get('screen'))picturePass(root);
