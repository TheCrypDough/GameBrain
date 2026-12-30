import {reviewForm} from './stage-invite-client.mjs';

export function finishDesk(el,{base,comparison,ready,tryLook,showPair}){
  if(!comparison)return;
  const a=el('finish-try="A"'),b=el('finish-try="B"'),compare=el('finish-replay');
  const invite=reviewForm(el,base,'finish',comparison,ready);
  for(const [side,look] of [['A',comparison.left],['B',comparison.right]]){
    const palette=el('finish-swatches="'+side+'"');
    palette.style.background=look?.mix?'linear-gradient(90deg,'+look.palette.join(',')+')':'#9ca39f';
  }
  el('finish-undo').onclick=()=>el('undo').click();
  function refresh(){
    const {canShow,changed,busy}=ready();
    el('finish-undo').hidden=!changed;
    el('finish-undo').disabled=!!busy;
    compare.disabled=!canShow||changed||busy;
    a.disabled=b.disabled=changed||busy;
    invite();
    el('finish-current').textContent=changed?'Your scene has edits. Undo to return to this comparison, or save your new scene.':
      !canShow?'Load the scene preview to see the two finishes.':'Try either finish on the saved shot. Undo restores it.';
  }
  a.onclick=()=>tryLook(comparison.left);
  b.onclick=()=>tryLook(comparison.right);
  compare.onclick=showPair;
  return refresh;
}
