import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {regularFile} from '../studio-files.mjs';
import {inspectMedia} from '../inspect-media.mjs';
import {StudioError,required} from '../studio-fields.mjs';
import {runPreviewCommand} from './preview.mjs';
import {editPositions} from './detail-store.mjs';
import {compose,formats} from './reframe.mjs';

const invalid=()=>new StudioError('Check the camera path, format and zoom. The shot needs at least one position.');
const changed=()=>new StudioError('The composition changed. Render and review it again before pinning.',409);
const failed=()=>new StudioError('Could not render this composition. Check FFmpeg, the shot and available disk space.',409);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const limit=24*1024*1024;

function requested(value,track){
  let data;
  try{data=JSON.parse(value)}catch{throw invalid()}
  if(!data||typeof data!=='object'||typeof data.ratio!=='string'||!['silent','source'].includes(data.sound))throw invalid();
  const {ratio,zoom,camera,anchor,sound,pin}=data;
  const path=editPositions(data,track);
  const points=path.map((p,i)=>p===false?track.points[i]:p&&{x:p[0],y:p[1],source:p[2]});
  const plan=compose(track,points,{ratio,zoom,camera,anchor});
  if(!plan)throw invalid();
  const title=pin===undefined?'':required(data.title,'Shot title',80);
  if(!title.isWellFormed()||/[\u0000-\u001f\u007f]/u.test(title))throw invalid();
  return {settings:{ratio,zoom,camera,anchor,sound,path},plan,pin,title};
}

// Only bounded even pixel offsets reach FFmpeg. Use frame numbers, not
// rounded times. A balanced sum keeps the parser shallow on longer moves.
function expression(moves,axis){
  const steps=[String(moves[0][axis])];
  for(let i=1;i<moves.length;i++){
    const delta=moves[i][axis]-moves[i-1][axis];
    if(delta)steps.push('('+delta+')*gte(n,'+i+')');
  }
  const sum=(a,b)=>{
    if(a+1===b)return steps[a];
    const mid=Math.floor((a+b)/2);
    return '('+sum(a,mid)+'+'+sum(mid,b)+')';
  };
  return sum(0,steps.length);
}

async function render(dir,ffmpeg,signal,{frames,fps},plan,keepSound){
  const {width,height,moves}=plan;
  const file=join(dir,'composition.mp4');
  const crop="crop="+width+":"+height+":'"+expression(moves,0)+"':'"+expression(moves,1)+"',setsar=1";
  const audio=keepSound?['-map','0:a:0?','-c:a','copy']:['-an'];
  const args=['-nostdin','-v','error','-xerror','-n','-protocol_whitelist','file','-format_whitelist','mov',
    '-threads','2','-filter_threads','1','-i','review.mp4','-map','0:v:0',...audio,'-sn','-dn','-map_metadata','-1',
    '-map_metadata:s','-1','-map_chapters','-1','-vf',crop,'-c:v','libx264','-threads','2','-preset','veryfast','-pix_fmt','yuv420p',
    '-crf','17','-fs',String(limit),'-movflags','+faststart',file];
  try{
    await runPreviewCommand({executable:ffmpeg},dir,args,signal,60000);
    const {streams}=await inspectMedia(file,{formatWhitelist:'mov'});
    const [v,a]=streams;
    const [n,d]=(v?.frameRate??'').split('/').map(Number);
    if(v?.type!=='video'||v.width!==width||v.height!==height||v.codec!=='h264'||v.frameCount!==frames||
      n/d!==fps||streams.length>2||a&&(!keepSound||a.type!=='audio'||a.codec!=='aac'))throw failed();
    const {handle,info}=await regularFile(file);
    try{
      if(info.size<=0||info.size>=limit)throw failed();
      const bytes=await handle.readFile();
      if(bytes.length!==info.size)throw failed();
      return {bytes,sound:!!a};
    }finally{await handle.close()}
  }catch{throw failed()}
}

export async function reframe({dir,ffmpeg,signal,reading,source,value,p,library,libraryFiles,current}){
  const {settings,plan,pin,title}=requested(value,reading);
  const {width,height}=plan;
  const {bytes,sound}=await render(dir,ffmpeg,signal,reading,plan,settings.sound==='source');
  current();
  const digest=hash(bytes);
  const proof=hash(JSON.stringify([source,reading.proof,settings,digest]));
  if(pin===undefined)return {movie:bytes.toString('base64'),width,height,frames:reading.frames,fps:reading.fps,sound,proof};
  if(pin!==proof)throw changed();
  const [x,y,label]=formats[settings.ratio];
  const info={title,label:label+' · '+x+':'+y+' · '+width+'×'+height+' · '+(sound?'clip sound':'silent'),
    tool:'GameBrain · Reframe',credit:'Source version '+source,
    rights:'Private crop. Check the original picture and sound permissions before sharing.'};
  const [entry]=await libraryFiles.retainGeneratedSet([{filename:'reframed.mp4',bytes}],([file])=>{
    current();
    if(file.sha256!==digest||file.preview!=='video/mp4')throw changed();
    return [library.saveReframe(p,info,file,current)];
  });
  current();
  await libraryFiles.verify(library.version(entry.assetId,entry.versionId));
  current();
  return {link:'/studio/library/assets/'+entry.assetId+'#version-'+entry.versionId};
}
