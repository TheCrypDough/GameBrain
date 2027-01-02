const form=document.querySelector('[data-excerpt]');
const source=document.querySelector('[data-source]');
const status=form.querySelector('[data-count]');
const field=form.elements.passage;
function count(){
  const current=field.value.trim();
  status.textContent=field.value.length+' / '+field.maxLength+' characters'+
    (current&&!source.value.includes(current)?' · Choose one exact passage.':'');
}
function use(text){
  const passage=text.trim();
  if(!passage||passage.length>field.maxLength){
    status.textContent=passage?'Choose at most 4,000 characters.':'Select a passage in the chapter first.';
    return;
  }
  field.value=passage;
  count();
  field.focus();
}
document.querySelector('[data-tools]').hidden=false;
document.querySelector('[data-selection]').onclick=()=>use(source.value.slice(source.selectionStart,source.selectionEnd));
document.querySelector('[data-opening]').onclick=()=>use(source.value.trim().split(/\n[ \t]*\n/,1)[0]);
field.addEventListener('input',count);
form.addEventListener('submit',event=>{
  const value=field.value.trim();
  if(!value||!source.value.includes(value)){
    event.preventDefault();
    status.textContent='Choose a passage exactly as it appears in this chapter.';
    field.focus();
  }
});
