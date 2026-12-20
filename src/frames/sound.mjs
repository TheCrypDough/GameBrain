import { arrangement } from '../score-output.mjs';

// Four shots, two bars apiece in 3/4. The three rising notes of the
// courier's call come back as the letter box answers in the last bar.
export function courierScore(){
  const notes=[];
  function note(part,pitch,start,duration,velocity){
    notes.push({part,pitch,start,end:start+duration,velocity});
  }
  const chords=[
    [38,57,62,66],[35,54,59,62],[31,55,59,62],[33,57,61,64],
    [35,54,59,62],[31,55,59,62],[33,55,57,64],[38,54,57,62]
  ];
  for(const [bar,[bass,a,b,c]] of chords.entries()){
    const at=bar*36;
    note('bass',bass,at,bar===7?31:25,bar===0?39:54);
    note('felt',a,at+1,17,37);
    note('felt',b,at+12,13,38);
    note('felt',c,at+18,12,34);
    if(bar===7)note('bow',66,at+1,22,22);
    if(bar>=2&&bar<=5){
      note('pluck',a+12,at+6,5,32);
      note('pluck',c+12,at+24,6,37);
      note('pluck',b+12,at+30,4,26);
    }
  }
  for(const [at,pitch,hold] of [[3,69,8],[15,74,10],[27,78,12],[48,76,8],[60,74,8],
    [72,71,18],[96,69,9],[108,73,19],[132,76,9],[144,78,16],[162,76,7],[171,74,7],
    [180,71,8],[192,74,9],[204,79,9],[216,76,13],[234,73,8],[252,74,22]]){
    note(at<72||at>=252?'glass':'reed',pitch,at,hold,at<72?50:44);
  }
  return arrangement(288,notes);
}

export function courierEffects(){
  const notes=[[29,81],[33,86],[260,81],[264,86],[269,90]].map(([start,pitch])=>
    ({part:'glass',start,end:start+10,pitch,velocity:47}));
  return arrangement(288,notes,(mix,rate)=>{
    let seed=8531;
    // Filtered air follows the climb and high-speed pass. Add a soft
    // landing and a smaller click when the message goes through.
    function gust(at,end,peak,volume,cutoff){
      let low=0,high=0;
      for(let i=at*2000;i<end*2000;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const f=i/2000;
        const t=Math.min((f-at)/(peak-at),(end-f)/(end-peak));
        const env=t*t*(3-2*t);
        high+=(seed/2147483648-1-high)*(.018+cutoff*env);
        low+=(high-low)*.008;
        mix[i]+=volume*env*(high-low);
      }
    }
    gust(36,105,56,.29,.086);
    gust(77,236,171,.1,.058);
    gust(153,222,194,.5,.125);
    gust(223,255,246,.26,.067);
    function tap(at,freq,decay,volume){
      const start=at*2000;
      for(let i=0;i<rate*.5;i++){
        const t=i/rate;
        mix[start+i]+=Math.sin(2*Math.PI*freq*t*(1+.6*Math.exp(-t*29)))*volume*Math.exp(-t*decay);
      }
    }
    tap(248,98,24,.32);
    tap(252,165,31,.12);
    tap(259,860,82,.22);
  });
}
