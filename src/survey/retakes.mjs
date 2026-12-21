// One character per cell in the 16:9 picture. '2' indicates two or
// more separated angles. '-' means no centre to test, not a black pixel.
export const columns=12,rows=9,area=columns*rows;
export const reverse=pose=>({...pose,heading:(pose.heading+180)%360,height:1.63,pitch:0,fov:72});

export function tally(grid){
  const t={empty:0,missing:0,single:0,multiple:0};
  for(const cell of grid){
    if(cell==='-')t.empty++;
    else if(cell==='0')t.missing++;
    else if(cell==='1')t.single++;
    else t.multiple++;
  }
  return t;
}
export function average(grids){
  const t=tally(grids.join(''));
  return Math.round(t.multiple*10/grids.length)/10;
}
export function section(grid){
  const shortfalls=new Array(9).fill(0);
  for(let i=0;i<area;i++){
    const q=Math.floor(i/(columns*3))*3+Math.floor(i%columns/4);
    shortfalls[q]+=grid[i]==='2'?0:grid[i]==='1'?1:2;
  }
  const max=Math.max(...shortfalls);
  if(!max)return 'edges';
  if(shortfalls.filter(v=>v===max).length>4)return 'whole view';
  return ['top left','top centre','top right','middle left','centre','middle right','lower left','lower centre','lower right'][shortfalls.indexOf(max)];
}
function priority(list){
  return list.map((grid,index)=>{
    const counts=tally(grid);
    const score=2*(counts.empty+counts.missing)+counts.single;
    return {index,counts,score,region:section(grid)};
  }).sort((a,b)=>b.score-a.score||Math.abs(a.index-list.length/2)-Math.abs(b.index-list.length/2));
}

// Prefer two different stretches of a move to two adjacent frames of
// the very same gap. In a perfectly covered pass still offer a spot check.
export function selection(report,path){
  const picks=[];
  for(const side of ['film','back']){
    const ranked=priority(report[side]);
    const first=ranked[0];
    const pose=i=>side==='film'?path[i]:reverse(path[i]);
    const a=pose(first.index);
    picks.push({...first,side,pose:a});
    const second=ranked.find(v=>{
      const b=pose(v.index);
      return v.score>=area*.35&&Math.abs(first.index-v.index)>=12&&
        (Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)>=1.5||
         Math.abs((b.heading-a.heading+540)%360-180)>=35||Math.abs(a.pitch-b.pitch)>=35);
    });
    if(second)picks.push({...second,side,pose:pose(second.index)});
  }
  return picks.sort((a,b)=>b.score-a.score);
}

export function shotList(report,path,version,standing){
  const spots=selection(report,path);
  const lines=['GameBrain · Photo check · Layout v'+version+' · Private',
    'Review these views on the saved route. No source pictures are included.',
    'Only photograph places you can safely access with permission. Verify the view on site.',
    'Film frames start at 1. Look back faces the other way at eye height.',
    'Two candidate angles per 108 areas, averaged over '+path.length+' frames',
    'Film '+average(report.film)+' · Look back '+average(report.back),
    report.metric?'Metres in the local layout. Check a second measured span.':'Scale estimated. Local layout units are approximate.',
    '0° faces local north, 90° faces local east. East follows the line from floor mark A to B.'];
  for(const [i,spot] of spots.entries()){
    const {index,side,pose,region,counts}=spot;
    lines.push('',String(i+1)+'. '+(side==='film'?'Film':'Look back')+' · Frame '+(index+1)+' · '+region,
      'At '+pose.east.toFixed(2)+' E, '+pose.north.toFixed(2)+' N · height '+pose.height.toFixed(2)+
        ' · facing '+Math.round(pose.heading)%360+'° · tilt '+Math.round(pose.pitch)+'° · lens '+Math.round(pose.fov)+'° horizontal',
      counts.empty+' empty · '+counts.missing+' without a close angle · '+counts.single+' with one direction',
      standing(pose)?'Standing point clear in the drawing. Verify the real position.':
        'Standing point blocked in the drawing. Choose another position and check the route.',
      counts.empty>=counts.missing+counts.single?'Check for sky or a blank surface before collecting more photos.':
        'Compare edges and highlights against the original views.');
  }
  lines.push('','Keep the lens and crop fixed. Include one sharp detail from three positions.',
    'If permitted, find a wider viewpoint and take two overlapping side views.',
    'Keep the first set. Solve again, recheck scale and compare the same frames in both directions.');
  return lines.join('\n')+'\n';
}
