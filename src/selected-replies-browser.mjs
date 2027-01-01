// Render quotes as text. A new post can arrive while this dialog is open.
// Keep the snapshot the creator saw until they cancel or use it.
const directions=[
  ['project-lead','Project Lead','Bring these ideas together','Which parts work together? Name one tradeoff and give me a small change I can try.'],
  ['creative-director','Creative Director','Resolve a disagreement','Where do these ideas pull in different directions? Give me two ways to resolve it and what each would cost the audience.'],
  ['editor','Editor','Shape a scene','Turn these ideas into one cut. Tell me what to show, what to hold back and exactly when the audience should understand it.'],
  ['gameplay-designer','Gameplay Designer','Make it playable','Turn the strongest idea into a player action. What changes on screen, and how will the player know it worked?'],
  ['playability-specialist','Playability Specialist','Test the result','Give me one fair comparison I can try with a fresh player. What should I keep fixed and what would tell me the change helped?']
];

export function combineReplies(root,{limit,prepare}){
  const box=document.createElement('dialog');
  box.className='lc-combine';
  box.setAttribute('aria-labelledby','lc-combine-heading');
  box.innerHTML=`<header><h2 id="lc-combine-heading">Combine replies</h2><button type="button" data-close>Cancel</button></header>
    <div class="lc-combine-scroll">
      <details><summary>Original question</summary><p data-original></p></details>
      <p>Pick one line from each of two or three people. Try pairing an idea with a way to test it.</p>
      <label class="lc-hide-names"><input type="checkbox" data-blind> Hide names while choosing</label>
      <div data-lines></div>
    </div>
    <footer>
      <label>Next step<select data-aim></select></label>
      <p data-direction></p>
      <p data-count-lines aria-live="polite"></p>
      <button type="button" class="action" data-use>Prepare question</button>
      <a class="action" data-rehearse-lines hidden target="_blank" rel="noopener noreferrer">Rehearse ↗</a>
      <small>Review the wording, names and models on Canvas before sending.</small>
    </footer>`;
  root.append(box);
  const at=selector=>box.querySelector(selector);
  const aim=at('[data-aim]'),status=at('[data-count-lines]'),use=at('[data-use]'),blind=at('[data-blind]');
  const choices=[],labels=[];
  const selected=()=>choices.filter(item=>item.input.checked);
  function update(){
    const picks=selected();
    const length=picks.map(({row,line})=>row.author+' · '+line).join('\n\n').length;
    const ready=picks.length>=2&&length<=limit;
    use.disabled=!ready;
    const full=picks.length===3;
    for(const item of choices) item.input.disabled=full&&!picks.some(pick=>pick.row===item.row);
    const dest=directions[aim.selectedIndex];
    const stage=at('[data-rehearse-lines]');
    stage.hidden=Boolean(dest)||!ready;
    use.hidden=!stage.hidden;
    at('small').hidden=!dest;
    if(!stage.hidden){
      const keys=picks.map(({row,index})=>[row.id,index,row.stamp]);
      const target=aim.value==='level'?'/levels':aim.value==='stage'?'/film-stage':'/story-lab/'+aim.value;
      stage.href=root.dataset.project+target+'?lines='+encodeURIComponent(JSON.stringify(keys));
      stage.textContent=aim.value==='level'?'Open Level Studio ↗':aim.value==='stage'?'Open Film stage ↗':'Rehearse ↗';
    }else stage.removeAttribute('href');
    const [,name,,question]=dest??[null,null,null,'Open just these lines in a fresh tab. Try them yourself or edit a crew brief. No message is sent.'];
    at('[data-direction]').textContent=aim.value==='level'?
      'Try one setting at a time in a fresh level. Nothing is sent to the crew.':aim.value==='stage'?
      'Try a camera, look or lighting suggestion on a new stage. Nothing is sent to the crew.':question;
    status.textContent=length>limit?'Choose shorter lines. '+length+' of '+limit+' characters.':
      picks.length+(picks.length===1?' line':' lines')+' · '+(ready?'Ready to review':'Choose at least two');
    use.textContent=dest?'Draft for '+name:'Rehearse';
    labels.forEach(({node,author},i)=>{node.textContent=blind.checked?'Reply '+(i+1):author;});
  }
  for(const [,,text] of directions)aim.add(new Option(text));
  aim.add(new Option('Try as a short film','short'));
  aim.add(new Option('Try as a playable scene','moment'));
  aim.add(new Option('Try in Level Studio','level'));
  aim.add(new Option('Try in Film stage','stage'));
  aim.onchange=blind.onchange=update;
  at('[data-close]').onclick=()=>box.close();
  use.onclick=()=>{
    const picks=selected();
    if(!directions[aim.selectedIndex])return;
    const [role,,,question]=directions[aim.selectedIndex];
    const keys=picks.map(({row,index})=>[row.id,index,row.stamp]);
    const quotes=picks.map(({row,line})=>({author:row.author,line}));
    const problem=prepare({keys,quotes},role,question,()=>box.close());
    if(problem)status.textContent=problem;
  };
  box.addEventListener('close',()=>{
    if(box.open)return;
    choices.length=labels.length=0;
    at('[data-lines]').replaceChildren();
    at('[data-original]').textContent='';
  });
  return ({question,replies})=>{
    choices.length=labels.length=0;
    at('[data-lines]').replaceChildren();
    at('[data-original]').textContent=question;
    at('details').open=blind.checked=false;
    aim.selectedIndex=0;
    for(const row of replies){
      const group=document.createElement('fieldset'),title=document.createElement('legend');
      group.append(title);
      labels.push({node:title,author:row.author});
      row.lines.forEach((line,index)=>{
        const label=document.createElement('label'),input=document.createElement('input');
        input.type='checkbox';
        input.onchange=()=>{
          if(input.checked)for(const choice of choices){
            if(choice.row===row&&choice.input!==input)choice.input.checked=false;
          }
          update();
        };
        choices.push({row,index,line,input});
        label.append(input,line);
        group.append(label);
      });
      at('[data-lines]').append(group);
    }
    update();
    box.showModal();
    at('.lc-combine-scroll').scrollTop=0;
  };
}
