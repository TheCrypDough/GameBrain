import {fileControls} from './first-controls.mjs';
import {readOpening} from './first-file.mjs';
import {openingDocument} from './first-document.mjs';

const root=document.querySelector('main[data-opening-file]');
const panel=root.querySelector('.look-studio');
const code=document.querySelector('#gb-runtime');
const blank=openingDocument({signature:code.dataset.hash,code:code.textContent,
  css:document.querySelector('#gb-skin').textContent});
const editor=fileControls(panel,()=>blank);
const help=panel.querySelector('[data-look-intro]');
try{
  const stored=root.dataset.openingFile;
  if(stored)editor.replace(readOpening(stored));
  else editor.replace({opening:'',clue:'',frames:72,look:'coast'});
  help.textContent='Yours to edit. Try one change, then switch between page, film and play.';
}catch{
  editor.replace({opening:'',clue:'',frames:72,look:'coast'});
  help.textContent='Could not read this copy. Write two new lines here or reopen the earlier file.';
}
window.addEventListener('beforeunload',event=>{
  if(editor.dirty()){event.preventDefault();event.returnValue=true}
});
