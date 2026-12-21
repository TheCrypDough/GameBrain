const rate=48000,tau=Math.PI*2;

// An original four-part glass harmonica and low string cue. The chord at a
// camera mark rings into the next, with the upper voice a little behind.
const chords=[[38,57,65,69,76],[34,53,62,69,72],[41,57,60,67,72],[36,55,62,67,76],
  [43,53,58,65,74],[34,53,62,69,77],[41,57,60,67,72]];
export function planets(out,stops,level) {
  function strike(at,duration,pitch,amount,glass){
    const begin=Math.floor(at*rate);
    const n=Math.min(out.length-begin,Math.floor(duration*rate));
    const hz=440*2**((pitch-69)/12),omega=tau*hz/rate;
    for(let j=0;j<n;j++){
      const t=j/rate,x=j*omega;
      const ring=glass ?
        (Math.sin(x)+.26*Math.sin(2.009*x)+.112*Math.sin(4.027*x))*Math.exp(-1.67*t):
        Math.sin(x+.074*Math.sin(5.7*t))+.35*Math.sin(2*x)+.26*Math.sin(1.0049*x)+.135*Math.sin(3.005*x);
      const env=Math.min(1,t*(glass?86:1.5),(n-j)/rate*1.29);
      out[begin+j]+=ring*env*amount*level;
    }
  }
  for(let i=0;i<stops.length-1;i++){
    const notes=chords[i],a=stops[i]/24,b=stops[i+1]/24,d=b-a;
    strike(a,d+.9,notes[0],.112,false);
    strike(a+.12,d+.8,notes[1],.048,false);
    strike(a+.28,d+.4,notes[2],.043,false);
    for(let j=0;j<4;j++)strike(a+d*[.03,.3,.54,.79][j],2.9,notes[[3,4,2,i===2?3:1][j]],j===0?.13:.095,true);
  }
}

export function roomTone(out,amount) {
  if(!amount)return;
  for(const delay of [.011,.029,.062,.086,.132]){
    const lag=Math.round(delay*rate);
    const tail=new Float32Array(lag);
    let low=0;
    for(let j=0;j<out.length;j++){
      const i=j%lag;
      low+=.35*(tail[i]-low);
      tail[i]=.26*out[j]+low*amount;
      out[j]+=low*amount;
    }
  }
}
