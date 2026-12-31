import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';

const fail=()=>new StudioError('The motion result does not match this shot. Choose a detailed part of the picture and try again.',409);
function valid(value){if(!value)throw fail()}
const round=value=>Math.round(value*1000)/1000;
const unit=value=>Number.isFinite(value)&&value>=0&&value<=1;

// Report unsupported or weak matches as gaps. A weak estimate must not
// become a clickable target, even if the engine supplied coordinates.
export function followPoints(data,range,[width,height]){
  const {first,mark,frames,roi}=range;
  valid(data?.version===1&&data.model==='translation'&&data.width===width&&data.height===height&&
    data.from===0&&data.to===frames&&(data.reference??0)===mark-first&&
    [data.roi?.x,data.roi?.y,data.roi?.w,data.roi?.h].every((n,i)=>n===roi[i])&&
    Array.isArray(data.frames)&&data.frames.length===frames);
  return data.frames.map((row,i)=>{
    valid(row?.frame===i&&unit(row.confidence)&&Number.isSafeInteger(row.matches)&&row.matches>=0&&
      Number.isSafeInteger(row.inliers)&&row.inliers>=0&&row.inliers<=row.matches);
    if(row.status!=='tracked'||row.inliers<3||row.confidence<.5)return null;
    const {x,y}=row.center??{};
    valid(Number.isFinite(x)&&Number.isFinite(y));
    if(x<0||y<0||x>=width||y>=height)return null;
    if(i===mark-first)valid(Math.abs(x-(roi[0]+roi[2]/2))<1&&Math.abs(y-(roi[1]+roi[3]/2))<1);
    return {x:round(x),y:round(y),confidence:round(row.confidence)};
  });
}

export async function followDetail({command,project,range,handle,receipt}){
  const {first,mark,frames,fps,roi}=range;
  if(receipt.bytes>24*1024*1024)throw new StudioError('The tracking clip exceeds 24 MiB. Use a shorter shot.',409);
  const result=await command(['track','--input','review.mp4','--from','0','--to',String(frames),
    '--reference',String(mark-first),'--roi',roi.join(','),'--model','translation']);
  const points=followPoints(result,range,project.size);
  return readMotion(range,project.size,points,handle,receipt);
}

export async function readMotion({first,mark,frames,fps,roi},[width,height],points,handle,receipt){
  const bytes=await handle.readFile();
  valid(receipt.bytes===bytes.length);

  const track={first,mark,frames,fps,width,height,roi,points,
    digest:createHash('sha256').update(bytes).digest('hex')};
  return {...track,proof:createHash('sha256').update(JSON.stringify(track)).digest('hex'),movie:bytes.toString('base64')};
}
