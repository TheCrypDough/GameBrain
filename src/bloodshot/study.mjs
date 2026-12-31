import {inspection} from './inspect-client.mjs';
import {movieNote,movieReview} from './movie-note.mjs';
import {cueNote} from './observation.mjs';

// Only numeric observations can cross tabs. Treat them as a reading from
// the creator, never a project binding, an approval or an executable edit.
export function studyFrame(fragment){
  if(fragment.startsWith('#bloodshot-g-'))return movieNote(fragment);
  const pair=/^#bloodshot-p-(24|30)-([1-9]\d{0,4})-(0|[1-9]\d{0,5})-([1-9]\d{0,4})-(0|[1-9]\d{0,5})-([34])-([1-4])-([1-4])-(0|[1-9]\d{0,2})-(0|[1-9]\d{0,2})-(0|[1-9]\d{0,2})$/u.exec(fragment);
  if(pair){
    const [,rate,s,a,t,b,cols,y,x,before,after,change]=pair.map(Number);
    if(a===b||s>a+1||t>b+1||s!==t&&Math.sign(t-s)!==Math.sign(b-a)||
      Math.abs(t-s)>Math.abs(b-a)||x>cols||y>12/cols||Math.max(before,after,change)>255)return;
    return `At ${rate} fps, shot ${s} at cut frame ${a} → shot ${t} at cut frame ${b}. In a ${cols}-column grid, row ${y}, column ${x}, brightness ${before} → ${after}, mean channel change ${change}.`;
  }
  const cut=/^#bloodshot-c-(24|30)-([1-9]\d{0,4})-(\d{1,9})-(\d{1,9})-(\d{1,9})-(\d{1,9})$/u.exec(fragment);
  if(cut){
    const [,rate,shot,start,end,frame,source]=cut.map(Number);
    if(start>frame||frame>end||source<frame-start||start<shot-1||shot===1&&start!==0)return;
    return `At ${rate} fps, shot ${shot} spans cut frames ${start}–${end}. I’m checking cut frame ${frame} (source frame ${source} on the same clock).`;
  }
  const recording=/^#bloodshot-r-(24|25|30|48|50|60)-(\d{1,9})-([1-9]\d{0,8})$/u.exec(fragment);
  if(recording){
    const [,rate,frame,length]=recording.map(Number);
    if(frame<length)return `I’m checking frame ${frame} of a ${length}-frame recording edit at ${rate} fps.`;
  }
}

export function reportedStudy(fragment){
  const [key,values,...extra]=fragment.split('-q-');
  const text=studyFrame(key);
  if(!text||extra.length)return;
  if(values===undefined)return text;
  if(key.startsWith('#bloodshot-p-')||key.startsWith('#bloodshot-g-'))return;
  const fields=key.split('-');
  const frame=Number(fields[1]==='c'?fields[6]:fields[3]),rate=Number(fields[2]);
  const observation=cueNote(values,frame,rate);
  if(observation)return text+' '+observation;
}

export function framePicker(picker,sample){
  if(!picker)return;
  const select=picker.querySelector('select');
  const link=picker.querySelector('[data-study-link]');
  const position=picker.querySelector('[data-study-position]');
  let fragment,markedOnOpen=false;
  const inspector=inspection(picker,show);
  function show(){
    const choice=select.selectedOptions[0];
    picker.querySelector('[data-study-method]').textContent=choice.dataset.method;
    link.textContent='Open with '+choice.dataset.name+' ↗';
    if(fragment)link.href=link.dataset.team+choice.value+fragment+(inspector?.suffix()??'');
  }
  function take(){
    markedOnOpen=picker.open;
    const values=sample();
    fragment='#bloodshot-'+values.join('-');
    const description=studyFrame(fragment);
    if(!description){
      inspector?.reset();
      link.removeAttribute('href');
      position.textContent='Pause at a valid frame and try again.';
      fragment='';
      return;
    }
    inspector?.take(values);
    position.textContent=description;
    show();
  }
  picker.hidden=false;
  // A choice can capture the frame before the asynchronous open event.
  // Keep that mark even if the playhead has already moved.
  picker.addEventListener('toggle',()=>{
    if(!picker.open)markedOnOpen=false;
    else if(!markedOnOpen&&!inspector?.active())take();
  });
  picker.querySelector('[data-study-take]').onclick=take;
  select.onchange=()=>fragment?show():take();
  if(picker.open)take();
  return inspector?.reset;
}

export function openStudy(panel){
  if(!panel)return;
  const question=panel.querySelector('[data-study-question]');
  const label='Video edit study. ';
  const original=question.textContent.slice(label.length);
  const next=panel.querySelector('[data-study-next]');
  const filmNext=panel.querySelector('[data-film-next]');
  const heading=panel.querySelector('summary'),method=panel.querySelector('[data-study-method]');
  const oldTitle=heading.textContent,oldMethod=method.textContent;
  const alert=panel.querySelector('[data-study-alert]');
  function receive(){
    const hash=location.hash;
    const description=reportedStudy(hash);
    const check=description&&hash.startsWith('#bloodshot-g-')?movieReview(panel.dataset.studyRole):null;
    question.textContent=label+(description?description+' ':'')+(check?.question??original);
    heading.textContent=check?'Bloodshot · '+check.title:oldTitle;
    method.textContent=check?.method??oldMethod;
    next.hidden=!!check;
    if(filmNext){filmNext.hidden=!check;filmNext.hash=check?hash:'#bloodshot';}
    next.hash=description?hash:'#bloodshot';
    alert.hidden=!hash.startsWith('#bloodshot-')||!!description;
    alert.textContent=alert.hidden?'':'Check the frame in the editor. These numbers could not be read.';
    if(hash==='#bloodshot'||hash.startsWith('#bloodshot-')){
      panel.open=true;
      panel.querySelector('[data-study-heading]').focus({preventScroll:true});
      panel.scrollIntoView({block:'start'});
    }
  }
  window.addEventListener('hashchange',receive);
  receive();
}
