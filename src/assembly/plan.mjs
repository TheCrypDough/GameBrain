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
