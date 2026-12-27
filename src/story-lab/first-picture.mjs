// One deterministic canvas for the rehearsal and the film. Coordinates
// describe a 1280-wide negative. A small screen gets more sky and water.
const W=1280;
const seed=n=>{const v=Math.sin(n*534.38+313.89)*12827.01;return v-Math.floor(v)};
const full=Math.PI*2;
function wash(g,h,colors){
  const c=g.createLinearGradient(0,0,0,h);
  for(const [at,color] of colors)c.addColorStop(at,color);
  g.fillStyle=c;g.fillRect(0,0,W,h);
}
function glow(g,x,y,r,color){
  const gradient=g.createRadialGradient(x,y,0,x,y,r);
  gradient.addColorStop(0,color);gradient.addColorStop(1,color.slice(0,7)+'00');
  g.fillStyle=gradient;g.fillRect(x-r,y-r,2*r,2*r);
}
function circle(g,x,y,r,c){
  g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,full);g.fill();
}
function shape(g,c,points){
  g.beginPath();
  for(const [x,y] of points)g.lineTo(x,y);
  g.closePath();g.fillStyle=c;g.fill();
}
function ridge(g,horizon,tone,high,depth,n,shift){
  g.beginPath();g.moveTo(0,horizon+2);
  for(let x=-6;x<W+6;x+=6){
    const d=(x-shift)*.009;
    const y=Math.sin(d*1.37+n)+.44*Math.cos(d*3.33+n)+.17*Math.sin(d*8+n)+.07*seed(x+n);
    g.lineTo(x,horizon-high-y*depth);
  }
  g.lineTo(W,horizon+2);g.fillStyle=tone;g.fill();
}
function beacon(g,sun,elapsed){
  const stone=sun?'#452633':'#142533',shadow='#091621';
  // Shore silhouette, service hut and the gallery railing.
  shape(g,shadow,[[-142,18],[-110,-5],[-66,-13],[-42,-24],[26,-24],[43,-18],[94,-20],[127,-12],[210,-4],[300,25]]);
  g.fillStyle=stone;g.fillRect(17,-59,64,37);
  shape(g,shadow,[[12,-59],[38,-75],[65,-75],[88,-59]]);
  g.fillStyle=shadow;g.fillRect(67,-79,7,16);
  g.fillStyle='#ffcc80';g.fillRect(47,-52,6,9);g.fillRect(63,-52,6,9);
  shape(g,stone,[[-32,-19],[-17,-151],[17,-151],[32,-19]]);
  shape(g,sun?'#e7a06c':'#66848a',[[7,-151],[17,-151],[32,-21],[16,-21]]);
  g.fillStyle=shadow;g.fillRect(-24,-158,48,8);
  for(let i=-24;i<=24;i+=8)g.fillRect(i,-171,2,17);
  g.fillRect(-26,-172,52,3);g.fillRect(-15,-194,30,34);
  shape(g,shadow,[[-23,-191],[0,-208],[23,-191]]);g.fillRect(-1,-222,2,20);
  g.fillRect(-7,-58,14,34);
  for(const y of [-127,-91]){g.fillStyle='#ffbf6e';g.fillRect(-3,y,5,10)}
  const spin=Math.cos(elapsed*.61+.14);
  const ray=g.createLinearGradient(0,0,550,0);
  ray.addColorStop(0,sun?'#fff3c385':'#ffe4a790');ray.addColorStop(1,'#ffe2a600');
  g.save();g.translate(0,-178);g.scale(spin,1);
  shape(g,ray,[[0,-5],[582,-76+35*spin],[582,44+35*spin],[0,5]]);g.restore();
  glow(g,0,-178,88,'#ffad37ba');glow(g,0,-178,36,'#ffce6ffd');
  g.fillStyle='#fff6d4';g.fillRect(-11,-188,22,19);
  g.fillStyle='#46261f';g.fillRect(-3,-188,1,19);
}
function coast(g,h,sun,t){
  const horizon=Math.round(h*.686);
  wash(g,h,sun?[[0,'#162039'],[.34,'#9e5b60'],[.58,'#fe9e60'],[.71,'#ffde9a'],[1,'#271d38']]:
    [[0,'#030c1c'],[.28,'#102943'],[.54,'#345776'],[.72,'#a3949a'],[1,'#22425b']]);
  const sx=h>800?991:897,sy=horizon-(sun?123+t*1.9:252);
  glow(g,sx,sy,sun?398:204,sun?'#ffba6680':'#adcbea28');
  circle(g,sx,sy,sun?82:38,sun?'#ffe4a8':'#c9e6ed');
  if(!sun){
    for(let i=0;i<150;i++){
      g.globalAlpha=(.28+.53*seed(i+1))*(.82+.18*Math.cos(t+i));
      circle(g,seed(i*2)*W,seed(i*3)*h*.5,1.6*seed(i+4),'#fff4dc');
    }
    g.globalAlpha=1;
  }
  for(let i=0;i<23;i++){
    const x=((seed(i*19)*1550+t*(1+seed(i)*3))%1550)-120,y=horizon-(36+seed(i+22)*h*.42);
    g.fillStyle=sun?'#fcd6b33b':'#cee0e321';g.beginPath();
    g.ellipse(x,y,34+121*seed(i*9),1+seed(i*14)*3,0,0,full);g.fill();
  }
  ridge(g,horizon,sun?'#b96551':'#526882',76,25,15,t*1.3);
  ridge(g,horizon,sun?'#854855':'#254562',46,23,32,t*2.8);
  ridge(g,horizon,sun?'#412e48':'#18314b',14,14,120,t*6);
  g.save();g.translate(0,horizon);
  wash(g,h-horizon,[[0,sun?'#c97859':'#426681'],[.39,sun?'#673449':'#193952'],[1,'#081627']]);
  for(let i=0;i<320;i++){
    const z=seed(i+356),y=(h-horizon)*z*z;
    const x=seed(19*i)*W+Math.sin(i+t*z)*12;
    g.fillStyle=i%3?'#050d2538':sun?'#ffb07940':'#a0dae43d';
    g.fillRect(x,y,seed(i+54)*80*z+4,1+2*z);
  }
  for(let i=0;i<80;i++){
    const z=seed(i+907),y=(h-horizon)*z*z;
    const x=sx+(seed(i+805)-.5+Math.sin(t*1.5+i)*.18)*(68+196*z);
    g.fillStyle=sun?i%3?'#ffb260b5':'#fff4b791':'#c9f3ff67';
    g.fillRect(x,y,6+29*seed(i+4),1+z*2);
  }
  g.translate((h>800?1148:1090)+t*1.3,6);
  beacon(g,sun,t);
  g.restore();
  if(sun){
    g.strokeStyle='#312231';g.lineWidth=2.3;
    for(let i=0;i<5;i++){
      const x=(h>800?968:867)+seed(i+38)*302-t*(4+i*.35),y=horizon-198-seed(i+6)*114+Math.sin(i+t)*8;
      const a=4*Math.cos(1.7*i+t*1.6);
      g.beginPath();g.moveTo(x-10,y+a);g.quadraticCurveTo(x-6,y-3,x,y+2);g.quadraticCurveTo(x+6,y-3,x+11,y+a);g.stroke();
    }
  }
  const shade=g.createLinearGradient(0,0,h>800?1100:1050,0);
  shade.addColorStop(0,'#040917ed');shade.addColorStop(.63,'#071021be');shade.addColorStop(1,'#05132100');
  g.fillStyle=shade;g.fillRect(0,0,W,h);
  wash(g,h,[[0,'#02091055'],[.22,'#07152700'],[.82,'#05102100'],[1,'#02081785']]);
}

