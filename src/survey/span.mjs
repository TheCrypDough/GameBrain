import { intersect } from './frame.mjs';

const distance=(a,b)=>Math.hypot(...a.map((x,i)=>x-b[i]));
const inRange=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;

function span(a,b){
  const length=distance(a,b);
  if(!Number.isFinite(length)||length<1e-5)throw Error('Use two distinct positions.');
  return {a,b,length};
}

function camera(report,index){
  if(!Number.isSafeInteger(index))throw Error('Choose an original photo number.');
  const view=report.poses.find(q=>q.index===index);
  if(!view)throw Error('Choose a photo with a recovered camera.');
  return view.center;
}

export function solveSpan(report,value){
  const {kind,actual,indices,pairs}=value??{};
  if(!inRange(actual,.1,2000))throw Error('Enter a measured distance from 0.1 to 2,000 metres.');
  if(kind==='cameras'){
    if(!Array.isArray(indices)||indices.length!==2)throw Error('Choose two camera positions.');
    const [a,b]=indices.map(i=>camera(report,i));
    return {...span(a,b),value:{kind,indices:[...indices],actual}};
  }
  if(kind!=='detail'||!Array.isArray(pairs)||pairs.length!==2)throw Error('Choose a camera pair or mark both ends of a detail.');
  const [a,b]=pairs.map((pair,i)=>{
    try{return intersect(report,pair);}
    catch(e){throw Error((i?'B':'A')+' · '+e.message);}
  });
  const marks=pairs.map(m=>m.map(({index,u,v})=>({index,u,v})));
  return {...span(a.point,b.point),value:{kind,pairs:marks,actual},
    error:Math.max(a.error,b.error),angle:Math.min(a.angle,b.angle)};
}

function original({options,report}){
  if(options.baseline===null)return null;
  const indices=[0,options.count-1];
  return solveSpan(report,{kind:'cameras',indices,actual:options.baseline});
}

function repeated(a,b){
  // Reject the calibration itself, including a reversed or re-sighted
  // version of essentially the same pair. This cannot establish independence.
  const limit=.01*Math.min(a.length,b.length);
  return (distance(a.a,b.a)<=limit&&distance(a.b,b.b)<=limit)||
    (distance(a.a,b.b)<=limit&&distance(a.b,b.a)<=limit);
}

export function suggestedPair(record,reference){
  const fixed=original(record);
  let used=fixed;
  if(!used&&reference)try{used=solveSpan(record.report,reference);}catch{}
  let best=0,chosen;
  for(const a of record.report.poses)for(const b of record.report.poses){
    if(a.index>=b.index||distance(a.center,b.center)<=Math.max(best,1e-5))continue;
    const pair=span(a.center,b.center);
    if(used&&repeated(pair,used))continue;
    best=pair.length;
    chosen=[a.index,b.index];
  }
  return chosen;
}

export function compareSpan(record,value){
  const {reference,sample,tolerance}=value??{};
  if(!inRange(tolerance,.1,50))throw Error('Choose a tolerance from 0.1% to 50%.');
  const fixed=original(record);
  if(fixed&&reference!==null)throw Error('Use the saved distance between the first and last camera.');
  const base=fixed??solveSpan(record.report,reference);
  const test=solveSpan(record.report,sample);
  if(repeated(test,base))throw Error('Use a different distance from the one that sets the scale.');
  // A supplied baseline already scaled these coordinates. With no baseline
  // this conversion is only for this comparison and never changes the model.
  const scale=fixed?1:base.value.actual/base.length;
  if(!inRange(scale,1e-5,10000))throw Error('Check the length and the scale of the reference.');
  const estimate=test.length*scale,expected=sample.actual;
  const difference=estimate-expected,percent=Math.abs(difference)*100/expected;
  return {value:{reference:fixed?null:base.value,sample:test.value,tolerance},
    reference:base,sample:test,estimate,expected,difference,percent,pass:percent<=tolerance+1e-9};
}

export function lengthLabel(n){
  return n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:3})+' m';
}
export function gapLabel(metres){
  if(metres>=1)return lengthLabel(metres);
  if(metres<.001)return 'under 1 mm';
  return (metres*100).toLocaleString('en-US',{maximumFractionDigits:1})+' cm';
}

export function relative(stats){
  if(stats.percent>1e-9&&stats.percent<.01)return 'under 0.01%';
  if(!stats.pass&&Number(stats.percent.toFixed(2))===stats.value.tolerance)return 'just over '+stats.value.tolerance+'%';
  return stats.percent.toLocaleString('en-US',{maximumFractionDigits:2})+'%';
}
export function summary({stats,value}){
  return lengthLabel(stats.estimate)+' estimated · '+lengthLabel(stats.expected)+' measured · '+
    relative({...stats,value})+' difference · '+(stats.pass?'within':'outside')+' '+value.tolerance+'%';
}
