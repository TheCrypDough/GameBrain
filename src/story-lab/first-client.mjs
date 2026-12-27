import {fileControls} from './first-controls.mjs';
import {filmDownload} from './first-download.mjs';
import {firstExcerpts,readingFrames} from './first-look.mjs';
import {selectedCut} from './sketch.mjs';

async function blankDesk(form){
  const response=await fetch(new URL('./desk',form.action),{method:'POST',
    body:new URLSearchParams({kind:'opening'}),redirect:'error',cache:'no-store'});
  if(!response.ok||!response.headers.get('content-type')?.startsWith('text/html'))
    throw new Error('Check the opening player.');
  return response.text();
}

export function openingDesk(root,canOpen){
  const launch=root.querySelector('[data-look-open]');
  if(!launch)return;
  const form=root.querySelector('[data-lines]'),fields=form.elements;
  const template=root.querySelector('[data-look-template]');
  const panel=template.content.firstElementChild.cloneNode(true);
  root.append(panel);
  const get=k=>panel.querySelector('[data-look-'+k+']'),copy=get('keep');
  const timing=get('with-cut');
  timing.onchange=()=>{copy.textContent=timing.checked?'Use lines and cut':'Use both lines'};
  const film=filmDownload(root,form,panel);
  const editor=fileControls(panel,()=>blankDesk(form),film?.reset);
  let previous;
  function desk(){
    return {opening:fields.opening.value,clue:fields.clue.value,openingCut:fields.openingCut.value};
  }
  function open(){
    if(!canOpen()||panel.open)return;
    const lines=desk(),stamp=JSON.stringify(lines);
    if(!editor.dirty()&&stamp!==previous){
      const draft=Boolean(lines.opening||lines.clue);
      const source=root.querySelector('[data-sources]');
      const pitch=source?JSON.parse(source.dataset.sources)[0]?.body:'';
      const words=draft?lines:firstExcerpts(pitch||'');
      editor.replace({...words,frames:selectedCut(lines.openingCut)??readingFrames(words.opening),look:'coast'});
      get('intro').textContent=draft?'A copy of the two lines on your desk.':!pitch?
        'Write a first line and something that changes it.':
        words.opening&&words.clue?'Two excerpts from your private pitch. Edit either line.':
        'Start from the pitch. Write any missing line in your own words.';
      previous=stamp;
    }else editor.refresh();
    timing.checked=false;
    timing.onchange();
    panel.showModal();
    panel.scrollTop=0;
    panel.querySelector('h2').focus({preventScroll:true});
  }
  copy.onclick=()=>{
    if(copy.disabled||!canOpen())return;
    const before=desk(),value=editor.data();
    const include=timing.checked;
    const replacingWords=before.opening&&before.opening!==value.opening.trim()||before.clue&&before.clue!==value.clue.trim();
    const replacingCut=include&&before.openingCut&&before.openingCut!==String(value.frames);
    if((replacingWords||replacingCut)&&!confirm(include?
      'Replace Opening, Clue and the reveal timing on your desk? Your other fields stay as they are.':
      'Replace Opening and Clue with these two lines? Your other fields stay as they are.'))return;
    if(include){
      fields.openingCut.value=String(value.frames);
      fields.openingCut.dispatchEvent(new Event('input',{bubbles:true}));
    }
    fields.opening.value=value.opening.trim();
    fields.clue.value=value.clue.trim();
    previous=JSON.stringify(desk());
    editor.copied(include);
    get('intro').textContent='A copy of the two lines on your desk.';
    fields.opening.dispatchEvent(new Event('input',{bubbles:true}));
    fields.clue.dispatchEvent(new Event('input',{bubbles:true}));
    panel.close();
    fields.opening.focus();
  };
  get('close').onclick=()=>panel.close();
  panel.addEventListener('close',()=>{
    editor.stop();
    film?.stop();
    if(!root.contains(document.activeElement))launch.focus();
  });
  launch.onclick=open;
  launch.disabled=false;
  if(location.hash==='#opening')open();
  return {leaving:()=>editor.dirty()?'Your preview has changes. Save an offline copy to keep its words, timing and backdrop.':''};
}
