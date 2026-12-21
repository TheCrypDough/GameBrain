import { intersect,project } from './frame.mjs';
import { StudioError } from '../studio-fields.mjs';

const range=(n,max)=>Number.isFinite(n)&&n>=0&&n<=max;
const invalid=()=>new StudioError('Could not verify the printed marker results. Check the reconstruction tools.',422);

// A successful decode is only a candidate. Require all usable sightings to
// agree with a pair from distinct positions, including at least one other view.
function verify(report,id,group){
  const repeated=new Set(group.map(h=>h.index)).size!==group.length;
  if(repeated)return null;
  const hits=group.filter(h=>h.hamming===0&&h.edge>=10&&h.margin>=30)
    .map(({index,u,v})=>({index,u,v})).sort((a,b)=>a.index-b.index);
  if(hits.length<3)return null;
  let best;
  for(let i=0;i<hits.length;i++)for(let j=i+1;j<hits.length;j++){
    const pair=[hits[i],hits[j]];
    let match;
    try{match=intersect(report,pair);}catch{continue;}
    if(match.angle<6||match.error>2||best&&best.angle>=match.angle)continue;
    let error=0;
    for(const h of hits){
      const p=project(report,match.point,h.index);
      error=p?Math.max(error,Math.hypot(report.width*(p.u-h.u),report.height*(p.v-h.v))):Infinity;
      if(error>3)break;
    }
    if(error<=3)best={pair,angle:match.angle,error};
  }
  if(!best)return null;
  return {id,pair:best.pair,views:hits.length,error:best.error};
}

export function readTargets(report,rows){
  const poses=new Set(report.poses.map(p=>p.index)),groups=new Map();
  if(!Array.isArray(rows)||rows.length>32*poses.size)throw invalid();
  for(const row of rows){
    const {id,index,u,v,edge,margin,hamming}=row??{};
    if(!poses.has(index)||!Number.isInteger(id)||!range(id,586)||!range(u,1)||!range(v,1)||
       !range(edge,Math.hypot(report.width,report.height))||!range(margin,512)||
       !Number.isInteger(hamming)||!range(hamming,36))throw invalid();
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id).push(row);
  }
  const targets=[];
  for(const [id,group] of groups){
    const candidate=verify(report,id,group);
    if(candidate)targets.push(candidate);
  }
  targets.sort((a,b)=>a.id-b.id);
  return {targets,skipped:groups.size-targets.length};
}

const moved=()=>new StudioError('Reopen the camera pass and check the pinned photos and captions.',409);

export function markerInputs(places,p,place,capture,{digest,cleared}){
  if(cleared!=='yes')throw new StudioError('Confirm permission to look for printed markers on this host.');
  const source=places.reconstruction.get(p,place,capture);
  if(!source.pinned||source.digest!==digest)throw moved();
  const images=new Map(places.pictures(p,place).map(v=>[v.version,v]));
  const pins=[];
  for(const {index} of source.report.poses){
    const {version,sha256,revision}=source.sources[index],image=images.get(version);
    if(!image?.pinned||image.sha256!==sha256||image.revision!==revision||image.role==='plan')throw moved();
    pins[index]={...image,id:version};
  }
  return {source,pins};
}
