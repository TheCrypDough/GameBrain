// A small cloth study in head-local units. Advance at 120 Hz, record poses
// at 24 fps. Seeking and replay use the same samples regardless of GPU speed.
const { sin, cos, min, max, exp, PI, sqrt, abs } = Math;
const clamp = x => max(0,min(1,x));
const smooth = x => (x=clamp(x), x*x*(3-2*x));
const bell = (x,c,w) => exp(-(((x-c)/w)**2));
export const fps = 24;
export const firstBell = 16;
export const secondBell = 54;
export const endFrame = 144;
export const rest = 72;
export const shotLength = frame => frame === null ? endFrame : max(endFrame,frame + rest);
export const beat = f => f < firstBell ? 0 : f < secondBell ? 1 : 2;
export const age = (f,trigger) => trigger === null ? 0 : max(0,min(rest,f-trigger));

// The actor follows exactly the same animation under either camera. Lens
// distance changes for two seconds after that performance's turn. A waiting
// player holds the establishing frame for as long as they like.
const lenses = { wide:[11.3,1.68], medium:[8.6,1.98], close:[6.8,2.11], detail:[4.35,2.025] };
export function panelCamera(shot, frame, trigger, aspect, actorX) {
  const [distance,height]=lenses[shot.size];
  const eased=trigger===null ? 0 : smooth((frame-trigger)/(2*fps));
  const dolly=shot.move==='push' ? 1-eased : shot.move==='pull' ? eased : .5;
  const z=distance*(.91+.18*dolly);
  // The focal plane runs through the eyes. Anchor the subject horizontally
  // even as a dolly changes the width of the scene at that depth.
  const focus=shot.focus==='left' ? 1 : shot.focus==='right' ? -1 : 0;
  const aimX=actorX+focus*min(.16*aspect,.28)*2*(z-.48)*Math.tan(11*PI/180);
  const fraction=shot.move==='still'?0:eased;
  return {x:actorX-.08,y:height,z,aimX,aimY:height,aimZ:.48,fraction};
}

// Eyes lead the turn, shoulders follow. The character holds the final look.
export function motion(frame) {
  const s = min(rest,max(0,frame)) / fps;
  const step = smooth(s/.74);
  const ease = smooth((s-.08)/.95);
  const follow = smooth((s-.17)/.93);
  const turn = .98*step+.075*bell(s,.70,.21)-.21*ease;
  return {
    neck:-.47+turn,
    chest:-.115+.235*follow,
    dip:.026+.125*sin(step*PI)-.052*bell(s,.83,.23),
    tilt:.037-.058*step-.057*sin(step*PI),
    gaze:.049*bell(s,.14,.146),
    lid:1-.96*bell(s,.26,.063),
    gust:bell(s,.59,.36)*smooth(s/.32)+.23*bell(s,1.3,.22)
  };
}

// A front opening, rolled brim, side gussets and a flared yoke. Each row
// gives height, lateral and depth radii, center depth and half aperture.
const pattern = [
  [-.96,.44,.55,.12,0],[-.88,.565,.645,.075,3],[-.81,.655,.696,.045,8],
  [-.74,.715,.719,.05,15],[-.65,.736,.734,.066,23],[-.58,.786,.745,.075,29],
  [-.485,.791,.768,.098,35],[-.385,.816,.795,.09,40],[-.29,.85,.806,.09,42],
  [-.18,.855,.829,.084,43],[-.075,.856,.84,.082,43],[.03,.861,.855,.076,43],
  [.15,.858,.858,.077,43],[.27,.851,.87,.077,43],[.39,.846,.881,.084,42],
  [.51,.85,.892,.08,40],[.625,.856,.91,.062,37],[.715,.843,.917,.051,33],
  [.798,.829,.919,.035,27],[.862,.814,.921,.02,20],[.905,.803,.93,.01,12],
  [.932,.794,.94,0,6],[.944,.788,.943,-.004,0],[.992,.756,.896,-.024,0],
  [1.063,.701,.817,-.04,0],[1.137,.628,.711,-.057,0],[1.214,.536,.584,-.069,0],
  [1.279,.411,.445,-.07,0],[1.326,.268,.288,-.071,0],[1.356,.12,.137,-.071,0],
  [1.363,.0001,.0001,-.071,0]
];
export const columns = 39;
export const rows = pattern.length;
export const rim = [...Array.from({length:22},(_,r)=>r*columns),
  22*columns,...Array.from({length:22},(_,r)=>(22-r)*columns-1)];
export const jaw = 7*columns;
const count = columns*rows;
function patternPoints() {
  const p = new Float32Array(3*count);
  for (const [i,[y,w,d,z,a]] of pattern.entries()) {
    for (let j=0;j<columns;j++) {
      const edge = min(j,columns-1-j);
      const angle = a*PI/180 + j/(columns-1)*(2*PI-2*a*PI/180);
      const ridge = (.025*cos(9*angle+y*2.7)+.009*sin(14*angle-8*y))*smooth((.83-y)*.9);
      const pleat = edge === 1 && y<.935 ? -.019 : 0;
      const side = (ridge+pleat)*smooth((1.36-y)*5);
      p.set([(w+side)*sin(angle),y+ridge*.53*cos(4*y),z+(d+side)*cos(angle)],3*(i*columns+j));
    }
  }
  return p;
}
const original = patternPoints();

