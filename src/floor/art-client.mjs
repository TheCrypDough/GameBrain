const form=document.querySelector('#ha-preview');
const slide=form.querySelector('input[type=range]'),picture=form.querySelector('img');
function frame(){
  const ratio=picture.naturalWidth/picture.naturalHeight;
  const [from,to]=ratio>1.6?['Left','Right']:['Top','Bottom'];
  form.querySelector('label').textContent=from+' to '+to.toLowerCase();
  const n=Number(slide.value);
  slide.setAttribute('aria-valuetext',n===5?'Center':Math.abs(n-5)*20+'% toward '+(n<5?from:to).toLowerCase());
  picture.dataset.align=slide.value;
}
function ready(){
  const valid=!!picture.naturalWidth;
  form.querySelector('button').disabled=!valid;
  form.querySelector('[role=status]').textContent=valid?'':'This picture could not be opened. Check the file in your Library or choose another still.';
  form.querySelector('.ha-adjust').hidden=!valid||picture.naturalWidth*5===picture.naturalHeight*8;
  picture.hidden=!valid;
  if(valid)frame();
}
slide.addEventListener('input',frame);
picture.addEventListener('load',ready);
picture.addEventListener('error',ready);
if(picture.complete)ready();
else form.querySelector('button').disabled=true;
