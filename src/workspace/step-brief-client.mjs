import {stepBrief,directionLimit} from './step-brief.mjs';

// Keep the note in the position editor, including while unrelated controls
// redraw. This client does not read any previous reply or project decision.
export function directionControl(brief,index,label,text,onChange){
  const detail=document.createElement('details');
  detail.className='lb-note';
  detail.dataset.lbStep=index+1;
  const heading=document.createElement('summary'),name=document.createElement('label');
  const input=document.createElement('textarea'),count=document.createElement('span');
  name.textContent='Direction for step '+(index+1)+' · '+label;
  input.value=text;
  input.dataset.lbNote=index+1;
  input.rows=2;
  input.maxLength=directionLimit;
  input.dir='auto';
  input.placeholder='What should this step focus on?';
  name.append(input);
  count.className='ws-caption';
  count.id='step-direction-'+(index+1);
  input.setAttribute('aria-describedby',count.id);
  detail.append(heading,name,count);
  const refresh=()=>{
    const note=input.value.trim(),size=stepBrief(brief.value.trim(),note).length;
    heading.textContent=note?'Direction · '+note.slice(0,50)+(note.length>50?'…':''):'Add direction for this step';
    const over=size>brief.maxLength;
    count.textContent=over?'Shorten the brief or this direction by '+(size-brief.maxLength)+' characters.':
      size+' of '+brief.maxLength+' characters with the shared brief. Everyone in this step can see it. Their replies may quote it.';
    input.setCustomValidity(over?count.textContent:'');
    detail.toggleAttribute('data-lb-over',over);
  };
  input.addEventListener('invalid',()=>{detail.open=true;});
  input.addEventListener('input',()=>{onChange(input.value);refresh();});
  refresh();
  return {detail,refresh};
}
