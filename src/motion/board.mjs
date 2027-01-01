// Shared by the private Studio form, the local renderer and the stored version.
// No remote templates, user code, SVG documents or dynamic fonts are accepted.
export const formats={landscape:[1280,720],portrait:[720,1280],square:[1080,1080],feed:[1080,1350]};
export const titles={landscape:'Widescreen',portrait:'Vertical',square:'Square',feed:'Feed · 4:5'};
export const typefaces={screen:'Fraunces · Editorial',poster:'Barlow Condensed · Poster'};
export const example=Object.freeze({
  brand:'LOW WATER PICTURES',title:'The night signal',hook:'Would you open the door?',
  counter:'2',unit:'possible endings',action:'Play the scene',
  ink:'#09232a',accent:'#ffaf62',type:'screen',motif:'coast',art:'',logo:'',mark:'',symbol:'',
  opening:'72',demo:'96',closing:'72',rise:'9',settle:'48'
});
export const keys=Object.keys(example);
export const limits={brand:32,title:44,hook:58,unit:30,action:32};
export const timing={opening:[48,144],demo:[72,192],closing:[48,144],rise:[0,72],settle:[12,168]};
const names={hook:'Hook',unit:'Counter label',brand:'Studio',title:'Title',action:'Invitation',
  opening:'Opening',demo:'Demonstration',closing:'Payoff',rise:'Count starts',settle:'Count settles',counter:'Number'};
const ok=(condition,message)=>{if(!condition)throw Error(message)};
const colors=/^#[\da-f]{6}$/i,uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/;
const contrast=hex=>[.2126,.7152,.0722].reduce((sum,k,i)=>{
  const n=parseInt(hex.slice(1+i*2,3+i*2),16)/255;
  return sum+k*(n<=.04045?n/12.92:((n+.055)/1.055)**2.4);
},.05);
function integer(raw,key,min,max){
  ok(typeof raw==='string'&&/^(0|[1-9]\d{0,5})$/u.test(raw)&&+raw>=min&&+raw<=max,
    names[key]+' needs a whole number from '+min+' to '+max+'.');
  return +raw;
}

// Single-color, 100 × 100 path data only. Numeric grammar intentionally
// excludes exponents. Commas must separate coordinates, never commands.
export function vector(raw){
  const hint='Paste SVG path data from a 100 × 100 viewBox. Start with M. Leave out tags, transforms and styles.';
  ok(typeof raw==='string'&&raw.length<=2400,hint);
  const text=raw.trim();
  if(!text)return '';
  ok(/^[Mm]/.test(text)&&!/[A-Za-z]\s*,|,\s*(?:[A-Za-z,]|$)/.test(text),hint);
  const token=/[\s,]*([MLHVCSQTAZmlhvcsqtaz]|[+-]?(?:\d+(?:\.\d*)?|\.\d+))/y;
  let command,step,n=0,pos=0,drew=false;
  const arity={M:2,L:2,H:1,V:1,C:6,S:4,Q:4,T:2,A:7,Z:0};
  const finish=()=>{if(step)ok(n&&n%step===0,hint)};
  while(pos<text.length){
    token.lastIndex=pos;
    const match=token.exec(text);
    ok(match,hint);
    pos=token.lastIndex;
    const arg=match[1];
    if(/[a-z]/i.test(arg)){
      finish();
      command=arg.toUpperCase();
      step=arity[command];
      n=0;
    }else{
      ok(step&&Math.abs(+arg)<=1000,hint);
      if(command==='A'){
        if([3,4].includes(n%step))ok(arg==='0'||arg==='1',hint);
        if(n%step<2)ok(+arg>=0,hint);
      }
      if(command!=='M'||n>=2)drew=true;
      n++;
    }
  }
  finish();
  ok(drew,hint);
  return text;
}

export function board(input){
  ok(input&&typeof input==='object'&&!Array.isArray(input)&&Object.keys(input).length===keys.length&&
    keys.every(key=>Object.hasOwn(input,key)&&typeof input[key]==='string'),'Check the storyboard fields.');
  const result={};
  for(const [key,max] of Object.entries(limits)){
    const text=input[key].trim();
    ok(text.length&&text.length<=max&&text.isWellFormed()&&!/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e]/u.test(text),
      names[key]+' needs one line of up to '+max+' characters.');
    result[key]=text;
  }
  for(const key of ['ink','accent']){
    ok(colors.test(input[key]),'Choose two colors as six-digit hex values.');
    result[key]=input[key].toLowerCase();
  }
  ok(contrast(result.ink)<=.18&&contrast(result.accent)/contrast(result.ink)>=4.5,
    'Darken the background or lighten the accent for readable type. Aim for 4.5 to 1 contrast.');
  ok(Object.hasOwn(typefaces,input.type),'Choose a typeface.');
  result.type=input.type;
  ok(['coast','orbit'].includes(input.motif),'Choose a backdrop.');
  result.motif=input.motif;
  for(const key of ['art','logo']){
    ok(!input[key]||uuid.test(input[key]),'Choose artwork pinned to this project.');
    result[key]=input[key];
  }
  result.mark=vector(input.mark);
  result.symbol=vector(input.symbol);
  ok(!result.mark||!result.logo,'Use either a pinned logo or a vector mark.');
  ok(!result.art||!result.symbol,'Use either a reference image or a vector symbol.');
  result.counter=integer(input.counter,'counter',0,999999);
  for(const [key,range] of Object.entries(timing))result[key]=integer(input[key],key,...range);
  ok(result.rise+10<=result.settle&&result.settle<=result.demo-18,
    'Give the number ten frames to rise, then leave at least 18 frames before the next shot.');
  return result;
}
export function formValues(plan){
  return Object.fromEntries(keys.map(k=>[k,String(plan[k])]));
}

