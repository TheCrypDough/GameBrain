// One metre is one scene unit. X points east, Y up. Distance d runs
// north from the lower gate, so a scene point has z = 32 - d.
export const example = Object.freeze({ name: 'Lantern Lane', seed: 23, first: 2, middle: -3, last: 2,
  width: 7, rise: 3, time: 'sunset', pack: 'port' });
export const packs = { port: 'Harbor plaster', spice: 'Spice market', jade: 'Jade roofs' };
export const times = { morning: 'First boats', sunset: 'Golden hour', blue: 'Lantern hour' };
export const ranges = { seed: [1,99999], first: [-6,6], middle: [-6,6], last: [-6,6], width: [5,10], rise: [0,5] };
export const lanes = [0,16,32,48,64];
export const shots = [
  { name: 'Through the gate', start: 0, end: 72 },
  { name: 'Follow the lamps', start: 72, end: 156 },
  { name: 'Around the bend', start: 156, end: 228 },
  { name: 'Above the harbor', start: 228, end: 288 }
];
export const clamp = (x,a,b) => Math.max(a,Math.min(b,x));
export const ease = x => clamp(x,0,1) ** 2 * (3 - 2 * clamp(x,0,1));
const mix = (a,b,t) => a + (b-a)*t;

export function street(input) {
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  if (!name || name.length > 52 || /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(name)) throw Error('Give the street a one-line name of up to 52 characters.');
  const value = { name };
  for (const [key,[a,b]] of Object.entries(ranges)) {
    const raw = input[key];
    const n = typeof raw === 'string' && /^-?\d{1,5}$/u.test(raw) ? Number(raw) : raw;
    if (!Number.isInteger(n) || n < a || n > b) throw Error('Check ' + key + '. Use a whole number between ' + a + ' and ' + b + '.');
    value[key] = n;
  }
  if (typeof input.time !== 'string' || !Object.hasOwn(times,input.time) ||
      typeof input.pack !== 'string' || !Object.hasOwn(packs,input.pack)) throw Error('Select a local lighting setup and building kit.');
  return { ...value, time: input.time, pack: input.pack };
}

export function random(seed) {
  let v = seed >>> 0;
  return () => ((v = (Math.imul(v,1664525)+1013904223) >>> 0) / 4294967296);
}

function spline(points,i,t) {
  const a = points[i], b = points[i+1], before = points[i-1] ?? a, after = points[i+2] ?? b;
  const m = (b-before)*0.5, n = (after-a)*0.5;
  return mix(a,b,ease(t)) + t*(1-t)*((1-t)*m-t*n);
}

// Sample the centre once. Every query, mesh edge and collision check uses
// this very same half-metre polyline, including on the playable build.
function sample(points,d) {
  const u = clamp(d*2,0,points.length-1), at = Math.floor(u);
  return mix(points[at],points[at+1] ?? points[at],u-at);
}
export const road = (set,d) => sample(set.spine,d);
export const floorAt = (set,d) => sample(set.heights,d);
export const xyz = (set,x,h,d) => [x,floorAt(set,d)+h,32-d];

export function layout(input) {
  const config = street(input);
  const { seed,first,middle,last,width,rise } = config;
  const points = [0,first,middle,last,0], spine = [], heights = [];
  for (let j=0;j<=128;j++) {
    const at = Math.min(3,Math.floor(j/32)), d = j/2;
    spine.push(spline(points,at,j/32-at));
    // One reversible raised headland. Keep the existing plain underneath.
    heights.push(Math.max(0,rise*ease((d-40)/24)));
  }
  const set = { config, spine, heights, lots: [], stars: [], tower: { x:0, d:71, y:rise } };
  for (let i=0;i<7;i++) for (const side of [-1,1]) {
    const id = (side===1 ? 'E' : 'W') + (i+1), d = i*8+4;
    const rng = random(seed*101+7919*(i*2+side+2));
    const depth = 5.6 + Math.round(rng()*12)/10, size = 6.8+Math.round(rng()*5)/10;
    const edge = Math.max(...spine.slice(i*16,i*16+17).map(x => side*x));
    const front = side*(edge+width/2+1.85);
    const floors = i === 6 ? 2 : 2+Math.floor(rng()*3);
    set.lots.push({ id, side, d, x:front+side*depth/2, front, depth, size,
      y:floorAt(set,d), floors, paint:Math.floor(rng()*7), roof:Math.floor(rng()*4),
      balcony:rng()>.4, awning:rng()>.28, shop:(i+(side===1?1:0))%4 });
  }
  set.props=set.lots.map((lot,i)=>({
    x:lot.front-lot.side*.81, d:lot.d+(lot.shop%2===0?2.66:-2.66),
    radius:.48, kind:['fruit','citrus','herbs','barrel'][(lot.shop+Math.floor(i/4))%4], lot:lot.id
  }));
  for (const [i,d] of [13,32,51].entries()) {
    const side = i%2===0 ? -1 : 1;
    set.stars.push({ id:i, d, x:road(set,d)+side*width*.28, side });
  }
  return set;
}

