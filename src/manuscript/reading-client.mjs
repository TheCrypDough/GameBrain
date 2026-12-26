const form=document.querySelector('[data-book-form]');
const find=selector=>form.querySelector(selector);
const included=find('[data-included]'),remaining=find('[data-remaining]');
const selection=find('[name=selection]'),preview=find('[type=submit]'),report=find('output');
const addAll=find('[data-add-all]');

function update(){
  const rows=[...included.children];
  const ids=rows.map(row=>row.querySelector('select').value);
  const size=rows.reduce((sum,row)=>sum+Number(row.querySelector('option:checked').dataset.size),0);
  selection.value=JSON.stringify(ids);
  rows.forEach((row,i)=>{
    row.querySelector('[data-up]').disabled=i===0;
    row.querySelector('[data-down]').disabled=i===rows.length-1;
  });
  const n=rows.length;
  const tooLong=size>3_000_000||n>300;
  preview.disabled=!n||tooLong;
  report.textContent=tooLong?'Choose up to 300 chapters and 3 million characters.':
    n+' chapter'+(n===1?'':'s')+' · '+size.toLocaleString()+' characters';
}

form.addEventListener('change',event=>{
  const choice=event.target;
  if(!choice.matches('select'))return;
  const title=choice.selectedOptions[0].dataset.title;
  choice.closest('label').querySelector('span').textContent=title;
  choice.setAttribute('aria-label','Version of '+title);
  update();
});

form.addEventListener('click',event=>{
  const button=event.target.closest('button[type=button]');
  if(!button)return;
  const row=button.closest('li');
  let focus=button;
  if(button===addAll){
    included.append(...remaining.children);
    focus=preview;
  }else if(button.hasAttribute('data-add')){
    focus=(row.nextElementSibling??row.previousElementSibling)?.querySelector('[data-add]')??preview;
    included.append(row);
  }else if(button.hasAttribute('data-remove')){
    focus=(row.nextElementSibling??row.previousElementSibling)?.querySelector('[data-remove]')??row.querySelector('[data-add]');
    remaining.prepend(row);
  }else if(button.hasAttribute('data-up')&&row.previousElementSibling){
    included.insertBefore(row,row.previousElementSibling);
  }else if(button.hasAttribute('data-down')&&row.nextElementSibling){
    included.insertBefore(row.nextElementSibling,row);
  }
  update();
  if(focus.disabled)focus=row?.querySelector('select:enabled,button[data-up]:enabled,button[data-down]:enabled')??included;
  focus.focus();
});

form.addEventListener('submit',event=>{
  update();
  if(preview.disabled)event.preventDefault();
});
update();
