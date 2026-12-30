export const aims=Object.freeze({
  gesture:'Match a gesture across the cut',
  reaction:'Give a reaction room to land',
  reveal:'Hide a detail until the next shot',
  pace:'Remove a pause',
  dialogue:'Keep the exchange intelligible',
  control:'Return control to a player'
});

export function timingMenu({pair:[a,b],room:[left,right],lock:[hold,protect],rate}){
  const menu=[];
  const add=(key,end,start)=>{
    end=hold?a:Math.min(left,end);
    start=protect?b:Math.min(right,start);
    if(!menu.some(m=>m.end===end&&m.start===start))menu.push({key,end,start});
  };
  const small=Math.max(1,Math.round(rate/12)),large=Math.round(rate/4);
  add('saved',a,b);
  add('restore',0,0);
  add('earlier',a+small,b);
  add('later',a,b+small);
  add('both',a+small,b+small);
  add('tightEnd',a+large,b);
  add('tightStart',a,b+large);
  add('holdEnd',0,b);
  add('holdStart',a,0);
  return menu;
}

export const describePick=({end,start})=>'End '+end+'f earlier · Start '+start+'f later';
