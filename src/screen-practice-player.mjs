import { cutRate, cutLength, cutAt, splitCut, cutFrames, fitStill, cutSupply, supplyNote, frameCount } from './skill-cut.mjs';

function layoutPractice(root,field) {
  const view=root.querySelector('.sp-view');
  const words=field('words'),map=field('map'),hint=field('hint'),caption=field('caption');
  const dialogue=field('dialogue'),full=field('full'),beacon=field('light');
  let speaking=true;
  function measure() {
    if(!root.open || !view.clientWidth)return;
    view.dataset.display=field('device').value;
    view.dataset.size=field('scale').value;
    words.textContent=caption.value.trim();
    map.textContent=hint.value.trim();
    words.hidden=!speaking || !words.textContent;
    map.hidden=!map.textContent;
    full.querySelector('p').textContent=map.textContent;
    full.hidden=map.hidden;
    dialogue.textContent=speaking?'End speech':'Restart speech';
    const css=getComputedStyle(view);
    const height=parseFloat(css.minHeight);
    const space=height-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom);
    // A queued hint stays measurable at its true width without occupying a
    // row or exposing a second copy to assistive technology.
    const captionHeight=words.getBoundingClientRect().height;
    const hintHeight=map.getBoundingClientRect().height;
    const wait=!words.hidden && !map.hidden && captionHeight+hintHeight+parseFloat(css.rowGap)>space;
    view.toggleAttribute('data-wait',wait);
    const tooLong=captionHeight>space || (!wait && hintHeight>space);
    view.toggleAttribute('data-over',tooLong);
    const message=tooLong?
      (captionHeight>space?'Caption needs more room. The preview grew to keep it readable. Split at a natural pause and test each part.':
        'The hint alone needs more room. Keep it in details or divide it into steps.'):
      wait?'Hint queued. Read the full hint below or end speech to see it.':
      words.hidden?'No speech on screen.':map.hidden?'Caption fits. No hint to test.':'Both fit inside the safe edges.';
    field('room').textContent=view.clientWidth+' × '+height+' px at '+view.dataset.size+' · '+message;
  }
  for (const key of ['scale','device','hint','caption'])field(key).addEventListener('input',measure);
  dialogue.addEventListener('click',()=>{speaking=!speaking;measure()});
  beacon.addEventListener('click',()=>beacon.setAttribute('aria-pressed',String(view.toggleAttribute('data-on'))));
  full.addEventListener('keydown',e=>{
    if(e.key!=='Escape' || !full.open)return;
    e.preventDefault();e.stopPropagation();full.open=false;full.querySelector('summary').focus();
  });
  root.addEventListener('toggle',measure);
  new ResizeObserver(measure).observe(view);
  document.fonts?.ready.then(measure);
  measure();
  return {
    reset(){
      speaking=true;full.open=false;view.removeAttribute('data-on');
      beacon.setAttribute('aria-pressed','false');
      measure();
    },
    question(){
      if(!hint.value.trim()||!caption.value.trim())throw new Error('Enter a caption and an optional hint first.');
      return `Our ${field('device').selectedOptions[0].text} layout uses ${view.clientWidth} pixels of width at ${view.dataset.size} text size. The optional hint can wait. How should we handle a possible overlap with the caption and test it?\nCaption · ${caption.value.trim()}\nHint · ${hint.value.trim()}`;
    }
  };
}