export function clothTrack(secured=true) {
  const pos=original.slice(), last=pos.slice(), target=pos.slice();
  const weight = new Float32Array(count), sail = weight.slice(), flex = weight.slice();
  const sticks = [], cuts = [], lengths = [], stiffness = [];
  function link(a,b,k) {
    const x=a*3, y=b*3;
    sticks.push(x); cuts.push(y);
    lengths.push(Math.hypot(pos[x]-pos[y],pos[x+1]-pos[y+1],pos[x+2]-pos[y+2]));
    stiffness.push(k);
  }
  for(let i=0;i<rows;i++) for(let j=0;j<columns;j++){
    const a=i*columns+j;
    const edge=min(j,columns-1-j);
    const flutter = exp(-edge*.38)*smooth((22-i)/4)*smooth((i-1)/7);
    const cinch = secured ? 1-.97*bell(i,7.5,3.6)*exp(-edge*.5) : 1;
    weight[a] = i===0 || i>=22 || (secured && i===7 && !edge) ? 0 : min(1,.34+.78*flutter)*cinch;
    sail[a] = flutter*cinch;
    flex[a] = smooth((10-i)/9)*(secured ? 1-bell(i,7,3.15)*exp(-edge*.66) : 1);
    if (j) link(a,a-1,.91);
    if (i) link(a,a-columns,.94);
    if (i && j) link(a,a-columns-1,.42);
    if (i && j<columns-1) link(a,a-columns+1,.42);
    if (i>1) link(a,a-2*columns,.17);
    if (j>1) link(a,a-2,.13);
  }
  const poses=[pos.slice()];
  const inverse = new Float32Array(lengths.length);
  for(let i=0;i<inverse.length;i++){
    const total=weight[sticks[i]/3]+weight[cuts[i]/3];
    inverse[i]=total ? stiffness[i]/total : 0;
  }
  const dt = 1/120;
  for(let tick=1;tick<=rest*5;tick++){
    const {neck, gust}=motion(tick/5);
    const shift=neck+.47;
    const s=tick*dt;
    for(let n=0;n<count;n++){
      const o=3*n, x=original[o], y=original[o+1], z=original[o+2];
      const a=-shift*flex[n]*.72, w=weight[n], edge=sail[n];
      target[o]=x*cos(a)+z*sin(a);
      target[o+2]=z*cos(a)-x*sin(a);
      if (!w) {
        pos[o]=last[o]=target[o];
        pos[o+2]=last[o+2]=target[o+2];
        continue;
      }
      const pressure=gust*w*(1+.35*sin(33*s-7*y)+.12*cos(57*s+11*y));
      const drag=pressure*(edge*165+3);
      const resilience=1-exp(-dt*(16-13*edge)*(1.42-w*.54));
      for(let axis=0;axis<3;axis++){
        const k=o+axis;
        const impulse=axis===0 ? -drag : axis===1 ? drag*.57-w*.81 : drag*(x<0 ? -.68 : .35);
        const next=pos[k]+(pos[k]-last[k])*.925+(target[k]-pos[k])*resilience+impulse*dt*dt;
        last[k]=pos[k];
        pos[k]=next;
      }
    }
    for(let pass=0;pass<3;pass++){
      for(let l=0;l<sticks.length;l++){
        if(!inverse[l]) continue;
        const a=sticks[l], b=cuts[l], dx=pos[b]-pos[a], dy=pos[b+1]-pos[a+1], dz=pos[b+2]-pos[a+2];
        const length=sqrt(dx*dx+dy*dy+dz*dz);
        const force=inverse[l]*(1-lengths[l]/max(.00001,length));
        const p=weight[a/3]*force, q=weight[b/3]*force;
        pos[a]+=p*dx;pos[a+1]+=p*dy;pos[a+2]+=p*dz;
        pos[b]-=q*dx;pos[b+1]-=q*dy;pos[b+2]-=q*dz;
      }
      for(let n=0;n<count;n++){
        if (!weight[n]) continue;
        const o=3*n, y=pos[o+1], z=pos[o+2]+.027;
        const wr=.785-.238*smooth((-.05-y)/.68);
        const dr=.786-.125*smooth((-.2-y)/.53);
        const outside=(pos[o]/wr)**2+(z/dr)**2;
        if(outside<1){
          const k=1/sqrt(max(.01,outside));
          pos[o]*=k;
          pos[o+2]=z*k-.027;
        }
      }
    }
    if(tick%5===0) poses.push(pos.slice());
  }
  return poses;
}
