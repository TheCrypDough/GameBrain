import {rollCut,rollLimits,edges,cutNotes} from './stage-roll.mjs';

const card=label=>`<figure>
  <figcaption><b>${label}</b> <strong></strong></figcaption>
  <div class="fc-image"><canvas></canvas><div class="fc-marks" aria-hidden="true"></div></div>
  <p></p>
</figure>`;

function createPanel(){
  const panel=document.createElement('dialog');
  panel.className='fs-cut-check';
  panel.setAttribute('aria-labelledby','fc-title');
  panel.innerHTML=`
    <div class="fc-row fc-top">
      <h2 id="fc-title">Across the cut</h2>
      <label>Cut <select data-edge></select></label>
      <button type="button" data-cancel class="quiet" autofocus>Close</button>
    </div>
    <div class="fc-pair">${card('Out') + card('In')}</div>
    <div class="fc-row fc-tools">
      <label><input type="checkbox" data-marks> Show marks</label>
      <small data-key></small>
    </div>
    <div class="fc-notes" role="status"></div>
    <p class="fc-hint" data-error role="alert" hidden></p>
    <div class="fc-row fc-move">
      <button type="button" data-shift="-4" aria-label="Cut 4 frames earlier">−4</button>
      <button type="button" data-shift="-1" aria-label="Cut 1 frame earlier">−1</button>
      <button type="button" data-reset>Original</button>
      <button type="button" data-shift="1" aria-label="Cut 1 frame later">+1</button>
      <button type="button" data-shift="4" aria-label="Cut 4 frames later">+4</button>
    </div>
    <p class="fc-timing"></p>
    <div class="fc-row fc-use">
      <button type="button" class="action" data-keep>Use this cut</button>
      <button type="button" class="quiet" data-watch>Play across cut</button>
    </div>
    <details>
      <summary>Ask the crew about this cut</summary>
      <form autocomplete="off" method="post" target="_blank" rel="noopener">
        <input type="hidden" name="via" value="film-stage">
        <label>Team
          <select name="recipient">
            <option value="cut">Editor &amp; Continuity</option>
            <option value="platefit">Compositing &amp; continuity</option>
            <option value="toonacting">Cartoon performance</option>
            <option value="animecut">Anime direction</option>
          </select>
        </label>
        <label>Brief <textarea rows="4" name="question" maxlength="420" required dir="auto"></textarea></label>
        <button type="button" class="quiet" data-refresh>Use current timing</button>
        <p class="fc-hint">Only the words above go to the draft. The frames stay here. Opening a draft leaves the edit untouched.</p>
        <button class="action">Open team draft in a new tab</button>
      </form>
    </details>`;
  return panel;
}


// Overlay points are separate DOM labels. The renderer and any subsequent
// export continue to see an unmarked stage.
function paintCard(figure,row,draw,plan,mouths){
  const image=figure.querySelector('canvas'),overlay=figure.querySelector('.fc-marks');
  const picture=draw(row.frame,plan,.5,false,mouths,undefined,false,points=>{row.points=points;});
  image.width=picture.width;
  image.height=picture.height;
  image.getContext('2d').drawImage(picture,0,0);
  image.setAttribute('aria-label',`Shot ${row.number}, frame ${row.frame+1}, ${row.camera}`);
  figure.querySelector('strong').textContent=`Shot ${row.number} · f ${row.frame+1}`;
  const clips=row.lines.map(key=>key[0].toUpperCase()+(key.slice(1)||'1'));
  figure.querySelector('p').textContent=`${row.camera} · ${row.frames}f`+(clips.length?' · Voice '+clips.join(' + '):'');
  overlay.replaceChildren();
  for(const {label,x,y,coveredBy} of row.points){
    const pin=document.createElement('span');
    pin.className=(x>.74?'fc-left':'fc-right')+(y<.42?' fc-below':'');
    pin.dataset.label=coveredBy?label+' ×':label;
    if(coveredBy)pin.dataset.covered=coveredBy;
    pin.style.left=100*x+'%';
    pin.style.top=100*y+'%';
    overlay.append(pin);
  }
}

function proposal(pair,notes){
  const [a,b]=pair;
  const obstruction=pair.some(row=>row.points.some(p=>p.coveredBy));
  const ask=obstruction?'No picture attached. Check the foreground edge and suggest how to keep the action readable.':'Suggest a different reaction timing.';
  return `At 24 fps, cut from shot ${a.number} (${a.camera}, ${a.frames} frames) to shot ${b.number} (${b.camera}, ${b.frames} frames) between frames ${a.frame+1} and ${b.frame+1}. ${notes[0]} ${ask} Keep the scene length and voice cues.`;
}