// Read just the dimensions before asking the browser to allocate the image.
// PNG IHDR, JPEG SOF and WebP headers (VP8, VP8L and VP8X). This bounds
// ordinary stills. The browser decoder validates the chosen image.
export function stillSize(bytes) {
  const data=new DataView(bytes);
  const b=new Uint8Array(bytes);
  const word=i=>data.getUint16(i);
  const tag=(i,s)=>[...s].every((c,j)=>b[i+j]===c.charCodeAt(0));
  if(b.length>=24 && b[0]===137 && tag(1,'PNG\r\n\x1a\n') && tag(12,'IHDR'))
    return [data.getUint32(16),data.getUint32(20)];
  if(b.length>=25 && tag(0,'RIFF') && tag(8,'WEBP')){
    if(tag(12,'VP8L') && b[20]===47){
      const dims=data.getUint32(21,true);
      return [(dims&0x3fff)+1,((dims>>>14)&0x3fff)+1];
    }
    if(b.length>=30 && tag(12,'VP8 '))return [data.getUint16(26,true)&0x3fff,data.getUint16(28,true)&0x3fff];
    if(b.length>=30 && tag(12,'VP8X')){
      const canvas=i=>1+b[i]+256*b[i+1]+65536*b[i+2];
      return [canvas(24),canvas(27)];
    }
  }
  if(b.length>=4 && word(0)===0xffd8){
    let i=2;
    while(i+3<b.length && b[i]===255){
      while(b[i]===255)i++;
      const code=b[i++];
      if(i+2>b.length || code===0xda || code===0xd9)break;
      const length=word(i);
      if(length<2 || i+length>b.length)break;
      if([0xc0,0xc1,0xc2].includes(code) && length>=8)return [word(i+5),word(i+3)];
      i+=length;
    }
  }
  return [];
}

async function readStill(file) {
  if(!file || !file.size || file.size>8*1024*1024)throw new Error('Choose a still up to 8 MiB.');
  const [width,height]=stillSize(await file.arrayBuffer());
  if(!width || !height)throw new Error('Choose a JPEG, PNG or WebP still.');
  if(width*height>24_000_000)throw new Error('Choose a still of up to 24 megapixels.');
  if(!window.createImageBitmap)throw new Error('Still preview is unavailable here. Use the text labels to try the timing.');
  const bitmap=await createImageBitmap(file);
  if(bitmap.width*bitmap.height>24_000_000) {
    bitmap.close();
    throw new Error('Choose a still of up to 24 megapixels.');
  }
  return bitmap;
}

