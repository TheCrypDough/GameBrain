import {edit} from './volume.mjs';
import {frameReport} from './frame-budget.mjs';

const kinds=['Idle','Moving cuts','Mass cut'];
const frames=[30,36,30];
const $=id=>document.getElementById(id);
const ms=n=>n.toFixed(1)+' ms';
const format=n=>n.toLocaleString('en-US');
const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve));
function targets(w){
  const anchors=[];
  for(let i=0;i<12;i++){
    const x=Math.floor(w.nx*(.16+.62*i/11)),z=Math.floor(w.nz*(.51+.17*Math.sin(i*.73)));
    let y=w.ny-1;
    while(y>0&&!w.get(x,y,z))y--;
    anchors.push([x,y,z]);
  }
  const centre=[w.nx>>1,13,w.nz>>1];
  return [anchors,centre];
}

function take(canvas){
  const picture=document.createElement('canvas');
  picture.width=472;picture.height=230;
  const g=picture.getContext('2d');
  const scale=Math.min(picture.width/canvas.width,picture.height/canvas.height);
  const w=canvas.width*scale,h=canvas.height*scale;
  g.drawImage(canvas,(picture.width-w)*.5,(picture.height-h)*.5,w,h);
  return picture;
}
function compare(sheet,pictures){
  const g=sheet.getContext('2d');
  g.fillStyle='#101722';g.fillRect(0,0,960,810);
  let changed=0;
  for(let i=0;i<3;i++){
    let baseline;
    for(let r=0;r<2;r++){
      const photo=pictures[r][i],x=r*480+4,y=i*270;
      g.fillStyle=r?'#ffcc8a':'#d8eee9';g.font='bold 20px system-ui';
      g.fillText(kinds[i]+'   /   '+(r?'Nearby':'Full'),x+10,y+26);
      g.drawImage(photo,x,y+36);
      const data=photo.getContext('2d').getImageData(0,0,472,230).data;
      if(!r){baseline=data;continue;}
      for(let n=0;n<data.length;n+=4)if(Math.max(...[0,1,2].map(j=>Math.abs(data[n+j]-baseline[n+j])))>2)changed++;
    }
  }
  return changed;
}

