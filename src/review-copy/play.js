const point=$('point');
point.onchange=()=>{
  $('reply').hidden=!point.value;
  edited();
};
$('prepare').onclick=()=>{
  const observation=$('observation').value.trim();
  if(!point.value||!observation)return;
  returnFile({observation,point:point.value});
};