function cutPractice(root,field) {
  const canvas=root.querySelector('canvas');
  const ctx=canvas.getContext('2d',{alpha:false});
  const split=field('split'),slider=field('scrub'),play=field('play'),duration=field('duration');
  const order=field('order'),join=field('join'),room=field('room');
  const save=field('save'),swap=field('swap'),legend=field('legend');
  let cut,other,raf=0;
  const frames={};
  const first=()=>order.value;
  const second=()=>order.value==='A'?'B':'A';
  const label=k=>frames[k].title.value.trim();
  const fit=field('fit'),inventory=field('inventory');
  let stock;
  function checkLengths(){
    stock=undefined;
    fit.hidden=true;
    inventory.textContent='';
    if(!cut)return;
    const boxes=[frames[first()].available,frames[second()].available];
    if(boxes.every(el=>el.value==='' && !el.validity.badInput))return;
    if(boxes.some(el=>el.value==='' || !el.validity.valid)){
      inventory.textContent='Enter positive whole frame counts for both shots, or leave both blank.';
      stock=null;
      return;
    }
    const counts=boxes.map(el=>el.valueAsNumber);
    const {nearest}=cutSupply(duration.valueAsNumber,cut.first,...counts);
    inventory.textContent=supplyNote(duration.valueAsNumber,cut.first,...counts);
    stock={nearest,counts};
    if(nearest!==null && nearest!==cut.first){
      fit.textContent='Move to frame '+nearest;
      fit.hidden=false;
    }
  }
  fit.addEventListener('click',()=>{
    if(!stock || stock.nearest===null)return;
    split.value=slider.value=String(stock.nearest);
    update();
    split.focus();
  });
  function placeTitle(){
    const card=field('label');
    const overflow=card.scrollHeight>card.clientHeight || card.scrollWidth>card.clientWidth;
    card.toggleAttribute('data-fallback',overflow);
    legend.hidden=!!card.textContent && !overflow;
  }
  new ResizeObserver(placeTitle).observe(root.querySelector('.sp-frame'));
  function show() {
    const n=slider.valueAsNumber;
    const key=cut && (n<cut.first?first():second());
    const shot=key && frames[key];
    const text=shot && label(key) || (key?'Shot '+key:'Check duration');
    if(ctx){
      ctx.fillStyle=key==='A'?'#164650':'#733623';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      if(shot?.image){
        const area=fitStill(shot.image.width,shot.image.height,shot.pan.valueAsNumber);
        ctx.drawImage(shot.image,area.left,area.top,area.width,area.height,0,0,canvas.width,canvas.height);
      }
    }
    canvas.setAttribute('aria-label',text);
    const card=field('label');
    const title=ctx && shot?.image?'':text;
    if(card.textContent!==title){card.textContent=title;placeTitle();}
    if(legend.textContent!==text)legend.textContent=text;
    field('shot').textContent=key?'Shot '+key:'';
    field('clock').textContent=cut?cutAt(n)+' · Frame '+n:'';
  }
  function pause(){
    if(raf)cancelAnimationFrame(raf);
    raf=0;
    play.textContent=cut && slider.valueAsNumber===cut.total-1?'Replay':'Play cut';
  }
  function update(retime=false){
    pause();
    if(retime)other=undefined;
    try{
      const seconds=duration.valueAsNumber;
      const total=cutLength(seconds);
      slider.max=String(total-1);
      split.max=String(total-1);
      if(retime){
        split.value=String(splitCut(seconds,'end'));
        slider.value='0';
      }
      cut=cutFrames(seconds,split.valueAsNumber);
      field('mark').textContent=cut.first+' · '+cutAt(cut.first);
      room.textContent='Shot '+first()+' needs '+frameCount(cut.first)+'. Shot '+second()+' needs '+frameCount(cut.second)+'.';
    }catch(e){
      cut=undefined;
      room.textContent=e instanceof RangeError?e.message:'Check the timing.';
      field('mark').textContent='';
    }
    for(const node of [split,slider,play,join,save])node.disabled=!cut;
    checkLengths();
    swap.hidden=other===undefined;
    swap.disabled=!cut || other===cut.first;
    swap.textContent=swap.hidden?'Switch timing':swap.disabled?'Frame '+other+' saved':'Use frame '+other;
    show();
  }
  for(const box of root.querySelectorAll('[data-still]')){
    const node=key=>box.querySelector('[data-'+key+']');
    const input=node('image'),pan=node('pan'),crop=node('crop'),title=node('title'),status=node('image-state');
    const available=node('available');
    available.addEventListener('input',()=>{pause();checkLengths()});
    const shot=frames[box.dataset.still]={title,pan,reset,available};
    let turn=0;
    function reset(){
      turn++;
      shot.image?.close();
      shot.image=null;
      crop.hidden=true;
      input.value='';pan.value='50';status.textContent='';
    }
    if(!ctx || !window.createImageBitmap){
      input.disabled=true;
      status.textContent='Use the shot descriptions to try the timing.';
    }
    input.addEventListener('change', async()=>{
      const file=input.files[0];
      if(!file)return;
      pause();reset();
      if(cut)slider.value=box.dataset.still===first()?'0':String(cut.first);
      show();
      const stamp=turn;
      status.textContent='Reading still…';
      try{
        const image=await readStill(file);
        if(stamp!==turn){image.close();return;}
        shot.image=image;crop.hidden=false;
        status.textContent=image.width+' × '+image.height+' · Local preview';
        show();
      }catch(error){
        if(stamp===turn)status.textContent=error.name==='Error'?error.message:'This still could not be displayed.';
      }
    });
    node('drop').addEventListener('click',()=>{pause();reset();show();input.focus()});
    for(const el of [title,pan])el.addEventListener('input',()=>{
      pause();
      if(cut)slider.value=box.dataset.still===first()?'0':String(cut.first);
      show();
    });
  }
  save.addEventListener('click',()=>{
    if(!cut)return;
    other=cut.first;update();
    room.textContent='Saved frame '+other+' for comparison. Move the cut to try another rhythm.';
  });
  swap.addEventListener('click',()=>{
    if(!cut || other===undefined)return;
    split.value=String(other);
    other=cut.first;slider.value='0';update();
    room.textContent+=' Play from the start, or switch back to frame '+other+'.';
  });
  order.addEventListener('change',()=>{other=undefined;slider.value='0';update()});
  duration.addEventListener('input',()=>update(true));
  split.addEventListener('input',()=>{slider.value=split.value;update()});
  slider.addEventListener('input',()=>{pause();show()});
  join.addEventListener('click',()=>{pause();slider.value=split.value;show()});
  play.addEventListener('click',()=>{
    if(raf){pause();return;}
    if(!cut || document.hidden || !root.open)return;
    if(slider.valueAsNumber>=cut.total-1)slider.value='0';
    const start=performance.now()-slider.valueAsNumber*1000/cutRate;
    play.textContent='Pause';show();
    function step(time){
      const n=Math.max(0,Math.floor((time-start)*cutRate/1000));
      if(n!==slider.valueAsNumber){slider.value=String(Math.min(n,cut.total-1));show();}
      if(n>=cut.total){pause();return;}
      raf=requestAnimationFrame(step);
    }
    raf=requestAnimationFrame(step);
  });
  root.addEventListener('toggle',()=>{if(!root.open)pause()});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  window.addEventListener('pagehide',()=>{pause();for(const shot of Object.values(frames))shot.reset();show()});
  update(true);
  return {
    reset(){
      for(const shot of Object.values(frames))shot.reset();
      update(true);
    },
    question(){
      pause();
      if(!cut || !label('A') || !label('B'))throw new Error('Fill in both descriptions and set a duration.');
      if(label('A').toLowerCase()===label('B').toLowerCase())throw new Error('Use a different description for each shot.');
      checkLengths();
      if(stock===null)throw new Error(inventory.textContent);
      const limits=stock?'\nUsable frames · first '+stock.counts[0]+', second '+stock.counts[1]+'. No repeats, holds or speed changes.':'';
      return `Review this silent vertical cut at 24 fps for ${duration.valueAsNumber} seconds.\nFirst shot · ${label(first())}\nSecond shot · ${label(second())}\nThe second shot begins at frame ${cut.first}. Keep the order and use only these shots. Suggest another timing and a phone test.`+limits;
    }
  };
}

