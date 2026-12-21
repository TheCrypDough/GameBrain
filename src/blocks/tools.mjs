import {palette,ink} from './palette.mjs';
import {snapshot} from './volume.mjs';
import {vox} from './vox.mjs';
import {planets,roomTone} from './cue.mjs';

const $=id=>document.getElementById(id);

export function save(name,text,type){
  if(!text)throw new Error('The browser could not create a file.');
  const a=document.createElement('a');
  a.download=name;
  a.href=URL.createObjectURL(text instanceof Blob?text:new Blob([text],{type}));
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}

// Preserve the audited, pristine controls. Runtime UI, host links, guide,
// editor history, input fields and reports do not enter an offline copy.
export function fileTools(canvas,world,cell){
  const template=$('content').outerHTML;
  const policy=document.querySelector('meta[http-equiv="Content-Security-Policy"],meta[name="studio"]').content;
  const shell='<!doctype html><html lang="en"><head><meta charset="utf-8">'+
    '<meta http-equiv="Content-Security-Policy" content="'+policy+'">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Block workshop · GameBrain</title>'+
    $('look').outerHTML+'</head><body>'+template+$('license').outerHTML;
  const boot=$('boot').outerHTML;
  const dialog=$('save-dialog'),note=$('save-note');
  $('save').onclick=()=>dialog.showModal();
  $('dismiss').onclick=()=>dialog.close();
  $('page').onclick=()=>{
    const data=JSON.stringify({blocks:snapshot(world),cell,light:$('light').value}).replaceAll('<','\\u003c');
    const html=shell+'<script id="seed" type="application/json">'+data+'<'+'/script>'+boot+'</body></html>';
    save('block-workshop.html',html,'text/html;charset=utf-8');
    note.textContent='Open the downloaded HTML in a browser to edit this version again.';
  };
  $('vox').onclick=()=>{
    try{
      save('island.vox',vox(world),'application/octet-stream');
      note.textContent='Use '+cell.toFixed(2)+' metres per block. The exported model includes the island and plants. Water and clouds stay in the workshop.';
    }catch(e){note.textContent=e.message;}
  };
  $('still').onclick=()=>canvas.toBlob(blob=>{
    if(!blob){note.textContent='Try the still again after drawing a frame.';return;}
    save('block-view.png',blob);
    note.textContent='Saved the picture without any controls.';
  });
}

export function editingUI(update){
  const buttons=[...document.querySelectorAll('[data-tool]')];
  const widths=[...document.querySelectorAll('[data-width]')];
  const tools={mode:'look',radius:1,color:ink.brick};
  const hint={
    look:$('tip').textContent,
    cut:'Tap to cut. For a tall doorway, use 15 blocks. Cut twice, first near the floor and then higher up.',
    add:'Tap a face to build. The brush fills empty space and leaves nearby blocks intact.',
    paint:'Choose a material and tap any surface to recolor it. Keep the shape as it is.'
  };
  const colors=['lime','sand','oak','brick','cedar','iron','glass','jade','leaf','grass','brass','red'];
  const tiles=colors.map(v=>{
    const b=document.createElement('button'),swatch=document.createElement('span');
    b.type='button';b.title=v[0].toUpperCase()+v.slice(1);
    b.setAttribute('aria-label',b.title);
    const c=palette[ink[v]].toString(16).padStart(6,'0');
    swatch.style.backgroundColor='#'+c;
    b.append(swatch);
    b.onclick=()=>{
      tools.color=ink[v];
      if(['look','cut'].includes(tools.mode))tools.mode='paint';
      refresh();update();
    };
    $('swatches').append(b);
    return b;
  });
  function refresh(){
    $('tip').textContent=hint[tools.mode];
    $('protect').hidden=tools.mode!=='cut';
    $('size').textContent=tools.radius?(tools.radius*2+1)+' blocks':'1 block';
    for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.tool===tools.mode));
    for(const b of widths)b.setAttribute('aria-pressed',String(Number(b.dataset.width)===tools.radius));
    for(const [i,b] of tiles.entries()){
      const selected=ink[colors[i]]===tools.color;
      b.setAttribute('aria-pressed',String(selected));
      if(selected)$('finish-name').textContent=b.title;
    }
    $('theatre').toggleAttribute('data-edit',tools.mode!=='look');
    $('aim').hidden=tools.mode==='look';
  }
  for(const b of buttons)b.onclick=()=>{tools.mode=b.dataset.tool;refresh();update();};
  for(const b of widths)b.onclick=()=>{tools.radius=Number(b.dataset.width);refresh();update();};
  refresh();
  return tools;
}

function soundtrack(ctx){
  const clip=ctx.createBuffer(1,480000,48000);
  const samples=clip.getChannelData(0);
  planets(samples,[0,60,120,180,240],.82);
  roomTone(samples,.23);
  const sampleTail=9600;
  for(let i=0;i<sampleTail;i++)samples[samples.length-1-i]*=i/sampleTail;
  const cue=ctx.createBufferSource(),mix=ctx.createMediaStreamDestination();
  cue.buffer=clip;cue.connect(mix);
  return {track:mix.stream.getAudioTracks()[0],play:()=>cue.start()};
}

export function movie(canvas,finish){
  const type=globalThis.MediaRecorder&&canvas.captureStream&&
    ['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
  $('record').hidden=!type;
  $('with-score').hidden=!type||!globalThis.AudioContext;
  let active;
  function stop(interrupted=false){
    if(!active)return;
    active.interrupted||=interrupted;
    if(active.recorder.state!=='inactive')active.recorder.stop();
  }
  function start(){
    if(!type||active)return;
    const bits=[];
    let stream,ctx,cue;
    try{
      if(!$('with-score').hidden&&$('score').checked){
        ctx=new AudioContext({sampleRate:48000});
        cue=soundtrack(ctx);
        if(ctx.state!=='running')ctx.resume().catch(()=>{if(active?.ctx===ctx)stop(true);});
      }
      stream=canvas.captureStream(30);
      if(cue)stream.addTrack(cue.track);
      const recorder=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:6000000});
      const job={recorder,interrupted:false,ctx};
      active=job;
      recorder.ondataavailable=e=>{if(e.data.size)bits.push(e.data);};
      recorder.onerror=()=>{job.interrupted=true;};
      recorder.onstop=()=>{
        stream.getTracks().forEach(t=>t.stop());
        active=null;
        const ok=!job.interrupted&&bits.length&&(!ctx||ctx.currentTime>9);
        ctx?.close().catch(()=>{});
        if(ok)save('island-orbit.webm',new Blob(bits,{type:'video/webm'}));
        finish(ok?(ctx?'Orbit with score saved.':'Silent orbit saved.'):'Recording stopped. Try again at a smaller size.');
      };
      recorder.start(1000);
      cue?.play();
      return true;
    }catch{
      stream?.getTracks().forEach(t=>t.stop());
      ctx?.close().catch(()=>{});
      active=null;
      finish('This browser could not start the recording.');
      return false;
    }
  }
  return {start,stop,running:()=>!!active};
}
