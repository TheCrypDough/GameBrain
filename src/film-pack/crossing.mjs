// Original two-route starter scene. The example owns its movement, artwork
// and progress. None of these are required by the reusable movie player.
export function crossing(canvas){
  const width=1080,height=510;
  const ctx=canvas.getContext('2d');
  const layer=document.createElement('canvas');
  layer.width=canvas.width=width;
  layer.height=canvas.height=height;
  const back=layer.getContext('2d');
  let pen=back,seed=236;
  const roll=()=>((seed=seed*16807%2147483647)/2147483647);
  const {PI,cos,sin}=Math;
  const gold='#ffcf80',ink='#101926';
  function rect(x,y,w,h,color){pen.fillStyle=color;pen.fillRect(x,y,w,h);}
  function disk(x,y,r,color){
    pen.fillStyle=color;pen.beginPath();pen.arc(x,y,r,0,PI*2);pen.fill();
  }
  function light(x,y,r,color){
    const glow=pen.createRadialGradient(x,y,0,x,y,r);
    glow.addColorStop(0,color);glow.addColorStop(1,color.slice(0,7)+'00');
    disk(x,y,r,glow);
  }
  function shape(arr,color){
    pen.beginPath();pen.moveTo(arr[0],arr[1]);
    for(let i=2;i<arr.length;i+=2)pen.lineTo(arr[i],arr[i+1]);
    pen.closePath();pen.fillStyle=color;pen.fill();
  }
  function line(x,y,a,b,stroke,color){
    pen.beginPath();pen.moveTo(x,y);pen.lineTo(a,b);
    pen.lineWidth=stroke;pen.strokeStyle=color;pen.stroke();
  }
  function gradient(y,end,colors){
    const g=pen.createLinearGradient(0,y,0,end);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));return g;
  }
  function pine(x,y,h,color){
    const w=h*.17;
    rect(x-w*.06,y-h*.8,w*.12,h*.82,color);
    for(let i=0;i<9;i++){
      const top=y-h+i*h*.08;
      const s=w*(.28+i*.09)*(.76+roll()*.36);
      shape([x,top,x+s,top+h*.25,x+s*.32,top+h*.21,x,top+h*.3,x-s,top+h*.27],color);
    }
  }
  function terrain(){
    rect(0,0,width,360,gradient(0,352,['#102036','#2d5272','#b6817b','#ffb772']));
    for(let i=0;i<135;i++){
      const x=roll()*width,y=roll()**2*167,r=roll();
      disk(x,y,.3+r*1.25,'#ffe7bcbb');
      if(r>.95)rect(x-4,y,8,.7,'#ffeccc85');
    }
    light(716,156,218,'#ffb984b5');
    disk(716,156,73,gradient(91,228,['#fff3bb','#ffaf70']));
    for(let i=0;i<36;i++){
      const x=roll()*width,y=90+roll()*138;
      shape([x,y,x-24,y+5,x+140*roll(),y+1,x+60,y-2],'#f5b4ae35');
    }
    for(let d=0;d<3;d++){
      const color=['#765e75','#414669','#283651'][d];
      let x=-170;
      while(x<width){
        const w=96+roll()*182,y=90+roll()*115+60*d;
        const mid=x+w*(.23+roll()*.48);
        shape([x-68,360,mid,y,x+w*.87,y+(356-y)*.53,x+w+38,360],color);
        shape([mid,y,mid+w*.12,y+69,mid+w*.09,y+57,mid+52,y+122,mid+10,y+68,mid-13,y+71],
          ['#f4ac8a95','#ea947657','#c77d6947'][d]);
        x+=w*.64;
      }
      if(d<2)rect(0,190+d*78,width,180,gradient(190+d*78,338,['#e79c8900','#f4a77695']));
    }
    for(let i=0;i<420;i++){
      const x=roll()*width,y=357;
      pine(x,y,24+roll()*53+43*(.5+.5*sin(x/54)),'#1c3146');
    }
    rect(0,349,width,162,gradient(349,510,['#42848b','#183b51','#0c2536']));
    for(let i=0;i<355;i++){
      const x=roll()*1080,y=350+roll()*157;
      rect(x,y,roll()*53+3,1+roll()*2,Math.abs(x-694)<roll()*116?'#ffc1858c':'#89ccc335');
    }
    // Two stone gates flank the river. The lantern bridge and the ford
    // take different routes to the stairs on the right bank.
    for(const side of [0,1]){
      pen.save();
      if(side){pen.translate(width,0);pen.scale(-1,1);}
      for(let i=0;i<16;i++)pine(roll()*148,297,50+roll()*210,'#132336');
      shape([0,283,166,282,193,310,175,366,217,403,171,476,0,510],ink);
      shape([0,284,169,282,178,301,61,295,0,321],'#417572');
      for(let i=0;i<13;i++){
        const x=roll()*155,y=310+roll()*154;
        shape([x,y,x+25,y+6,x+23,y+26,x+8,y+47],'#172838');
      }
      pen.restore();
    }
    const tower=980;
    shape([tower-31,282,tower-20,137,tower+18,137,tower+31,282],ink);
    shape([tower-21,138,tower-14,141,tower-18,280,tower-31,282],'#825767');
    rect(tower-28,124,56,22,ink);
    rect(tower-20,102,40,26,ink);
    shape([tower-40,105,tower,65,tower+40,105],ink);
    shape([tower-40,105,tower,65,tower-14,105],'#b76d58');
    rect(tower-1,49,2,32,ink);
    shape([tower,50,tower+29,56,tower,61],'#ff8555');
    for(let i=0;i<3;i++)rect(tower-14+12*i,107,6,14,'#e8a266');
    for(let i=0;i<3;i++)rect(tower-5,156+27*i,6,11,'#ffc577');
    rect(tower-12,247,24,35,'#7d4d42');
    for(const [x,y] of [[515,96],[548,81],[489,77],[572,102],[458,100]]){
      line(x-9,y,x,y+5,2,ink);line(x+9,y-2,x,y+5,2,ink);
    }
    for(const x of [0,45,1064,1102])pine(x,472,225+roll()*214,'#0a1423');
    for(let i=0;i<25;i++){
      const x=roll()*width,y=490+roll()*53;
      shape([x-66,y+30,x-30,y+9,x+13,y-7,x+61,y+45],'#0a1926');
    }
    for(let i=0;i<4200;i++)rect(roll()*width,roll()*height,1+2*roll(),1,roll()<.5?'#ffce7a1a':'#13223024');
  }
  terrain();
  pen=ctx;
  function place(t,high){
    const ease=Math.max(0,Math.min(1,(t-.08)/.84));
    const y=high?283+34*sin(ease*PI):284+139*Math.min(1,Math.sin(ease*PI)*1.56)+6*sin(9*ease*PI);
    return [106+t*857,y];
  }
  function path(high,selected){
    const count=high?58:34;
    pen.save();
    pen.globalAlpha=selected?1:.36;
    for(let i=0;i<count;i++){
      const [x,y]=place(i/count,high),[u,v]=place((i+1)/count,high);
      if(high){
        line(x,y+4,u,v+4,13,ink);
        line(x,y-42,u,v-42,3,'#151f31');
        line(x+1,y,u-1,v,4,selected?'#d58260':'#786978');
        if(!(i%3))line(x,y-50,x,y+7,5,ink);
      }else{
        const w=u-x;
        shape([x-4,y+1,u,y,u+3,v+13,x+w*.54,y+23,x-5,y+18],'#142635');
        line(x-3,y,u-2,y,6,selected?'#8bcab8':'#486275');
      }
    }
    pen.restore();
  }
  function traveler(x,y,step,dir){
    pen.save();pen.translate(x,y);pen.scale(dir,1);
    const stride=sin(step)*7;
    pen.lineCap='round';
    for(const side of [-1,1]){
      const knee=side*stride/2+3,shoe=side*stride-2;
      line(0,-26,knee,-15,8,ink);line(knee,-15,shoe,-5,8,ink);line(shoe,-5,shoe+5,-4,7,ink);
    }
    pen.translate(0,-Math.abs(stride)*.35);
    shape([-8,-52,8,-51,16,-22,-18,-14,-13,-31,-24,-24],'#571f35');
    shape([-9,-54,6,-52,9,-24,-18,-18,-29,-26,-14,-30],'#f66038');
    line(-7,-50,16,-33,5,'#202034');
    line(15,-33,22,-33,4,'#ffbe88');
    disk(0,-57,14,'#172135');
    shape([-16,-54,-13,-67,-3,-76,8,-67,13,-59,4,-62,-1,-55],'#fe6735');
    rect(8,-59,3,3,'#ffe3ac');
    shape([7,-50,-10,-51,-29,-45,-50,-49,-35,-39,-19,-40],'#ffb054');
    light(22,-18,40,'#f9973a8a');
    rect(17,-28,10,15,'#49283a');rect(19,-26,6,11,'#ffdc79');rect(21,-24,3,8,'#ffffdc');
    pen.restore();
  }
  return (high,progress,best,dir=1)=>{
    pen.drawImage(layer,0,0);
    path(false,high===false);path(true,high===true);
    const tint=high?'#ffb357':'#80ffd4';
    if(high!==null){
      for(const stop of [.25,.5,.75]){
        const [x,y]=place(stop,high),lit=best>=stop;
        line(x,y,x,y-49,5,ink);rect(x-7,y-54,14,18,'#101720');
        if(lit)light(x,y-47,72,tint+'be');
        rect(x-5,y-51,10,12,lit?'#fff9cc':tint);
      }
      if(best===1){
        light(980,115,156,tint+'ee');
        for(let i=0;i<3;i++)rect(966+12*i,107,6,14,'#fff6cd');
        rect(968,247,24,35,tint);
      }
    }
    const [x,y]=place(progress??0,high!==false);
    traveler(x,y,progress*16*PI,dir);
  };
}
