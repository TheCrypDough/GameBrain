const host=document.querySelector('[data-breakdown]');
const {rows,scenes}=JSON.parse(host.dataset.breakdown);
const find=q=>host.querySelector(q);
const script=find('[data-to-script]').href,register=find('[data-to-register]').href;
const query=find('input'),type=find('[data-role]'),show=find('[data-show]');
const list=find('[data-entries]'),more=find('[data-more]'),status=find('[role=status]');
const states={ready:'Pinned',pin:'Pin missing',plan:'Planned',unknown:'Code missing',version:'Version missing'};
const match={
  all:()=>true,attention:r=>r.status!=='ready',ready:r=>r.status==='ready',reuse:r=>r.uses.length>1,
  changes:r=>r.variants>1||r.revisions>1,latest:r=>r.uses.some(s=>s.follows)
};
const tidy=s=>s.normalize('NFKC').toLowerCase().trim();
for(const label of [...new Set(rows.map(r=>r.role))].sort())type.add(new Option(label,label));
const labels=scenes.map((s,i)=>tidy('Scene '+(i+1)+' '+s.heading));
const index=rows.map(row=>({
  row,keywords:tidy([row.code,row.revision?'v'+row.revision:'',row.name,row.state,row.role,states[row.status]].join(' '))
}));
function make(tag,text,style){
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  if(style)node.className=style;
  return node;
}
function entry(row){
  const box=make('li'),head=make('div',null,'sb-head'),info=make('div');
  const ref=row.code+(row.revision?' v'+row.revision:'');
  box.dataset.assetCode=row.code;
  box.dataset.state=row.status;
  const title=row.name?row.name+' / '+row.state:row.role;
  info.append(make('small',row.role+' · '+ref),make('h2',title));
  head.append(info,make('strong',states[row.status]));
  const notes=[];
  if(row.latest&&row.latest!==row.revision)notes.push('Current v'+row.latest);
  if(row.revisions>1)notes.push(row.revisions+' revisions mentioned');
  if(row.variants>1)notes.push(row.variants+' variants mentioned');
  if(row.uses.some(s=>s.follows))notes.push('Follows latest');
  const parts=make('details');
  parts.append(make('summary',row.uses.length===1?'Scene '+(row.uses[0].index+1):row.uses.length+' scenes'));
  parts.addEventListener('toggle',()=>{
    if(!parts.open||parts.children.length>1)return;
    for(const {index,note,page,follows} of row.uses){
      const scene=scenes[index];
      const link=make('a',(index+1)+' · '+(scene.heading||'Untitled scene'));
      link.href=script+'#scene-'+scene.key;
      link.append(make('small',(note?page?'Page and private notes':'Private notes':'On page')+
        (follows?' · Follows latest':'')));
      parts.append(link);
    }
  });
  const link=make('a',row.id?'Open '+ref+' ↗':'Check register ↗');
  link.href=row.id?register+'/'+row.id+'#selected':register;
  link.target='_blank';
  link.rel='noopener';
  const bar=make('div',null,'sb-tools');
  bar.append(parts,link);
  box.append(head);
  if(notes.length)box.append(make('p',notes.join(' · ')));
  box.append(bar);
  return box;
}
let found=[];
function paint(append=false){
  if(!append){
    const key=tidy(query.value);
    const check=match[show.value];
    found=index.filter(({row,keywords})=>(!type.value||row.role===type.value)&&check(row)&&
      (!key||keywords.includes(key)||row.uses.some(s=>labels[s.index].includes(key))));
    list.replaceChildren();
  }
  const start=list.childElementCount;
  list.append(...found.slice(start,start+20).map(({row})=>entry(row)));
  const seen=list.childElementCount;
  more.hidden=seen>=found.length;
  status.textContent=!rows.length?'No codes found. Check your saved scenes or include private notes.':
    !found.length?'No matching references. Try another filter.':seen===found.length?
    seen+(seen===1?' reference':' references'):'Showing '+seen+' of '+found.length+' references';
  if(append)list.children[start]?.querySelector('summary').focus();
}
type.onchange=show.onchange=query.oninput=()=>paint();
more.onclick=()=>paint(true);
const team=find('#asset-team');
if(team){
  const expand=()=>{if(location.hash==='#asset-team')team.open=true;};
  expand();addEventListener('hashchange',expand);
  for(const button of team.querySelectorAll('[data-team-check]'))button.onclick=()=>{
    query.value='';
    type.value=button.dataset.type;
    show.value=button.dataset.teamCheck;
    paint();
    if(!found.length&&!type.value)status.textContent='Nothing in this view matches the check right now. Clear to see every reference.';
    status.tabIndex=-1;
    status.focus({preventScroll:true});
    type.closest('.sb-filters').scrollIntoView({block:'start'});
  };
}
find('[data-clear]').onclick=()=>{
  query.value=type.value='';
  show.value='all';
  paint();query.focus();
};
paint();