function ink(g,h,lit,t){
  g.fillStyle=lit?'#191215':'#0b0e14';g.fillRect(0,0,W,h);
  glow(g,W/2+Math.sin(t*.32)*74,h*.89,840,lit?'#ce673749':'#2b699a52');
  const x=W/2,y=h*.2;
  g.fillStyle=lit?'#e8b687':'#b1cce6';
  const half=lit?95:28;
  g.fillRect(x-half,y,2*half,2);
  g.fillRect(x-half,y-4,2,10);g.fillRect(x+half,y-4,2,10);
}

// Break on spaces first. Preserve combining marks and emoji in unbroken
// words. Text is drawn as data and never evaluated as markup.
function wrap(g,words,max){
  const rows=[];
  let line='';
  for(const word of words.trim().split(/\s+/u)){
    const group=line?line+' '+word:word;
    if(g.measureText(group).width<=max){line=group;continue}
    if(line)rows.push(line);
    line='';
    if(g.measureText(word).width<=max){line=word;continue}
    for(const {segment} of new Intl.Segmenter('und',{granularity:'grapheme'}).segment(word)){
      if(line&&g.measureText(line+segment).width>max){rows.push(line);line=''}
      line+=segment;
    }
  }
  if(line)rows.push(line);
  return rows;
}
function letter(g,text,center,h){
  const tall=h>800,max=center?1070:tall?790:704;
  for(let size=tall?90:68;size>=28;size-=2){
    const step=Math.ceil(size*1.15);
    const font='500 '+size+'px Georgia, "Liberation Serif", serif';
    g.font=font;
    const lines=wrap(g,text,max);
    if(lines.length*step<=h*(center ? .56 : .71))return {font,lines,step,max};
  }
  throw new Error('Shorten the line so it fits on the screen.');
}
export function projector(canvas){
  const g=canvas.getContext('2d',{alpha:false});
  let previous,shapeKey,first,last;
  return (plan,shot,reduced=false)=>{
    const h=canvas.height*W/canvas.width;
    const center=plan.look==='ink',key=h+'/'+center;
    if(previous!==plan||key!==shapeKey){
      first=letter(g,plan.opening,center,h);
      last=letter(g,plan.clue,center,h);
      previous=plan;shapeKey=key;
    }
    g.save();g.scale(canvas.width/W,canvas.width/W);
    (center?ink:coast)(g,h,shot.reveal,reduced?0:shot.age/24);
    const {font,lines,step,max}=shot.reveal?last:first;
    g.font=font;g.fillStyle='#fff5e4';g.textBaseline='middle';
    g.textAlign=center?'center':'left';
    g.shadowColor='#050916';g.shadowBlur=10;g.shadowOffsetY=2;
    const lift=reduced?0:Math.max(0,1-shot.age/14)**3*10;
    const top=h*(center ? .515 : h>800 ? .43 : .48)-(lines.length-1)*step/2;
    lines.forEach((line,i)=>g.fillText(line,center?W/2:76,top+i*step+lift,max));
    g.restore();
  };
}
