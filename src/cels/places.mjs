// Scenery consists of ordinary editable Cel Studio marks. Anchor the
// ground under the feet, keep the middle clear and frame for the short edge.
export const places={
  city:'City rooftops',ruins:'Ruined cathedral',bay:'Lighthouse bay',grove:'Lantern forest',orbit:'Orbital station'
};

export function paintPlace(desk,colors,place,mix){
  const [,dark,shade,cloth,trim,paper,glass,sky,haze,hills]=colors;
  const marks=[],{box,oval,line}=desk.marks(marks);
  const w=desk.width/2,h=desk.height/2;
  let seed=1875;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const stone=mix(shade,hills,.44),edge=mix(haze,trim,.49),far=mix(hills,haze,.45),deep=mix(shade,dark,.66);
  const water=mix(shade,sky,.6);
  function band(a,b,x,top,y,end,n){
    const dy=(end-top)/n;
    for(let k=0;k<n;k++)box(mix(a,b,k/(n-1)),x,top+k*dy,y,top+(k+1)*dy+1);
  }
  function dash(c,x,y,length,size=2){line(c,size,x,y,x+length,y)}
  function mist(y,color,count){
    for(let i=0;i<count;i++){
      const x=w*(rand()*2-1),cy=y+rand()*90;
      dash(color,x,cy,25+rand()*110,i%3+1);
      if(i%4===0)dash(color,x+30,cy+4,30);
    }
  }
  function stars(n){
    for(let i=0;i<n;i++){
      const x=w*(rand()*2-1),y=-h+rand()*(h+80),r=rand()*1.8+.5;
      oval(i%3?paper:trim,x,y,r,r);
      if(i%12===1){dash(paper,x-5,y,10,1);line(paper,1,x,y-6,x,y+6)}
    }
  }
  function birds(x,y){
    for(const [dx,dy,r] of [[0,0,10],[40,-18,16],[81,-5,8],[-24,-14,6]]){
      line(deep,3,x+dx-r,y+dy-8,x+dx-r/4,y+dy-7,x+dx,y+dy,x+dx+r/2,y+dy-8,x+dx+r,y+dy-7);
    }
  }
  function mountain(base,c,scale){
    for(let i=0;i<=64;i++){
      const x=(i/32-1)*w;
      const ridge=base-scale*(.42+.23*Math.sin(x/116)+.17*Math.cos(x/64)+rand()*.1);
      const r=w/64+3;
      box(c,x-r,ridge,x+r,180);
      oval(c,x,ridge,r,4);
    }
  }
  function floor(horizon=155){
    band(stone,deep,-w-1,horizon,w+1,h+1,25);
    dash(edge,-w,horizon,2*w,4);
    for(let i=0;i<8;i++)dash(shade,-w,horizon+15+9*i*i,2*w,3);
    for(let i=-6;i<=6;i++)line(deep,3,i*w/10,horizon+3,i*w/2,h);
  }
  function fragments(x,y,s){
    for(let i=0;i<22;i++){
      const cx=x+s*rand()*150,cy=y+rand()*22,k=3+rand()*14;
      box(deep,cx,cy-k,cx+k*1.7,cy);
      dash(stone,cx,cy-k,k*1.7,3);
    }
  }
  function arch(x,bottom,apex,radius,width,c){
    // Two pointed arcs with upright jambs.
    const spring=apex+radius*1.6;
    for(const side of [-1,1]){
      const foot=x+side*radius;
      line(c,width,foot,bottom,foot,spring,foot,spring,foot,apex+radius*.59,x,apex);
    }
  }
  function lantern(x,y,r){
    line(deep,3,x,-h,x,y);
    oval(deep,x,y,r+2,r*1.4);
    oval(trim,x,y,r,r*1.23);
    oval(paper,x,y,r*.58,r);
    dash(deep,x-r*.7,y-r*1.1,r*1.4,5);
    line(cloth,3,x,y+r*1.4,x,y+r*2.1);
  }
  if(place!=='orbit'){
    band(sky,haze,-w-1,-h-1,w+1,176,54);
    const x=place==='grove'?-.33*w:.32*w,y=-.48*h;
    for(let i=7;i>=0;i--){
      const radius=71+i*7;
      oval(mix(paper,mix(haze,sky,.57),.16+i*.105),x,y,radius,radius);
    }
    oval(paper,x,y,67,67);
    mist(-.48*h,mix(paper,haze,.47),20);
    mountain(98,far,212);
    mountain(142,hills,154);
    if(place!=='grove')birds(-.45*w,-.47*h);
  }
  if(place==='ruins'){
    for(const s of [-1,1]){
      for(let i=0;i<3;i++){
        const x=s*(125+127*i),top=-87-i*33;
        arch(x,155,top,59,13,far);
        arch(x,155,top+10,50,4,hills);
        for(const j of [-1,1])arch(x+j*24,150,top+56,22,5,far);
        oval(hills,x,top+43,13,13);
        oval(haze,x,top+43,10,10);
      }
    }
    floor();
    for(const s of [-1,1]){
      const x=s*Math.min(.76*w,453);
      for(let i=0;i<3;i++){
        const p=x+s*(i*205),y=i===0?173:158;
        if(i!==1||s===1)arch(p+s*101,y,-265-i*47,99,35,stone);
        else line(deep,23,p,-112,p+s*20,-177,p+s*40,-191);
        const high=i===0&&s===1?-72:-h;
        box(deep,p-35,high,p+35,y);
        box(stone,p-18,high,p+10,y);
        line(mix(stone,haze,.4),6,p-26*s,y,p-26*s,high);
        dash(edge,p-31*s,high,0,6);
        for(const a of [y-21,y-39,Math.max(-116,high+9)]){box(deep,p-51,a,p+51,a+11);dash(stone,p-55,a,110,5)}
        if(i===0)fragments(p-s*112,y,s);
      }
      const z=.7*x;
      line(deep,10,z,-h,z,-h+53,z+s*39,-h+78);
      for(let i=0;i<34;i++){
        const mx=z+s*(rand()*180-29),my=-h+rand()*99;
        oval(i%2?deep:shade,mx,my,17+rand()*28,12+rand()*22);
      }
      for(let i=0;i<8;i++){
        const mx=z+s*(rand()*155+12);
        line(deep,4,mx,-h+70,mx-15*s,-h+121,mx,-h+137+rand()*92);
      }
    }
    for(let i=0;i<48;i++){
      const x=(rand()*2-1)*w,y=rand()*h*1.5-h;
      oval(i%3?paper:trim,x,y,1+rand()*2,1+rand()*2);
    }
  }
  if(place==='bay'){
    band(mix(water,haze,.6),water,-w-1,44,w+1,190,27);
    mist(48,far,43);
    for(let i=0;i<33;i++){
      const y=47+4*i,k=rand()*110;
      dash(i%4?edge:paper,.32*w-k/2+rand()*32-16,y,k,2+Math.floor(rand()*3));
    }
    const x=w*.63;
    oval(deep,x,61,109,23);dash(water,x-121,76,242,9);
    box(paper,x-19,-83,x+19,46);
    for(const y of [-59,-10])box(cloth,x-19,y,x+19,y+20);
    box(stone,x+8,-83,x+19,46);
    box(deep,x-23,-109,x+23,-82);
    box(trim,x-17,-105,x+17,-87);box(paper,x-10,-104,x+5,-88);
    dash(shade,x-27,-82,54,7);line(deep,13,x-22,-111,x,-144,x+22,-111);
    line(dark,3,x,-119,x,-156);
    for(const [u,y,r] of [[-.55,76,44],[.84,129,19],[-.32,52,21]]){
      const m=w*u;
      line(deep,9,m-r,y-6,m-r*.6,y+8,m+r*.65,y+6,m+r,y-6);
      line(dark,3,m,y,m,y-r*2.1);
      for(let n=1;n<=9;n++)dash(paper,m+3,y-r*1.97+r*n/5,r*n/13,Math.ceil(r*.22));
    }
    floor(184);
    for(const s of [-1,1]){
      for(let i=0;i<4;i++){
        const u=s*(w*.56+150*i);
        box(deep,u-11,105,u+11,197);dash(edge,u-12,103,24,4);
        line(shade,6,u,123,u+75*s,168,u+150*s,123);
      }
    }
  }
  if(place==='grove'){
    band(mix(hills,shade,.6),deep,-w-1,133,w+1,h+1,26);
    for(let i=0;i<28;i++){
      const x=(i/14-1)*w;
      line(mix(hills,shade,.38),8+Math.floor(rand()*15),x,151,x+rand()*67,-h);
    }
    for(const s of [-1,1]){
      for(let i=0;i<4;i++){
        const x=s*(w*.54+i*161);
        const y=175+rand()*30;
        line(deep,81,x,y,x+25*s,-70,x+105*s,-h);
        line(stone,15,x-s*24,y,x,-70,x+s*81,-h);
        line(deep,28,x,-90,x-21*s,-h*.48,x-155*s,-h*.71);
        line(deep,35,x,y-38,x-46*s,y+20,x-114*s,y+30);
        for(let n=0;n<18;n++){
          const u=x+(rand()*259-128),v=-h+rand()*113;
          oval(n%2?deep:shade,u,v,56,36);
          oval(n%4===1?stone:deep,u,y+rand()*51,rand()*55+16,rand()*29+11);
        }
      }
      for(let i=0;i<26;i++){
        const u=s*(rand()*.84+.15)*w,v=180+rand()*(h-220);
        line(mix(stone,hills,.61),5,u,v,u+11,v-20,u+25,v-28);
        line(deep,5,u,v,u-13,v-21);
      }
      lantern(s*.41*w,s<0?-.34*h:-.48*h,17);
      lantern(s*.85*w,s<0?-.55*h:-.17*h,23);
    }
    for(let i=0;i<54;i++){
      const x=(rand()*2-1)*w,y=(rand()*1.4-.75)*h;
      oval(i%3?trim:glass,x,y,rand()*3+1,2);
    }
  }
  if(place==='orbit'){
    band(deep,sky,-w-1,-h-1,w+1,164,48);
    stars(160);
    const x=w*.48,y=-h*.48;
    for(let n=10;n>=0;n--)oval(mix(glass,sky,n/10),x,y,112+n*4,112+n*4);
    oval(haze,x,y,111,111);
    oval(mix(shade,sky,.35),x+14,y-9,105,105);
    line(far,10,x-174,y+67,x-139,y+99,x+159,y-31,x+172,y-83);
    line(paper,2,x-170,y+71,x-137,y+104,x+155,y-26,x+173,y-78);
    oval(trim,-w*.47,-h*.34,24,24);
    oval(cloth,-w*.47+4,-h*.34-4,20,20);
    oval(glass,0,h*1.53,w*1.39,h*1.46);
    oval(hills,0,h*1.53+11,w*1.39,h*1.46);
    for(const s of [-1,1]){
      const x=w*.87*s;
      for(const [c,size] of [[deep,102],[shade,69],[stone,38]]){
        line(c,size,x,154,x,.1*h,x,-.58*h,x*.62,-h);
      }
      line(glass,7,x-21*s,46,x-19*s,-89);
      line(dark,14,x-17*s,-h,x-19*s,-h*.76);
    }
    floor(143);
    dash(glass,-w,150,2*w,6);
    for(let n=-9;n<10;n++)dash(n%3?sky:glass,n*117,177,78,4);
    for(let n=0;n<3;n++)oval(n===0?glass:n===1?shade:deep,0,220,219-n*7,51-n*4);
  }
  return marks;
}
