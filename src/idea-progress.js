const choices=document.querySelector('[data-idea-choices]');
if(choices){
  const group=choices.querySelector('[role=group]');
  const current=choices.querySelector('[data-idea-current]');
  const buttons=[...group.querySelectorAll('[data-idea-start]')];
  const views=new Map([...choices.querySelectorAll('[data-idea-option]')].map(t=>[t.dataset.ideaOption,t.content.firstElementChild]));
  views.set(buttons[0].dataset.ideaStart,current.firstElementChild);
  // The rest of the page can have unsaved answers. Only swap the local
  // preview. Reuse each panel to preserve its open task list.
  for(const button of buttons)button.addEventListener('click',()=>{
    for(const item of buttons)item.setAttribute('aria-pressed',String(item===button));
    current.replaceChildren(views.get(button.dataset.ideaStart));
  });
  group.hidden=false;
}

let invite = document.querySelector('[data-invite]');
if (invite && matchMedia('(min-width: 761px)').matches) invite.open = true;
function labelMode(){
  const mode = invite?.querySelector('[name=mode]');
  if(!mode||mode.form.elements.checkModels)return;
  const label = () => {
    mode.form.querySelector('button').textContent = mode.value === 'yolo'
      ? 'Allow planning and run now' : 'Allow planning and draft discussion';
  };
  mode.addEventListener('change', label);
  label();
}
labelMode();

// Explicit copying only. The private direction and the note the next crew
// can receive are separate fields, even when the two crews share a project.
function withThought(note, thought) {
  return note === thought || note.endsWith('\n' + thought)
    ? note : [note, thought].filter(Boolean).join('\n');
}

function chooseLines(note, thought, commit) {
  const before = note.value;
  const personal = note.name === 'directionNote';
  const dialog = document.createElement('dialog');
  dialog.className = 'idea-clip';
  dialog.setAttribute('aria-labelledby', 'clip-title');
  dialog.innerHTML = `<h2 id="clip-title" tabindex="-1" autofocus>Choose what to keep</h2>
    <p>${personal ? 'For your private direction.' : 'The team gets your note when you send the question.'}
      Pick lines or write your own. Your existing text stays.</p>
    <div data-lines></div>
    <label>Words to add<textarea rows="3" aria-describedby="clip-space"></textarea></label>
    <small id="clip-space" role="status"></small>
    <div class="row"><button class="action" type="button">${personal ? 'Add to my direction' : 'Add to team note'}</button>
      <button class="quiet" type="button">Cancel</button></div>`;
  const words = dialog.querySelector('textarea');
  const status = dialog.querySelector('[role=status]');
  const add = dialog.querySelector('.action');
  const value = () => withThought(before, words.value.trim());
  function measure() {
    const left = note.maxLength - value().length - (!words.value.trim() && before ? 1 : 0);
    status.textContent = left < 0 ? `Shorten by ${-left} to fit.` : `${left} characters left`;
    add.disabled = left < 0 || !words.value.trim();
  }
  const lines = dialog.querySelector('[data-lines]');
  const parts = Intl.Segmenter ? new Intl.Segmenter(undefined, {granularity:'sentence'}).segment(thought)
    : thought.split('\n').map(segment => ({segment}));
  for (const { segment } of parts) {
    if (!segment.trim()) continue;
    const line = document.createElement('button');
    line.type = 'button';
    line.textContent = segment.trim();
    line.addEventListener('click', () => {
      words.value = withThought(words.value, line.textContent);
      measure();
    });
    lines.append(line);
  }
  words.addEventListener('input', measure);
  add.addEventListener('click', () => {
    if (!note.isConnected || note.value !== before || note.readOnly || note.disabled) {
      status.textContent = 'The destination changed. Copy your words before closing this window.';
      add.disabled = true;
      return;
    }
    dialog.close();
    commit(value());
  });
  dialog.querySelector('.quiet').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  measure();
  document.body.append(dialog);
  dialog.showModal();
}

