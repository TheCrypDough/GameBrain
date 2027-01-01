import {roles,compatible} from '../references/plan.mjs';

const book=document.querySelector('[data-asset-book]');
const field=name=>book.querySelector('[data-ar-'+name+']');
const edit=field('edit');
if(edit){
  const {role,file}=edit.elements;
  function options(){
    const examples={identity:['Mira','Freckles across the nose. A single gold earring.'],
      outfit:['Mira’s coat','Two brass buttons. The torn cuff is on the left.'],place:['Platform seven','Clock on the north wall.']};
    const [asset,cue]=examples[role.value]||['A short, recognizable name',roles[role.value][2]];
    edit.elements.namedItem('name').placeholder=asset;
    edit.elements.cue.placeholder=cue;
    let count=0;
    for(const option of file.options){
      if(!option.value||option.value==='plan')continue;
      option.disabled=option.hidden=!compatible(role.value,option.dataset);
      if(!option.disabled)count++;
    }
    if(file.value&&file.selectedOptions[0].disabled)file.value='';
    field('file-hint').textContent=count?count+' matching Library '+(count===1?'version':'versions')+'.':
      'Plan it now or pin a matching file in the Library first. Accepts '+roles[role.value][1].join(' or ')+'.';
  }
  role.onchange=options;
  window.addEventListener('pageshow',options);
  options();
}
const search=field('search'),filter=field('filter');
if(search){
  const clean=s=>s.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'');
  const groups=Array.from(book.querySelectorAll('[data-ar-group]'));
  const rows=Array.from(book.querySelectorAll('[data-ar-row]'),node=>({node,text:clean(node.dataset.arMatch)}));
  function show(){
    const words=clean(search.value).split(/\s+/u).filter(Boolean);
    let count=0;
    for(const {node,text} of rows){
      const pinned=node.dataset.arRow==='pinned';
      node.hidden=!!(filter.value&&(filter.value==='pinned')!==pinned)||!words.every(w=>text.includes(w));
      if(!node.hidden)count++;
    }
    for(const section of groups)section.hidden=!section.querySelector('[data-ar-row]:not([hidden])');
    field('total').textContent=count?count+' of '+rows.length+' entries shown':'No matches. Try a code or a different filter.';
  }
  search.oninput=filter.onchange=show;
  window.addEventListener('pageshow',show);
  show();
}
