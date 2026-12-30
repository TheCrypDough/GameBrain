// The invitation and every returned order refer to the saved sequence.
// Never derive a proposal from the author's changing in-memory text.
export function selectRange(room,ui){
  const start=ui('start'),count=ui('count'),move=ui('move');
  const total=start.options.length+1;
  function refresh(){
    const stop=Math.min(total-Number(start.value),8);
    for(const option of count.options)option.disabled=Number(option.value)>stop;
    if(Number(count.value)>stop)count.value=String(stop);
    const includes=i=>i>=Number(start.value)&&i<Number(start.value)+Number(count.value);
    if(move.value&&!includes(Number(move.value)))move.value='';
    for(const option of move.options)if(option.value)option.disabled=option.hidden=!includes(Number(option.value));
    ui('range').textContent='Beats '+(Number(start.value)+1)+'–'+(Number(start.value)+Number(count.value))+
      ' of '+total+' · '+(ui('details').checked?'Titles and descriptions':'Titles only');
  }
  start.onchange=count.onchange=ui('details').onchange=refresh;
  refresh();
  return ()=>({start:Number(start.value),count:Number(count.value),details:ui('details').checked,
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
    const index=sequence.indexOf(focus);
    const title=source.outline.beats.find(b=>b.key===focus).title;
    const line=title+' · Beat '+(labels.start+index+1);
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
  for(const [i,code] of [...order].entries()){
    const n=original.indexOf(code);
    const item=text('li','');
    item.append(text('b',code+' · '),text('span',beats[n].title));
    if(code===focus)item.className='ol-key';
    if(n!==i)item.append(text('small','was '+(start+n+1)));
    list.append(item);
  }
  card.append(text('strong',order===original?'Keep the saved order':'Try a move'),list);
  const button=text('button',order===original?'Try saved order':'Try this order');
  button.className='quiet';button.type='button';
  button.dataset.wrOrder=order;
  const status=text('p','');
  status.setAttribute('role','status');
  button.onclick=()=>{
    status.textContent=apply(start,[...order].map(key=>original.indexOf(key)),{
      mission:review.id,seat,reader:review.replies[seat].name
    });
  };
  card.append(button,status);
}
