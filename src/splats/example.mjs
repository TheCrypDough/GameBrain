// Original, reproducible calibration scene. Write the same 32-byte records
// a creator would supply. The base of the brass stairs is one metre high.
export function orrery() {
  const rows=Buffer.alloc(84000*32);
  const {PI,sin,cos,sqrt,abs}=Math, turn=PI*2;
  let seed=581,at=0;
  function random(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}
  const gain=(c,t)=>c.map(k=>k*t);
  const blend=(a,b,t)=>a.map((k,i)=>k+(b[i]-k)*t);
  const byte=x=>Math.max(0,Math.min(255,Math.round(x)));
  const gold=[250,152,50],sun=[255,239,164],teal=[31,151,184];
  const night=[10,16,43],ice=[152,232,245];
  function dot(x,y,z,rgb,dx,dy=dx,dz=dx,opacity=.98,quaternion=[1,0,0,0]) {
    for(const value of [x,y,z,dx,dy,dz]){rows.writeFloatLE(value,at);at+=4;}
    for(const value of rgb)rows[at++]=byte(value);
    rows[at++]=byte(255*opacity);
    for(const value of quaternion)rows[at++]=byte(128+value*128);
  }
  function thread(pos,next,rgb,width,opacity) {
    const [x,y,z]=pos;
    const a=next[0]-x,b=next[1]-y,c=next[2]-z;
    const l=Math.hypot(a,b,c);
    const half=sqrt(Math.max(0,(1+a/l)*.5));
    const q=half<.00001?[0,1,0,0]:[half,0,-c/(2*l*half),b/(2*l*half)];
    dot(x+a/2,y+b/2,z+c/2,rgb,l*.67,width,width,opacity,q);
  }
  function ring(radius,y,rgb,width=.015,count=180) {
    const at=t=>[radius*sin(t),y,radius*cos(t)];
    for(let i=0;i<count;i++)
      thread(at(turn*i/count),at(turn*(i+1)/count),gain(rgb,.8+.4*random()),width);
  }
  // Cut stone floor with lamp reflections and a brass compass.
  for(let i=0;i<11500;i++){
    const t=random()*turn,r=sqrt(random())*7.4;
    const caustic=(.5+.5*cos(t*24))**4;
    let base=blend([8,14,34],[20,68,100],random()*.4+caustic*.45);
    if((Math.floor(r*3)+Math.floor(t*32/PI))%2)base=gain(base,1.26);
    const streak=abs(sin(t*6));
    if(streak<.14&&r<5)base=blend(base,gold,(1-streak/.14)*random()**2*.66);
    dot(r*sin(t),0,r*cos(t),base,.11,.004,.11);
  }
  for(const r of [2,2.1,2.6,3.95,4,5.85,5.89,6.2])ring(r,.014,gold,.012);
  for(let i=0;i<180;i++){
    const t=turn*i/180,r=i%5===0?2.47:2.27;
    thread([2.09*sin(t),.021,2.09*cos(t)],[r*sin(t),.021,r*cos(t)],gold,.012);
  }
  for(let i=0;i<16;i++){
    const t=turn*i/16;
    for(let j=0;j<7;j++){
      const a=t+.10*(j/7-1),b=t+.10*((j+1)/7-1);
      for(const side of [-1,1]) {
        const tip=(p,r)=>[r*sin(p),.02,r*cos(p)];
        thread(tip(t+side*(a-t),2.6+j*.18),tip(t+side*(b-t),2.6+(j+1)*.18),gold,.01);
      }
    }
  }
  // Sixteen open bays with ribbed columns, teal clerestory and warm interior lamps.
  for(let k=0;k<16;k++){
    const t=k*turn/16;
    const local=(x,y,z)=>[z*sin(t)+x*cos(t),y,z*cos(t)-x*sin(t)];
    for(let j=0;j<48;j++)for(let i=0;i<18;i++) {
      const x=(i/17-.5)*2.74,y=j*.155;
      const open=y>.84&&abs(x)<1.01&&y<4.3+1.68*sqrt(1-(x/1.01)**2);
      const shade=.8+.25*random();
      let rgb=gain([20,27,56],shade+.5*cos(x*11)**8);
      if(open)rgb=gain(blend([31,160,190],[8,18,57],Math.min(1,Math.max(0,(y-1.15)/4.4))),shade);
      dot(...local(x,y,open?7.44:7.06),rgb,.12,.14,.12);
      if(open&&random()<.07)dot(...local(x,y,7.17),ice,.01+random()*.012);
    }
    for(let i=0;i<100;i++){
      const a=PI*i/100,b=PI*(i+1)/100;
      for(const [r,rgb,w] of [[1,gold,.021],[1.13,[78,116,143],.045]]){
        const arch=q=>local(r*cos(q),4.3+r*1.67*sin(q),6.97);
        thread(arch(a),arch(b),gain(rgb,.7+random()*.42),w);
      }
    }
    for(const x of [-1,-.52,0,.52,1]){
      const h=4.28+1.67*sqrt(1-x*x);
      for(let i=0;i<36;i++){
        dot(...local(x,.9+i*(h-.88)/36,6.98),abs(x)===1?gold:night,.025,.13,.025);
      }
    }
    for(let j=0;j<50;j++){
      const y=.16+j*.14;
      for(let i=0;i<8;i++){
        const a=i*turn/8;
        const rgb=blend([14,21,49],y<2.4?gold:teal,Math.max(0,cos(a+1.4))**3*.37);
        dot(...local(1.34+.23*cos(a),y,6.62+.23*sin(a)),rgb,.107,.123,.108);
      }
      dot(...local(1.34,y,6.36),gain(gold,.3+random()*.38),.018,.134,.018);
    }
    for(const y of [.24,.34,.84,1.04,4.25,4.35,6.49,6.71])
      for(let i=0;i<24;i++){
        const a=i*turn/24;
        dot(...local(1.34+.29*cos(a),y,6.62+.29*sin(a)),gold,.065,.028,.065);
      }
    dot(...local(1.34,1.95,6.17),sun,.07,.3,.07);
    for(let i=0;i<16;i++)dot(...local(1.34,1.7+.033*i,6.15),sun,.038);
    dot(...local(1.34,1.95,6.15),gold,.22,.5,.22,.24);
  }
  for(const y of [.73,.8,6.45,6.55,6.8])ring(6.79,y,gold,.025,340);
  // Inlaid steps and a glowing plinth at the heart of the clock.
  for(let i=0;i<6600;i++){
    const t=random()*turn,y=random();
    const r=1.79-.15*Math.floor(y*5);
    const rgb=blend([10,18,40],[47,118,156],(.5+.5*cos(t*32))**2*.83);
    dot(r*sin(t),y,r*cos(t),gain(rgb,.72+random()*.58),.06,.052,.06);
    if(i%3===0){
      const R=r-random()*(y<.8?.15:r);
      dot(R*sin(t),(Math.floor(y*5)+1)/5,R*cos(t),[47,104,133],.067,.01,.067);
    }
  }
  for(let j=0;j<5;j++){
    const r=1.8-j*.15;
    ring(r,(j+1)/5,gold,.016);
    ring(r,(j+1)/5-.045,sun,.009);
  }
  ring(.75,1.02,sun,.025);
  const height=2.71;
  const planet=(p,r,light,dark,count)=>{
    for(let i=0;i<count;i++){
      const h=random()*2-1,t=random()*turn;
      const a=sqrt(1-h*h),x=a*sin(t),z=a*cos(t);
      const fraction=Math.max(0,.2+.78*(h*.6-x*.7+z*.4));
      const rgb=blend(dark,light,fraction);
      dot(p[0]+x*r,p[1]+h*r,p[2]+z*r,gain(rgb,.82+random()*.24+.05*sin(28*h)),r*.077);
    }
  };
  planet([0,height,0],.46,[255,255,244],[255,142,24],2400);
  for(let i=0;i<400;i++){
    const t=random()*turn,b=random()*turn;
    dot(.42*sin(t)*cos(b),height+.42*sin(b),.42*cos(t)*cos(b),[255,248,171],.052,.052,.052,.42);
  }
  dot(0,height,0,gold,.66,.66,.66,.26);
  for(let k=0;k<4;k++){
    const r=[.85,1.14,1.4,1.63][k];
    const tilt=[.21,-.48,1.19,-1.38][k],angle=[.4,.6,.16,-.93][k];
    function ellipse(t,dr=0){
      const x=(r+dr)*cos(t),y=(r+dr)*sin(t)*sin(tilt),z=(r+dr)*sin(t)*cos(tilt);
      return [x*cos(angle)-y*sin(angle),height+x*sin(angle)+y*cos(angle),z];
    }
    for(let i=0;i<260;i++) {
      const a=turn*i/260,b=turn*(i+1)/260;
      const rgb=gain(blend(gold,sun,(.5+.5*sin(a*6))**3),.87+.4*random());
      thread(ellipse(a),ellipse(b),rgb,.012);
      if(k===2){
        thread(ellipse(a,.09),ellipse(b,.09),gold,.009);
        if(i%2===0)thread(ellipse(a,.03),ellipse(a,i%10===0?.084:.055),sun,.006);
      }
    }
    planet(ellipse([2.49,5.87,4.43,1.8][k]),[.1,.21,.13,.21][k],k%2?ice:sun,k%2?[5,40,73]:[103,30,17],1000);
  }
  for(let i=0;i<1400;i++){
    const t=random()*turn,r=.5+random()**2*3,y=.96+random()**1.5*3.9;
    dot(r*sin(t),y,r*cos(t),i%2?sun:ice,.002+.008*random(),.004+random()*.011,.004,.34+random()*.63);
  }
  return rows.subarray(0,at);
}
