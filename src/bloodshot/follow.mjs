import {createHash} from 'node:crypto';
import {surfaceTrack} from './surface.mjs';
import {StudioError} from '../studio-fields.mjs';

const fail=()=>new StudioError('The motion result does not match this shot. Choose a detailed part of the picture and try again.',409);
function valid(value){if(!value)throw fail()}
const round=value=>Math.round(value*1000)/1000;
const unit=value=>Number.isFinite(value)&&value>=0&&value<=1;

const methods={follow:'translation',turn:'similarity',plane:'homography'};

// A turn solve can move with rotation and scale. A plane needs four
// correspondences. Neither can turn an unobserved frame into a match.
export function followPoints(data,range,[width,height],method='follow'){
  const {first,mark,frames,roi}=range;
  valid(Object.hasOwn(methods,method)&&data?.version===1&&data.model===methods[method]&&data.width===width&&data.height===height&&
    data.from===0&&data.to===frames&&(data.reference??0)===mark-first&&
    [data.roi?.x,data.roi?.y,data.roi?.w,data.roi?.h].every((n,i)=>n===roi[i])&&
    Array.isArray(data.frames)&&data.frames.length===frames);
  return data.frames.map((row,i)=>{
    valid(row?.frame===i&&unit(row.confidence)&&Number.isSafeInteger(row.matches)&&row.matches>=0&&
      Number.isSafeInteger(row.inliers)&&row.inliers>=0&&row.inliers<=row.matches);
    if(row.status!=='tracked'||row.inliers<(method==='plane'?4:3)||row.confidence<.5)return null;
    const {x,y}=row.center??{};
    valid(Number.isFinite(x)&&Number.isFinite(y));
    if(x<0||y<0||x>=width||y>=height||round(x)>=width||round(y)>=height)return null;
    if(i===mark-first)valid(Math.abs(x-(roi[0]+roi[2]/2))<1&&Math.abs(y-(roi[1]+roi[3]/2))<1);
    return {x:round(x),y:round(y),confidence:round(row.confidence)};
  });
}

export async function followDetail({command,project,range,handle,receipt}){
  const {first,mark,frames,roi,method='follow'}=range;
  if(receipt.bytes>24*1024*1024)throw new StudioError('The tracking clip exceeds 24 MiB. Use a shorter shot.',409);
  if(method==='surface'){
    if(roi[2]<128||roi[3]<128)throw new StudioError('Use a video at least 129 pixels wide and high for artwork.',409);
    const raw=await command(['track','--input','review.mp4','--from','0','--to',String(frames),
      '--reference',String(mark-first),'--roi',roi.join(','),'--model','surface','--grid','5']);
    const mesh=surfaceTrack(raw,range,project.size);
    const {digest,movie}=await clipData(handle,receipt);
    const track={method,first,mark,frames,fps:range.fps,roi,mesh,digest};
    return {...track,movie,proof:createHash('sha256').update(JSON.stringify(track)).digest('hex')};
  }
  const solve=async key=>{
    valid(Object.hasOwn(methods,key));
    const result=await command(['track','--input','review.mp4','--from','0','--to',String(frames),
      '--reference',String(mark-first),'--roi',roi.join(','),'--model',methods[key]]);
    return followPoints(result,range,project.size,key);
  };
  if(method!=='compare')return readMotion(range,project.size,await solve(method),handle,receipt,method);
  // Run the passes one at a time on the same short clip. The client receives
  // one movie. Saving reruns only the selected pass with that pass's proof.
  const passes=[];
  for(const key of Object.keys(methods))passes.push([key,await solve(key)]);
  const {digest,movie}=await clipData(handle,receipt);
  const paths=passes.map(([key,points])=>motion(range,project.size,points,digest,key));
  return {movie,paths};
}

async function clipData(handle,receipt){
  const bytes=await handle.readFile();
  valid(receipt.bytes===bytes.length);
  return {digest:createHash('sha256').update(bytes).digest('hex'),movie:bytes.toString('base64')};
}

function motion({first,mark,frames,fps,roi},[width,height],points,digest,method){
  // Preserve existing translation and stationary receipts.
  const track={first,mark,frames,fps,width,height,roi,points,digest,...method&&method!=='follow'&&{method}};
  return {...track,proof:createHash('sha256').update(JSON.stringify(track)).digest('hex')};
}

export async function readMotion(range,size,points,handle,receipt,method){
  const {digest,movie}=await clipData(handle,receipt);
  return {...motion(range,size,points,digest,method),movie};
}
