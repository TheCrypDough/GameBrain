// All coordinates are in a fixed view box. Text and event targets are
// separate nodes so the same controls work with touch and keyboard input.
const chalk='#ffeed4',night='#171528',pink='#ff926c',sage='#b8f0c0',deep='#252338',steel='#8889ae';
const smooth='round';
let sceneId=0;
function canvas(height=280){
  const prefix='rp-'+(++sceneId)+'-';
  const node=(tag,attrs,text)=>{
    const item=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))item.setAttribute(key,value);
    if(text!==undefined)item.textContent=text;
    return item;
  };
  const svg=node('svg',{viewBox:'0 0 640 '+height,'aria-hidden':'true',focusable:'false'});
  const put=(...args)=>{const n=node(...args);svg.append(n);return n;};
  const rect=(x,y,w,h,fill,r=0,attrs={})=>put('rect',{x,y,width:w,height:h,fill,rx:r,...attrs});
  const circle=(cx,cy,r,fill,attrs={})=>put('circle',{cx,cy,r,fill,...attrs});
  const path=(d,fill,stroke='none',size=1,attrs={})=>
    put('path',{d,fill,stroke,'stroke-width':size,'stroke-linejoin':smooth,'stroke-linecap':smooth,...attrs});
  const text=(x,y,words,fill=chalk,size=20,attrs={})=>put('text',{x,y,fill,'text-anchor':'middle','font-size':size,...attrs},words);
  const gradient=(key,colors)=>{
    const grad=put('linearGradient',{id:prefix+key,x1:0,x2:0,y1:0,y2:1});
    colors.forEach((color,i)=>grad.append(node('stop',{offset:i/(colors.length-1),'stop-color':color})));
    return 'url(#'+prefix+key+')';
  };
  return {svg,rect,circle,path,text,gradient,height};
}

function skyline(c,kind){
  const {height:h,rect,circle,path,gradient}=c;
  const horizon=kind==='survival'?108:126;
  const sky=gradient('sky',kind==='survival'?['#353757','#c57569','#ffc181']:['#242344','#794874','#fc9877']);
  rect(0,0,640,horizon,sky);
  for(let i=0;i<32;i++)circle((i*109)%640,5+(i*43)%79,i%3===0?1:.7,chalk,{opacity:.6});
  circle(kind==='survival'?489:320,89,kind==='survival'?43:60,gradient('sun',['#fff3a4','#ffa353']),{class:'rp-sun'});
  if(kind==='racing'){
    for(let i=0;i<7;i++)rect(254,69+i*8,132,1+i*.6,'#ad596e');
    for(const [left,width,col] of [[0,18,'#59365a'],[-9,24,'#392749']]){
      for(let i=0;i<38;i++){
        const x=left+i*width;
        if(x>250&&x<374)continue;
        const y=51+(i*47+width*3)%66;
        rect(x,y,width-1,horizon-y+1,col);
        for(let j=0;j<5&&y+10+j*9<horizon;j++)rect(x+4,y+6+j*9,6,2,'#f9b6a4',0,{opacity:.55});
      }
    }
  }else{
    path('M0 88L92 24 134 65 198 45 297 97 415 28 510 96 590 58 640 83V155H0Z','#71506a');
    path('M0 95L64 84 115 99 206 73 258 98 326 62 403 92 499 73 575 99 640 58V155H0Z','#433751');
    for(let i=0;i<60;i++){
      const x=i*11,y=104-(i*29)%28;
      path(`M${x} ${y}l-7 20h4l-7 12h21l-7-12h4Z`,deep);
    }
  }
  rect(0,horizon,640,h-horizon,deep);
}
function relay({value,target},c){
  const {rect,circle,path,text}=c;
  const n=value.length,span=Math.min(112,574/n),radius=Math.min(41,span*.37);
  rect(0,0,640,280,night);
  for(let x=12;x<640;x+=18)for(let y=13;y<280;y+=18)circle(x,y,1,'#302e45');
  rect(0,0,640,35,'#211f33');
  text(320,24,'T A R G E T',chalk,16);
  for(let i=0;i<n;i++){
    const x=320+(i-(n-1)/2)*span,match=value[i]===target[i],on=value[i]==='1';
    const led=target[i]==='1';
    const tone=match?sage:pink;
    const r=Math.min(radius,25);
    path(`M${x} 84V${181-radius}`,'none',tone,3,{'stroke-dasharray':match?'none':'4 9'});
    circle(x,69,r,led?sage:deep,{stroke:led?sage:steel,'stroke-width':2});
    text(x,76,target[i],led?night:chalk,21);
    if(on)for(let j=3;j>=1;j--)circle(x,182,radius+j*3,sage,{opacity:.07});
    circle(x,182,radius,on?sage:deep,{stroke:tone,'stroke-width':3,class:'rp-lamp'});
    if(on)path(`M${x-radius*.6} ${182-radius*.5}q${radius*.37} -${radius*.35} ${radius*.88} -${radius*.18}`,'none','#fff5cb',4);
    text(x,190,value[i],on?night:chalk,Math.min(33,radius*1.3));
    text(x,255,i+1,tone,21);
  }
}

