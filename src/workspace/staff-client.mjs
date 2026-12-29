import {roleSearch} from '../crew-search.mjs';
import {preciseControls} from './precise-client.mjs';
import {invitations,readList} from './staff-list.mjs';

export function staffDesk({form,path,key,request,element,button,issue}){
  const get=id=>form.querySelector('[data-sc-'+id+']');
  const list=get('list'),save=get('save'),error=get('error'),search=get('search'),filter=get('filter');
  const terms=JSON.parse(form.dataset.scTerms),picked=new Set(JSON.parse(form.dataset.scPeople));
  const seats=new Map(),sections=[];
  for(const group of form.querySelectorAll('[data-sc-group]')){
    const names=[],review=group.hasAttribute('data-sc-review');
    for(const row of group.querySelectorAll('[data-seat]')){
      const id=row.dataset.seat,box=row.querySelector('input'),name=row.querySelector('b').textContent;
      const fields=group.dataset.scGroup+' '+row.dataset.alias+' '+row.textContent;
      const seat={row,box,name,id,review,fields,reason:row.querySelector('[data-sc-reason]')};
      names.push(seat);
      seats.set(id,seat);
      box.checked=picked.has(id);
      box.addEventListener('change',()=>{dirty=true;refresh();});
    }
    const change=value=>{
      for(const {box,row} of names)if(!box.disabled&&!row.hidden)box.checked=value;
      dirty=true;
      refresh();
    };
    const all=group.querySelector('[data-sc-all]'),none=group.querySelector('[data-sc-none]');
    if(!review){
      all.onclick=()=>change(true);
      none.onclick=()=>change(false);
    }
    sections.push({names,group,all,none,count:group.querySelector('[data-sc-count]')});
  }
  let dirty=false,busy=false,saved=false,matched='',omitted=new Set(),lines=[];
  const alternatives=preciseControls(form,get('task'),()=>{dirty=true;refresh();});
  const selected=()=>[...seats.values()].filter(r=>r.box.checked);
  const label=id=>seats.get(id).name;
  const stale=()=>list.value.trim()!==matched;
  function showGroups(){
    const find=roleSearch(search.value),choice=filter.value;
    let visible=0;
    for(const {names,group,count,all,none} of sections){
      let checked=0,shown=0,addable=0,removable=0;
      for(const {box,row,fields} of names){
        if(box.checked)checked++;
        row.hidden=!find(fields)||choice==='picked'&&!box.checked||choice==='other'&&(box.checked||box.disabled);
        if(!row.hidden){
          shown++;
          if(!box.disabled)box.checked?removable++:addable++;
        }
      }
      group.hidden=shown===0;
      count.textContent=checked+' / '+names.length;
      if(all){
        all.disabled=!addable;
        none.disabled=!removable;
        all.textContent=shown===names.length?'Include everyone':'Include visible';
        none.textContent=shown===names.length?'Clear department':'Clear visible';
      }
      visible+=shown;
    }
    get('empty').hidden=!!visible;
  }
  function coverage(ids){
    let missing=0;
    for(const {hits,skipped,result} of lines){
      const included=hits.filter(id=>ids.has(id));
      const absent=hits.filter(id=>!ids.has(id)&&!omitted.has(id));
      const skip=[...skipped,...hits.filter(id=>omitted.has(id))];
      if(!included.length&&(!skip.length||absent.length))missing++;
      const words=[];
      if(included.length)words.push(included.map(label).join(' · '));
      if(absent.length)words.push('Unchecked — '+absent.map(label).join(', '));
      if(skip.length)words.push('Excluded — '+skip.map(label).join(', '));
      result.textContent=words.join(' / ')||'No match. Search for this job below.';
      result.classList.toggle('sc-gap',!words.length||!!absent.length);
    }
    get('check').hidden=!lines.length;
    get('label').textContent='Review '+lines.length+' lines · '+missing+' without a job';
    return missing;
  }
  let expand=false;
  get('more').onclick=()=>{expand=!expand;refresh();};
  function options(ids){
    const offers=invitations(ids,omitted);
    const extras=get('extras');
    extras.replaceChildren();
    get('options').hidden=!offers.size;
    get('heading').textContent='Related jobs · '+offers.size+' optional';
    const show=get('more');
    show.hidden=offers.size<=6;
    show.textContent=expand?'Show first six':'See '+(offers.size-6)+' more related jobs';
    for(const [id,from] of expand?offers:[...offers].slice(0,6)){
      const row=element('div'),person=seats.get(id);
      const include=button('+ '+label(id),()=>{
        person.box.checked=true;
        dirty=true;
        refresh();
        (extras.querySelector('button')??get('search')).focus({preventScroll:true});
      });
      row.append(include,element('small','With '+label(from)+' · '+person.row.querySelector('small').textContent));
      extras.append(row);
    }
  }
  function refresh(){
    const chosen=selected(),ids=new Set(chosen.map(r=>r.id)),people=chosen.filter(r=>!r.review).length;
    const missing=coverage(ids);
    options(ids);
    showGroups();
    const {valid}=alternatives();
    save.disabled=stale()||people===0||busy||!valid;
    const councils=chosen.length-people;
    const count=people+' '+(people===1?'person':'people')+(councils?' · '+councils+' for review':'');
    get('total').textContent=count+(stale()?' · Match the changed list first':
      !valid?' · Complete both options':missing?' · '+missing+' unmatched':people?' · Ready to plan':' · Select a person');
    return missing;
  }
  function match(clear){
    error.textContent='';
    if(clear)list.value='';
    try{
      const result=clear?{ids:new Set(),omitted:new Set(),rows:[]}:readList(list.value,terms);
      expand=false;
      matched=list.value.trim();
      omitted=result.omitted;
      for(const {id,box,reason} of seats.values()){
        box.disabled=omitted.has(id);
        box.checked=result.ids.has(id);
        reason.hidden=!box.disabled;
        reason.textContent=box.disabled?'Excluded by your list. Edit it to include this job.':'';
      }
      const rows=get('rows');
      rows.replaceChildren();
      lines=result.rows.map(({line,hits,skipped})=>{
        const li=element('li'),result=element('span');
        li.append(element('b',line),result);
        rows.append(li);
        return {hits,skipped,result};
      });
      search.value='';
      filter.value='all';
      dirty=true;
      get('check').open=!!refresh();
    }catch(err){issue(error,err);}
  }
  function show(){
    showGroups();
    for(const {group} of sections)group.open=!group.hidden&&!!(search.value.trim()||filter.value!=='all');
  }
  get('match').onclick=()=>match(false);
  get('reset').onclick=()=>match(true);
  search.oninput=show;
  filter.onchange=show;
  search.onkeydown=event=>{if(event.key==='Enter')event.preventDefault();};
  form.oninput=event=>{
    if(event.target===filter||event.target===search)return;
    dirty=true;
    if(event.target===list){
      save.disabled=stale()||!selected().some(r=>!r.review)||!alternatives().valid;
      if(stale())get('total').textContent='Match your updated list to continue';
      else refresh();
    }
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if(save.disabled||stale()||busy)return;
    const chosen=selected();
    const people=chosen.filter(r=>!r.review).map(r=>r.id),reviews=chosen.filter(r=>r.review).map(r=>r.id);
    const {valid,selection:{need}}=alternatives();
    if(!people.length||!valid)return;
    busy=true;
    error.textContent='';
    form.inert=true;
    try{
      const result=await request(path+'/lineups',{kind:'staff',request:key,people,reviews,...(need&&{options:need}),
        title:get('title').value,brief:get('brief').value});
      if(typeof result?.id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(result.id))
        throw Error('Incomplete save receipt. Try saving again to recover the same crew.');
      saved=true;
      location.assign(path+'/lineups?crew='+result.id);
    }catch(err){
      busy=false;
      form.inert=false;
      issue(error,err);
      error.scrollIntoView({block:'nearest'});
    }
  };
  window.addEventListener('beforeunload',event=>{
    if(dirty&&!saved){event.preventDefault();event.returnValue=true;}
  });
  refresh();
}
