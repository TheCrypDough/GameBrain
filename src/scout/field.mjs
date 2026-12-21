// Triangle lists use the scene kit's east, up, south axes. Sample the same face
// we draw. A bilinear heightmap sampler can put a foot above a triangle edge.
const side = 64;
export const triangleBudget = 350_000;
const clamp = n => Math.min(side - 1, Math.max(0, Math.floor(n)));
export function groundField(scene) {
  const {west, east, north, south} = scene.bounds;
  if (![west,east,north,south].every(Number.isFinite) || west>=east || south>=north)
    throw new Error('Choose a valid survey area.');
  const col = x => clamp((x-west)*side/(east-west));
  const row = n => clamp((north-n)*side/(north-south));
  const contains = (x,n) => x>=west && x<=east && n>=south && n<=north;
  let low = Infinity, high = -Infinity, cost = 0;
  function index(vertices) {
    const buckets = Array.from({length:side*side},()=>[]);
    for (let i=0; i<vertices.length; i+=9) {
      const x=vertices[i], b=vertices[i+3], c=vertices[i+6];
      const y=-vertices[i+2], u=-vertices[i+5], v=-vertices[i+8];
      low=Math.min(low,vertices[i+1],vertices[i+4],vertices[i+7]);
      high=Math.max(high,vertices[i+1],vertices[i+4],vertices[i+7]);
      if (Math.abs((b-x)*(v-y)-(c-x)*(u-y))<1e-10) continue;
      const first=col(Math.min(x,b,c)), last=col(Math.max(x,b,c));
      const top=row(Math.max(y,u,v)), bottom=row(Math.min(y,u,v));
      cost+=(last-first+1)*(bottom-top+1);
      if (cost>3_000_000) throw new Error('Choose a smaller district for this walk.');
      for (let r=top;r<=bottom;r++) for (let k=first;k<=last;k++) buckets[r*side+k].push(i);
    }
    return (x,n) => {
      if (!contains(x,n)) return NaN;
      let level=-Infinity;
      for (const i of buckets[row(n)*side+col(x)]) {
        const a=vertices[i], z=vertices[i+2], h=vertices[i+1];
        const bx=vertices[i+3]-a, bz=vertices[i+5]-z;
        const cx=vertices[i+6]-a, cz=vertices[i+8]-z;
        const det=bx*cz-cx*bz;
        const u=((x-a)*cz+(n+z)*cx)/det;
        const v=(-(n+z)*bx-(x-a)*bz)/det;
        if (u>=-1e-6 && v>=-1e-6 && u+v<=1.000001)
          level=Math.max(level,h+(vertices[i+4]-h)*u+(vertices[i+7]-h)*v);
      }
      return level;
    };
  }
  if ([scene.terrain,scene.city,scene.street].some(vertices=>vertices.length%9 || !vertices.every(Number.isFinite)) ||
      !scene.terrain.length || (scene.terrain.length+scene.city.length+scene.street.length)/9>triangleBudget)
    throw new Error('Choose a smaller terrain or city kit.');
  const terrain=index(scene.terrain), paved=index(scene.street), roof=index(scene.city);
  function ground(x,n) {
    const h=terrain(x,n);
    return Number.isFinite(h) ? Math.max(h,paved(x,n)) : NaN;
  }
  function clear(x,n,up) {
    const base=ground(x,n);
    return Number.isFinite(base) && up>=base+.15 && up>roof(x,n)+.15;
  }
  // A conservative walking footprint. A projecting roof is treated as solid
  // down to the ground. This is a rehearsal, not an authored navigation mesh.
  function walk(x,n) {
    const level=ground(x,n);
    if (!Number.isFinite(level)) return NaN;
    for (const [a,b] of [[0,0],[.28,0],[-.28,0],[0,.28],[0,-.28]]) {
      const h=ground(x+a,n+b);
      if (!Number.isFinite(h) || Math.abs(h-level)>.28 || roof(x+a,n+b)>h) return NaN;
    }
    return level;
  }
  return {bounds:scene.bounds,low,high,ground,walk,roof,clear};
}

export function moveFoot(field, pose, forward, right) {
  const angle=pose.heading*Math.PI/180;
  const dx=forward*Math.sin(angle)+right*Math.cos(angle);
  const dn=forward*Math.cos(angle)-right*Math.sin(angle);
  const steps=Math.ceil(Math.hypot(dx,dn)/.1);
  let at=pose;
  for (let i=0;i<steps;i++) {
    const east=at.east+dx/steps, north=at.north+dn/steps;
    const floor=field.walk(east,north);
    if (!Number.isFinite(floor) || Math.abs(floor+1.65-at.up)>.19) break;
    at={...at,east,north,up:floor+1.65};
  }
  return at;
}
