// A small original hill town. The practice scene has no real-world location.
export function example() {
  const bounds={west:-70,east:70,north:70,south:-70};
  const ground=(x,n)=>n*.048+Math.sin(x*.09)*1.2+Math.sin(n*.07)*.48+5;
  const terrain=[], street=[], city=[];
  function panel(dst,a,b,c,d) { dst.push(...a,...b,...c,...a,...c,...d); }
  for(let n=-70;n<70;n+=2) for(let x=-70;x<70;x+=2) {
    const point=(a,b)=>[a,ground(a,b),-b];
    const face=[point(x,n),point(x+2,n),point(x+2,n+2),point(x,n+2)];
    panel(terrain,...face);
    if(Math.abs(x+1)<5||Math.abs(n+1)<5||Math.abs(x+1)<17&&Math.abs(n+1)<17||
       Math.abs(Math.abs(x+1)-33)<4||Math.abs(n-35)<4||Math.abs(n+37)<4)
      panel(street,...face.map(([a,h,z])=>[a,h+.035,z]));
  }
  function tier(x,n,w,d,bottom,top,eaves=0) {
    const ring=(y,k)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[x+a*(w-k)/2,y,-n-b*(d-k)/2]);
    const lower=ring(bottom,0), upper=ring(top,eaves);
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      panel(city,lower[i],lower[j],upper[j],upper[i]);
    }
    panel(city,...upper);
  }
  let houses=0;
  for(const a of [-54,-42,-23,-11,11,23,42,54]) for(const b of [-57,-45,-25,-13,13,25,45,57]) {
    if (Math.abs(a)<16&&Math.abs(b)<19 || a===-23&&b===13 || a===11&&b===25)continue;
    const h=ground(a,b), height=6+Math.sin(a*12+b*9)*2+((a+b)%7===0?5:0);
    const w=8.5+Math.cos(a+b), d=9+Math.sin(a-b);
    tier(a,b,w,d,h-2,h+height);
    tier(a,b,w+.45,d+.45,h+height-.35,h+height+.2);
    tier(a,b,w,d,h+height+.2,h+height+2.6,5.5);
    if (++houses%3===0)tier(a+2,b-2,1,1,h+height,h+height+3.2);
  }
  const h=ground(0,23);
  tier(0,23,9,9,h-1,h+1.4);
  tier(0,23,7.4,7.4,h+1,h+17);
  tier(0,23,8.6,8.6,h+16.6,h+17.6);
  for(const x of [-2.9,2.9]) for(const n of [20.1,25.9])tier(x,n,1.3,1.3,h+17.6,h+22);
  tier(0,23,8.4,8.4,h+22,h+22.8);
  tier(0,23,8.2,8.2,h+22.8,h+30,8);
  const trees=[];
  for(const east of [-16,16])for(const north of [-31,-20,-12,-5,2,9,16,31,37,53]){
    const base=ground(east,north);
    const height=5.5+1.8*Math.sin(east*north*.413);
    tier(east,north,1.55,1.55,base-.32,base+.65);
    tier(east,north,.36,.36,base+.6,base+height-.74);
    trees.push({east,north,base,height});
  }
  const stops=[[-32,-55,29,25,-10],[0,-31,8,0,11],[4,-6,1.65,355,33],[32,13,25,287,-5]]
    .map(([east,north,height,heading,pitch])=>({east,north,height,heading,pitch,seconds:4,fov:70}));
  return {bounds,terrain:new Float32Array(terrain),city:new Float32Array(city),street:new Float32Array(street),
    plan:{name:'The hill at first light',stops},anchor:null,trees,landmark:{east:0,north:23},bellBase:h,
    counts:{placed:houses+1,reported:0,floors:0,fallback:0,authored:houses+1},
    credits:[{credit:'GameBrain · Bell Hill',rights:'Original practice scene'}]};
}
