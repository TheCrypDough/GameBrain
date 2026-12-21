// Cache the survey drawing once. Animated updates only repaint the path and lens.
export function chart(canvas,scene,field) {
  const {east,west,north,south}=scene.bounds;
  const {width:w,height:h}=canvas;
  const scale=Math.min((w-50)/(east-west),(h-50)/(north-south));
  const left=(w-(east-west)*scale)*.5, top=(h-(north-south)*scale)*.5;
  const xy=(x,n)=>[left+(x-west)*scale,top+(north-n)*scale];
  const pos=p=>xy(p.east,p.north);
  const back=document.createElement('canvas');
  back.width=w;back.height=h;
  const b=back.getContext('2d');
  b.fillStyle='#122b2d';b.fillRect(0,0,w,h);
  for (const kind of ['terrain','street','city']) {
    const data=scene[kind];
    for (let i=0;i<data.length;i+=9) {
      const fraction=(data[i+1]-field.low)/Math.max(1,field.high-field.low);
      b.fillStyle=kind==='street'?'#8ba99b':kind==='city'?'#d7b586':`hsl(166,28%,${Math.round(28+fraction*27)}%)`;
      b.strokeStyle=b.fillStyle;
      b.lineWidth=1;
      b.beginPath();
      for(let j=0;j<9;j+=3)b.lineTo(...xy(data[i+j],-data[i+j+2]));
      b.closePath();
      b.fill();b.stroke();
    }
  }
  b.fillStyle='#f6ead2';
  b.font='600 23px system-ui';
  b.fillText('N ↑',14,35);
  const metres=10**Math.floor(Math.log10(w*.21/scale));
  b.fillRect(16,h-22,metres*scale,4);
  b.fillText(metres+' m',16,h-32);
  const ctx=canvas.getContext('2d');
  function draw(stops,chosen,p) {
    ctx.drawImage(back,0,0);
    ctx.beginPath();
    for (const stop of stops)ctx.lineTo(...pos(stop));
    ctx.lineCap='round';
    ctx.lineJoin='round';
    ctx.strokeStyle='#17393c';ctx.lineWidth=10;ctx.stroke();
    ctx.strokeStyle='#ffda91';ctx.lineWidth=5;ctx.stroke();
    const [x,y]=pos(p);
    ctx.save();ctx.translate(x,y);ctx.rotate(p.heading*Math.PI/180);
    const arc=p.fov*Math.PI/360;
    ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,99,-Math.PI*.5-arc,-Math.PI*.5+arc);ctx.closePath();
    ctx.fillStyle='rgba(255,239,173,.36)';ctx.fill();
    ctx.strokeStyle='#ffe1a2';ctx.lineWidth=2;ctx.stroke();
    ctx.restore();
    ctx.font='bold 22px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
    for (const [i,stop] of stops.entries()) {
      const [sx,sy]=pos(stop);
      ctx.fillStyle=i===chosen?'#ffdd8d':'#e3f0e6';
      ctx.beginPath();ctx.arc(sx,sy,i===chosen?23:18,0,Math.PI*2);
      ctx.fill();
      ctx.strokeStyle='#142e31';ctx.lineWidth=3;ctx.stroke();
      ctx.fillStyle='#102729';ctx.fillText(String(i+1),sx,sy);
    }
    if(stops.every(s=>Math.hypot(s.east-p.east,s.north-p.north)*scale>22)) {
      ctx.fillStyle='#ff8861';ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='#fff0d0';ctx.lineWidth=2;ctx.stroke();
    }
  }
  return {draw,point(event,stops) {
    const rect=canvas.getBoundingClientRect();
    const x=(event.clientX-rect.left)*w/rect.width,y=(event.clientY-rect.top)*h/rect.height;
    let nearest=32,chosen=-1;
    for(const [i,stop] of stops.entries()) {
      const [u,v]=pos(stop);
      const dist=Math.hypot(u-x,v-y);
      if(dist<nearest){chosen=i;nearest=dist;}
    }
    if(chosen!==-1)return {chosen};
    return {east:west+(x-left)/scale,north:north-(y-top)/scale};
  }};
}
