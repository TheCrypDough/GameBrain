// Shared shell. Recommendations use public craft terms, the visible tool
// and the creator's own draft. Editors can offer specific settings on request.
function guideTeam({people,jobs,checks},base,study,routeFor,walk){
  const main=document.querySelector('main#content');
  if(!main)return;
  const node=(tag,text)=>{
    const result=document.createElement(tag);
    if(text)result.textContent=text;
    return result;
  };
  const plain=value=>value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const common=new Set(('and any are can change choose does find for from give have help here how into its make may more move new one open original play project save select set show should take team than that the them then this through tool try use want what when where which who will with work would you your').split(' '));
  const terms=text=>[...new Set(plain(text).split(' ').filter(w=>w.length>2&&!common.has(w)))];
  const cards=[
    ...people.map(([id,title,team,other],i)=>({key:'@'+id,title,group:team,other,check:checks[i]})),
    ...jobs.map(([key,title,group,other,,test])=>({key,title,group,other,check:test,crew:true}))
  ];
  const index=new Map();
  for(const row of cards){
    index.set(row.key,row);
    row.name=plain(row.title);
    row.bag=' '+plain(row.title+' '+row.other+' '+row.group)+' ';
  }
  function context(topic){
    const at=selector=>!!main.querySelector(selector);
    if(at('[data-ip-editor]')){
      if(topic==='Hear both characters speak')return ['@voice-specialist','@dialogue-performance-director','dubbing'];
      if(topic==='Give a character a memory')return ['@npc-behavior-engineer','@dialogue-specialist','characters'];
      if(topic==='Save and share a playable movie')return ['@playability-specialist','@producer-coordinator','takeover'];
      return ['@playable-film-assembly-specialist','@gameplay-designer','takeover'];
    }
    if(at('[data-title-studio]')){
      if(at('[data-ot-motion]:not([hidden])'))return ['@motion-graphics-designer','@film-delivery-specialist','titlemove'];
      if(at('[data-ot-guide]:not([hidden])'))return ['@menu-and-hud-specialist','@onboarding-designer','interface'];
      return ['@motion-graphics-designer','@ui-ux-designer','titlemove'];
    }
    if(at('[data-cover-trials]'))return ['@audience-researcher','@concept-artist','campaign'];
    if(at('[data-splats]')){
      if(at('[data-on-foot][open]'))return ['@controls-designer','@level-designer','city'];
      return ['@geospatial-mapping-specialist','@blender-camera-and-shots-specialist','scouting'];
    }
    if(at('[data-card-deck],#promo-form,[data-shared-trailer]'))return ['@store-copywriter','@trailer-and-shorts-producer','trailer'];
    if(at('[data-shot-design][open],[data-ls-camera-team]'))return ['@cinematographer','@blender-camera-and-shots-specialist','flyover'];
    if(at('[data-landscape]'))return ['@terrain-generation-specialist','@weather-systems-specialist','habitat'];
    if(at('[data-visit-panel]'))return ['@npc-behavior-engineer','@live-ai-character-engineer','companion'];
    if(at('[data-fs-panel="cues"]:not([hidden]),[data-sc-effect]'))
      return ['@sound-effects-designer','@audio-mixer','soundscape'];
    if(at('[data-fs-panel="voices"]:not([hidden]),[data-sc-hear-mix]'))
      return ['@lip-sync-timing-specialist','@voice-specialist','dubbing'];
    if(at('[data-fs-panel="set"]:not([hidden]) [data-fs-outdoor]:not([hidden])'))
      return ['@geospatial-mapping-specialist','@world-model-and-backdrop-specialist','scouting'];
    if(at('[data-fs-panel="look"]:not([hidden])'))return ['@colorist','@compositor','staging'];
    if(at('[data-fs-panel="cast"]:not([hidden])'))return ['@casting-director','@animator','animate'];
    if(at('[data-fs-panel="model"]:not([hidden])'))return ['@asset-import-and-performance-specialist','@3d-modeler','model'];
    if(at('[data-fs-panel="set"]:not([hidden])'))return ['@lighting-artist','@world-model-and-backdrop-specialist','staging'];
    if(at('dialog[data-camera-dialog][open]'))return ['@photoreal-integration-supervisor','@blender-camera-and-shots-specialist','platefit'];
    if(at('[data-film-stage],section[data-camera-review]'))return ['@cinematographer','@film-director','coverage'];
    if(at('[data-q-map-view]'))return ['@rpg-specialist','@quest-writer','quest'];
    if(at('[data-life-hour]'))return ['@3d-life-simulation-specialist','@npc-behavior-engineer','life'];
    if(at('[data-vx]'))return ['@voxel-specialist','@world-streaming-engineer','voxel'];
    if(at('[data-rg-view]'))return ['@first-person-shooter-specialist','@controls-designer','shooter'];
    if(at('[data-lv-game] [data-lv-watch]'))return ['@stealth-action-specialist','@level-designer','stealth'];
    if(at('[data-lv-game]'))return ['@sidescroller-specialist','@physics-engineer','scroll'];
    const section=location.pathname.slice(base.length+1).split('/');
    const page=section[0];
    if(page==='team'&&index.has('@'+section[1]))return ['@'+section[1]];
    if(at('[data-play-desk]'))return ['@playable-film-assembly-specialist','@controls-designer','takeover'];
    if(at('[data-multiplane]'))return ['@cinematographer','framecamera','multiplane','@background-painter'];
    if(page==='cels')return ['@cel-animator','@animation-layout-artist','cel'];
    if(page==='actors')return ['@animator','@rigging-specialist','animate'];
    if(page==='look')return ['@styling-specialist','@colorist','lookdev'];
    if(page==='systems')return ['@mechanics-designer','@game-economy-designer','systems'];
    if(page==='encounters')return ['@action-combat-designer','@encounter-designer','combat'];
    if(page==='content'&&section[1]==='cuts')return ['@editor','@audio-mixer','cut'];
    if(page==='workspace')return ['@producer-coordinator','@production-coordinator','spark'];
    return [];
  }
  function rank(question,title,topic){
    const words=terms(question),name=plain(question),hints=terms(title+' '+topic),related=context(topic);
    const timing=/\b(?:lip ?sync|viseme|phoneme)s?\b/u.test(name)||
      (/\b(?:mouth|lips?)\b/u.test(name)&&/\b(?:moves?|timing|early|late|before|after|sound|voice|speech|match|line|audio)\b/u.test(name));
    const goal=question&&!timing?routeFor(question)?.start:null;
    const score=(row,word)=>row.name.split(' ').includes(word)?10:row.bag.includes(' '+word+' ')?4:
      word.length>3&&row.bag.includes(' '+word)?2:0;
    const sorted=cards.map(row=>{
      const order=related.indexOf(row.key);
      const nearby=order===-1?0:45-6*order;
      const lesson=hints.reduce((sum,w)=>sum+score(row,w),0);
      const direct=name.includes(row.name)&&row.name.length>3?340:0;
      const sync=timing&&['@lip-sync-timing-specialist','dubbing'].includes(row.key)?295:0;
      const requested=goal&&(row.key==='@'+goal.person||row.key===goal.job)?255:0;
      return {row,score:direct+requested+sync+words.reduce((sum,w)=>sum+score(row,w)*17,0)+nearby+Math.min(lesson,28)};
    }).sort((a,b)=>b.score-a.score);
    const picks=crew=>sorted.filter(r=>!!r.row.crew===crew&&r.score>0).map(r=>r.row.key);
    return [...new Set([...picks(false).slice(0,2),...picks(true).slice(0,2),'@main-studio-agent','@producer-coordinator','spark'])].slice(0,4);
  }
  function mount(panel){
    const wrap=node('details');
    wrap.className='gb-specialist';
    const summary=node('summary','Ask a specialist or crew');
    wrap.append(summary);
    panel.querySelector('.gb-page').before(wrap);
    study(panel);
    const spot=node('section');
    spot.hidden=true;spot.className='gb-moment';
    const inside=!!main.querySelector('[data-ip-editor]');
    if(inside)panel.querySelector('.gb-ask').after(spot);
    else wrap.before(spot);
    function offerQuestion(role,line,result){
      const person=index.get('@'+role);
      if(!person)return;
      create();
      const current=edited?question.value:'';
      const draft=!current.trim()?line:current.split('\n').includes(line)?current:current+(current.endsWith('\n')?'':'\n')+line;
      if(draft.length>question.maxLength){
        result.textContent='Your draft is unchanged. Free '+(draft.length-question.maxLength)+' characters to add this question.';
        return;
      }
      question.value=draft;question.setCustomValidity('');
      edited=true;manual=true;
      options(true,person.key);

      result.textContent='';
      previous.hidden=true;
      wrap.open=true;
      question.focus();
    }
    function recommend(cue){
      const person=index.get('@'+cue?.role);
      if(!person||inside&&!cue.trial)return;
      const mark=node('strong',cue.mark);
      const ask=node('button','Draft with '+person.title);
      ask.type='button';
      const result=node('small');
      result.setAttribute('aria-live','polite');
      const line=cue.draft??cue.mark+'. '+cue.question;
      ask.onclick=()=>offerQuestion(cue.role,line,result);
      const trial=cue.trial;
      spot.replaceChildren();
      if(trial?.before){
        const comparing=!!trial.changed;
        const list=node('dl');list.className='gb-test-runs';
        const row=(letter,value)=>{
          list.append(node('dt',letter),node('dd',value));
        };
        row('A',trial.before);
        if(comparing)row('B',trial.now);
        spot.append(node('strong',comparing?'Compare readings':'Reading A held in this tab'),list);
        if(comparing){
          const changes=trial.changed;
          if(changes.length>1){
            const box=node('details');
            box.append(node('summary',changes.length+' listed controls changed'));
            for(const entry of changes)box.append(node('small',entry));
            spot.append(box);
          }else spot.append(node('small',changes[0]??'No change in the listed controls. Check other conditions and inputs.'));
        }else spot.append(node('small','Close Guide, try another run and reopen Guide to compare.'));
      }else spot.append(mark);
      spot.append(node('p',cue.hint),ask);
      if(trial){
        const button=node('button',trial.before?'Clear A':'Hold reading A');
        button.type='button';button.className='gb-pin-reading';
        button.onclick=()=>{
          recommend(trial.toggle());
          (spot.querySelector('.gb-pin-reading')||spot.querySelector('button')).focus();
        };
        spot.append(button);
      }
      spot.append(result);
      spot.hidden=false;
    }
    main.addEventListener('gamebrain:guide',()=>{
      spot.hidden=true;
      main.querySelector('[data-guide-moment]')?.dispatchEvent(
        new CustomEvent('gamebrain:read-moment',{detail:{offer:recommend}}));
    });
    const search=panel.querySelector('.gb-ask input');
    let topic,title,form,select,question,chosen,suggestions,previous,purpose,work,settings,meter;
    let manual=false,edited=false;
    function starter(){
      if(purpose.disabled)return 'Work together on “'+title+'” in “'+topic+'”. Propose one change and how to test it.';
      return work.checked?
        'Make one concrete improvement to “'+title+'” in “'+topic+'”. Explain how I can check it.':
        'Teach me one way to approach “'+title+'” in “'+topic+'”. What should I try first and how can I check it?';
    }
    function count(){meter.textContent=question.value.length+' / '+question.maxLength;}
    function offer(){
      const source=main.querySelector('[data-guide-choices]');
      if(!source)return;
      settings=node('details');
      settings.className='gb-editor';
      const list=node('div'),feedback=node('small');
      feedback.setAttribute('role','status');
      settings.append(node('summary','Add settings from this editor'),
        node('small','Select lines to add to your draft. Reopen to refresh. Only the visible draft goes to Workspace.'),list,feedback);
      settings.ontoggle=()=>{
        list.replaceChildren();
        feedback.textContent='';
        if(settings.open)source.dispatchEvent(new CustomEvent('gamebrain:pick-settings',{detail:{list,question,feedback}}));
      };
    }
    const open=node('button','Find people for this question');
    open.type='button';open.hidden=!search.value.trim();
    panel.querySelector('.gb-ask').append(open);
    const route=node('div');
    route.className='gb-ask-route';
    route.setAttribute('aria-live','polite');
    panel.querySelector('[data-matches]').before(route);
    function showRoute(){
      const query=search.value.trim();
      open.hidden=!query;
      const result=query&&routeFor(query);
      route.hidden=!result;
      route.replaceChildren();
      if(!result)return;
      const {tool,plan,tip}=result;
      route.append(node('p',tip));
      for(const item of [tool,plan]){
        if(!item)continue;
        const link=node('a',item.name+' ↗');
        link.href=item.href;link.target='_blank';link.rel='noopener';
        route.append(link);
      }
      route.append(node('small','Opens in a new tab. Your question stays here.'));
    }
    search.addEventListener('input',showRoute);
    showRoute();
    function advice(){
      const target=index.get(select.value);
      purpose.hidden=purpose.disabled=!!target.crew;
      if(!edited)question.value=starter();
      count();
      const sceneChecks=inside&&{
        '@npc-behavior-engineer':'Try leaving with and without a promise. Compare which paths are available on return.',
        '@dialogue-specialist':'Read the return without the buttons. Can you tell whose situation changed?',
        '@playable-film-assembly-specialist':'Check the last frame of the opening, first input and both exits with and without Skip.',
        '@voice-specialist':'Listen to each speaker. Check whether a quick reply cuts off an important word.',
        '@playability-specialist':'Try the same path without the opening. Can a first-time player explain the cost?'
      };
      chosen.textContent=target.group+' · '+(sceneChecks?.[target.key]??target.check);
    }
    function options(keep,last=select.value){

      const ids=rank(edited?question.value:'',title,topic);
      const top=node('optgroup');top.label='Suggested here';
      for(const id of ids){
        const row=index.get(id);
        top.append(new Option((row.crew?'Crew · ':'')+row.title,row.key));
      }
      const groups=new Map();
      for(const r of cards){
        if(ids.includes(r.key))continue;
        const name=(r.crew?'Workflows · ':'')+r.group;
        if(!groups.has(name)){
          const group=node('optgroup');group.label=name;
          groups.set(name,group);
        }
        groups.get(name).append(new Option(r.title,r.key));
      }
      select.replaceChildren(top,...groups.values());
      select.value=keep&&index.has(last)?last:ids[0];
      advice();
      suggestions.textContent='Suggested here · '+ids.map(id=>index.get(id).title).join(' · ');
    }
    function create(){
      if(form)return;
      form=node('form');
      form.method='post';form.action=base+'/workspace';form.target='_blank';form.rel='noopener';
      form.autocomplete='off';
      const line=node('label','Your request');
      question=node('textarea');question.rows=3;question.name='question';question.maxLength=420;
      question.placeholder='What do you want to change or learn?';question.required=true;
      question.dir='auto';line.append(question);
      const pick=node('label','Who should help?');
      select=node('select');select.name='recipient';pick.append(select);
      chosen=node('p');chosen.className='gb-team-check';chosen.setAttribute('aria-live','polite');
      const submit=node('button','Review draft in Workspace ↗');submit.type='submit';
      const discuss=node('button','Meet department heads ↗');
      discuss.type='submit';discuss.name='consult';discuss.value='heads';
      const send=node('div');send.className='gb-send';send.append(submit,discuss);
      const note=node('small','Review an assignment or get several perspectives on this question. Both open a private draft in a new tab. You decide what to save or send.');
      const update=node('button','Find a match');update.type='button';
      suggestions=node('small');suggestions.className='gb-matches';
      meter=node('small');meter.className='gb-draft-length';
      purpose=node('fieldset');
      purpose.className='gb-purpose';
      purpose.append(node('legend','Individual assignment'));
      for(const [kind,label] of [['teach','Teach me'],['work','Do the work']]){
        const option=node('input');
        option.type='radio';option.name='purpose';option.value=kind;option.checked=kind==='teach';
        if(kind==='work')work=option;
        const row=node('label');
        row.append(option,label);
        purpose.append(row);
      }
      purpose.onchange=()=>{
        if(!edited)question.value=starter();
        count();
      };
      offer();
      form.append(line,meter,...(settings?[settings]:[]),update,pick,purpose,chosen,send,note,suggestions);
      previous=node('small','Your earlier question is still here. Clear the box and choose Find people again to replace it.');
      previous.hidden=true;previous.setAttribute('aria-live','polite');
      form.prepend(previous);
      wrap.append(form);
      select.onchange=()=>{manual=true;advice();};
      question.oninput=()=>{edited=true;count();previous.hidden=true;question.setCustomValidity('');};
      update.onclick=()=>{manual=false;options(false);select.focus();};
      form.onsubmit=event=>{
        if(!question.value.trim()){
          event.preventDefault();question.setCustomValidity('Ask a question first.');question.reportValidity();
        }
      };
    }
    function reveal(){
      if(!wrap.open)return;
      create();
      if(!edited&&!manual){
        const asked=search.value.trim();
        question.value=asked||starter();
        edited=!!asked;
      }
      options(manual);
      summary.scrollIntoView({block:'start'});
    }
    wrap.ontoggle=reveal;
    open.onclick=()=>{
      create();
      previous.hidden=!edited||!question.value.trim()||question.value.trim()===search.value.trim();
      if(previous.hidden){
        question.value=search.value.trim();question.setCustomValidity('');
        manual=false;edited=true;
      }
      wrap.open=true;
      reveal();question.focus();
    };
    return detail=>{
      walk?.(panel,detail.point,offerQuestion);
      const changed=topic!==detail.topic||title!==detail.title;
      ({topic,title}=detail);
      if(settings)settings.open=false;
      if(changed&&form){
        wrap.open=false;
      }
    };
  }
  let update;
  main.addEventListener('gamebrain:lesson',event=>{
    const {panel}=event.detail??{};
    if(!panel?.matches('dialog.gb-tutor'))return;
    update??=mount(panel);
    update(event.detail);
  });
}