function courier(data,c,s){
  const {rect,circle,path,text}=c;
  const cell=Math.min(94,560/s.width,(c.height-24)/s.height);
  const startX=320-s.width*cell/2,startY=(c.height-s.height*cell)/2;
  const point=cellName=>{
    const i=data.all.indexOf(cellName);
    return [startX+cell*(.5+i%s.width),startY+cell*(.5+Math.floor(i/s.width))];
  };
  const inside=Math.max(s.width*cell+22,270);
  c.svg.setAttribute('viewBox',[(640-inside)/2,0,inside,c.height].join(' '));
  rect(0,0,640,c.height,night);
  const blocked=s.blocked.split(' ');
  for(const name of data.all){
    const [x,y]=point(name),w=cell-5,a=x-w/2,b=y-w/2;
    const danger=name===s.warning,exit=name===s.route||name===s.other,wall=blocked.includes(name);
    const accent=danger?pink:exit?sage:'#464360';
    rect(a,b,w,w,wall?'#161426':danger?'#532d37':exit?'#274240':deep,8,{stroke:accent,'stroke-width':exit||danger?3:1});
    if(wall)for(let j=-1;j<=1;j++){
      const d=w*.22,t=j*d;
      path(`M${x-d+t/2} ${y+d+t/2}l${2*d} -${2*d}`,'none',steel,3);
    }
    if(!wall)text(x,b+20,name+(danger?' !':''),exit||danger?accent:steel,17);
    if(exit)path(`M${x} ${y-1}l10 10 -10 10 -10-10Z`,'none',accent,3);
  }
  if(data.route.length>1){
    path('M'+data.route.map(name=>{const [x,y]=point(name);return x+' '+(y+9);}).join('L'),'none',chalk,4,{'stroke-dasharray':'4 7'});
  }
  const [x,y]=point(data.at);
  circle(x,y+9,12,chalk);
  circle(x+4,y+7,4,night);
}

function shift({waiting,past,home},c,s){
  const {rect,circle,path,text}=c;
  rect(0,0,640,280,night);
  rect(302,0,36,280,'#403752');
  rect(302,97,36,99,'#61434b');
  for(let i=0;i<s.lanes;i++){
    const y=147+(i-(s.lanes-1)/2)*24;
    path(`M294 ${y}H346m-8-7 8 7 -8 7`,'none',pink,3);
  }
  const group=(row,x,label)=>{
    text(x+112,37,label,steel,18);
    row.forEach((id,i)=>{
      const a=x+28+(i%4)*56,b=76+Math.floor(i/4)*49,col=id===s.recall?pink:sage;
      rect(a-18,b-18,36,36,col,id===s.recall?3:16);
      text(a,b+6,id,night,18);
    });
  };
  group(waiting,35,'IN LINE');group(past,381,'ACROSS');
  rect(40,217,560,43,'#302c46',8);
  text(320,246,home.length?'HOME   /   '+home[0]:'HOME   /   —',home.length?pink:chalk,19);
}

