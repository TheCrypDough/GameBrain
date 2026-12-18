import { measureSkill } from './skill-checks.mjs';

const sheet = document.getElementById('skill-check');
if (sheet) {
  const inputs = [...sheet.querySelectorAll('input')];
  const result = sheet.querySelector('.skill-result');
  const read = () => Object.fromEntries(inputs.map(node=>[node.name, node.value]));
  const line = (tag,text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  function calculate() {
    try {
      const {headline, basis, note} = measureSkill(sheet.dataset.role,read());
      result.replaceChildren(line('strong',headline), line('p',basis), line('p',note));
    } catch (error) {
      result.replaceChildren(line('strong',error instanceof RangeError ? error.message : 'Check the entered values.'));
    }
  }
  function showResult() {
    calculate();
    result.scrollIntoView({block:'nearest'});
  }
  sheet.querySelector('[data-measure]').addEventListener('click',showResult);
  sheet.addEventListener('input',()=>result.replaceChildren());
  sheet.addEventListener('keydown',event=>{
    if (event.key === 'Enter' && !event.isComposing && inputs.includes(event.target)) showResult();
  });
  sheet.querySelector('[data-clear]').addEventListener('click',()=>{
    for (const node of inputs) node.value='';
    result.replaceChildren();
    inputs[0].focus();
  });
  for (const button of document.querySelectorAll('[data-review-values]')) {
    let values;
    try { values = JSON.parse(button.dataset.reviewValues); } catch { continue; }
    if (!values || typeof values !== 'object' || !inputs.every(input=>typeof values[input.name]==='string')) continue;
    button.addEventListener('click',()=>{
      sheet.open=true;
      for (const node of inputs) node.value=values[node.name];
      calculate();
      result.tabIndex=-1;
      result.focus({preventScroll:true});
      result.scrollIntoView({block:'center'});
    });
    button.hidden=false;
  }
  sheet.hidden=false;
}
