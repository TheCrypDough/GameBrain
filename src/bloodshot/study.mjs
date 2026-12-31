// Only numeric observations can cross tabs. Treat them as a reading from
// the creator, never a project binding, an approval or an executable edit.
export function studyFrame(fragment){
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

export function framePicker(picker,sample){
  if(!picker)return;
  const select=picker.querySelector('select');
  const link=picker.querySelector('[data-study-link]');
  const position=picker.querySelector('[data-study-position]');
  let fragment;
  function show(){
    const choice=select.selectedOptions[0];
    picker.querySelector('[data-study-method]').textContent=choice.dataset.method;
    link.textContent='Open with '+choice.dataset.name+' ↗';
    link.href=link.dataset.team+choice.value+fragment;
  }
  function take(){
    const values=sample();
    fragment='#bloodshot-'+values.join('-');
    const description=studyFrame(fragment);
    if(!description){
      link.removeAttribute('href');
      position.textContent='Pause at a valid frame and try again.';
      fragment='';
      return;
    }
    position.textContent=description;
    show();
  }
  picker.hidden=false;
  picker.addEventListener('toggle',()=>{if(picker.open)take();});
  picker.querySelector('[data-study-take]').onclick=take;
  select.onchange=()=>fragment?show():take();
  if(picker.open)take();
}

export function openStudy(panel){
  if(!panel)return;
  const question=panel.querySelector('[data-study-question]');
  const label='Video edit study. ';
  const original=question.textContent.slice(label.length);
  const next=panel.querySelector('[data-study-next]');
  const alert=panel.querySelector('[data-study-alert]');
  function receive(){
    const hash=location.hash;
    const description=studyFrame(hash);
    question.textContent=label+(description?description+' ':'')+original;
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
