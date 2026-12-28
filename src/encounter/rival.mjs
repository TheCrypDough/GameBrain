// Three original, jointed silhouettes share one readable set of cues.
// Draw around a local origin so each side swings from the body.
const tau=Math.PI*2;
export function rival(g,kind,pose,color,t,charge,hit,recover,flash){
  const wing=Math.sin(t*5.7);
  const gold='#ffdea0',ink='#101933',edge='#598787',hot=flash?'#fff':color;
  function path(fill,stroke,width=3){
    if(fill){g.fillStyle=fill;g.fill();}
    if(stroke){g.strokeStyle=stroke;g.lineWidth=width;g.stroke();}
  }
  function oval(x,y,w,h,fill,stroke){
    g.beginPath();g.ellipse(x,y,w,h,0,0,tau);path(fill,stroke);
  }
  function pen(d,fill,stroke,width){
    const p=new Path2D(d);
    if(fill){g.fillStyle=fill;g.fill(p);}
    if(stroke){g.lineWidth=width??3;g.strokeStyle=stroke;g.stroke(p);}
  }
  const fold=pose==='Gather'?charge:0;
  const lift=pose==='Rise'?charge:0;
  const open=pose==='Spread'?charge:0;
  const k=1-.13*fold+.1*hit+.07*open-.11*recover;
  g.save();
  g.translate(480,137+6*Math.sin(t*2.8)-29*lift+31*hit+22*recover);
  g.rotate(.022*wing+.15*recover);
  g.scale(k,k);
  g.lineCap='round';g.lineJoin='round';
  if(charge){
    g.save();g.globalAlpha=charge*.78;g.rotate(t*.68);
    g.setLineDash([5,12]);
    oval(0,0,96,96,null,hot);g.restore();
  }
  for(const side of [-1,1]){
    g.save();g.scale(side,1);
    const joint=fold*1.02-open*.33+recover*.5+hit*.25;
    if(kind==='Lantern moth'){
      pen('M 10 -24 Q 18 -72 58 -69 Q 76 -68 66 -56',null,gold,4);
      oval(66,-56,5,5,hot);
      g.save();g.translate(14,9);g.rotate(joint*.48+wing*.13);
      pen('M0 0 Q86 -20 111 13 Q128 43 77 47 Q70 92 32 70 Q-5 43 0 0','#be574d',gold);
      pen('M12 13 Q76 18 81 36 Q57 35 49 59 Z',ink,hot);
      oval(52,35,7,10,hot);g.restore();
      g.translate(15,-13);g.rotate(joint-.15+wing*.19);
      pen('M0 0 C45 -48 116 -85 157 -76 Q165 -28 119 16 Q87 56 8 19 Z','#24506a',gold,4);
      pen('M19 3 Q93 -53 139 -62 Q90 -11 77 26 Z',hot);
      pen('M22 5 Q48 24 120 -2 M85 27 L111 -36',null,ink,3);
      oval(108,-16,23,18,ink,edge);oval(108,-16,13,12,'#f98b62',gold);oval(111,-17,7,7,ink);
      for(let i=0;i<5;i++)oval(59+i*18,-32-i*8,3,3,gold);
    }else if(kind==='Crown beetle'){
      for(let i=0;i<3;i++){
        g.save();g.translate(26,4+i*15);g.rotate(joint*.68+i*.35-.4+.09*wing);
        pen('M0 0 L52 -13 L74 7 L84 40 L68 23 L42 9 L7 15 Z',ink,edge);
        oval(52,-5,8,8,gold);g.restore();
      }
      g.save();g.translate(19,-23);g.rotate(.09*wing+joint*.7);
      pen('M9 -5 Q100 -45 95 -94 L114 -67 L136 -80 Q141 -6 49 23 L-6 18 Z','#5c344e',gold,4);
      pen('M24 3 Q107 -29 121 -54 Q103 -10 48 9 Z',hot);g.restore();
      g.translate(3,-17);g.rotate(joint*.3);
      pen('M0 0 Q67 -30 70 30 Q60 85 0 78 Z','#963647',gold,4);
      pen('M12 7 Q55 -8 56 22 L25 34 Z',ink,hot);
      oval(39,18,7,7,hot);
    }else{
      g.translate(6,-5);g.rotate(joint*.74+wing*.14);
      pen('M0 -18 C67 -46 169 -23 220 -71 C195 -30 177 14 147 22 Q102 40 58 21 Q24 58 0 88 Z',
        '#27677b',gold,4);
      pen('M13 -7 Q119 -17 195 -48 Q148 14 89 4 L28 32 Z','#9ccebf',ink);
      pen('M20 -4 Q80 4 139 -18 Q85 18 22 10 Z',hot);
      for(let i=0;i<6;i++)oval(68+i*16,12-i*i*.94,4,4,ink);
      pen('M21 20 Q61 75 137 62 Q95 84 25 59',null,hot,4);
    }
    g.restore();
  }
  pen('M0 -47 Q42 -27 21 33 L0 61 L-21 33 Q-42 -27 0 -47 Z',ink,gold,4);
  pen('M-21 -14 L0 -36 L21 -14 L0 6 Z',hot);
  const blink=Math.abs(Math.sin(t*1.91))<.09&&!charge;
  for(const side of [-1,1]){
    oval(13*side,5,7,blink?1:9,hot);
    if(!blink)oval(13*side,5,3,6,ink);
  }
  oval(0,34,7+charge*4,10+charge*4,hot);
  g.restore();
}
