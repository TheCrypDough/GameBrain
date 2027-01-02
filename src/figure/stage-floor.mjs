// Ten-centimetre floor cells. X runs left to right and +Z is downstage.
// The browser builds these short direction strings once per rehearsal.
// Godot receives the same cells and routes in each scene of the download.
const cx=27,cz=16,width=cx*2+1,count=width*(cz*2+1);
const around=[[0,1],[1,0],[0,-1],[-1,0],[1,1],[-1,1],[1,-1],[-1,-1]];
const index=(x,z)=>cx+Math.floor(x*10+.5)+width*(cz+Math.floor(z*10+.5));
const coords=i=>[(i%width-cx)/10,(Math.floor(i/width)-cz)/10];
export const spots=[[-2.42,1.09],[2.42,1.09]];

// Deliberately simple footprints in centimetres. Furniture uses its
// oriented base. A plant blocks at the pot, a tree at its trunk. The
// clearance includes half a cell diagonal so a turn needn't clip a corner.
const sizes={
  chair:[50,53],table:[180,91],stool:[47,47],couch:[193,87],books:[140,51],
  lamp:[43],plant:[56],rug:[278,165],clock:[66,54],wall:[220,29],door:[220,61],barrier:[220,65],
  arch:[220,57],window:[220,42],crate:[94,96],console:[120,76],gate:[220,57],
  tree:[45],stone:[126,101],post:[34],bench:[191,54]
};
export function footprint(item){
  const [w,d]=sizes[item.kind];
  const a=item.yaw*Math.PI/180,cos=Math.cos(a),sin=Math.sin(a);
  const x=item.x/100,z=item.z/100,hx=w*item.scale/20000,hz=(d??w)*item.scale/20000;
  // Distance outside the footprint, in metres.
  function distance(px,pz){
    const dx=px-x,dz=pz-z;
    if(!d)return Math.hypot(dx,dz)-hx;
    const ax=Math.abs(dx*cos-dz*sin)-hx,az=Math.abs(dx*sin+dz*cos)-hz;
    return ax>0&&az>0?Math.hypot(ax,az):Math.max(ax,az);
  }
  return {x,z,hx,hz,a,round:!d,distance,role:item.role};
}

// Flood only through the shared edge of adjacent open cells. The
// assisted walk can cut diagonally when both orthogonal steps are clear.
function spread(grid,seed){
  const route=Array(count).fill('-'),queue=[seed];
  route[seed]='4';
  for(let i=0;i<queue.length;i++){
    const cell=queue[i],col=cell%width;
    for(const [dx,dz] of around){
      if(col+dx<0||col+dx>=width)continue;
      const next=cell+dx+dz*width;
      if(!grid[next]||route[next]!=='-')continue;
      if(dx&&dz&&(!grid[cell+dx]||!grid[cell+dz*width]))continue;
      route[next]=String(4-dx-dz*3);
      queue.push(next);
    }
  }
  return {queue,flow:route.join('')};
}
function closest(cells,rank,warning){
  let best,score=Infinity;
  for(const cell of cells){
    const at=rank(...coords(cell));
    if(at<score){best=cell;score=at;}
  }
  if(best===undefined)throw Error(warning);
  return best;
}

