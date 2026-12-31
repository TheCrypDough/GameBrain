export function screenTime(ms){
  const tenths=Math.floor(ms/100);
  return Math.floor(tenths/600)+':'+String(Math.floor(tenths%600/10)).padStart(2,'0')+'.'+tenths%10;
}

export function locateTrim(shots,time){
  let start=0;
  for(const [i,shot] of shots.entries()){
    const end=start+shot.to-shot.from;
    if(time<end)return {index:i,offset:time-start,start,end};
    start=end;
  }
}
