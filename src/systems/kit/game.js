const q=selector=>document.querySelector(selector);
function labelFor(values,xp=0){
  const names=values.flatMap((n,i)=>n?[rules.stock[i].name+' × '+n]:[]);
  if(xp)names.push(xp+' XP');
  return names.join(' + ');
}
const rules=readRules(JSON.parse(q('#model').textContent));
const main=q('main'),cards=[],choices=[];
const undo=q('#back'),restart=q('#restart'),again=q('.again');
const stack=[start(rules)];
document.title=q('h1').textContent=rules.title;
q('#target').textContent=labelFor(rules.goal.items,rules.goal.xp);
for(const [i,row] of rules.stock.entries()){
  const slot=tag('article','slot'),symbol=gem(i),body=tag('div','body');
  const amount=tag('strong'),meter=tag('progress');
  meter.max=row.cap;meter.setAttribute('aria-label',row.name);
  body.append(tag('div','name',row.name),amount,meter);
  slot.append(symbol,body);q('.collection').append(slot);
  cards.push({slot,amount,meter});
}
for(const [i,m] of rules.moves.entries()){
  const el=button('',()=>advance(i));
  const name=tag('strong','',m.name),label=tag('small'),terms=tag('div','terms');
  const pay=labelFor(m.pay),get=labelFor(m.gain,m.xp);
  terms.append(tag('span','',pay||'Free'),tag('span','arrow','→'),tag('span','',get||'Spend'));
  el.setAttribute('data-move',String(i));
  el.append(name,terms,label);
  if(i<9)el.setAttribute('aria-keyshortcuts',String(i+1));
  choices.push({el,label});
  q('.options').append(el);
}
function paint(detail){
  const now=stack.at(-1);
  const won=met(rules.goal,now),limit=now.turn>=limits.history;
  main.classList.toggle('won',won);
  q('#round').textContent='Turn '+now.turn;
  q('#earned').textContent=now.xp+' XP';
  q('#objective').textContent=won?'Goal reached':'Goal';
  for(const [i,{slot,amount,meter}] of cards.entries()){
    if(meter.value!==now.items[i]&&now.turn&&slot.animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      slot.animate([{transform:'translateY(-4px)'},{transform:'translateY(0)'}],{duration:210,easing:'ease-out'});
    }
    meter.value=now.items[i];
    amount.textContent=now.items[i]+' / '+meter.max;
  }
  let count=0;
  for(const [i,{el,label}] of choices.entries()){
    const {error}=act(rules,now,i);
    el.disabled=!!error||limit;
    label.textContent=won?'Finished':limit?'Turn limit':error||(i<9?'Play · '+(i+1):'Play');
    if(!el.disabled)count++;
  }
  const status=won?'Goal reached in '+now.turn+' turn'+(now.turn===1?'':'s')+'.':
    !count?(limit?'Turn limit reached.':'No actions available.')+' Undo a turn or restart.':detail;
  q('.readout').textContent=status;
  undo.disabled=restart.disabled=!now.turn;
  again.hidden=!won;
}
function advance(index){
  const state=stack.at(-1);
  if(state.turn>=limits.history)return;
  const next=act(rules,state,index);
  if(next.error)return;
  const move=rules.moves[index];
  stack.push(next);
  paint(move.name+' · Turn '+next.turn+' · '+next.xp+' XP');
  if(!again.hidden){
    again.focus();again.scrollIntoView({block:'nearest'});
  }else if(choices[index].el.disabled)focusAction();
}
function focusAction(){
  (choices.find(c=>!c.el.disabled)?.el??undo).focus({preventScroll:true});
}
undo.onclick=()=>{
  if(stack.length>1)stack.pop();
  paint('Undid last turn.');if(undo.disabled)focusAction();
};
restart.onclick=again.onclick=()=>{
  stack.length=1;paint('Choose your first action.');focusAction();
  main.scrollIntoView({block:'start'});
};
document.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.repeat||!/^[1-9]$/u.test(event.key))return;
  const choice=choices[Number(event.key)-1];
  if(choice&&!choice.el.disabled){event.preventDefault();choice.el.focus();choice.el.click();}
});
paint('Choose your first action.');