function copyThought(host, label, read, destination) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'quiet';
  button.textContent = label;
  const status = document.createElement('small');
  status.setAttribute('role', 'status');
  button.addEventListener('click', () => {
    const note = document.querySelector(destination);
    if (!note||note.readOnly||note.disabled||note.closest('[inert]')) {
      status.textContent='The note is unavailable. Keep your wording here and check the team.';
      return;
    }
    const thought = read();
    const next = withThought(note.value, thought);
    status.textContent = '';
    const commit = text => {
      note.value = text;
      note.dispatchEvent(new Event('input', { bubbles: true }));
      const panel = note.closest('details');
      if (panel) panel.open = true;
      note.focus();
      note.scrollIntoView({ block: 'center' });
    };
    if (next.length <= note.maxLength) commit(next);
    else if (note.value.length + 1 < note.maxLength) chooseLines(note, thought, commit);
    else status.textContent = 'Shorten your note to make room. Your text is unchanged.';
  });
  host.append(button, status);
}

function compareVoices(report, destination) {
  const history = report.querySelector('[data-history]');
  const replies = history?.querySelectorAll('[data-voice]');
  if (!report.querySelector('h3') || !replies || replies.length < 2 || report.querySelector('[data-perspectives]')) return;
  const details = document.createElement('details');
  details.dataset.perspectives = '';
  const summary = document.createElement('summary');
  summary.textContent = 'Compare two perspectives';
  details.append(summary);
  const question = document.createElement('p');
  question.textContent = 'Where do they agree? What could you test in one take?';
  details.append(question);
  const columns = document.createElement('div');
  columns.className = 'idea-voices';
  details.append(columns);
  const voices = [0, 1].map(index => {
    const part = document.createElement('div');
    const label = document.createElement('label');
    const select = document.createElement('select');
    label.textContent = index ? 'Second voice' : 'First voice';
    label.append(select);
    for (const reply of replies) select.add(new Option(reply.dataset.voice));
    select.selectedIndex = index;
    const opinion = document.createElement('p');
    opinion.className = 'prose';
    opinion.dataset.opinion = '';
    part.append(label, opinion);
    if (destination) copyThought(part, 'Keep this thought', () => opinion.textContent, destination);
    columns.append(part);
    return { select, opinion };
  });
  function show() {
    for (const [index, { select, opinion }] of voices.entries()) {
      const other = voices[1 - index].select.selectedIndex;
      for (const option of select.options) option.disabled = option.index === other;
      opinion.textContent = replies[select.selectedIndex].textContent;
      const notice = opinion.parentElement.querySelector('[role=status]');
      if (notice) notice.textContent = '';
    }
  }
  columns.addEventListener('change', show);
  show();
  history.before(details);
}

function rehearsalNotes(){
  const holder=document.querySelector('[data-ip-copy]');
  if(!holder)return;
  holder.replaceChildren();
  const read=()=>document.querySelector('[data-ip-for-note]').textContent;
  const direction='[name=directionNote]',team='[data-invite] [name=emphasis]';
  if(document.querySelector(direction))copyThought(holder,'Add to my direction',read,direction);
  if(document.querySelector(team))copyThought(holder,'Add to team note',read,team);
}
rehearsalNotes();
document.addEventListener('gamebrain:guest',rehearsalNotes);

function offerSuggestions() {
  const rule=document.querySelector('[data-shared-rule]');
  const noteTarget='[data-invite] [name=emphasis]';
  if(rule&&!rule.parentNode.querySelector('[data-copy-rule]')&&document.querySelector(noteTarget)){
    const holder=document.createElement('div');
    holder.dataset.copyRule='';
    rule.parentNode.append(holder);
    copyThought(holder,'Use in team note',()=>rule.textContent,noteTarget);
  }
  const carry = '[name=directionNote]';
  const emphasis = '[data-invite] [name=emphasis]';
  const choosing = document.querySelector(carry);
  const planning = document.querySelector(emphasis);
  for (const report of document.querySelectorAll('[data-meeting]')) {
    const destination = choosing ? carry : planning && report.closest('.idea-earlier') ? emphasis : null;
    offerOpenings(report);
    compareVoices(report, destination);
  }
  if (!choosing && !planning) return;
  const selector = choosing ? '[data-meeting] [data-suggestion]' : '.idea-earlier [data-suggestion]';
  for (const goal of document.querySelectorAll(selector)) {
    copyThought(goal.parentElement, choosing ? 'Keep this direction' : 'Add to my note',
      () => goal.textContent, choosing ? carry : emphasis);
    goal.removeAttribute('data-suggestion');
  }
  const kept = document.querySelector('[data-kept]');
  if (planning && kept) {
    copyThought(kept.parentElement, 'Use in team note', () => kept.textContent, emphasis);
    kept.removeAttribute('data-kept');
  }
}
offerSuggestions();

