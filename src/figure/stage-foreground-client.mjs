import {outline} from './stage.mjs';

const bound=x=>Math.round(Math.max(0,Math.min(10000,x)));
export function foregroundDesk({el,open,preview,save}){
  const dialog=el('trace'),board=el('outline'),ctx=board.getContext('2d');
  const status=el('count-front'),tip=el('trace-tip'),hint=tip.textContent;
  const next=el('next-path'),back=el('previous-path'),apply=el('apply-front');
  const undo=el('back-point'),clear=el('clear-path'),look=el('preview-front');
  let kept,points,image,held,index,cursor,checking,active;
  const idle=()=>{held=null;index=-1;cursor=null;};
  function trace(){
    const scale=1440/Math.max(image.width,image.height);
    board.width=Math.max(1,Math.round(image.width*scale));
    board.height=Math.max(1,Math.round(image.height*scale));
    ctx.drawImage(image,0,0,board.width,board.height);
    const w=board.width,h=board.height,pixel=w/Math.max(1,board.getBoundingClientRect().width);
    const plot=([x,y])=>[x*w/10000,y*h/10000];
    function stroke(path,active){
      if(!path.length)return;
      ctx.beginPath();
      for(const p of path)ctx.lineTo(...plot(p));
      if(path.length>=3)ctx.closePath();
      ctx.fillStyle=active?'#ffcc572f':'#5bf8d55a';
      ctx.fill();
      ctx.lineWidth=4*pixel;ctx.strokeStyle='#081012';ctx.stroke();
      ctx.lineWidth=2*pixel;ctx.strokeStyle=active?'#ffd171':'#87edce';ctx.stroke();
    }
    for(const path of kept)stroke(path,false);
    stroke(points,true);
    points.forEach((p,i)=>{
      const [x,y]=plot(p);
      ctx.beginPath();ctx.arc(x,y,(index===i?6:4)*pixel,0,2*Math.PI);
      ctx.fillStyle=index===i?'#90ffff':'#ffd171';ctx.fill();
      ctx.strokeStyle='#071014';ctx.lineWidth=1.5*pixel;ctx.stroke();
    });
    if(cursor&&index<0){
      const [x,y]=plot(cursor);
      ctx.beginPath();
      ctx.moveTo(x-10*pixel,y);ctx.lineTo(x+10*pixel,y);
      ctx.moveTo(x,y-10*pixel);ctx.lineTo(x,y+10*pixel);
      ctx.strokeStyle='#071014';ctx.lineWidth=4*pixel;ctx.stroke();
      ctx.strokeStyle='white';ctx.lineWidth=2*pixel;ctx.stroke();
    }
  }
  function paths(){
    const paths=kept.slice();
    if(points.length)paths.splice(active,0,outline(points));
    return paths;
  }
  function show(){
    const empty=!points.length;
    let problem='';
    if(!empty)try{outline(points);}catch(e){problem=e.message;}
    tip.textContent=checking?'This is the current frame with your changes. Switch back to adjust the outline.':hint;
    board.setAttribute('aria-disabled',String(checking));
    board.setAttribute('aria-label',checking?'Scene with foreground':'Trace the foreground');
    board.tabIndex=checking?-1:0;
    if(checking)preview(paths(),board);else trace();
    const n=kept.length;
    next.disabled=checking||empty||!!problem||n>=5;
    if(back.length!==n+1){
      back.replaceChildren(...Array.from({length:n+1},(_,i)=>new Option('Shape '+(i+1),String(i))));
    }
    back.selectedIndex=active;
    back.disabled=checking||!n||!!problem;
    undo.disabled=clear.disabled=checking||empty;
    apply.disabled=look.disabled=!!problem;
    look.textContent=checking?'Back to outline':'See with cast';
    status.classList.toggle('is-invalid',!!problem);
    status.textContent=problem||(checking?(n+Number(!empty))+' of 6 shapes':
      'Shape '+(active+1)+' · '+points.length+'/32 points'+(index>=0?' · Selected '+(index+1):''));
  }
  function showOutline(order){
    const input=open();
    if(!input)return;
    image=input.image;checking=false;idle();
    kept=structuredClone(input.front||[]);
    active=Math.min(Math.max(0,(order??kept.length)-1),kept.length);
    points=kept.splice(active,1)[0]??[];
    dialog.showModal();show();board.focus({preventScroll:true});
  }
  el('foreground').onclick=()=>showOutline();
  el('discard-front').onclick=()=>dialog.close();
  dialog.onclose=()=>{if(!dialog.open){held=image=null;board.width=board.height=1;}};
  undo.onclick=()=>{points.splice(index<0?points.length-1:index,1);idle();show();};
  next.onclick=()=>{kept=paths();points=[];active=kept.length;idle();show();};
  back.onchange=()=>{
    const i=back.selectedIndex;
    kept=paths();
    active=i-Number(!points.length&&i>active);
    points=kept.splice(active,1)[0];idle();show();
  };
  clear.onclick=()=>{points=[];idle();show();};
  look.onclick=()=>{checking=!checking;idle();show();};
  apply.onclick=()=>{const result=paths();dialog.close();save(result);};
  const position=e=>{
    const box=board.getBoundingClientRect();
    return [bound((e.clientX-box.left)*10000/box.width),bound((e.clientY-box.top)*10000/box.height)];
  };
  board.onpointerdown=e=>{
    if(checking||e.button!==0||held!==null)return;
    const [x,y]=position(e);
    const box=board.getBoundingClientRect();
    let best=e.pointerType==='touch'?16:9;
    idle();
    points.forEach(([u,v],i)=>{
      const d=Math.hypot((x-u)*box.width,(y-v)*box.height)/10000;
      if(d<best){best=d;index=i;}
    });
    if(index===-1){
      if(points.length>=32)return;
      index=points.push([x,y])-1;
    }
    board.setPointerCapture(e.pointerId);held=e.pointerId;show();
  };
  board.onpointermove=e=>{
    if(held===e.pointerId&&index>=0){
      points[index]=position(e);
      show();
    }
  };
  board.onlostpointercapture=()=>{held=null;};
  board.onkeydown=e=>{
    if(checking||held!==null||e.altKey||e.ctrlKey||e.metaKey)return;
    const key=e.key;
    if(key.startsWith('Arrow')){
      const step=e.shiftKey?10:125;
      const p=index>=0?points[index]:(cursor??=[5000,5000]);
      p[0]=bound(p[0]+(key==='ArrowRight'?step:key==='ArrowLeft'?-step:0));
      p[1]=bound(p[1]+(key==='ArrowDown'?step:key==='ArrowUp'?-step:0));
    }else if(key==='['||key===']'){
      if(!points.length)return;
      index=index<0?(key===']'?0:points.length-1):(index+points.length+(key===']'?1:-1))%points.length;
    }else if(key===' '){
      cursor=[...(points[index]??cursor??[5000,5000])];index=-1;
    }else if(key==='Enter'&&points.length<32){
      cursor??=[...(points[index]??[5000,5000])];
      points.push([...cursor]);index=-1;
    }else if(key==='Delete'||key==='Backspace'){
      if(points.length)undo.click();
    }else return;
    e.preventDefault();
    show();
    const point=points[index]??cursor;
    if(point)status.textContent+=' · '+point.map(n=>+(n/100).toFixed(2)+'%').join(', ');
  };
  return showOutline;
}
