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
    <div class="lc-pitch-heading"><label for="lc-pitch-question">Your request</label><span data-count></span></div>
    <textarea id="lc-pitch-question" rows="6" dir="auto" aria-describedby="lc-pitch-limit"></textarea>
    <p role="status" id="lc-pitch-limit"></p>
    <p>Review the order and models next. You can change the team before you send. Nothing has been sent yet.</p>
    <button type="button" class="action">Review crew</button>`;
  root.append(dialog);
  const get=q=>dialog.querySelector(q);
  const choices=get('[data-choices]'),input=get('textarea'),review=get('.action'),status=get('[role=status]');
  const current=()=>root.querySelector('[data-empty]:not([hidden]) [data-pitch-draft]');
  const excerpt=button=>button?.closest('[data-empty]').querySelector('.lc-excerpt')?.textContent;
  const drafts=new Map();
  let brief,source,choice,loading=false;
  function check(){
    const left=cap-input.value.length;
    get('[data-count]').textContent=input.value.length+' / '+cap;
    status.textContent=left<0?'Shorten by '+(-left)+' characters to fit team chat.':'';
    review.disabled=left<0||!input.value.trim();
  }
  function select(team){
    choice=team.key;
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
    input.value=drafts.get(choice)??(team.goal?`${source}\n\n${team.goal}\nFirst check · ${team.check}`:source);
    input.scrollTop=0;
    check();
    review.onclick=()=>{
      if(review.disabled)return;
      const request=input.value.trim(),id=brief,original=source;
      dialog.close();
      begin(team,request,()=>{
        const button=current();
        return button?.dataset.pitchDraft===id&&excerpt(button)===original;
      });
    };
  }
  input.oninput=()=>{drafts.set(choice,input.value);check();};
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
      if(brief!==id||source!==original){drafts.clear();choice=null;}
      if(requested){
        choice=requested;requested=null;
        if(!teams.some(team=>team.key===choice))return notice('That team changed. Review the current crew suggestions.');
      }
      brief=id;source=original;
      if(!teams.length)teams.push({key:'solo',label:'Planning',title:'Start with the Project Lead',lead:'Project Lead',members:[],leadId:'project-lead'});
      choices.hidden=teams.length<2;
      choices.replaceChildren(...teams.map(team=>{
        const pick=document.createElement('button');
        pick.type='button';pick.dataset.key=team.key;pick.textContent=team.label;
        pick.onclick=()=>select(team);
        return pick;
      }));
      select(teams.find(team=>team.key===choice)??teams[0]);
      dialog.showModal();
      dialog.scrollTop=0;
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
}
