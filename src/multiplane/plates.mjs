// An original, editable set for the first shot. These plates use only
// Canvas paths. A clean project never needs network access or a font file.
function pigment(g,seed){
  let state=seed;
  const random=()=>((state=Math.imul(state,1664525)+1013904223>>>0)/4294967296);
  const rect=(color,...box)=>{g.fillStyle=color;g.fillRect(...box);};
  const path=(color,d)=>{g.fillStyle=color;g.fill(new Path2D(d));};
  const line=(color,width,d)=>{
    g.strokeStyle=color;g.lineWidth=width;g.stroke(new Path2D(d));
  };
  const ellipse=(color,x,y,w,h)=>{
    g.beginPath();g.ellipse(x,y,w,h,0,0,Math.PI*2);g.fillStyle=color;g.fill();
  };
  const stops=(gradient,colors)=>{
    colors.forEach((c,i)=>gradient.addColorStop(i/(colors.length-1),c));
    return gradient;
  };
  const fade=(a,b,...colors)=>stops(g.createLinearGradient(0,a,0,b),colors);
  const glow=(x,y,r,...colors)=>stops(g.createRadialGradient(x,y,0,x,y,r),colors);
  return {rect,path,line,ellipse,fade,glow,random};
}

function evening(g){
  const {rect,ellipse,fade,glow,path,random}=pigment(g,202);
  rect(fade(0,680,'#12273f','#425882','#b77385','#ffb672','#ffe397'),0,0,1600,900);
  for(let n=0;n<125;n++){
    const x=random()*1600,y=random()*311,b=.2+random()*1.4;
    ellipse('#ffefdb9c',x,y,b,b);
    if(n%20===0){rect('#fff3e893',x-4,y,8,.8);rect('#fff3e8b0',x,y-4,.7,8);}
  }
  ellipse(glow(992,356,364,'#ffe2a6ba','#feb37149','#ec916000'),992,356,365,365);
  ellipse(fade(226,479,'#fffae3','#ffdb90'),992,356,122,122);
  path('#fff6cf8f','M88 260Q324 209 407 228Q544 217 694 233Q545 234 367 252L207 252Z');
  path('#ffbc857d','M845 386Q1058 375 1180 378L1280 374L1430 387Z M620 403L1115 398L996 405L738 408Z');
  for(let i=0;i<43;i++){
    const x=random()*1800-100,y=260+random()*203;
    ellipse(i%2?'#ffe6ad45':'#eb9a8d65',x,y,random()*150,random()*2.2);
  }
  for(let i=0;i<8;i++){
    const x=773+i*17,y=327+Math.sin(i*3.2)*21+i*3;
    path('#533e61',`M${x-6} ${y-3}q5 0 6 3q3 -4 8 -4q-5 2 -7 6q-4 -3 -7 -5`);
  }
}
function cliffs(g){
  const {path,random,fade,line}=pigment(g,431);
  for(let layer=0;layer<3;layer++){
    const top=340+layer*75,step=layer===0?118:95;
    const front=fade(top-20,top+193,...[
      ['#9a6e8c','#f2a884'],['#6a5d83','#c6828a'],['#3b4e70','#936583']
    ][layer]);
    let ridge='M-130 910';
    for(let x=-95;x<1700;x+=step){
      const y=top-40+random()*128-Math.abs(x-921)*.068+130*Math.exp(-((x-970)**2)/43000);
      const follow=y+20+random()*70;
      ridge+=`L${x-48} ${follow}l17 -10l12 4L${x} ${y}l13 8l8 14l8 -4L${x+31} ${y+23}`;
      path('#ffe0ba',`M${x} ${y+1}l-15 30l11 -6l11 6l-4 -16l12 -1Z`);
    }
    path(front,ridge+'L1740 914Z');
    line('#ffc89578',1.8,ridge);
    for(let i=0;i<31;i++){
      const x=1600*random(),y=top+97+random()*45;
      path('#ffc69338',`M${x} ${y}l170 -4l-77 7Z`);
    }
  }
}
function village(g){
  const {path,line,ellipse,fade,glow,random,rect}=pigment(g,530);
  function house(x,y,w,h,light){
    const cut=w*.69;
    rect(light?'#955569':'#594c6b',x,y,w,h);
    rect(light?'#bd6d62':'#84617a',x+cut,y,w-cut,h);
    rect('#302f4c',x+w*.21,y-11,w*.13,14);
    path('#283950',`M${x-3} ${y}l${w*.2} -10h${w*.72}l${w*.08+6} 10Z`);
    for(let a=3;a<w-4;a+=8)for(let b=5;b<h-4;b+=10){
      rect(random()>.4?'#ffcc78':'#373d58',x+a,y+b,3.3,5.2);
    }
  }
  const ridge=(x,level)=>451+level*48-58*Math.sin(x*.005+.8)-35*Math.cos(x*.014)+26*Math.sin(x*.022);
  for(let level=0;level<3;level++){
    let cliff='M-20 920';
    for(let x=-18;x<1650;x+=22){
      const y=ridge(x,level);
      cliff+=`L${x} ${y+random()*12}l11 -2`;
      const h=24+Math.floor(random()*55);
      if(x<630||x>1010||level===2)house(x,y+22-h,22+random()*16,h,level===0);
    }
    path(fade(460,840,['#554b6b','#363c58','#1b3049'][level],'#405975'),cliff+'L1650 920Z');
  }
  // Lookout above the gorge.
  path('#21344e','M447 552L479 320H541L579 556Z');
  path('#ba6863','M529 328H542L579 556L550 539Z');
  for(const y of [366,402,438])rect('#fbbe6e',503,y,8,21);
  rect('#162842',458,304,105,19);
  rect('#dc7f5d',472,259,77,44);
  rect('#ffcf84',482,269,57,33);
  for(const x of [490,507,524])rect('#704052',x,259,3,44);
  path('#1d2b48','M448 259L511 204L571 259Z');
  path('#d27a60','M506 207L536 259H571Z');
  rect('#302d42',509,154,3,58);
  path('#f4a964','M512 158L556 166L512 179Z');
  ellipse(glow(511,283,83,'#ffeba582','#ffa05a00'),511,283,83,83);
  line('#2b324c',2,'M0 276Q186 451 461 306M558 309Q877 631 1291 345');
  for(let i=0;i<13;i++){
    const v=(i+1)/14,x=(1-v)**2*558+2*v*(1-v)*877+v*v*1291,y=(1-v)**2*309+2*v*(1-v)*631+v*v*345;
    line('#253041',2,`M${x} ${y}v13`);
    ellipse('#ffdc88',x,y+14,4,6);
    ellipse(glow(x,y+14,13,'#ffd7848c','#ffb08100'),x,y+14,13,13);
  }
}

