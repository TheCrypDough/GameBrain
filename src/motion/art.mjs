// Original looping artwork for the three launch shots. Painting a frame is
// a pure function of time. Scrubbing backwards reproduces the same wave crests.
const tau=Math.PI*2;
export const fract=n=>Math.sin(n*5.335)*1213.114-Math.floor(Math.sin(n*5.335)*1213.114);
export const mix=(a,b,t)=>a+(b-a)*t;
export function gradient(ctx,x,y,u,v,...stops){
  const g=ctx.createLinearGradient(x,y,u,v);
  stops.forEach((color,i)=>g.addColorStop(i/(stops.length-1),color));
  return g;
}
export function circle(c,x,y,r,color){
  c.beginPath();c.arc(x,y,r,0,tau);c.fillStyle=color;c.fill();
}
function tower(c,ink,k,t){
  const dark='#0a242c',warm='#f6e5c3',mid='#c65c38';
  const polygon=(d,fill)=>{c.fillStyle=fill;c.fill(new Path2D(d))};
  const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
  // Tapered masonry, gallery rail, door and the bright side of each course.
  polygon('M-23 22 L23 22 43 267 -43 267Z',warm);
  for(const j of [0,1,2]){
    const y=64+j*76,r=23+(y-22)*.081;
    polygon(`M${-r} ${y} Q0 ${y+7} ${r} ${y} L${r+3} ${y+37} Q0 ${y+45} ${-r-3} ${y+37}Z`,mid);
  }
  polygon('M-6 22 L24 22 44 267 -9 267 Q3 140 -6 22',ink+'d0');
  polygon('M14 22 L24 22 44 267 20 267Z',dark);
  for(const y of [44,117,190]){
    rect(-13,y,7,14,ink);rect(-12,y+1,3,8,k);
  }
  rect(-21,237,12,29,dark);
  polygon('M-42 7H42L29 27H-29Z',dark);
  rect(-44,4,88,6,dark);
  rect(-40,-13,80,2,dark);
  for(let x=-40;x<=40;x+=10)rect(x,-13,2,18,dark);
  rect(-23,-51,46,55,dark);
  rect(-18,-46,36,35,k);
  for(const x of [-7,6])rect(x,-46,3,36,dark);
  polygon('M-31 -50 Q-30 -60 -7 -71L0 -83L7 -71 Q30 -60 31 -50Z',dark);
  polygon('M-28 -52 Q-21 -64 -3 -69L-8 -60 -9 -52Z',mid);
  rect(-1,-98,2,26,dark);
  circle(c,0,-96,3,k);
  // Beam sweeps past the viewer, with a soft flare at the turn.
  const a=t*1.32-1.8,s=Math.cos(a),distance=620*s;
  c.save();c.translate(0,-29);
  c.globalCompositeOperation='screen';
  const beam=gradient(c,0,0,distance||1,0,'#fff9d5e0',k+'72',k+'00');
  polygon(`M0 -10 L${distance} ${-62-52*Math.abs(s)} V${68+50*Math.abs(s)} L0 10Z`,beam);
  const r=48+130*Math.max(0,Math.sin(a))**9;
  const g=c.createRadialGradient(0,0,0,0,0,r);
  g.addColorStop(0,'#ffe3a8');g.addColorStop(.24,k+'60');g.addColorStop(1,k+'00');
  circle(c,0,0,r,g);circle(c,0,0,8,'#fff6da');
  c.restore();
}
export function coast(c,b,t){
  const {accent:k,ink}=b;
  c.save();
  c.fillStyle=gradient(c,0,0,0,630,ink,'#206275','#75aca4','#f5c493',k);c.fillRect(-220,-320,1450,1720);
  for(let i=0;i<87;i++){
    const r=fract(i*38-1);
    circle(c,1000*fract(i+1),fract(i+288)*358,1+r*1.7,'#fff9d7'+(Math.floor(100+85*Math.sin(i+t*1.7))).toString(16).padStart(2,'0'));
  }
  const sunY=325-t*3;
  circle(c,363,sunY,158,gradient(c,363,sunY-160,363,sunY+160,'#ffebbf',k));
  for(let j=0;j<23;j++){
    const x=fract(92+j)*1350-230+t*(2+j%5),y=202+fract(j+562)*320;
    c.fillStyle=j%3?'#ffe2be62':'#27607045';
    c.beginPath();c.ellipse(x,y,fract(j+116)*140+33,2+j%4,0,0,tau);c.fill();
  }
  for(let j=0;j<3;j++){
    c.beginPath();c.moveTo(-200,700);
    for(let i=-14;i<=76;i++){
      const x=i*16-t*(3-j);
      const y=460+j*58+Math.sin(i*.19+9*j)*44+Math.sin(i*.52)*16+fract(j*140+i)*24;
      c.lineTo(x,y);
    }
    c.lineTo(1160,724);c.closePath();c.fillStyle=['#566f70','#345a61','#1a404b'][j];c.fill();
  }
  c.fillStyle=gradient(c,0,612,0,1070,'#60a09d','#1b5867',ink);
  c.fillRect(-200,612,1400,660);
  for(let i=0;i<350;i++){
    const p=fract(83*i+.19);
    const y=617+363*p*p;
    const x=fract(i+720)*1010+18*Math.cos(t*2+34*p+i);
    const w=15+55*fract(i+.14)*(.45+p),h=2+p*4;
    const light=Math.abs(x-342+48*Math.sin(72*p+t*3))<130*(.25+p);
    c.fillStyle=light?(i%4?k:'#ffedbf'):(i%3?'#8fc2bb80':'#10394aa0');
    c.fillRect(x,y,w*(.64+.32*Math.sin(i*412+t*2.21)),h);
  }
  c.save();c.translate(653,339);c.scale(1.16,1.16);
  tower(c,ink,k,t);c.restore();
  c.fillStyle='#192f37';
  c.fill(new Path2D('M1000 520 L920 544 833 590 732 613 572 619 544 665 488 682 472 739 408 750 404 796 344 815 281 903 88 951 -120 1045V1340H1180V511Z'));
  c.fillStyle='#396260';
  c.fill(new Path2D('M544 665L572 619 752 610 702 633 637 634 601 685 562 716 488 721 488 682Z'));
  c.fillStyle=ink;c.fill(new Path2D('M338 895L515 764 582 762 609 727 742 701 859 612 1033 586 1235 533V1337H-290V1181Z'));
  for(let i=0;i<48;i++){
    const x=520+462*fract(i+468),y=1092-(x-500)*.55-128*fract(i*3.2+3);
    c.save();c.translate(x,y);c.rotate(-.6+Math.sin(t+i)*.12);
    c.fillStyle=i%3?'#27606b':k+'66';
    c.fillRect(-6,0,4+i%4,-21-i%37);c.restore();
  }
  for(let i=0;i<6;i++){
    c.save();c.translate(60+67*i+t*12,335+36*Math.cos(i+12)+t*3);
    c.scale(.7+fract(i+69)*.53,.8+Math.sin(t*3+i*.92)*.24);
    c.fillStyle=ink;
    c.fill(new Path2D('M-28 -9 Q-13 -11 0 0Q10 -14 27 -16 Q11 -9 2 6L-2 6Q-16 -5 -28 -9'));
    c.restore();
  }
  c.restore();
}

