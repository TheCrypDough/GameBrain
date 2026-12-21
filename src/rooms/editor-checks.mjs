// A selected Build.version identifies a file. It cannot prove which
// process is running or that an editor feature succeeded.
export function buildInfo(build,target){
  const parts=[build?.MajorVersion,build?.MinorVersion,build?.PatchVersion];
  const valid=v=>Number.isSafeInteger(v)&&v>=0;
  if(!parts.every(v=>valid(v)&&v<65536)||(build.Changelist!==undefined&&!valid(build.Changelist))||
      (build.BranchName!==undefined&&typeof build.BranchName!=='string'))
    throw new Error('Choose Engine/Build/Build.version from the editor installation.');
  const branch=build.BranchName||'',version=parts.join('.');
  const preview=/(?:^|[^a-z])(?:preview|dev|beta|experimental|earlyaccess|alpha|rc)(?:$|[^a-z])/iu.test(branch);
  const release=/(?:^|[^a-z])release(?:$|[^a-z])/iu.test(branch);
  return {version,changelist:build.Changelist??0,channel:preview?'preview or development label':release?'release label':'unknown',
    match:version===target&&!preview};
}

export function camera({eye:[east,up,south],heading,pitch,horizontalFov}){
  return {x:-100*south,y:100*east,z:100*up,yaw:heading,pitch,roll:0,lens:18/Math.tan(horizontalFov*Math.PI/360)};
}

export function measure(target,reading){
  const terms=['x','y','z','yaw','pitch','roll','lens'];
  for(const v of [target,reading]){
    if(!v||!terms.every(k=>Number.isFinite(v[k])&&Math.abs(v[k])<=1e7)||v.lens<=0)
      throw new Error('Enter six pose values and a positive focal length in millimetres.');
  }
  const d=k=>reading[k]-target[k];
  const cm=Math.hypot(d('x'),d('y'),d('z'));
  const degrees=Math.max(...['yaw','pitch','roll'].map(k=>Math.abs((d(k)%360+540)%360-180)));
  const mm=Math.abs(d('lens'));
  return {cm,degrees,mm,within:cm<=1&&degrees<=.1&&mm<=.1};
}

// A conservative, literal text check. No parsing, execution or rewriting
// of Blueprint code. Never include a source line or path in the result.
function literal(line,index){
  const number=/(?<![\w.+-])[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?(?![\w.])/gu;
  for(const match of line.matchAll(number)){
    const end=match.index+match[0].length;
    if(match.index<=index&&index<=end&&Number.isFinite(Number(match[0])))
      return {offset:match.index,end,n:Number(match[0])};
  }
}

export function graphProof(before,after,reopened,restored){
  const fail=()=>{throw new Error('Keep the same text export and change one standalone number on a single line.');};
  for(const raw of [before,after,reopened,restored]){
    if(raw===undefined)continue;
    if(typeof raw!=='string'||!raw.trim()||raw.length>524288||raw.includes('\0'))fail();
  }
  if(!before||!after||before===after)fail();
  let i=0;
  while(i<before.length&&before[i]===after[i])i++;
  const start=before.lastIndexOf('\n',i-1)+1;
  const line=v=>v.slice(start,v.indexOf('\n',start)===-1?v.length:v.indexOf('\n',start));
  const a=literal(line(before),i-start),b=literal(line(after),i-start);
  if(!a||!b||a.n===b.n||a.offset!==b.offset||before.slice(start+a.end)!==after.slice(start+b.end))fail();
  return {line:before.slice(0,start).split('\n').length,before:a.n,after:b.n,
    readback:reopened===undefined?null:reopened===after,restored:restored===undefined?null:restored===before};
}