// Keep the unsent question, title and any in-progress conversation in place.
// The server rebuilds the proposed pieces and checks the exact original brief.
function passagePreview(section){
  const panel=section.querySelector('[data-passage]');
  if(!panel)return ()=>{};
  const el=selector=>panel.querySelector(selector);
  const sentences=el('[data-sentence]'),words=el('[data-vision]');
  const list=el('[data-try-editor]'),message=el('[role=status]'),result=el('[data-try-pass]');
  const text=words.value;
  let active,choices=[],pending,selection;
  function show(){
    const choice=choices[list.selectedIndex];
    if(!choice)return;
    el('[data-try-result]').textContent=choice.summary;
    const go=el('[data-try-go]');
    go.href=choice.url;
    go.textContent='Open '+choice.label+' ↗';
    message.textContent='';
    result.hidden=false;
  }
  function clear(){
    pending?.abort();
    pending=null;
    result.hidden=true;
    list.replaceChildren();
    el('[data-try-go]').removeAttribute('href');
    message.textContent='';
    choices=[];
  }
  async function preview(range){
    clear();
    selection=range;
    if(!range)return;
    const [start,end]=range.split('.').map(Number);
    const selected=text.slice(start,end);
    if(!selected.trim()){
      selection=null;
      message.textContent='Highlight the words you want to try.';
      words.focus();
      return;
    }
    const current=pending=new AbortController();
    message.textContent='Looking for settings in this passage…';
    try{
      const path=panel.dataset.passage+'/'+active+'/passage';
      const res=await fetch(path,{method:'POST',signal:current.signal,body:new URLSearchParams({part:range})});
      if(!res.ok||res.redirected)throw Error();
      const data=await res.json();
      if(pending!==current)return;
      choices=data.choices;
      el('[data-excerpt]').textContent=selected;
      list.replaceChildren(...choices.map(c=>new Option(c.label)));
      show();
    }catch{
      if(pending===current)message.textContent='Could not preview that passage. Check your connection and reopen the saved plan.';
    }
  }
  if(typeof Intl.Segmenter==='function'){
    for(const {index,segment} of new Intl.Segmenter(undefined,{granularity:'sentence'}).segment(text)){
      const line=segment.trim();
      if(!line)continue;
      const start=index+segment.indexOf(line);
      const short=Array.from(line);
      sentences.add(new Option(short.length>84?short.slice(0,81).join('')+'…':line,start+'.'+(start+line.length)));
    }
  }
  if(sentences.length<2){
    sentences.parentElement.hidden=true;
    el('[data-selection]').open=true;
  }
  sentences.onchange=()=>{
    const range=sentences.value;
    if(range)words.setSelectionRange(...range.split('.').map(Number));
    preview(range);
  };
  list.onchange=show;
  el('[data-preview]').onclick=()=>{
    sentences.value='';
    preview(words.selectionStart+'.'+words.selectionEnd);
  };
  panel.hidden=false;
  panel.ontoggle=()=>{
    if(panel.open&&selection&&!pending)preview(selection);
  };
  return tab=>{
    const id=tab.id.slice('choose-'.length);
    if(active===id)return;
    active=id;
    if(panel.open)preview(selection);
    else clear();
  };
}

