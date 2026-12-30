import {arcAction,firstBrokenSetup,proposalSequence,proposedPosition} from './outline-order.mjs';

// Suggest milestones locally, starting with direct causes and consequences.
// A recommendation only fills checkboxes. The author reviews the invitation.
function arcSelection(ui,saved,refresh){
  const boxes=[],focus=ui('focus'),find=ui('search');
  const byId=new Map(saved.map((s,i)=>[s.key,i]));
  const parents=saved.map(s=>byId.get(s.needs));
  const children=Array.from(saved,()=>[]);
  parents.forEach((p,i)=>{if(p!==undefined)children[p].push(i);});
  const pick=()=>boxes.flatMap((box,i)=>box.checked?[i]:[]);
  const number=()=>Number(focus.value);
  const hint=ui('suggestion');
  const fresh=()=>{hint.textContent='';refresh();};
  for(const [i,step] of saved.entries()){
    const label=document.createElement('label'),box=document.createElement('input');
    box.type='checkbox';
    box.value=String(i);
    box.addEventListener('change',fresh);
    label.append(box,text('span',i+1+' · '+step.title));
    boxes.push(box);
    ui('anchors').append(label);
  }
  function filter(){
    const phrase=find.value.trim().toLocaleLowerCase();
    let visible=0;
    for(const [i,box] of boxes.entries()){
      const label=box.parentNode;
      label.hidden=!!phrase&&!(String(i+1)===phrase||saved[i].title.toLocaleLowerCase().includes(phrase));
      if(!label.hidden)visible++;
    }
    if(!visible)hint.textContent='No matching beats. Clear the search to see all.';
    else if(hint.textContent.startsWith('No matching'))hint.textContent='';
  }
  function follow(){
    const linked=new Set([number()]);
    for(const i of linked){
      if(parents[i]!==undefined)linked.add(parents[i]);
      for(const child of children[i])linked.add(child);
    }
    const include=new Set([...linked].slice(0,8));
    for(const [i,box] of boxes.entries())box.checked=include.has(i);
    find.value='';
    filter();
    hint.textContent=linked.size===1?'No links yet. Choose another beat to compare.':
      linked.size>8?'Suggested the nearest eight of '+linked.size+' connected beats. Change any selection before inviting.':
      'Suggested '+linked.size+' beats connected by your setups. Adjust the selection below.';
    refresh();
  }
  ui('connect').onclick=follow;
  ui('clear-arc').onclick=()=>{
    for(const [i,box] of boxes.entries())box.checked=i===number();
    find.value='';filter();fresh();
  };
  find.oninput=filter;
  focus.onchange=()=>{
    for(const [i,box] of boxes.entries())if(i===number()&&!box.checked){
      if(pick().length>=8)boxes[previous].checked=false;
      box.checked=true;
    }
    previous=number();
    fresh();
  };
  const popularity=i=>children[i].length+Number(parents[i]!==undefined);
  let previous=0;
  for(let i=1;i<saved.length;i++)if(popularity(i)>popularity(previous))previous=i;
  focus.value=String(previous);
  let initialized=false;
  function update(){
    if(!initialized){initialized=true;follow();return;}
    const positions=pick();
    for(const [i,box] of boxes.entries()){
      box.disabled=i===number()||positions.length===8&&!box.checked;
      box.parentNode.classList.toggle('ol-selected',box.checked);
    }
    const path=ui('path');
    path.replaceChildren();
    for(const i of positions){
      const item=text('span',(i+1)+' · '+saved[i].title);
      if(i===number())item.append(text('b',' · Can move'));
      path.append(item);
    }
    const effects=ui('effects');
    effects.replaceChildren();
    if(positions.length>1){
      const at=positions.indexOf(number());
      const beats=positions.map((i,j)=>({key:'ABCDEFGH'[j],number:i+1}));
      const outline={beats,move:beats[at].key};
      effects.append(text('strong','Where can this beat go?'));
      for(const [n,target] of positions.entries()){
        if(n===at)continue;
        const keys=beats.map(b=>b.key);
        keys.splice(n,0,...keys.splice(at,1));
        const issue=firstBrokenSetup(saved,positions[0],proposalSequence(outline,keys.join('')));
        const choice=text('p',(target<number()?'Before ':'After ')+(target+1)+' · ');
        choice.append(text('span',issue?'Keep '+(issue.before+1)+' before '+(issue.after+1):'Available to readers'));
        choice.dataset.open=String(!issue);
        effects.append(choice);
      }
      effects.append(text('small','Only you see the setup check. Readers can always recommend keeping the order.'));
    }
    ui('range').textContent=positions.length<2?'Choose at least one more beat.':
      positions.length+' beats · '+(ui('details').checked?'Titles and descriptions':'Titles only')+' · '+
      (positions.at(-1)-positions[0]+1-positions.length)+' skipped in this span';
  }
  function selection(){
    const positions=pick();
    return {positions,start:positions[0],count:positions.length,move:positions.indexOf(number()),details:ui('details').checked};
  }
  return {update,selection};
}

