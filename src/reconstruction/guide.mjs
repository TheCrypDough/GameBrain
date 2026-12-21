const gold='#ffc771',mint='#9cddca';
export function diagram(canvas){
  const ctx=canvas.getContext('2d');
  const {width:w,height:h}=canvas;
  ctx.fillStyle='#0e1c21';
  ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#244047';
  for(let x=10;x<w;x+=20)for(let y=10;y<h;y+=20)ctx.fillRect(x,y,2.4,2.4);
  function stroke(path,fill,color=mint,width=3){
    ctx.beginPath();
    for(const [x,y] of path)ctx.lineTo(x,y);
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(color){ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();}
  }
  function station(x,y,angle,active,reach){
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    const k=active?gold:mint;
    stroke([[0,0],[-reach*.5,-reach],[reach*.5,-reach],[0,0]],active?'#ffbf631b':'#8ed5c40d',active?'#ffca70a0':'#7fdeb72f',2);
    ctx.beginPath();
    ctx.arc(0,0,active?12:8,0,Math.PI*2);
    ctx.fillStyle=k;ctx.fill();
    ctx.lineWidth=3;
    ctx.strokeStyle='#102026';
    ctx.stroke();
    ctx.restore();
  }
  return {w,h,ctx,stroke,station};
}

const guidance={
  outside:'Walk parallel to the wall. Add a second pass aimed at the edges of doors and windows.',
  inside:'Walk a loop, looking across the room. Photograph both sides of each doorway and the view back.',
  detail:'Walk around a stationary subject. Add a higher or lower ring and include texture on the ground.'
};
export function captureGuide(root){
  const canvas=root.querySelector('[data-shot-map]');
  const group=[...root.querySelectorAll('[data-guide]')];
  function show(key){
    const {w,h,ctx,stroke,station}=diagram(canvas);
    const front=key==='outside',room=key==='inside';
    ctx.fillStyle='#335156';
    if(front){
      ctx.fillRect(40,38,w-80,53);
      for(let i=0;i<10;i++)ctx.fillRect(56+57*i,90,18,16);
      ctx.fillStyle='#b3e5ce';
      ctx.fillRect(267,89,100,7);
    }else if(room){
      stroke([[254,286],[62,286],[62,34],[w-62,34],[w-62,286],[404,286]],null,'#547573',13);
      ctx.fillRect(115,42,146,36);
      ctx.fillRect(w-277,238,174,38);
    }else{
      ctx.beginPath();ctx.arc(w/2,h/2,41,0,Math.PI*2);ctx.fill();
      ctx.fillStyle=mint;ctx.fillRect(w/2-11,h/2-11,22,22);
    }
    const positions=Array.from({length:front?9:12},(_,i)=>{
      const a=i*Math.PI/6;
      const x=front?66+66*i:w/2+(room?198:174)*Math.sin(a);
      const y=front?243:h/2+(room?77:118)*Math.cos(a);
      const angle=front?0:Math.atan2(w/2-x,y-h/2);
      return [x,y,angle];
    });
    stroke(positions,null,'#427577');
    positions.forEach(([x,y,a],i)=>station(x,y,a,i===4,front?155:room?116:98));
    group.forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.guide===key)));
    root.querySelector('[data-tips]').textContent=guidance[key];
    root.querySelector('[name=role]').value=key;
  }
  group.forEach(button=>button.addEventListener('click',()=>show(button.dataset.guide)));
  show('outside');
}
