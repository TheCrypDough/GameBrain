// Mounted only on the private project shell. This tab remembers two public
// keys. The editor remains in charge of every save, approval and handoff.
function walkProject(catalog,base,tools,people,media){
  const main=document.querySelector('main#content');
  if(!main)return;
  const node=(tag,value)=>{
    const el=document.createElement(tag);
    if(value)el.textContent=value;
    return el;
  };
  const button=(label,handler,cls)=>{
    const el=node('button',label);
    el.type='button';
    el.onclick=handler;
    if(cls)el.className=cls;
    return el;
  };
  const tool=step=>tools.get('/'+step.route);
  const paths=Object.entries(catalog).map(([id,path])=>({
    id,name:path.name,steps:path.steps.filter(step=>tool(step)&&people.has(step.role))
  })).filter(item=>item.steps.length);
  if(!paths.length)return;
  const here=step=>{
    if(step.on)return !!main.querySelector(step.on);
    if(step.route==='manuscript')return !!main.querySelector('[data-manuscript]')&&
      !main.querySelector('[data-ct-edit],[data-screenplay],[data-edition-script]');
    if(step.route==='content')return location.pathname===base+'/content'||location.pathname.startsWith(base+'/content/cuts/');
    return location.pathname===tool(step).href||location.pathname.startsWith(tool(step).href+'/');
  };
  // Prefer a version-specific link already offered by the active editor.
  // Do not follow a link to the first of several ambiguous builds.
  function destination(step){
    const matches=step.link?[...main.querySelectorAll(step.link)].filter(a=>
      a.origin===location.origin&&a.pathname.startsWith(base+'/')&&
      !a.closest('[hidden],[inert]')&&!a.hasAttribute('download')):[];
    if(matches.length!==1)return;
    const link=new URL(matches[0].href);
    if(step.route==='content/takes'&&link.pathname.startsWith(base+'/content/takes/')&&link.searchParams.get('reference'))return link.href;
    if(step.route==='content/matches'&&link.pathname.startsWith(base+'/content/matches/'))return link.href;
    if(step.route==='content/storyboards'&&link.pathname.startsWith(base+'/content/storyboards/'))return link.href;
    if(step.route==='titles'&&link.pathname===base+'/titles'&&link.searchParams.get('level'))return link.href;
    if(step.route==='canvas'&&link.pathname===base+'/canvas'&&link.searchParams.get('revision'))return link.href;
    if(step.route==='film-stage'&&link.pathname.endsWith('/inside'))return link.href;
    if(step.route==='content'&&link.pathname.startsWith(base+'/content/cuts/'))return link.href;
  }
  // Ask which placement the creator means, even when two shots have
  // the same title. Keep the choice on this page, outside tab storage.
  function chooseShot(actions){
    const links=[...main.querySelectorAll('a[data-shot-set]')].filter(a=>
      a.origin===location.origin&&a.pathname===base+'/content/references'&&
      !a.closest('[hidden],[inert]')&&!a.hasAttribute('download'));
    if(!links.length)return false;
    const label=node('label','Storyboard shot');
    const select=node('select');
    const placeholder=node('option','Choose a shot…');
    placeholder.value='';
    select.append(placeholder);
    const open=node('a','Open Shot references →');
    for(const [i,a] of links.entries()){
      const title=a.closest('li')?.querySelector('h3')?.textContent;
      const option=node('option','Shot '+(i+1)+(title?' · '+title:''));
      option.value=String(i);
      option.selected=links.length===1||a.closest('li')?.matches(':target');
      select.append(option);
    }
    select.onchange=()=>{
      const chosen=links[select.value];
      if(chosen)open.href=chosen.href;
      else open.removeAttribute('href');
      open.hidden=!chosen;
    };
    select.onchange();
    label.append(select);
    actions.append(label,open);
    return true;
  }
  const preferred={film:'film',game:'game',content:'launch'}[media];
  const order=path=>(path.steps.some(here)?2:0)+(path.id===preferred?1:0);
  paths.sort((a,b)=>order(b)-order(a));
  const key='gamebrain.walk.v1'+base;
  let active,index=0,temporary=false;
  function read(){
    if(temporary)return;
    try{
      const [id,pos]=(sessionStorage.getItem(key)||'').split(':');
      index=Number(pos);
      active=paths.find(p=>p.id===id&&Number.isInteger(index)&&index>=0&&index<p.steps.length);
      if(!active)index=0;
    }catch{temporary=true;}
  }
  function remember(){
    if(temporary)return;
    try{
      if(active)sessionStorage.setItem(key,active.id+':'+index);
      else sessionStorage.removeItem(key);
    }catch{temporary=true;}
  }
  read();
  let wrap,summary,body,point,invite;
  const start=button('',()=>{
    document.querySelector('button.gb-coach')?.click();
    if(!wrap)return;
    wrap.open=true;
    summary.focus();
  },'gb-walk-start');
  const label=()=>active?active.name+' · '+(index+1)+' of '+active.steps.length:'Walk me through a project';
  start.textContent=label();
  main.querySelector('.pj-action')?.append(start);
  const pitch=main.querySelector('[data-first-picture] [data-ip-landscape]');
  const opening=paths.find(p=>p.id==='opening');
  const prompt=pitch&&opening&&button('Guide me',()=>{
    start.click();
    if(wrap&&!active)choose(opening);
  },'gb-walk-start');
  function offerOpening(){
    if(!prompt)return;
    prompt.hidden=!pitch.selected||!!(active&&active!==opening);
    prompt.textContent=active===opening?'Guide · '+(index+1)+'/'+active.steps.length:'Guide me';
    prompt.setAttribute('aria-label',active===opening?'Guide · Continue '+label():'Guide me through this opening');
  }
  if(prompt){
    pitch.closest('select').addEventListener('change',offerOpening);
    const heading=main.querySelector('.idea-room > h1');
    if(heading){
      const line=node('div');
      line.className='gb-walk-pitch';
      heading.before(line);
      line.append(heading,prompt);
    }else pitch.closest('.ip-next')?.append(prompt);
    offerOpening();
  }
  function choose(path,pos=0){
    active=path;index=pos;
    remember();
    draw();
    summary.focus();
    summary.scrollIntoView({block:'nearest'});
  }
  // Some 3D editors become interactive after the shell. Only watch the
  // inert container for this step and retire the listener once it is ready.
  const ready=new MutationObserver(()=>{
    const focused=body.contains(document.activeElement)?document.activeElement.textContent:null;
    draw();
    if(focused&&wrap.open){
      const match=[...body.querySelectorAll('button,a')].find(el=>el.textContent===focused);
      (match||summary).focus({preventScroll:true});
    }
  });
  // Keep the project and its chosen shots. In particular, do not send the
  // creator from an unsaved first pass to a new, empty landscape.
  function openingStep(step){
    if(pitch){
      const choose=!pitch.selected;
      const preview=index===0;
      const instruction=choose?'Choose Playable landscape in Start in. Open the guide again to continue.':
        preview?'Choose Watch & play. Slide to the second shot. Take control here, fly up, then return to that picture. Choose Back to idea to keep working.':
        'Choose Save plan and open editor. That carries the two shots into Landscape. Open the guide there to continue this step.';
      return {...step,on:'[data-first-picture]',name:choose?'Choose a playable landscape':preview?'Try it before saving':'Keep these shots',
        tryIt:instruction,target:choose?'[data-ip-choice]':preview?'[data-ip-try], [data-ip-choice]':'[data-first-picture] [type=submit]'};
    }
    if(!main.querySelector('[data-landscape]'))return step;
    if(index<2&&main.querySelector('[data-ls-watch][hidden]'))return {...step,name:'Put the camera in motion',
      tryIt:'Open Plan camera moves and choose Try a 3-shot opening. Go back to the editor and open the guide again. If you already have shots, use Watch, then play.',
      target:'[data-ls-direct]'};
    if(index<3)return step;
    const saved=main.querySelector('a[download][href$="/opening.html"]');
    if(!saved)return {...step,name:'Save an opening first',
      tryIt:'You need a saved version with shots. If you have none, choose Plan camera moves, then Try a 3-shot opening. Go back to the editor, name the landscape and save.',
      target:main.querySelector('[data-ls-watch]:not([hidden])')?'[data-ls-title], [data-ls-copy]':'[data-ls-direct]'};
    if(index===4&&!main.querySelector('[data-movie-print], [data-movie-player]:not([hidden])'))return {...step,
      name:'Check the camera cut',
      tryIt:'This host has no MP4 ready. Use Watch, then play to check both sides of the cut. Your offline opening still works. For a movie, open this version on the Studio host with local rendering enabled.',
      target:'[data-ls-watch], a[download][href$="/opening.html"]'};
    return step;
  }
  function draw(){
    ready.disconnect();
    offerOpening();
    start.textContent=summary.textContent=label();
    body.replaceChildren();
    const note=node('small',temporary?'Progress stays on this page.':
      'Only this tab remembers your step. Save your work in the editor before leaving.');
    if(!active){
      const menu=node('div');
      menu.className='gb-itineraries';
      for(const path of paths){
        const pick=button(path.name,()=>choose(path));
        pick.dataset.walk=path.id;
        pick.append(node('span',path.steps.length+' steps'));
        menu.append(pick);
      }
      body.append(menu,note);
      return;
    }
    const item=active.steps[index];
    const step=active.id==='opening'?openingStep(item):item,present=here(step);
    const onStage=step.route==='film-stage'&&!!main.querySelector('[data-film-stage]');
    const heading=node('strong',step.name);
    const instruction=onStage&&step.on==='[data-ip-editor]'?
      'Save this scene, then choose Make it playable on the saved version. '+step.tryIt:step.tryIt;
    heading.className='gb-walk-goal';
    const actions=node('div');
    actions.className='gb-walk-options';
    // A control on the active draft takes priority over the shelf below it.
    const target=()=>step.target.split(', ').map(selector=>[...main.querySelectorAll(selector)].find(el=>!el.disabled&&
      !el.closest('[hidden],[inert],dialog:not([open])')&&(el.getClientRects().length||el.closest('details:not([open])')))).find(Boolean);
    const pending=main.querySelectorAll([step.target,step.link].filter(Boolean).join(', '));
    const waiting=new Set([...pending].map(el=>el.closest('[inert]')).filter(Boolean));
    for(const blocker of waiting)ready.observe(blocker,{attributes:true,attributeFilter:['inert']});
    const exact=destination(step);
    const picking=step.pickShot&&!present&&chooseShot(actions);
    const source=step.pickShot?tools.get('/content/storyboards'):tool(step);
    const go=exact||(!picking&&!present&&!onStage&&!waiting.size&&(!step.pickShot||location.pathname!==source.href)?source.href:null);
    if(go){
      const link=node('a','Open '+(exact&&step.on?'playable scene':source.name)+' →');
      link.href=go;
      actions.append(link);
    }
    if(!go&&(present||onStage)&&target())actions.append(button('Point it out',()=>{
      const control=target();
      if(control)point(control);
      else draw();
    }));
    const message=node('small');
    message.setAttribute('aria-live','polite');
    if(!go&&!target()&&waiting.size)message.textContent='Waiting for this editor to be ready…';
    actions.append(button('Ask the '+people.get(step.role),()=>{
      // Reveal the familiar editor for this question. Keep any existing draft.
      wrap.open=false;
      invite(step.role,step.question,message);
      if(message.textContent){wrap.open=true;summary.focus();}
    }));
    const nav=node('div');
    nav.className='gb-walk-nav';
    if(go||!present)nav.classList.add('gb-optional');
    const last=index+1===active.steps.length;
    if(index)nav.append(button('Previous',()=>choose(active,index-1)));
    const onward=!last&&!present&&here(active.steps[index+1]);
    nav.append(button(last?'Finish guide':onward?'Continue here →':present?'Next stop →':'Skip this step',()=>{
      if(last){
        choose(undefined);
        body.prepend(node('p','Walkthrough finished. Your work and approvals stay as you left them.'));
      }else choose(active,index+1);
    }));
    const stop=button('End walkthrough',()=>choose(undefined),'gb-walk-stop');
    body.append(heading,node('p',instruction),actions,message,nav,note,stop);
  }
  return (panel,show,prepare)=>{
    point=show;invite=prepare;
    if(!wrap){
      panel.addEventListener('close',()=>ready.disconnect());
      wrap=node('details');
      wrap.className='gb-walk';
      wrap.open=!!active;
      summary=node('summary');
      body=node('div');
      const local=button('Lessons for this tool',()=>{
        wrap.open=false;
        panel.querySelector('.gb-lessons label select').focus();
      },'gb-walk-local');
      wrap.append(summary,body,local);
      panel.querySelector('.gb-lessons').prepend(wrap);
    }
    read();
    draw();
  };
}