// Work on a single boundary until the creator keeps it. No picture or
// project metadata enters a crew draft.
export function checkCut({plan,selected,base,draw,sources,mouths,restore,commit,available,briefs}){
  const panel=createPanel();
  const find=selector=>panel.querySelector(selector);
  const menu=find('[data-edge]'),keep=find('[data-keep]'),watch=find('[data-watch]');
  const reset=find('[data-reset]'),key=find('[data-key]'),marks=find('[data-marks]');
  const timing=find('.fc-timing'),problem=find('[data-error]'),note=find('.fc-notes');
  const brief=find('textarea'),form=find('form'),refresh=find('[data-refresh]');
  const figures=[...panel.querySelectorAll('figure')];
  const shifts=[...panel.querySelectorAll('[data-shift]')];
  const shiftsByCut=new Map();
  let index=Math.min(selected,plan.shots.length-2),delta=0,trial,at,suggested,done=false;
  for(let i=0;i<plan.shots.length-1;i++)menu.add(new Option(`${i+1} → ${i+2}`,String(i)));
  menu.value=String(index);
  form.action=base+'/workspace';
  form.onsubmit=e=>{
    if(!brief.value.trim()){
      e.preventDefault();
      brief.setCustomValidity('Write a question or use the current timing.');
      brief.reportValidity();
    }
  };
  brief.oninput=()=>{
    brief.setCustomValidity('');
    briefs.set(index,brief.value);
    refresh.hidden=brief.value===suggested;
  };
  refresh.onclick=()=>{
    if(brief.value.trim()&&!confirm('Replace the edited brief with the current timing?'))return;
    briefs.delete(index);
    brief.setCustomValidity('');
    brief.value=suggested;
    refresh.hidden=true;
    brief.focus();
  };
  const showMarks=()=>{
    for(const row of panel.querySelectorAll('.fc-marks'))row.hidden=!marks.checked;
    key.hidden=!marks.checked;
  };
  marks.onchange=showMarks;
  key.textContent='Actor aim points'+(plan.piece?' and P for the prop center':'')+'. Check the picture for obstructions.'+
    (plan.plate?.mode==='flat'&&plan.plate.front?' × is behind a traced shape.':'');
  function update(){
    const limits=rollLimits(plan,index);
    for(const b of shifts){
      const step=delta+Number(b.dataset.shift);
      b.disabled=step<limits.min||step>limits.max;
    }
    reset.disabled=!delta;
    reset.textContent=delta?'Reset · '+(delta>0?'+':'−')+Math.abs(delta)+'f':'Original';
    watch.textContent=delta?'Use and play':'Play across cut';
    keep.textContent=delta?'Use this cut':'Go to cut';
    timing.textContent=limits.min===limits.max?'No spare frames. Each shot needs 3 to 240 frames.':
      'Trade frames between shots. Voices and total length stay fixed. Keep one cut or close to discard.';
    try{
      if(!available())throw Error();
      trial=rollCut(plan,index,delta);
      const pair=edges(trial,index,sources);
      at=pair[1].frame;
      for(const [i,figure] of figures.entries())paintCard(figure,pair[i],draw,trial,mouths);
      const tips=cutNotes(pair);
      note.textContent=tips.join(' ');
      note.setAttribute('aria-label',`Frames ${pair[0].frame+1} and ${at+1}`);
      suggested=proposal(pair,tips);
      brief.setCustomValidity('');
      brief.value=briefs.get(index)??suggested;
      refresh.hidden=brief.value===suggested;
      showMarks();
      problem.hidden=true;
      keep.disabled=watch.disabled=false;
      find('details').hidden=false;
      find('.fc-pair').hidden=false;
    }catch{
      trial=null;
      note.textContent='';
      keep.disabled=watch.disabled=true;
      find('details').hidden=true;
      find('.fc-pair').hidden=true;
      problem.textContent='Couldn’t draw both frames. Close to check the stage and its media.';
      problem.hidden=false;
    }
  }
  for(const b of shifts)b.onclick=()=>{delta+=Number(b.dataset.shift);update();};
  reset.onclick=()=>{delta=0;update();};
  menu.onchange=()=>{
    shiftsByCut.set(index,delta);
    index=Number(menu.value);
    delta=shiftsByCut.get(index)??0;
    update();
  };
  function close(apply=false,play=false){
    if(done)return;
    done=true;
    panel.close();
    panel.remove();
    if(apply&&trial&&available())commit(trial,at,play);
    else restore();
  }
  panel.oncancel=e=>{e.preventDefault();close();};
  panel.onclose=()=>close();
  find('[data-cancel]').onclick=()=>close();
  keep.onclick=()=>close(true);
  watch.onclick=()=>close(true,true);
  document.body.append(panel);
  panel.showModal();
  update();
}