function crossing(g){
  const {rect,path,line,ellipse,glow,random,fade}=pigment(g,911);
  for(let x=-60;x<=1660;x+=60){
    const h=(x+60)%300===0?92:48;
    rect('#233141',x-2,581-h,4,h);
    if(h===92){
      path('#152639',`M${x-12} 481l12 -8l12 8v3h-24Z`);
      rect('#ffd27d',x-7,484,14,15);
      rect('#132636',x-10,499,20,4);
      ellipse(glow(x,492,38,'#ffcf6475','#ff945000'),x,492,38,38);
    }
  }
  rect('#273344',0,533,1600,5);
  rect('#e29461',0,533,1600,1.5);
  rect('#26273c',0,556,1600,2);
  rect(fade(577,643,'#af6253','#563d49','#243245'),0,578,1600,64);
  for(let i=0;i<30;i++){
    const x=i*58;
    path('#483948',`M${x} 578l-13 7h4l12 -7Z`);
    rect('#3f3443',x,593,3,24);
    ellipse('#c68b65',x+10,604,2,2);
  }
  rect('#171f31',0,585,1600,7);
  rect('#ffca78',0,578,1600,2);
  for(let x=-25;x<1650;x+=290){
    path('#192535',`M${x} 620h290v285h-23V822Q${x+273} 654 ${x+145} 652Q${x+17} 654 ${x+23} 822V905H${x}Z`);
    path('#80494a',`M${x+23} 805Q${x+20} 666 ${x+131} 653Q${x+30} 676 ${x+28} 809Z`);
    line('#29364a',5,`M${x+15} 661q136 129 263 0`);
  }
  for(let i=0;i<72;i++)rect('#f9b26c68',random()*1600,579,random()*15,1.5);
}

