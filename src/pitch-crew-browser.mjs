// Turn the saved idea into a local draft. The normal Canvas picker still owns
// routing, order, permission, model review and the eventual send.
export function pitchCrew(root,{base,cap,available,begin,notice}){
  const dialog=document.createElement('dialog');
  dialog.className='lc-setup lc-pitch';
  dialog.setAttribute('aria-labelledby','lc-pitch-title');
  dialog.innerHTML=`<header><h2 id="lc-pitch-title">Draft for a crew</h2><button type="button" data-leave-plan>Cancel</button></header>
    <div role="group" aria-label="Start with" data-choices></div>
    <h3></h3>
    <details><summary></summary><ol></ol></details>
    <div data-observation hidden>
      <p>Only your question, project type and team discussion go to the crew. Studio keeps the rehearsal settings with the replies.</p>
      <div class="lc-pitch-heading"><label for="lc-pitch-note">What did you notice? (optional)</label></div>
      <input type="text" dir="auto" id="lc-pitch-note" autocomplete="off" aria-describedby="lc-pitch-limit">
    </div>
    <div class="lc-pitch-heading"><label for="lc-pitch-question">Your request</label><span data-count></span></div>
    <textarea id="lc-pitch-question" rows="6" dir="auto" aria-describedby="lc-pitch-limit"></textarea>
    <aside data-new-checks hidden>
      <strong>More endings tried since your edit</strong>
      <p>Your wording is unchanged. Check it against the new results before sending.</p>
      <p class="prose" dir="auto"></p>
    </aside>
    <p role="status" id="lc-pitch-limit"></p>
    <p>Review the order and models next. You can change the team before you send. Nothing has been sent yet.</p>
    <button type="button" class="action">Review crew</button>`;
  root.append(dialog);
  const get=q=>dialog.querySelector(q);
  const choices=get('[data-choices]'),input=get('textarea'),review=get('.action'),status=get('[role=status]');
  const current=()=>root.querySelector('[data-empty]:not([hidden]) [data-pitch-draft]');
  const excerpt=button=>button?.closest('[data-empty]').querySelector('.lc-excerpt')?.textContent;
  let pitch,test,draft,loading=false;
  const note=get('#lc-pitch-note');
  note.oninput=()=>{draft.note=note.value;check();};
  const message=()=>draft===test&&note.value.trim()?'I noticed · '+note.value.trim()+'\n\n'+input.value:input.value;
  function check(){
    const size=message().length,left=cap-size;
    get('[data-count]').textContent=size+' / '+cap;
    status.textContent=left<0?'Shorten by '+(-left)+' characters to fit team chat.':'';
    review.disabled=left<0||!input.value.trim();
  }
  function open(state,teams,valid,title='Draft for a crew'){
    draft=state;
    draft.valid=valid;
    get('[data-observation]').hidden=draft!==test;
    note.value=draft.note??'';
    get('h2').textContent=title;
    get('details').open=false;
    if(!teams.length)teams.push({key:'solo',label:'Planning',title:'Start with the Project Lead',lead:'Project Lead',members:[],leadId:'project-lead'});
    choices.hidden=teams.length<2;
    choices.replaceChildren(...teams.map(team=>{
      const pick=document.createElement('button');
      pick.type='button';pick.dataset.key=team.key;pick.textContent=team.label;
      pick.onclick=()=>select(team);
      return pick;
    }));
    select(teams.find(team=>team.key===draft.choice)??teams[0]);
    dialog.showModal();
    dialog.scrollTop=0;
  }
  function select(team){
    const {source,drafts}=draft,choice=team.key;
    const latest=get('[data-new-checks]');
    latest.hidden=!draft.editSources?.has(choice)||draft.editSources.get(choice)===source;
    latest.querySelector('.prose').textContent=latest.hidden?'':source;
    draft.choice=choice;
    for(const option of choices.children)option.setAttribute('aria-pressed',String(option.dataset.key===choice));
    get('h3').textContent=team.title;
    get('summary').textContent=team.lead+(team.members.length?' and '+team.members.length+' specialists':'');
    get('ol').replaceChildren(...team.members.map(({name,job})=>{
      const row=document.createElement('li'),role=document.createElement('strong');
      role.textContent=name;
      row.append(role,' · '+job);
      return row;
    }));
    get('details').hidden=!team.members.length;
    input.value=drafts.get(choice)??(draft===test?`${team.goal}\n${source}\nFirst check · ${team.check}`:team.goal?`${source}\n\n${team.goal}\nFirst check · ${team.check}`:source);
    input.scrollTop=0;
    check();
    review.onclick=()=>{
      if(review.disabled)return;
      const request=message().trim(),valid=draft.valid;
      dialog.close();
      begin(team,request,valid,draft===test?test.key:undefined);
    };
  }
  input.oninput=()=>{
    draft.drafts.set(draft.choice,input.value);
    draft.editSources?.set(draft.choice,draft.source);
    check();
  };
  get('[data-leave-plan]').onclick=()=>dialog.close();
  root.classList.add('lc-can-start');
  const linked=/^#draft\/([a-f0-9-]{36})\/([a-z0-9-]+)$/u.exec(location.hash);
  let requested=linked&&linked[1]===current()?.dataset.pitchDraft?linked[2]:null;
  root.addEventListener('click',async event=>{
    const button=event.target.closest('[data-pitch-draft]');
    if(!button||loading||button!==current()||!available())return;
    const id=button.dataset.pitchDraft,original=excerpt(button);
    loading=true;
    button.setAttribute('aria-busy','true');
    try{
      const response=await fetch(base+'/canvas/starters?brief='+encodeURIComponent(id),{
        mode:'same-origin',redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(10000)
      });
      if(response.status===409)return notice('The brief changed. Reopen Canvas to start from the latest one.');
      if(!response.ok)throw Error();
      const {teams}=await response.json();
      if(!available())return;
      if(current()?.dataset.pitchDraft!==id||excerpt(current())!==original)
        return notice('The brief changed. Choose a crew for the latest one.');
      if(root.querySelector('dialog[open]'))return;
      if(pitch?.id!==id||pitch.source!==original)pitch={id,source:original,drafts:new Map()};
      if(requested){
        pitch.choice=requested;requested=null;
        if(!teams.some(team=>team.key===pitch.choice))return notice('That team changed. Review the current crew suggestions.');
      }
      open(pitch,teams,()=>{
        const button=current();
        return button?.dataset.pitchDraft===id&&excerpt(button)===original;
      });
    }catch{
      notice('Unable to open crew suggestions. Check your connection and try again.');
    }finally{
      loading=false;
      button.removeAttribute('aria-busy');
    }
  });
  if(requested){
    history.replaceState(history.state,'',location.pathname+location.search);
    current().focus({preventScroll:true});
    current().click();
  }
  return ({key,source,teams,title,valid,notes})=>{
    if(!available())return false;
    if(loading||!valid()||root.querySelector('dialog[open]'))return;
    if(notes){
      // Keep notes and edited questions with this one film rehearsal. A
      // fresh run updates generated text only. The creator owns all edits.
      test=notes.request??={key,source,drafts:new Map(),editSources:new Map()};
      test.source=source;
    }else if(test?.editSources||test?.key!==key||test.source!==source)test={key,source,drafts:new Map()};
    open(test,teams,valid,title);
    return true;
  };
}