export function walkMap(items,pair,gap,slot='a'){
  const boxes=items?.filter(item=>item.role).map(footprint);
  if(!boxes?.length)return null;
  const start=pair?(slot==='b'?1:-1)*gap/200:0;
  const open=new Uint8Array(count);
  for(let i=0;i<count;i++){
    const [x,z]=coords(i);
    if(pair&&Math.hypot(x+start,z)<.84)continue;
    if(!boxes.some(box=>box.distance(x,z)<.33))open[i]=1;
  }
  const seed=index(start,0);
  if(!open[seed])throw Error('Leave space around actor '+slot.toUpperCase()+' or change the object to scenery.');
  const {queue}=spread(open,seed);
  const routes={};
  function route(name,cell,box){
    routes[name]={to:coords(cell),flow:spread(open,cell).flow,...(box&&{face:[box.x,box.z]})};
  }
  for(const [i,side] of ['left','right'].entries()){
    const box=boxes.find(obj=>obj.role===side);
    if(box&&(i?box.x:-box.x)<0)throw Error('Place the object on the '+side+' side or choose the other action.');
    const [tx,tz]=spots[i];
    const goal=closest(queue,(x,z)=>{
      if((i?x:-x)<.6||Math.hypot(x-start,z)<.85)return Infinity;
      if(!box)return Math.hypot(x-tx,z-tz);
      const clearance=box.distance(x,z);
      if(clearance>1.15)return Infinity;
      const dx=x-box.x,dz=z-box.z;
      return Math.abs(clearance-.55)+.1*Math.hypot(dx,dz)+.06*Math.abs(dx)+(dz<0?.5:0);
    },box?'Move the '+side+' choice closer to that side of the playable floor and leave room to approach it.':
      'Leave a path from actor '+slot.toUpperCase()+' to the '+side+' side of the floor.');
    route(side,goal,box);
  }
  if(pair){
    const goal=closest(queue,(x,z)=>{
      const dx=x+start;
      if(Math.hypot(dx,z)>1.58)return Infinity;
      return Math.hypot(dx-Math.sign(start),z-1.02);
    },'Leave a path for the actors to meet.');
    route('talk',goal);
  }
  return {routes,cx,cz,width};
}


// Offer a pair of reachable objects. Prefer a distinct kind on each
// side and the foreground over a distant wall or an overhead fixture.
const featured=['door','barrier','console','clock','arch','lamp','crate','bench','books','post','tree','stool','chair','couch','table','plant','stone','gate','window','wall','rug'];
export function withChoices(items,pair,gap,wanted){
  function offered(direction){
    return items.filter(item=>(!wanted||wanted.includes(item.kind))&&!item.role&&item.y<120&&item.x*direction>10&&Math.abs(item.x)<=310&&item.z>=-300&&item.z<=190)
      .sort((a,b)=>featured.indexOf(a.kind)-featured.indexOf(b.kind)).slice(0,4);
  }
  const pairs=offered(-1).flatMap(left=>offered(1).map(right=>({left,right})));
  pairs.sort((a,b)=>Number(a.left.kind===a.right.kind)-Number(b.left.kind===b.right.kind));
  for(const {left,right} of pairs){
    if(wanted&&!wanted.every(kind=>kind===left.kind||kind===right.kind))continue;
    const next=items.map(item=>item===left?{...item,role:'left'}:item===right?{...item,role:'right'}:item);
    try{
      walkMap(next,pair,gap);
      if(pair)walkMap(next,true,gap,'b');
      return next;
    }catch{/* Try the next pair before asking the director to move anything. */}
  }
}

// The phone, keyboard, stick and assisted walk share the same open cells.
export function steerOnFloor(walk){
  const {x,z,aim,floor}=walk;
  const cell=index(x,z),code=Number(floor.routes[aim].flow[cell]);
  const [gx,gz]=coords(cell+(code%3-1)+width*(Math.floor(code/3)-1));
  return [gx-x,gz-z];
}

export function stepOnFloor(walk,dx,dz){
  const {x,z,floor}=walk;
  const grid=floor.routes.left.flow;
  const tx=Math.min(2.74,Math.max(-2.74,x+dx)),tz=Math.min(1.64,Math.max(-1.64,z+dz));
  const alongX=grid[index(tx,z)]!=='-',alongZ=grid[index(x,tz)]!=='-';
  if(alongX)walk.x=tx;
  if(alongZ&&grid[index(walk.x,tz)]!=='-')walk.z=tz;
}

export function facingMark(walk,side){
  const point=walk.floor?.routes[side]?.face;
  return point?Math.atan2(point[0]-walk.x,point[1]-walk.z):0;
}