// The invitation and every returned order refer to the saved sequence.
// Never derive a proposal from the author's changing in-memory text.
export function selectRange(room,ui,saved){
  const start=ui('start'),count=ui('count'),move=ui('move');
  const total=start.options.length+1;
  const isArc=()=>ui('span').value==='arc';
  const arc=arcSelection(ui,saved,refresh);
  function refresh(){
    ui('adjacent').hidden=isArc();
    ui('arc').hidden=!isArc();
    if(isArc())arc.update();
    room.dispatchEvent(new Event('sequencechange'));
    if(isArc())return;
    const stop=Math.min(total-Number(start.value),8);
    for(const option of count.options)option.disabled=Number(option.value)>stop;
    if(Number(count.value)>stop)count.value=String(stop);
    const includes=i=>i>=Number(start.value)&&i<Number(start.value)+Number(count.value);
    if(move.value&&!includes(Number(move.value)))move.value='';
    for(const option of move.options)if(option.value)option.disabled=option.hidden=!includes(Number(option.value));
    ui('range').textContent='Beats '+(Number(start.value)+1)+'–'+(Number(start.value)+Number(count.value))+
      ' of '+total+' · '+(ui('details').checked?'Titles and descriptions':'Titles only');
  }
  ui('span').onchange=start.onchange=count.onchange=ui('details').onchange=refresh;
  refresh();
  return ()=>isArc()?arc.selection():({start:Number(start.value),count:Number(count.value),details:ui('details').checked,
    move:move.value===''?null:Number(move.value)-Number(start.value)});
}

const text=(tag,body)=>{
  const node=document.createElement(tag);
  node.textContent=body;
  return node;
};

function compareReaders(card,{replies,source,labels},order){
  const aside=text('aside','');
  aside.className='ol-votes';
  const readers=replies.filter(reply=>reply.part==='reader');
  const same=readers.filter(reply=>reply.words.order===order).length;
  aside.append(text('h3','How the readers differ'),
    text('p',same===0?'All readers proposed another order.':same===readers.length?
      'All readers chose this order.':same+' of '+readers.length+' chose the same order as the lead.'));
  for(const [i,reader] of readers.entries()){
    const link=text('button',reader.name+' ↑');
    link.type='button';
    link.className='quiet';
    link.onclick=()=>{
      const row=card.parentElement.children[i];
      row.focus({preventScroll:true});
      row.scrollIntoView({block:'start'});
    };
    const {focus,order:sequence,reason}=reader.words;
    const place=proposedPosition(source.outline,sequence,focus,labels.start);
    const title=source.outline.beats.find(b=>b.key===focus).title;
    const line=title+' · Beat '+place;
    aside.append(link,text('strong',line+(sequence===order?' · Same order':' · Other order')),text('p',reason));
  }
  card.append(aside);
}

export function orderCard(card,{order,focus},review,apply,seat){
  const {beats}=review.source.outline;
  const original=beats.map(b=>b.key).join('');
  const start=review.labels.start;
  if(card.dataset.part==='chair')compareReaders(card,review,order);
  const cited=beats.find(row=>row.key===focus);
  const source=text('blockquote','');
  source.className='ol-focus';
  source.append(text('small','From your outline · '+focus),text('strong',cited.title));
  if(cited.detail)source.append(text('span',cited.detail));
  card.append(source);
  const list=document.createElement('ol');
  list.className='ol-proposal';
  list.start=start+1;
  if(beats[0].number)list.classList.add('ol-long');
  for(const [i,code] of [...order].entries()){
    const n=original.indexOf(code);
    const item=text('li','');
    const position=proposedPosition(review.source.outline,order,code,start);
    const before=beats[n].number??start+n+1;
    item.value=position;
    if(beats[0].number)item.append(text('em','Beat '+position+' · '));
    item.append(text('b',code+' · '),text('span',beats[n].title));
    if(code===focus)item.className='ol-key';
    if(before!==position)item.append(text('small','was '+before));
    list.append(item);
  }
  card.append(text('strong',beats[0].number?arcAction(review.source.outline,order):
    order===original?'Keep the saved order':'Try a move'),list);
  if(beats[0].number&&order!==original){
    // Only this beat moves in the whole outline.
    card.append(text('p','The other beats keep their relative order, including those left out of the discussion.'));
  }
  const button=text('button',order===original?'Try saved order':'Try this order');
  button.className='quiet';button.type='button';
  button.dataset.wrOrder=order;
  const status=text('p','');
  status.setAttribute('role','status');
  button.onclick=()=>{
    status.textContent=apply(start,proposalSequence(review.source.outline,order),{
      mission:review.id,seat,reader:review.replies[seat].name,
      inspect:beats[0].number?proposedPosition(review.source.outline,order,focus,start):start+1
    });
  };
  card.append(button,status);
}
