import {openStudy} from './bloodshot/study.mjs';
import { frameStrip } from './skill-frame-strip.mjs';
import { checkSheet, measureSkill } from './skill-checks.mjs';

import { bellListening, deliveryListening } from './skill-hear.mjs';
import { startPractice } from './screen-practice-player.mjs';
import { practiceNote } from './cast/spare-notes.mjs';

const exercise=document.querySelector('details[data-screen]');
if(exercise)startPractice(exercise,document.querySelector('.conversation-composer'));

const sheet = document.getElementById('skill-check');
if (sheet) {
  const inputs = [...sheet.querySelectorAll('input')];
  const result = sheet.querySelector('.skill-result');
  const audio = sheet.querySelector('[data-bell], [data-delivery-listen]');
  let stop;
  if (audio) {
    window.addEventListener('pagehide',()=>stop?.());
    sheet.addEventListener('toggle',()=>{ if (!sheet.open) stop?.(); });
    document.addEventListener('visibilitychange',()=>{ if (document.hidden) stop?.(); });
  }
  function resetResult() {
    stop?.();
    stop=undefined;
    audio?.replaceChildren();
    result.replaceChildren();
  }
  const read = () => Object.fromEntries(inputs.map(node=>[node.name, node.value]));
  const line = (tag,text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  function calculate() {
    resetResult();
    try {
      const {headline, basis, note, comparisons} = measureSkill(sheet.dataset.role,read());
      result.replaceChildren(line('strong',headline), line('p',basis), line('p',note));
      if (sheet.dataset.role==='trailer-and-shorts-producer') frameStrip(result,read());
      if (audio) stop=comparisons ? deliveryListening(audio,comparisons) : bellListening(audio,read());
    } catch (error) {
      result.replaceChildren(line('strong',error instanceof RangeError ? error.message : 'Check the entered values.'));
    }
  }
  function showResult() {
    calculate();
    result.scrollIntoView({block:'nearest'});
  }
  sheet.querySelector('[data-measure]').addEventListener('click',showResult);
  // Switching the comparison player must leave the readings and result intact.
  for (const input of inputs) input.addEventListener('input',resetResult);
  sheet.addEventListener('keydown',event=>{
    if (event.key === 'Enter' && !event.isComposing && inputs.includes(event.target)) showResult();
  });
  sheet.querySelector('[data-clear]').addEventListener('click',()=>{
    for (const node of inputs) node.value='';
    resetResult();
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
  // Never replace values reopened from chat, restored by the browser or
  // entered by hand. Buttons can switch among untouched examples.
  const practiceValues = sheet.querySelector('[data-check-examples]');
  if (practiceValues) {
    const buttons = [...practiceValues.querySelectorAll('button[data-sample]')];
    const status = practiceValues.querySelector('[role=status]');
    const empty = status.textContent;
    const examples = checkSheet(sheet.dataset.role).examples.sets;
    let displayed;
    function mark(active) {
      displayed = active;
      buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===active)));
      status.textContent = active===undefined ? empty : 'Example · '+examples[active][0]+'. Change any value and calculate again.';
    }
    for (const [i,button] of buttons.entries()) {
      button.addEventListener('click',()=>{
        const previous = examples[displayed]?.[1];
        if (inputs.some(input=>input.value !== (previous?.[input.name] ?? ''))) {
          mark();
          status.textContent = 'Your values are still here. Choose Clear fields before trying an example.';
          return;
        }
        for (const input of inputs) input.value=examples[i][1][input.name];
        mark(i);
        showResult();
      });
    }
    for (const input of inputs) input.addEventListener('input',()=>mark());
    sheet.querySelector('[data-clear]').addEventListener('click',()=>mark());
    for(const button of document.querySelectorAll('[data-review-values]')) {
      button.addEventListener('click',()=>mark());
    }
    window.addEventListener('pageshow',()=>mark());
  }
  sheet.hidden=false;
}

// A practice case becomes a question only at the creator's request. A draft,
// restored form or storyboard selection belongs to them and is never replaced.
const message = document.querySelector('.conversation-composer textarea[name="message"]');
openStudy(document.querySelector('[data-study]'));
for (const practice of document.querySelectorAll('#practice-draft, #related-draft, #study-draft')) {
  if (!message) continue;
  practice.hidden = false;
  const panels = message.form.querySelector('[name="panel"]');
  const status = practice.querySelector('[role="status"]');
  const reset = () => {
    status.textContent = message.value
      ? 'There’s a message in progress. Send it or clear it before trying the case.'
      : panels?.value && panels.value !== 'open'
        ? 'A storyboard decision is selected. Choose Open reply to try the case.'
        : 'Prepare an editable question. You decide whether to send it.';
  };
  const focus = field => {
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: 'center' });
  };
  practice.querySelector('button').addEventListener('click', () => {
    reset();
    if (message.value) return focus(message);
    if (panels?.value && panels.value !== 'open') return focus(panels);
    const setup = practice.id==='practice-draft'
      ? practice.closest('.skill-practice').querySelector('p').textContent +
        '\n\nWhat would you try first, and how could I tell if it worked?'
      : practice.querySelector('p').textContent;
    message.value = practice.id==='study-draft'
      ? practice.closest('[data-study]').querySelector('[data-study-question]').textContent
      : 'Practice only. ' + setup;
    message.dispatchEvent(new Event('input', { bubbles: true }));
    focus(message);
  });
  message.addEventListener('input', reset);
  panels?.addEventListener('change', reset);
  window.addEventListener('pageshow', reset);
  reset();
}

const motif=document.querySelector('[data-motif-draft]');
if (motif && message) {
  const button=motif.querySelector('button');
  const status=motif.querySelector('[role="status"]');
  button.hidden=false;
  button.addEventListener('click',()=>{
    if (message.value) {
      status.textContent='Your draft is still here. Clear it to try this question.';
    } else {
      message.value=motif.querySelector('q').textContent;
      message.dispatchEvent(new Event('input',{bubbles:true}));
      status.textContent='Ready to edit. Nothing has been sent.';
    }
    message.focus({preventScroll:true});
    message.scrollIntoView({block:'center'});
  });
}

// A rehearsal opens in its own tab. Its return link can suggest one of
// the built-in practice questions. Never copy arbitrary fragment text.
const rehearsal=document.querySelector('[data-spare-role]');
if(rehearsal) {
  const received=()=>{
    const draft=practiceNote(location.hash.slice(1),rehearsal.dataset.spareRole);
    if(!draft)return;
    const status=rehearsal.querySelector('#spare-return');
    const panels=message?.form.querySelector('[name="panel"]');
    status.hidden=false;
    if(!message)status.textContent='Allow Plan for specialist conversations to prepare a draft.';
    else if(message.value||panels?.value&&panels.value!=='open') {
      status.textContent='Your work is still here. The practice question has not replaced it.';
    } else {
      message.value=draft;
      message.dispatchEvent(new Event('input',{bubbles:true}));
      message.focus({preventScroll:true});
      message.scrollIntoView({block:'center'});
      status.textContent='A practice question is ready to edit. Nothing has been sent.';
    }
    history.replaceState(history.state,'',location.pathname+location.search);
  };
  window.addEventListener('pageshow',received);
  window.addEventListener('hashchange',received);
}