// Each link still jumps to its own editor panel without script. Enhance
// just this control so a different piece never resets a pitch or rule.
function choosePiece(section,index){
  const picker=section?.querySelector('[data-piece-picker]');
  if(!picker)return;
  const tabs=[...picker.querySelectorAll('[data-choose-piece]')];
  const panels=[...section.querySelectorAll('[data-piece-view]')];
  if(!tabs.length||tabs.length!==panels.length||tabs.some((tab,i)=>tab.hash!=='#'+panels[i].id))return;
  const selectPassage=passagePreview(section);
  function activate(current){
    selectPassage(current);
    tabs.forEach((tab,i)=>{
      const selected=tab===current;
      tab.tabIndex=selected?0:-1;
      tab.setAttribute('aria-selected',String(selected));
      panels[i].hidden=!selected;
    });
    document.dispatchEvent(new Event('idea-piece'));
  }
  picker.setAttribute('role','tablist');
  tabs.forEach((tab,i)=>{
    tab.parentElement.setAttribute('role','presentation');
    tab.setAttribute('role','tab');
    tab.setAttribute('aria-controls',panels[i].id);
    panels[i].setAttribute('role','tabpanel');
    tab.addEventListener('click',event=>{
      if(event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return;
      event.preventDefault();
      activate(tab);
    });
    tab.addEventListener('keydown',event=>{
      if(event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return;
      const index=event.key==='Home'?0:event.key==='End'?tabs.length-1:
        event.key==='ArrowRight'?(i+1)%tabs.length:event.key==='ArrowLeft'?(i+tabs.length-1)%tabs.length:
        event.key===' '?i:-1;
      if(index<0)return;
      event.preventDefault();
      activate(tabs[index]);
      tabs[index].focus();
    });
  });
  activate(tabs[index]??tabs.find(tab=>tab.hash===location.hash)??tabs.find(tab=>tab.hash==='#make-'+picker.dataset.piecePicker)??tabs[0]);
  // Once there is a plan, keep the alternate starts accessible without
  // competing with it. Move the original nodes with their controls intact.
  const team=document.querySelector('.idea-room > :is([data-idea-choices],[data-idea-team])');
  const practice=document.querySelector('.idea-room > .idea-demo');
  if(team||practice){
    const extra=document.createElement('details');
    const label=document.createElement('summary');
    label.textContent=team?'Other crews and rehearsals':'Other rehearsals';
    extra.className='is-extras';
    extra.append(label,...[team,practice].filter(Boolean));
    section.after(extra);
  }
}
choosePiece(document.querySelector('[data-shared-plan]'));
const shared=document.querySelector('[data-start-together]');
shared?.addEventListener('submit',async event=>{
  event.preventDefault();
  const submit=shared.querySelector('button'),rule=shared.elements.rule;
  if(submit.disabled)return;
  const notice=shared.querySelector('[data-start-status]');
  const body=new URLSearchParams(new FormData(shared));
  submit.disabled=rule.readOnly=true;
  notice.textContent='Saving your plan…';
  try{
    const response=await fetch(shared.action,{method:'POST',body});
    if(response.status===409){
      notice.textContent='The plan or idea changed. Open the production plan to compare. Your words are still here.';
      return;
    }
    if(!response.ok||new URL(response.url).pathname!==location.pathname)throw new Error();
    const page=new DOMParser().parseFromString(await response.text(),'text/html');
    const saved=page.querySelector('[data-shared-plan]');
    if(!saved||saved.querySelector('form'))throw new Error();
    const inside=shared.contains(document.activeElement)||document.activeElement===document.body;
    shared.closest('[data-shared-plan]').replaceWith(saved);
    const trial=document.querySelector('[data-ip-pick][data-engaged]');
    choosePiece(saved,trial?.value);
    if(document.querySelector('#idea-discussion [data-meeting]'))
      saved.querySelector('a[href="#idea-discussion"]').textContent='See discussion';
    offerSuggestions();
    if(inside){
      saved.tabIndex=-1;
      saved.focus();
    }
  }catch{
    notice.textContent='Could not confirm the plan. Check your connection or sign in again. Your words are still here.';
  }finally{submit.disabled=rule.readOnly=false}
});

const personal = document.querySelector('[name=directionNote]');
if (personal) {
  const count = document.querySelector('[data-note-length]');
  function measure() { count.textContent = personal.value.length + ' / ' + personal.maxLength; }
  personal.addEventListener('input', measure);
  measure();
}

// Keep an unsent note in its own tab. Never persist or copy it to a different crew.
for (const link of document.querySelectorAll('[data-switch]')) {
  const keepNote = () => {
    link.target = invite?.querySelector('[name=emphasis]')?.value ? '_blank' : '_self';
    link.rel = 'noopener';
  };
  link.addEventListener(link.tagName === 'FORM' ? 'submit' : 'click', keepNote);
}

for (const node of document.querySelectorAll('[data-meeting], [data-plan]')) watchReport(node);

// Changing one seat only redraws the invitation. Project fields, the
// shared rule and any unsent direction never go into the preference POST.
function guestEditor(){
  const crew=document.querySelector('[data-opening-crew]');
  if(!crew)return;
  const form=crew.querySelector('[data-guest-form]');
  form.onsubmit=async event=>{
    event.preventDefault();
    if(crew.hasAttribute('aria-busy')||form.inert)return;
    const body=new URLSearchParams(new FormData(form));
    const warning=crew.querySelector('[data-guest-error]');
    warning.textContent='';
    crew.setAttribute('aria-busy','true');
    form.inert=true;
    try{
      const response=await fetch(form.action,{method:'POST',body});
      if(!response.ok||new URL(response.url).pathname!==location.pathname)throw new Error();
      const page=new DOMParser().parseFromString(await response.text(),'text/html');
      const next=page.querySelector('[data-opening-crew]');
      if(!next||next.querySelector('[name=guest]').value!==body.get('guest'))throw new Error();
      const note=crew.querySelector('[name=emphasis], [data-unassigned]');
      const fresh=next.querySelector('[data-invite]');
      if(fresh){
        if(note)fresh.querySelector('[name=emphasis]').value=note.value;
        if(invite?.open||note?.value)fresh.open=true;
        const mode=invite?.querySelector('[name=mode]');
        if(mode&&fresh.querySelector('[name=mode]'))fresh.querySelector('[name=mode]').value=mode.value;
      }else if(note?.value){
        const holder=document.createElement('label'),draft=document.createElement('textarea');
        draft.maxLength=600;
        draft.value=note.value;
        draft.dataset.unassigned='';
        holder.append('Unsent team note · Copy before leaving',draft);
        next.append(holder);
      }
      const jump=page.querySelector('[data-shared-plan] a[href="#idea-discussion"]');
      const current=document.querySelector('[data-shared-plan] a[href="#idea-discussion"]');
      if(current&&jump)current.textContent=jump.textContent;
      crew.replaceWith(next);
      invite=fresh;
      document.dispatchEvent(new Event('gamebrain:guest'));
      guestEditor();
      labelMode();
      bindInvite();
      if(!invite)document.querySelector('[data-copy-rule]')?.remove();
      else offerSuggestions();
      next.querySelector('summary').focus();
    }catch{
      warning.textContent='Could not confirm the invitation. Keep your note and reopen the idea to check who is on the team.';
    }finally{
      crew.removeAttribute('aria-busy');
      form.inert=false;
    }
  };
}
guestEditor();

// The creator can fill out the format and credits before inviting the leads.
// Use the normal authenticated redirect, keeping the unsent fields in this tab.
function bindInvite() {
  if (!invite || !document.querySelector('.idea-format')) return;
  const form = invite.querySelector('form');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const crew = form.closest('[data-opening-crew]');
    if (crew?.hasAttribute('aria-busy')) return;
    if (crew?.hasAttribute('data-changed')) {
      crew.querySelector('.guest-choice').open=true;
      crew.querySelector('[data-guest-error]').textContent='Update the invitation first or restore the saved selection.';
      crew.querySelector('[data-guest-form] button').focus();
      return;
    }
    const submit = form.querySelector('button');
    if (submit.disabled) return;
    submit.disabled = true;
    const editor=crew?.querySelector('[data-guest-form]');
    if(editor)editor.inert=true;
    try {
      const response = await fetch(form.action, { method: 'POST', body: new URLSearchParams(new FormData(form)) });
      if ((!response.ok&&response.status!==409) || new URL(response.url).pathname !== location.pathname) throw new Error();
      const page = new DOMParser().parseFromString(await response.text(), 'text/html');
      const discussion = page.querySelector('#idea-discussion');
      if(response.status===409){
        const updated=discussion?.querySelector('[data-invite]');
        const notice=updated?.querySelector('[role=alert]');
        if(!updated||!notice||!page.querySelector('.idea-format'))throw new Error();
        // Leave the format, credits and even keystrokes during the request intact.
        updated.querySelector('[name=emphasis]').value=form.elements.emphasis.value;
        const before=form.elements.mode,after=updated.querySelector('[name=mode]');
        if(before&&after)after.value=before.value;
        const incoming=updated.querySelector('form');
        form.replaceChildren(...incoming.childNodes);
        const roster=invite.querySelector('details');
        const replacement=updated.querySelector('details');
        replacement.open=roster.open;
        roster.replaceWith(replacement);
        if(editor)editor.inert=false;
        labelMode();
        notice.tabIndex=-1;
        notice.focus();
        return;
      }
      const node = discussion?.querySelector('[data-meeting]');
      if (!node || !page.querySelector('.idea-format')) throw new Error();
      const inside = form.contains(document.activeElement) || document.activeElement === document.body;
      document.querySelector('.idea-room > nav').replaceWith(page.querySelector('.idea-room > nav'));
      document.querySelector('#idea-discussion').replaceWith(discussion);
      rehearsalNotes();
      document.querySelector('[data-copy-rule]')?.remove();
      const goToTeam=document.querySelector('[data-shared-plan] a[href="#idea-discussion"]');
      if(goToTeam)goToTeam.textContent='See discussion';
      watchReport(node);
      if (inside) {
        const heading = discussion.querySelector('h2');
        heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
        discussion.scrollIntoView();
      }
    } catch {
      const error = document.createElement('p');
      error.setAttribute('role', 'alert');
      error.textContent = 'Could not confirm the invitation. Check the project before sending again.';
      form.append(error);
      if(editor)editor.inert=false;
    }
  });
}
bindInvite();

