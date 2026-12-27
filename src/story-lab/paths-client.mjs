import {playPaths} from './path-player.mjs';
import {stageWalk} from '../rooms/story-stage.mjs';

const run=document.querySelector('[data-story-run]');
if(run){
  const notes=[...document.querySelectorAll('[data-lessons] [data-lesson]')];
  const player=playPaths(run,JSON.parse(run.dataset.storyRun),stageWalk,index=>{
    notes.forEach((item,i)=>{
      item.open=false;
      item.hidden=i!==index;
    });
  });
  for(const note of notes)note.addEventListener('toggle',()=>{
    if(note.open&&!note.hidden)player.pause();
  });
}

const form=document.querySelector('[data-path-form]');
if(form){
  const menus=[...form.querySelectorAll('select')];
  const reminder=document.querySelector('[data-path-refresh]');
  function checkPreview(){
    if(!reminder)return;
    const edited=menus.some(menu=>menu.value!==(menu.querySelector('option[selected]')?.value||''));
    const build=document.querySelector('[data-path-build]'),saved=document.querySelector('[data-path-saved]');
    if(build)build.disabled=edited;
    if(saved)saved.hidden=edited;
    const tests=document.querySelector('[data-test-paths]');
    if(tests)tests.hidden=edited;
    reminder.hidden=!edited;
  }
  for(const menu of menus){
    const show=()=>{
      const item=menu.selectedOptions[0];
      const line=menu.closest('section').querySelector('[data-next-line]');
      line.textContent=item.dataset.opening||'The story ends here.';
      line.classList.toggle('sp-quote',!!menu.value);
      checkPreview();
    };
    menu.addEventListener('change',show);
    show();
  }
  for(const button of document.querySelectorAll('[data-reuse-paths]')){
    button.onclick=()=>{
      for(const side of ['left','right']){
        const menu=form.elements[side];
        menu.value=button.dataset[side];
        menu.dispatchEvent(new Event('change'));
      }
      form.elements.left.focus();
    };
    button.hidden=false;
  }
  window.addEventListener('pageshow',checkPreview);
}