function pines(g){
  const {path,line,random}=pigment(g,22);
  function branch(x,y,length,angle,depth){
    const tx=x+Math.cos(angle)*length,ty=y+Math.sin(angle)*length;
    const ink=depth>1?'#0e1f2f':'#122538';
    line(ink,Math.max(1,length*.064),`M${x} ${y}L${tx} ${ty}`);
    if(depth>0){
      for(let i=0;i<5;i++){
        const a=(i%2?1:-1)*(.38+random()*.57);
        const t=.2+i*.17;
        branch(x+(tx-x)*t,y+(ty-y)*t,length*(.32+random()*.22),angle+a,depth-1);
      }
    }else{
      for(let i=0;i<11;i++){
        const v=i/11;
        const px=x+(tx-x)*v,py=y+(ty-y)*v;
        const d=angle+(i%2?1:-1)*(.32+random()*.82),r=length*(1.1-v*.42);
        path(ink,`M${px} ${py}l${Math.cos(d)*r} ${Math.sin(d)*r}L${px+Math.cos(angle)*4} ${py+Math.sin(angle)*4}Z`);
      }
    }
  }
  branch(169,904,369,-1.46,3);
  branch(1460,926,340,-1.92,3);
  branch(1292,864,245,-2.18,3);
  branch(-4,160,391,.16,3);
  branch(1600,166,330,2.79,3);
  path('#0c1e29','M0 610L422 749L624 804L929 841L1288 709L1600 631V900H0Z');
}

// Profile walk cycle on a moving platform. At contact the support foot
// travels opposite the body. The other foot clears the ground mid-swing.
function courier(g,phase,walking){
  const {rect,ellipse,path,line}=pigment(g,414);
  const t=phase*2*Math.PI;
  const bob=walking?Math.abs(Math.sin(t))*13:1.6*Math.cos(t*.5);
  const hip=313-bob,upper='#172837',dark='#0b1926';
  g.lineCap='round';g.lineJoin='round';
  function leg(side){
    const u=(phase+(side?0:.5))%1;
    const swing=u>.5;
    const x=walking?200+(swing?Math.cos(2*Math.PI*u)*68:(.5-u*2)*136):side?187:230;
    const y=516-(walking&&swing?48*Math.sin(Math.PI*(u-.5)*2):0);
    const dx=x-192,dy=y-hip;
    const distance=Math.hypot(dx,dy);
    const offset=Math.sqrt(Math.max(0,116**2-distance**2/4));
    const kneeX=192+dx/2+offset*dy/distance,kneeY=hip+dy/2-offset*dx/distance;
    line(side?upper:dark,38,`M192 ${hip}L${kneeX} ${kneeY}L${x} ${y}`);
    path(dark,`M${x-18} ${y-28}h39v26l28 12l4 14h-72Z`);
    rect('#c57651',x-19,y+20,71,5);
  }
  leg(false);leg(true);
  g.translate(0,-bob);
  const wind=16*Math.sin(t);
  path('#cb4e38',`M176 177Q127 ${151+wind} 88 182L10 ${161+wind}L48 194L28 216Q128 ${182+wind} 180 232Z`);
  rect('#283b42',88,191,83,112);
  rect('#ab6847',93,202,46,57);
  path(upper,'M141 176Q181 151 238 178L269 325L115 348Z');
  path('#2e515c','M152 182L215 161L189 316L117 344Z');
  path('#fb8146','M131 162L249 147L240 197L148 205Z');
  ellipse('#102032',204,119,77,61);
  path('#273f51','M112 113Q127 26 211 26Q290 29 295 119Q216 88 112 113');
  path('#de7850','M114 98Q219 56 320 96L321 106Q214 84 113 115Z');
  ellipse('#ffe496',245,133,8,16);ellipse('#ffe496',270,129,6,13);
  rect('#f5be77',222,38,19,31);
  line('#925641',21,'M157 194L253 326');
  const arm=walking?-Math.cos(t)*60:0;
  line('#13212e',36,`M169 213l${arm*.38-8} 63l${arm*.66+20} 44`);
  ellipse('#ffab62',181+arm*1.04,323,17,15);
}

export function artSize(art){
  return art==='walker'?[384,560]:[1600,900];
}
export function paintArt(canvas,art,time=0,walking=false){
  const g=canvas.getContext('2d');
  g.save();
  g.clearRect(0,0,canvas.width,canvas.height);
  if(art==='walker')courier(g,time%1,walking);
  else ({sky:evening,peaks:cliffs,town:village,bridge:crossing,near:pines})[art](g);
  g.restore();
}