export function startPractice(root,composer) {
  const field=name=>root.querySelector('[data-'+name+']');
  const practice=root.dataset.screen==='cut'?cutPractice(root,field):layoutPractice(root,field);
  const prepare=field('prepare'),notice=field('notice');
  const message=composer?.querySelector('textarea[name=message]');
  if(message) {
    prepare.hidden=false;
    prepare.addEventListener('click',()=>{
      try{
        if(message.value)throw new Error('Your draft is still in the conversation. Clear it there before preparing a different question.');
        const draft=practice.question();
        if(message.maxLength>=0 && draft.length>message.maxLength)throw new Error('Shorten the text before preparing this question.');
        message.value=draft;
        message.dispatchEvent(new Event('input',{bubbles:true}));
        notice.textContent='Review your draft in the conversation. Nothing sent.';
        message.focus();
      }catch(e){notice.textContent=e.message;}
    });
  }
  field('reset').addEventListener('click',()=>{
    for (const el of root.querySelectorAll('textarea,input:not([type=file])'))el.value=el.defaultValue;
    for (const el of root.querySelectorAll('select'))el.selectedIndex=Math.max(0,[...el.options].findIndex(o=>o.defaultSelected));
    practice.reset();notice.textContent='Example restored. Any conversation draft is unchanged.';
  });
  root.hidden=false;
}