export function changes(before,after) {
  const moved = after.lots.filter((lot,i) => Math.abs(lot.x-before.lots[i].x)>.0001 || lot.y!==before.lots[i].y);
  const locked = ['x','d'].every(key => before.tower[key]===after.tower[key]);
  return { moved:moved.map(lot=>lot.id), locked, lift:after.tower.y-before.tower.y };
}

export function blocks(set,x,d,r=.32) {
  if (!Number.isFinite(x+d) || d<0 || d>66 || Math.abs(x-road(set,d))>set.config.width/2+3.4) return true;
  return set.props.some(item=>Math.hypot(x-item.x,d-item.d)<item.radius+r) ||
    set.lots.some(lot => Math.abs(lot.x-x)<lot.depth/2+r+.15 && Math.abs(lot.d-d)<lot.size/2+r);
}

export const startWalk = () => ({ d:0, x:0, lit:[], done:false, steps:0 });
export function moveWalk(set,walk,forward,across,seconds) {
  if (walk.done || !(seconds>0) || !Number.isFinite(forward+across+seconds)) return;
  const dt=clamp(seconds,0,.08);
  // Step separately on the two axes to slide along walls. Forward travel
  // follows the street, leaving each lateral choice to the player.
  const count=Math.ceil(dt*90);
  for (let step=0;step<count;step++) {
    const inc=dt/count;
    const d=clamp(walk.d+clamp(forward,-1,1)*inc*5.8,0,66);
    const x=walk.x+road(set,d)-road(set,walk.d);
    if (!blocks(set,x,d)) {
      walk.steps+=Math.abs(walk.d-d);
      walk.d=d;
      walk.x=x;
    }
    const aim=walk.x+clamp(across,-1,1)*inc*4.4;
    if (!blocks(set,aim,walk.d)) walk.x=aim;
    for (const star of set.stars) {
      if (!walk.lit.includes(star.id) && Math.hypot(walk.x-star.x,walk.d-star.d)<1.05) walk.lit.push(star.id);
    }
    if (walk.lit.length===3 && walk.d>=63 && Math.abs(walk.x)<2.5) walk.done=true;
  }
}

export function camera(set,frame) {
  const f = clamp(Math.round(frame),0,287);
  const index = shots.findIndex(shot => f<shot.end), shot=shots[index];
  const u=(f-shot.start)/(shot.end-shot.start-1), t=mix(u,ease(u),.64);
  const position = (d,height,side=0) => xyz(set,road(set,d)+side,height,d);
  if(index===0) {
    const d=1+10*t;
    return { index,eye:position(d,4.6-2.5*t, .6-t),look:position(d+12,2.5),fov:61 };
  }
  if(index===1) {
    const d=14+16*t;
    return { index,eye:position(d,1.05+.73*t,-.64+.8*t),look:position(Math.min(33,d+8),1.5,.8*t),fov:57 };
  }
  if(index===2) {
    const d=36+t*12;
    return { index,eye:position(d,2.3-.85*t,.92-t),look:position(d+8,2.65,-.82),fov:58 };
  }
  return { index,eye:position(52+8*t,5.2+14*t,-1.1+1.6*t),look:xyz(set,0,10+t,71),fov:67 };
}

export function checkStreet(set) {
  let steps=0, clear=true, shotsClear=0;
  for (let i=0;i<=640;i++) {
    const d=i/10;
    steps++;
    for (const offset of [-1,0,1]) {
      if (blocks(set,road(set,d)+offset*set.config.width*.5,d)) clear=false;
    }
  }
  for(let i=0;i<288;i++) {
    const {eye}=camera(set,i);
    if(!blocks(set,eye[0],32-eye[2]) && eye[1]-floorAt(set,32-eye[2])>.5) shotsClear++;
  }
  const walk=startWalk();
  for(let i=0;i<900 && !walk.done;i++) {
    const target=set.stars.find(s=>s.d>=walk.d-1&&!walk.lit.includes(s.id));
    const offset=(target ? target.x-road(set,target.d) : 0)-(walk.x-road(set,walk.d));
    moveWalk(set,walk,1,clamp(12*offset,-1,1),1/60);
    if (blocks(set,walk.x,walk.d)) clear=false;
  }
  const solids=set.lots.filter(lot=>blocks(set,lot.x,lot.d)).length;
  return { clear:clear&&solids===set.lots.length&&shotsClear===288&&walk.done, arrived:walk.done, lit:walk.lit.length,
    steps, shots:shotsClear, solids };
}

export const lightPresets = {
  morning:[0xf1f3df,0x468fc1,0xe4f0ee,0xffdfaa,1.88,2.3,0x308394],
  sunset:[0xffcb90,0x6788b6,0xd2cce0,0xffb475,1.52,3.02,0x286e7f],
  blue:[0x776683,0x0c193e,0x749adc,0xa9c9ff,.87,1.3,0x142747]
};