export function bench({engine,canvas,world,light,lock,unlock,save,notify,initial=null,refresh=()=>{}}){
  const run=$('run'),status=$('status'),cancel=$('cancel'),fps=$('fps');
  let job=null,latest=initial;
  if(initial){fps.value=String(initial.target);$('first').value=initial.first;}
  function stop(){if(job){job.cancel=true;status.textContent='Stopping and restoring your edits…';}}
  cancel.onclick=stop;
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  function clear(){
    latest=null;refresh();
    $('results').hidden=true;
    status.textContent='Keep the window visible and the same size. Each run starts fresh. Edits in the test disappear afterwards.';
    $('report').onclick=$('crew').onclick=$('sheet').onclick=null;
  }
  fps.onchange=$('first').onchange=clear;
  async function measureAll(){
    if(job||document.hidden)return;
    const test={cancel:false};
    clear();lock();job=test;cancel.hidden=false;
    canvas.scrollIntoView({block:'nearest'});
    engine.resize();
    const {width,height}=canvas;
    const check=()=>{
      if(test.cancel||document.hidden)throw new Error('Stopped. Both runs are needed to compare.');
      if(engine.lost())throw new Error('Graphics interrupted. Save your blocks and reload.');
      engine.resize();
      if(width!==canvas.width||height!==canvas.height)throw new Error('View size changed. Run again at one size.');
    };
    const next=async()=>{await tick();check();return performance.now();};
    const target=Number(fps.value);
    const order=$('first').value==='nearby'?[1,0]:[0,1];
    const data={format:'gamebrain.blocks.frames.v1',first:$('first').value,version:1,source:'browser frame intervals',target,width,height,lighting:light.value,
      size:world.size,trials:[]};
    const pictures=[[],[]],base=engine.initial();
    const [anchors,centre]=targets(world);
    try{
      for(const [index,r] of order.entries()){
        const trial={strategy:r?'nearby':'full',samples:[]};
        data.trials[r]=trial;
        for(let k=0;k<3;k++){
          const label=kinds[k];
          const description=(r?'Nearby':'Full')+' · '+label+' · '+(index*3+k+1)+' of 6';
          status.textContent=description;
          notify(description);
          const v=world.clone(),view={...base};
          engine.change(v,true);
          for(let i=0;i<5;i++){engine.draw(view,0);await next();}
          let start=await next(),removed=0,chunks=0;
          const intervalsMs=[],edits=[];
          for(let i=0;i<frames[k];i++){
            if(k===1)view.yaw=base.yaw+i*.024;
            if((k===1&&i%3===0)||(k===2&&i===4)){
              const when=performance.now();
              const hit={cell:k===1?anchors[i/3]:centre};
              const cut=edit(v,hit,'cut',0,k===1?3:Math.ceil(Math.min(v.nx,v.nz)*.28));
              const stats=engine.change(v,!r);
              edits.push({sample:i+1,removed:cut.length,chunks:stats.chunks,remeshMs:performance.now()-when});
              removed+=cut.length;chunks+=stats.chunks;
            }
            engine.draw(view,i/60);
            const end=await next();
            intervalsMs.push(end-start);start=end;
          }
          pictures[r].push(take(canvas));
          const report=frameReport(intervalsMs,target);
          trial.samples.push({label,removed,chunks,faces:engine.faces(),intervalsMs,edits,report});
        }
      }
      check();
      data.differentPixels=compare($('proof'),pictures);
      display(data);latest=data;refresh();
    }catch(error){status.textContent=error.message;}
    finally{
      job=null;cancel.hidden=true;engine.change(world,true);unlock();notify('');
    }
  }

  function display(data){
    const [a,b]=data.trials.map(t=>t.samples);
    const matches=a.every((s,i)=>s.faces===b[i].faces&&s.removed===b[i].removed);
    const complete=a[1].removed>0&&a[2].removed>0;
    const label=s=>ms(s.report.p95);
    const grid=$('metrics');
    grid.replaceChildren();
    const row=(...values)=>{for(const text of values){
      const v=document.createElement('span');v.textContent=text;grid.append(v);
    }};
    row('P95','Full','Nearby');
    for(let i=0;i<3;i++)row(kinds[i],label(a[i]),label(b[i]));
    row('Mass peak',ms(a[2].report.worst),ms(b[2].report.worst));
    status.textContent=data.width+' × '+data.height+' · '+data.target+' fps · 95% of frames finished within the times below.';
    const evidence=!matches?'Face or edit counts differ. Check both models.':
      data.differentPixels?format(data.differentPixels)+' pixels differ in the previews. Inspect the stills.':
      'Edit counts, face counts and the three small preview pairs agree within two color levels.';
    const info=complete?'Mass cut removed '+format(b[2].removed)+' blocks. '+
      'Nearby updated '+b[2].chunks+' chunks out of '+a[2].chunks+'. ':'This set left at least one test with no blocks to cut. ';
    $('finding').textContent=info+evidence+' Compare repeated runs on your target device. The clock includes browser scheduling.';
    $('report').onclick=()=>save('frame-data.json',JSON.stringify(data,null,2),'application/json');
    $('sheet').onclick=()=>$('proof').toBlob(blob=>save('comparison.png',blob));
    $('crew').onclick=()=>save('workshop-crew.txt',[
      'Review a private voxel set measured in the browser at '+data.width+' × '+data.height+' with a '+data.target+' fps target. We ran '+data.first+' first.',
      ...a.map((s,i)=>s.label+' · full rebuild P95 '+label(s)+' · nearby P95 '+label(b[i])+
        ' · worst intervals '+ms(s.report.worst)+' and '+ms(b[i].report.worst)+'.'),
      info+evidence,'Voxel Specialist, design one boundary edit that could expose a seam.',
      'Terrain Generation Specialist, check footing after undo and reload. Performance QA Specialist, isolate one bottleneck and repeat in reverse order.',
      'Use these summaries only. Ask before changing the project. No engine or device approval is implied.'
    ].join('\n')+'\n','text/plain');
    $('results').hidden=false;
  }
  run.onclick=measureAll;
  return {stop,clear,running:()=>!!job,evidence:()=>latest};
}
