import {captures,frameReport,compareReports} from './frame-budget.mjs';

const $=id=>document.getElementById(id),ms=v=>v.toFixed(2)+' ms';
const labels=['Baseline','Repeat'];

function chart(rows,limit){
  const c=$('plot'),ctx=c.getContext('2d');
  const w=c.width,h=c.height-42,cols=Math.floor((w-45)/4);
  const top=Math.max(limit*1.4,...rows.map(r=>r?.reduce((a,b)=>Math.max(a,b),0)||0))*1.06;
  const y=v=>h-(h-28)*v/top;
  ctx.clearRect(0,0,w,c.height);ctx.font='500 25px system-ui';
  if(!limit||rows.every(r=>!r)){
    ctx.fillStyle='#b2c2c0';
    ctx.font='500 36px system-ui';
    ctx.fillText(limit?'No frame times loaded':'Choose a frame budget below',30,h/2);
    return;
  }
  for(const [i,a] of rows.entries()){
    if(!a)continue;
    ctx.fillStyle=i?'#f4c878':'#87e3bc';
    for(let k=0;k<cols;k++){
      let peak=0;
      for(let j=Math.floor(k*a.length/cols);j<Math.ceil((k+1)*a.length/cols);j++)peak=Math.max(peak,a[j]);
      ctx.fillRect(22+k*4+i*2,y(peak),2,h-y(peak));
    }
  }
  ctx.strokeStyle='#ffffff';ctx.lineWidth=2;ctx.setLineDash([9,7]);
  ctx.beginPath();ctx.moveTo(20,y(limit));ctx.lineTo(w-20,y(limit));ctx.stroke();
  ctx.fillStyle='#fff';ctx.fillText(ms(limit)+' budget',22,c.height-11);
}

export function timings(result,picker){
  const rows=[null,null];
  function draw(){
    const fps=Number($('budget').value),note=$('timing-result');
    const mixed=rows[0]&&rows[1]&&(rows[0].source!==rows[1].source||
      rows[0].exercise!==rows[1].exercise||rows[0].frames.length!==rows[1].frames.length);
    chart(rows.map((r,i)=>mixed&&i===1?null:r?.frames),fps?1000/fps:0);
    $('metrics').replaceChildren();delete note.dataset.error;
    if(!fps){
      result.timing=[null,null];
      note.textContent='Choose the intended frame budget before judging either run.';
      return;
    }
    result.timing=rows.map((entry,i)=>{
      if(!entry)return null;
      const report={...frameReport(entry.frames,fps),label:entry.label,source:entry.source,exercise:entry.exercise};
      const {count,p95,over,worst,row}=report;
      const el=document.createElement('p');
      const source=entry.source==='browser'?'Browser '+entry.label:'Profiler table';
      el.textContent=labels[i]+' · '+source+' · '+count+' frames · P95 '+ms(p95)+' · worst '+ms(worst)+' at sample '+row+
        ' · '+(100*over/count).toFixed(1)+'% over budget.';
      $('metrics').append(el);
      return report;
    });
    const [a,b]=result.timing;
    if(!a||!b){
      note.textContent='Use equal frame counts for both runs. Sample numbers refer to the capture.';
      return;
    }
    try{
      const d=compareReports(a,b);
      note.textContent='Repeat minus baseline · P95 '+ms(d.p95)+' · '+(d.over>0?'+':'')+d.over+
        ' frames over budget. Check that the route, device and settings match before deciding.';
    }catch(e){note.dataset.error='';note.textContent=e.message+(mixed?' Only the baseline is drawn.':'');}
  }
  for(let i=0;i<2;i++){
    const menu=document.createElement('select');
    menu.setAttribute('aria-label',labels[i]+' layer');menu.hidden=true;
    picker('timing-files','capture-'+i,labels[i],8*1024*1024,file=>{
      const entries=file?captures(file.text):[];
      menu.replaceChildren(...entries.map((v,n)=>new Option(v.label,n)));
      menu.hidden=entries.length<2;
      menu.onchange=()=>{rows[i]=entries[Number(menu.value)];draw();};
      rows[i]=entries[0]||null;
      draw();
    });
    $('timing-files').append(menu);
  }
  $('budget').onchange=draw;
  draw();
}