function trail({leg,costs},c){
  const {rect,circle,path,text}=c;
  skyline(c,'survival');
  const span=554/costs.length;
  path('M0 164Q282 121 640 152V280H0Z','#31293a');
  const y=i=>183-((i+3)*19)%46;
  const x=i=>43+i*span;
  const road='M'+[0,...costs].map((_,i)=>x(i)+' '+y(i)).join('L');
  path(road,'none','#574557',8);
  path(road,'none',chalk,2,{'stroke-dasharray':'4 7'});
  for(let i=0;i<=costs.length;i++){
    const a=x(i),b=y(i);
    circle(a,b,9,i<=leg?sage:night,{stroke:i<=leg?sage:chalk,'stroke-width':3});
    if(i>0){
      const amount=costs[i-1];
      text(a,224,(amount<0?'+':amount>0?'−':'')+Math.abs(amount),amount<0?sage:chalk,20);
      text(a,253,i,steel,17);
    }else text(a,253,'GO',steel,17);
  }
  rect(580,y(costs.length)-40,34,23,pink,2);
  path(`M574 ${y(costs.length)-39}l23-18 23 18Z`,chalk);
  rect(592,y(costs.length)-32,9,15,night);
  const a=x(leg),b=y(leg)-14;
  circle(a,b-22,7,chalk);
  path(`M${a} ${b-15}l-7 14 14 0Z`,pink);
  path(`M${a-3} ${b-16}l-22 3 11 4 -10 3 22 1Z`,pink);
}

function chambers(data,c){
  const {layout,at,prize}=data;
  const {rect,circle,path,text,gradient}=c;
  rect(0,0,640,280,gradient('under',['#12172a','#42335b']));
  const span=Math.min(100,580/layout.length);
  for(let i=0;i<layout.length;i++){
    const x=320+(i-(layout.length-1)/2)*span;
    const w=span*.84,b=194-delta(i);
    const near=i+1===at,past=i+1<at||!!prize&&at===0;
    const color=near?sage:past?steel:'#5a5375';
    path(`M${x-w/2} 202V${b-94}q${w/2} -48 ${w} 0V202Z`,near?'#216265':past?'#393557':night,color,2.5);
    const item=layout[i];
    if(near||past){
      if(item==='Key'){
        circle(x,b-61,9,'none',{stroke:chalk,'stroke-width':4});
        path(`M${x} ${b-52}v23h10v-5`,'none',chalk,4);
      }else if(item==='Lock'){
        rect(x-13,b-58,26,23,pink,3);
        path(`M${x-8} ${b-58}v-5a8 8 0 0 1 16 0v5`,'none',pink,4);
      }else if(item==='Optional')path(`M${x} ${b-71}l11 19 -11 19 -11-19Z`,pink);
      else text(x,b-45,item,steel,21);
    }else text(x,b-42,'?',steel,21);
    if(near){circle(x,180,7,chalk);rect(x-5,185,10,17,pink,3);}
    text(x,237,i+1,near?sage:steel,20);
  }
  function delta(i){return (i*23)%36;}
}

function lanes({options,miss,reverse,signal},c){
  const {rect,path,text,gradient,circle}=c;
  skyline(c,'racing');
  const stripe=reverse?pink:sage,road=gradient('road',['#51405d','#241f35']);
  path('M-40 280L268 126H372L680 280Z',road);
  for(let i=0;i<6;i++)rect(0,130+Math.pow(1.92,i)*4,640,1,'#ffbcaa',0,{opacity:.32});
  for(let i=0;i<=options.length;i++){
    const ratio=i/options.length;
    path(`M${268+104*ratio} 126L${-24+688*ratio} 280`,'none',chalk,3,{'stroke-dasharray':i&&i<options.length?'12 10':'none'});
  }
  const width=478/options.length;
  if(!miss&&!signal){
    options.forEach((letter,i)=>{
      const x=320+(i-(options.length-1)/2)*width,w=width*.77;
      path(`M${x-w/2} 181V70h${w}v111`,'none',night,14);
      path(`M${x-w/2} 181V70h${w}v111`,'none',stripe,4);
      rect(x-33,60,66,56,night,9,{stroke:stripe,'stroke-width':3});
      text(x,101,letter,stripe,37);
    });
  }else{
    rect(150,98,340,59,night,7);
    text(320,137,miss?'RETURN TO TRACK':'FINISH',miss?pink:sage,25);
  }
  const x=miss?512:320;
  rect(x-51,215,102,44,'#141326',9);
  path(`M${x-53} 241l8-27 14-18h62l14 18 8 27Z`,pink,night,3);
  path(`M${x-31} 212l8-12h46l8 12Z`,night);
  rect(x-44,218,88,18,night,4);
  for(const i of [-1,1]){
    circle(x+i*32,227,5,chalk);circle(x+i*19,227,5,pink);
  }
}

export function illustrate(game,state){
  const c=canvas(game.key==='tactics'?Math.max(270,game.settings.height*65):280);
  const paint={puzzle:relay,tactics:courier,squad:shift,survival:trail,runmap:chambers,racing:lanes};
  paint[game.key](state,c,game.settings);
  return c.svg;
}