export function timeline(plan){
  const {opening,demo,closing}=plan;
  return [
    {number:1,name:'Hook',start:0,end:opening,copy:plan.hook},
    {number:2,name:'Demonstration',start:opening,end:opening+demo,copy:plan.counter+' '+plan.unit},
    {number:3,name:'Payoff',start:opening+demo,end:opening+demo+closing,copy:plan.title+' · '+plan.action}
  ];
}
export function revision(before,after){
  const fields=keys.filter(k=>before[k]!==after[k]);
  const shots=fields.flatMap(k=>{
    if(k==='hook')return [1];
    if(['counter','unit','rise','settle'].includes(k))return [2];
    if(['title','action','closing'].includes(k))return [3];
    if(k==='demo')return [2,3];
    return [1,2,3];
  });
  return {fields,shots:[...new Set(shots)].sort()};
}
export function layoutPlan(plan,format){
  ok(Object.hasOwn(formats,format),'Choose an output shape.');
  const [width,height]=formats[format];
  return {version:1,plan,format,width,height,frames:timeline(plan)[2].end,fps:24};
}

export function smooth(t){
  const x=Math.max(0,Math.min(1,t));
  return x*x*(3-2*x);
}
export function frameAt(plan,n){
  const shot=timeline(plan).find(s=>s.start<=n&&n<s.end);
  ok(Number.isInteger(n)&&shot,'Choose a frame in this film.');
  const f=n-shot.start,length=shot.end-shot.start;
  const value=shot.number===2?Math.round(plan.counter*smooth((f-plan.rise)/(plan.settle-plan.rise))):null;
  return {shot:shot.number,f,length,value,showUnit:shot.number===2&&f>=plan.settle};
}

// Original mono mix. Timing responds to the storyboard, never to the count.
// The same samples drive the optional audition and the local print.
export function score(b,pass){
  ok(pass==='silent'||pass==='mix','Choose silent or a sound pass.');
  const samples=timeline(b)[2].end*2000;
  const pcm=new Int16Array(samples);
  if(pass==='silent')return pcm;
  const mix=new Float32Array(samples);
  const tau=2*Math.PI,rate=48000;
  let seed=27741;
  const noise=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2147483648)-1;
  function layer(frame,span,fn){
    const a=Math.max(0,Math.round(frame*2000)),len=Math.round(span*2000);
    for(let n=0;n<len&&a+n<samples;n++)mix[a+n]+=fn(n/rate,n/len);
  }
  const mallet=(f,hz,gain,duration)=>layer(f,duration,(t,p)=>{
    const w=t*hz*tau;
    const ring=Math.sin(w)+.38*Math.sin(w*2.009)*Math.exp(-3*t)+.22*Math.sin(w*3.981)*Math.exp(-5*t);
    return ring*gain*Math.exp(-4.2*p)*Math.min(1,t*200)*Math.min(1,(1-p)*10);
  });
  const thump=(f,hz,gain)=>layer(f,14,(t,p)=>
    gain*Math.min(1,700*t)*Math.exp(-10*p)*(Math.sin(tau*(hz*t+1.2*(1-Math.exp(-75*t))))+.65*noise()*Math.exp(-95*t)));
  const sweep=(f,width)=>{
    let lo=0,high=0;
    layer(f-width,width+10,(t,p)=>{
      lo+=.07*(noise()-lo);high+=.018*(lo-high);
      return (lo-high)*.55*Math.sin(Math.PI*p)**2;
    });
  };
  const a=b.opening,z=a+b.demo;
  for(const [i,frame] of [0,a,z].entries()){
    const span=[a,b.demo,b.closing][i];
    const hz=[73.416,87.307,110][i];
    layer(frame,span+12,(t,p)=>{
      const v=tau*t*hz;
      return .115*(Math.sin(v)+.44*Math.sin(v*2.004)+.3*Math.sin(v*3.005)+.2*Math.sin(v*4))*
        smooth(t*3.2)*smooth((1-p)*4);
    });
  }
  thump(4,115,.48);thump(12,140,.42);
  mallet(24,440,.22,56);mallet(32,659.255,.10,46);
  sweep(a,15);thump(a,61,.36);
  for(let k=0;k<=6;k++)thump(a+b.rise+(b.settle-b.rise)*(1-(1-k/6)**1.5),650+k*80,.092);
  mallet(a+b.settle,523.25,.2,43);
  sweep(z,17);thump(z,80,.36);
  [293.665,440,659.255,880].forEach((hz,i)=>mallet(z+3+i*4,hz,.20-.025*i,62));
  for(let n=0;n<samples;n++){
    const fade=smooth(n/1300)*smooth((samples-1-n)/19500);
    pcm[n]=Math.round(Math.tanh(mix[n]*1.65)*29900*fade);
  }
  return pcm;
}
