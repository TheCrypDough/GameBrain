import {context,occurrences} from './occurrences.mjs';

// A suggestion must not become a new source just because it is first.
export function chooseReplacement(form,source,choose){
  const find=s=>form.querySelector(s);
  const text=find('[data-old-words]').textContent;
  const positions=occurrences(source,text);
  const summary=find('[data-match-status]'),quote=find('[data-match-context]');
  const previous=find('[data-match-prev]'),next=find('[data-match-next]'),use=find('[data-match-use]');
  const step=find('[data-next]');
  let index=0;
  function show(){
    const selected=form.elements.start.value!=='';
    form.toggleAttribute('data-unpicked',!selected);
    find('[data-previous]').textContent='← Paragraph';
    step.textContent=selected?'Paragraph →':'Browse from paragraph 1';
    if(!positions.length){
      summary.textContent='No exact match. Browse the chapter or highlight the replacement.';
      return;
    }
    const start=positions[index],end=start+text.length;
    previous.disabled=index===0;
    next.disabled=index===positions.length-1;
    const match=selected&&Number(form.elements.start.value)===start&&Number(form.elements.end.value)===end;
    form.toggleAttribute('data-exact-choice',match);
    const words=context(source,start,end);
    const mark=document.createElement('mark');
    mark.textContent=text;
    quote.replaceChildren(words.before,mark,words.after);
    summary.textContent=(match?'Selected · ':'')+'Match '+(index+1)+' of '+positions.length;
    use.textContent=match?'Match selected':'Use this match';
    use.setAttribute('aria-pressed',String(match));
  }
  function browse(delta){
    index+=delta;
    choose(0,0,true);
  }
  next.onclick=()=>browse(1);
  previous.onclick=()=>browse(-1);
  use.onclick=()=>choose(positions[index],positions[index]+text.length,true,true);
  find('[data-match-options]').hidden=!positions.length;
  previous.hidden=next.hidden=positions.length<2;
  form.addEventListener('passagechange',()=>{
    const {start,end}=form.elements;
    if(!start.value){
      find('[data-selected]').textContent='Select the new words before saving.';
      find('[data-previous]').disabled=true;
      find('[data-index]').textContent='No passage selected';
      step.disabled=false;
    }else{
      const exact=positions.indexOf(Number(start.value));
      if(exact>=0&&Number(end.value)-Number(start.value)===text.length)index=exact;
    }
    show();
  });
  choose(0,0,true);
}
