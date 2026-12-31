import {StudioError} from '../studio-fields.mjs';

const reasons=new Set(['weak_support','planar_degenerate','planar_fold','texture','singular','fold']);
const unit=n=>Number.isFinite(n)&&n>=0&&n<=1;
const vertices=v=>Array.isArray(v)&&v.length===25&&v.every(p=>Array.isArray(p)&&p.length===2&&
  p.every(n=>Number.isFinite(n)&&Math.abs(n)<=65536));
const area=([x,y],[a,b],[c,d])=>(a-x)*(d-y)-(b-y)*(c-x);
function check(ok){
  if(!ok)throw new StudioError('The surface did not match the selected patch. Choose a clearer reference picture.',409);
}

// Bloodshot 0.1.1 returns a regular 5 × 5 grid on the reference picture.
// Keep all vertices in encoded pixel coordinates. A gap is never a hold.
export function surfaceTrack(value,{first,mark,frames,roi},[width,height]){
  const {grid,frames:rows}=value??{};
  const ref=mark-first;
  check(value?.version===1&&value.model==='surface'&&value.from===0&&value.to===frames&&
    value.width===width&&value.height===height&&value.reference_frame===ref&&ref>=0&&ref<frames&&
    grid?.cols===5&&grid.rows===5&&grid.order==='row_major_top_down'&&grid.diagonal==='tl_br'&&
    grid.coordinates==='pixel_centers_0_based'&&vertices(grid.reference)&&Array.isArray(rows)&&rows.length===frames);
  const [x,y,w,h]=roi;
  check(grid.reference.every(([a,b],i)=>Math.abs(a-x-(i%5)*w/4)<.001&&Math.abs(b-y-Math.floor(i/5)*h/4)<.001));
  const pictures=rows.map((row,i)=>{
    const {frame,status,reason,vertices:points,confidence,matches,inliers,support,min_area_ratio}=row??{};
    check(frame===i&&Array.isArray(confidence)&&confidence.length===25&&confidence.every(unit)&&unit(support)&&
      Number.isInteger(matches)&&matches>=0&&matches<=384&&Number.isInteger(inliers)&&inliers>=0&&inliers<=matches);
    if(status==='lost'){
      check(i!==ref&&points===null&&reasons.has(reason)&&min_area_ratio===null&&confidence.every(n=>n===0));
    }else{
      check(status===(i===ref?'reference':'tracked')&&reason===null&&vertices(points)&&Number.isFinite(min_area_ratio)&&min_area_ratio>=.14);
      if(i===ref)check(points.every(([a,b],j)=>a===grid.reference[j][0]&&b===grid.reference[j][1]));
      for(let j=0;j<20;j++)if(j%5!==4){
        check(area(points[j],points[j+1],points[j+6])>0&&area(points[j],points[j+6],points[j+5])>0);
      }
    }
    return {frame,status,reason,vertices:points,confidence,matches,inliers,support,min_area_ratio};
  });
  return {version:1,model:'surface',width,height,from:0,to:frames,reference_frame:ref,
    grid:{cols:5,rows:5,coordinates:grid.coordinates,order:grid.order,diagonal:grid.diagonal,reference:grid.reference},frames:pictures};
}
