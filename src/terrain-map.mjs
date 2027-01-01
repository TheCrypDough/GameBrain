import {localPoint} from './earth-tracking.mjs';

export const terrainLimits={offset:50_000,minSpan:16,maxSpan:20_000};

// Use the pinned scene's east/north axes and its ground origin. A trailing
// animation key can never expand the region for the rendered frames.
export function flightPlan(track){
  const place=row=>localPoint(track,row.position).slice(0,2);
  const route=track.frames.slice(0,track.numFrames).map(place);
  const marks=track.markers.map(row=>({name:row.name,point:place(row)}));
  return {route,marks};
}

function bounds(points){
  let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
  for(const [x,y] of points){
    left=Math.min(x,left);right=Math.max(x,right);
    bottom=Math.min(y,bottom);top=Math.max(y,top);
  }
  return {left,right,bottom,top};
}

const {offset,minSpan,maxSpan}=terrainLimits;
const close=x=>Math.round(x*1e9)/1e9;
const inside=(n,a,b)=>n>=a-1e-7&&n<=b+1e-7;
const tileCount=n=>Number.isInteger(n)&&n>=1&&n<=4;

function gridSize({span,cols,rows}){
  if(!Number.isFinite(span)||span<minSpan||span>maxSpan||!tileCount(cols)||!tileCount(rows))
    throw Error('Choose a tile width from 16 to 20,000 m and one to four rows and columns.');
  return [span*cols,span*rows];
}

export function measureFlight({route,marks},grid){
  const [w,h]=gridSize(grid),{west,south}=grid;
  const east=close(west+w),north=close(south+h);
  if(!Number.isFinite(west)||!Number.isFinite(south)||west< -offset||south< -offset||east>offset||north>offset)
    throw Error('Keep all four edges within 50 km of the origin.');
  const covers=([x,y])=>inside(x,west,east)&&inside(y,south,north);
  return {west,south,east,north,w,h,
    frames:route.reduce((n,p)=>n+Number(covers(p)),0),
    marked:marks.map(m=>covers(m.point)),covers};
}

// Center keeps tile size. Fit includes the path and the chosen point, with
// a little breathing room where possible. Never increase the tile count.
export function placeFlight(points,grid,fit=false){
  const {cols,rows}=grid;
  gridSize(grid);
  if(!points.length)throw Error('Choose a point on the flight.');
  const {left,right,bottom,top}=bounds(points);
  if(![left,right,bottom,top].every(n=>inside(n,-offset,offset)))
    throw Error('This point is more than 50 km from the origin. Use a closer camera origin or a shorter flight.');
  const required=Math.max((right-left)/cols,(top-bottom)/rows);
  if(required>maxSpan+1e-7)
    throw Error('This flight needs more tiles. Increase columns or rows, or center one part of the shot.');
  const span=fit?Math.min(maxSpan,Math.max(minSpan,Math.ceil(required*11/10-1e-7))):grid.span;
  const edge=(a,b,count)=>close(Math.max(-offset,Math.min(offset-count*span,(a+b-count*span)/2)));
  return {west:edge(left,right,cols),south:edge(bottom,top,rows),span};
}

export function plotFlight(canvas,flight,grid,area,frame,mark){
  const {route,marks}=flight;
  const here=route[frame],point=marks[mark]?.point;
  const corners=area?[[area.west,area.south],[area.east,area.north]]:[];
  const {left,right,bottom,top}=bounds([...route,...corners,...(point?[point]:[])]);
  const ctx=canvas.getContext('2d'),{width:w,height:h}=canvas;
  const scale=Math.min((w-100)/Math.max(10,right-left),(h-100)/Math.max(10,top-bottom));
  const project=([x,y])=>[w/2+(x-(left+right)/2)*scale,h/2-(y-(top+bottom)/2)*scale];
  ctx.fillStyle='#102326';ctx.fillRect(0,0,w,h);
  ctx.fillStyle='#d6e8e7';ctx.font='bold 24px system-ui';ctx.fillText('N ↑',w-68,33);
  if(area){
    const [x,y]=project(corners[0]),side=grid.span*scale;
    ctx.fillStyle='#203e42';ctx.strokeStyle='#91aeb2';ctx.lineWidth=2;
    ctx.fillRect(x,y,area.w*scale,-area.h*scale);
    for(let i=0;i<grid.cols;i++)for(let j=0;j<grid.rows;j++)
      ctx.strokeRect(x+i*side,y-j*side,side,-side);
  }
  ctx.beginPath();
  for(const p of route)ctx.lineTo(...project(p));
  ctx.strokeStyle='#83dfd6';ctx.lineWidth=5;ctx.lineJoin='round';ctx.stroke();
  const dot=(p,color,r)=>{
    ctx.beginPath();ctx.arc(...project(p),r,0,2*Math.PI);
    ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#102326';ctx.lineWidth=2;ctx.stroke();
  };
  for(const m of marks){
    const [x,y]=project(m.point);
    if(x>18&&x<w-18&&y>35&&y<h-35)dot(m.point,'#fff5d9',6);
  }
  if(point)dot(point,'#ffcf76',16);
  dot(here,'#83dfd6',10);
  const length=10**Math.floor(Math.log10(180/scale));
  ctx.fillStyle='#d6e8e7';ctx.fillRect(22,h-24,length*scale,3);
  ctx.fillText(length>=1000?length/1000+' km':length+' m',36+length*scale,h-15);
}