// Each discussion or chosen plan owns its report. Leave the direction form,
// sister crew, other plans and any unsent note alone while work runs.
function watchReport(node) {
  const url = new URL(location.pathname, location.origin);
  const view = new URLSearchParams(location.search).get('view');
  if (view) url.searchParams.set('view', view);
  url.searchParams.set('progress', node.dataset.meeting || node.dataset.plan);
  let last, timer, generation = 0;
  function schedule(delay) {
    timer = setTimeout(check, delay);
  }
  function render({ html, live }) {
    if (last === html) return;
    const history = node.querySelector('[data-history]');
    const focus = document.activeElement;
    const reading = history && focus === history.querySelector('summary');
    const inside = node.contains(focus);
    const usingControl = focus.closest('[data-control]');
    const expanded = history?.open;
    node.innerHTML = html;
    node.toggleAttribute('data-live', live);
    offerSuggestions();
    if (expanded) node.querySelector('[data-history]').open = true;
    if (inside) {
      const target = (reading && node.querySelector('[data-history] summary')) ||
        (usingControl && node.querySelector('[data-control] button')) ||
        node.querySelector('[role=status], h3, [data-mission], a.action');
      if (target) {
        if (target.tabIndex < 0) target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
    }
    last = html;
  }
  async function check() {
    const token = generation;
    if (!document.hidden) {
      try {
        const response = await fetch(url, { redirect: 'error', cache: 'no-store' });
        if (!response.ok) return;
        const report = await response.json();
        if (token !== generation) return;
        render(report);
        if (!report.live) return;
      } catch {
        // The manual refresh link stays available after a lost connection.
        return;
      }
    }
    schedule(2500);
  }
  if (node.hasAttribute('data-live')) schedule(1500);

  node.addEventListener('submit', async event => {
    const form = event.target;
    if (!form.matches('[data-control]')) return;
    event.preventDefault();
    if (form.hasAttribute('aria-busy') || form.querySelector('button').disabled) return;
    // A pending poll cannot restore a previous state over a pause or resume.
    generation++;
    clearTimeout(timer);
    form.setAttribute('aria-busy', 'true');
    form.querySelector('button').setAttribute('aria-disabled', 'true');
    try {
      const response = await fetch(form.action, { method: 'POST', headers: { Accept: 'application/json' },
        body: new URLSearchParams(new FormData(form)), redirect: 'error' });
      if (!response.ok) throw new Error();
      const report = await response.json();
      render(report);
      if (report.live) schedule(1500);
    } catch {
      // The host may already have accepted this change. Never retry a POST.
      form.removeAttribute('aria-busy');
      form.querySelector('button').disabled = true;
      form.querySelector('[role=alert]').textContent = 'Could not confirm the change. Open the mission to check its status.';
    }
  });
}