export function orbit(c,b,t){
  const {accent,ink}=b;
  c.save();
  c.fillStyle=gradient(c,160,40,700,890,ink,'#366376',ink);
  c.fillRect(-360,-360,1720,1720);
  for(let i=0;i<120;i++)circle(c,1000*fract(i*1.03),1000*fract(i*26.24),i%5*.46+.3,'#fffaeaa0');
  c.translate(500,500);c.rotate(-.44+.12*Math.sin(t));
  const ring=i=>{
    c.beginPath();c.ellipse(0,0,365+i*20,106+i*15,0,0,tau);
    c.lineWidth=i===2?12:2;
    c.strokeStyle=i<3?'#fbeacb':accent;c.stroke();
  };
  const globe=()=>{
    const g=c.createRadialGradient(-100,-150,70,-65,-91,360);
    g.addColorStop(0,'#fff2d5');g.addColorStop(.45,accent);g.addColorStop(1,ink);
    circle(c,0,0,292,g);
  };
  for(let i=0;i<7;i++)ring(i);
  globe();
  c.save();c.beginPath();c.rect(-610,0,1220,350);c.clip();
  for(let i=0;i<7;i++)ring(i);
  c.restore();
  const x=485*Math.cos(.7*t),y=196*Math.sin(.7*t);
  if(y>=0||Math.hypot(x,y)>303)circle(c,x,y,25,'#fffbf2');
  c.restore();
}

export function paper(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=167;
  const brush=canvas.getContext('2d',{willReadFrequently:true}),image=brush.createImageData(167,167);
  for(let i=0;i<image.data.length;i+=4){
    const seed=fract(i+.25);
    image.data.fill(seed<.5?0:255,i,i+3);
    image.data[i+3]=Math.abs(seed-.5)*43;
  }
  brush.putImageData(image,0,0);
  return canvas;
}
