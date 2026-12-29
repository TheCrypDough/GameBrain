const skies={
  Sunrise:['#513961','#c56863','#ffda93','#ffedc5','#e68561','#824955','#452f4e'],
  'Blue hour':['#142555','#44558b','#fc9897','#fff3c7','#68568f','#413c72','#192847'],
  'Ink and paper':['#697e81','#c5c8c0','#fcf0d6','#fff5e5','#8c9a97','#687777','#263a42'],
  Woodland:['#114853','#429080','#f3d097','#ffeea2','#67a784','#347571','#17374a'],
  'Electric violet':['#211954','#7d4eac','#f893ac','#fff8df','#7345a2','#463978','#1b1d51']
};
const random=k=>Math.abs(Math.sin(k*164.3+13)*126.7)%1;
function path(g,color,coords){
  g.fillStyle=color;g.beginPath();
  for(const [x,y] of coords)g.lineTo(x,y);
  g.closePath();g.fill();
}
function disc(g,color,x,y,r){
  g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.fill();
}

export function paintStage(g,w,h,cel,move,tick,palette,small){
  const [high,mid,low,sun,distant,near,ink]=skies[palette];
  const sky=g.createLinearGradient(0,0,0,h);
  sky.addColorStop(0,high);sky.addColorStop(.54,mid);sky.addColorStop(.85,low);
  g.fillStyle=sky;g.fillRect(0,0,w,h);
  g.save();g.scale(h/584,h/584);
  const width=584*w/h,pan=move==='run'?tick*6:0;
  if(!small){
    for(let n=0;n<92;n++)disc(g,sun+'aa',width*random(n),233*random(n+100),.4+1.1*random(n+180));
    for(const r of [118,99,78])disc(g,sun+(r===78?'ff':'18'),width*.75,171,r);
    for(let i=0;i<14;i++){
      const x=width*random(i+57),y=123+i*15,d=70+125*random(i);
      path(g,sun+'2b',[[x-d,y+4],[x,y],[x+d,y+3]]);
    }
  }
  for(let j=0;j<2;j++){
    const horizon=380+j*54;
    const points=[[-4,584]];
    for(let i=-1;i<16;i++)points.push([i*91-pan*(j+1)*.12,horizon-171*random(i+j*28)]);
    path(g,j?near:distant,[...points,[width+4,584]]);
  }
  if(!small){
    for(let i=0;i<39;i++){
      const x=i*31-pan*.25,roof=414-78*random(i+900);
      g.fillStyle=ink+'96';g.fillRect(x,roof,30,488-roof);
      for(let k=0;k<5;k++)if(random(i*33+k)>.56){
        g.fillStyle=sun+'82';g.fillRect(x+6+k%2*10,roof+8+Math.floor(k/2)*13,4,6);
      }
    }
    for(const [x,y] of [[97,256],[width-109,308]]){
      g.fillStyle=ink;g.fillRect(x,y,9,489-y);
      g.fillRect(x-19,y+22,49,7);g.fillRect(x-11,y+41,33,5);
      g.strokeStyle=ink;g.lineWidth=3;
      for(const d of [-37,28]){
        g.beginPath();g.moveTo(x+4,y+24);g.quadraticCurveTo(x+d*3,y+117,x+d*10,y+14);g.stroke();
      }
      disc(g,sun,x+4,y,5);
    }
  }
  g.fillStyle=ink;g.fillRect(0,487,width,98);
  g.fillStyle=low;g.fillRect(0,484,width,4);
  for(let x=-pan;x<width;x+=93){
    path(g,near,[[x,490],[x+87,490],[x+72,500],[x+1,500]]);
    path(g,high,[[x,506],[x+70,506],[x+43,570],[x,575]]);
  }
  const size=small?650:573;
  const y=small?-37:16;
  g.drawImage(cel,width/2-size/2,y,size,size);
  g.restore();
}
