// Two adjacent trims can replay part of the exact same Library pin.
// Never assume two different files are the same or that a repeat is a mistake.
export function repeatedAction(shots){
  let cursor=0;
  const items=[];
  for(let i=1;i<shots.length;i++){
    const a=shots[i-1],b=shots[i];
    const start=Math.max(a[1],b[1]),end=Math.min(a[2],b[2]);
    const head=cursor;
    cursor+=a[2]-a[1];
    if(a[0]!==b[0]||start>=end)continue;
    const repairs=[];
    // Only offer a single trim or removal which retains every unique
    // source moment. Keep the take and decision on each surviving shot.
    function shorten(j,lo,hi){
      if(hi-lo>=100)repairs.push({i:j,shot:[shots[j][0],lo,hi,...shots[j].slice(3)]});
    }
    if(start===b[1]&&end===b[2])repairs.push({i});
    else if(start===b[1])shorten(i,end,b[2]);
    if(start===a[1]&&end===a[2])repairs.push({i:i-1});
    else if(end===a[2])shorten(i-1,a[1],start);
    items.push({i,start,end,first:head+start-a[1],second:cursor+start-b[1],join:cursor,repairs});
  }
  return items;
}

// The draft and Studio use the same millisecond clock. Each appearance
// is a separate shot, but a source counts once against the byte limit.
const key=id=>typeof id==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(id);
export function inspectAssembly(shots,files,limits){
  const {maxClips,maxDuration,maxSourceBytes}=limits;
  if(!Array.isArray(shots)||!shots.length||shots.length>maxClips)return {error:'Choose 1 to '+maxClips+' shots.'};
  const ends=new Map();
  let total=0,bytes=0;
  for(const [i,item] of shots.entries()){
    if(!Array.isArray(item)||item.length!==3&&!(item.length===5&&key(item[3])&&(item[4]===''||key(item[4]))))
      return {error:'Check shot '+(i+1)+'.'};
    const [id,start,end]=item;
    const file=files.get(id);
    if(!file)return {error:'Pin the original video for shot '+(i+1)+' in this project.'};
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end>3600000||end-start<100)
      return {error:'Shot '+(i+1)+' needs at least 0.1 seconds inside the first hour.'};
    if(end>file.duration)return {error:'Shorten shot '+(i+1)+' to fit its video.'};
    if(!ends.has(id))bytes+=file.size;
    ends.set(id,Math.max(end,ends.get(id)??0));
    total+=end-start;
  }
  if(total>maxDuration)return {error:'Shorten the cut to '+maxDuration/60000+' minutes or less.'};
  if(bytes>maxSourceBytes)return {error:'Choose up to '+maxSourceBytes/(1024*1024)+' MiB of source videos. A reused source counts once.'};
  return {total,bytes,ends};
}
