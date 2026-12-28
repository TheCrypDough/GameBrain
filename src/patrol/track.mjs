// Hand paint always overlays the chosen route. Markers can move without
// deleting the tile underneath, including on a change of route.
export const columns=24,height=14,visible=columns;
export const options={
  route:['Floor plan',['Docks','Gallery','Hangar','Empty']],
  guards:['Patrols',['One','Two']],
  theme:['Light',['Harbor','Ember','Orchid']],
  pace:['Patrol speed · tiles/s',[1,1.5,2]],
  range:['Sight · tiles',[4,6,8]],
  angle:['Field of view · degrees',[60,90,120]],
  exposure:['Time to spot · seconds',[0.5,1,1.5]],
  memory:['Search · seconds',[2,4,6]],
  noise:['Footsteps · tiles',[2,4,6]],
  signal:['Warning sound',['Click','Static','Knock']]
};
export const brushes={
  '#':['Wall','Block movement and sight. Sound travels around walls.'],
  '~':['Cover','Hide in the reeds by standing still or sneaking. A patrol can still catch you on contact.'],
  '*':['Key','Collect every diamond before you leave. A checkpoint saves your keys.'],
  'F':['Checkpoint','Save this position and your keys. Return here if you get caught.'],
  '@':['Start','Move your starting point.'],
  'G':['Exit','Reach this tile with every key.'],
  A:['Patrol A','Move the orange guard’s start. They walk from A to B and back.'],
  B:['Return B','Move the far end of the orange route.'],
  C:['Patrol C','Move the purple guard’s start and turn on both patrols.'],
  D:['Return D','Move the far end of the purple route and turn on both patrols.'],
  '.':['Erase','Remove a wall, key, checkpoint or cover. Move a marker with its own brush.'],
  ' ':['Restore','Remove your paint to reveal the starting floor plan.']
};
const marks={'@':'start',G:'gate',A:'a',B:'b',C:'c',D:'d'};
export const blank=()=>Array(height).fill(' '.repeat(columns));
export const cell=(x,y)=>Math.floor(y)*columns+Math.floor(x);
export const center=k=>({x:k%columns+.5,y:Math.floor(k/columns)+.5});
export const initial={genre:'stealth',title:'New infiltration',route:'Docks',guards:'Two',theme:'Harbor',
  pace:1.5,range:6,angle:90,exposure:1,memory:4,noise:4,signal:'Click',
  start:cell(1,12),gate:cell(22,2),a:cell(3,7),b:cell(13,7),c:cell(17,2),d:cell(17,11),paint:blank()};

export function readLevel(d){
  if(!d||d.genre!=='stealth'||Object.keys(d).length!==Object.keys(initial).length||
    !Object.keys(initial).every(k=>Object.hasOwn(d,k)))throw new Error('Check the patrol format.');
  if(typeof d.title!=='string'||!d.title.trim()||d.title.length>80||/\p{Cc}/u.test(d.title)||!d.title.isWellFormed())
    throw new Error('Use a name of up to 80 characters on one line.');
  const out={genre:'stealth',title:d.title.trim()};
  for(const [key,[label,choices]] of Object.entries(options)){
    if(!choices.includes(d[key]))throw new Error('Check '+label.toLowerCase()+'.');
    out[key]=d[key];
  }
  const points=new Set();
  for(const name of Object.values(marks)){
    const n=d[name];
    if(!Number.isInteger(n)||n<0||n>=columns*height||points.has(n))
      throw new Error('Put each marker on a separate square.');
    points.add(n);out[name]=n;
  }
  if(!Array.isArray(d.paint)||d.paint.length!==height||
    ![...d.paint].every(row=>typeof row==='string'&&row.length===columns&&!/[^.#~*F ]/u.test(row)))
    throw new Error('Check your patrol map.');
  return {...out,paint:d.paint.slice()};
}
export function mark(data,x,y,brush){
  const k=cell(x,y);
  if(Object.hasOwn(marks,brush)){
    const key=marks[brush];
    const prior=Object.values(marks).find(name=>data[name]===k);
    if(prior)data[prior]=data[key];
    data[key]=k;
    if(brush==='C'||brush==='D')data.guards='Two';
  }else{
    const line=data.paint[y];
    data.paint[y]=line.slice(0,x)+brush+line.slice(x+1);
  }
}

const plans={
  Docks:[
    [1,1,'#####'],[1,2,'##..*..~~.....##'],[2,4,'~~..####...*..#....##'],[6,5,'####.....#....##'],
    [11,6,'~~......~'],[20,7,'##'],[1,8,'###..~~..#..F......##'],[5,9,'##...#....##'],[9,10,'##...##...*.#'],
    [3,11,'~~.*........##'],[10,12,'~~......~~']
  ],
  Gallery:[
    [1,1,'~~...##.###...~~..*'],[3,2,'*..##...#...#....#'],[1,3,'#...###...#..##...###'],
    [2,5,'~..##...##.*..##..~~'],[5,6,'##...##....##..#'],[14,7,'F....#'],[3,8,'~~...##..~~....#'],
    [2,9,'##....##...##......~'],[6,10,'*.....##...#...#'],[3,11,'##....~......#..*#'],
    [3,12,'##...###...###..##']
  ],
  Hangar:[
    [2,1,'##..~~....##..*'],[8,2,'####........##'],[1,3,'*..###..####...#...##'],
    [4,4,'###...~~....#...~'],[1,5,'~~.....#..F....#...*'],[8,6,'#.....###'],[14,7,'###...#'],
    [1,8,'###..~~.#..*......##'],[5,9,'##.##..#.....##'],[5,10,'##.....#........*'],
    [4,11,'~~...#....~~'],[7,12,'###.......##..##']
  ],
  Empty:[]
};

export function layout(data){
  const map=Array.from({length:height},()=>Array(columns).fill('.'));
  for(const [x,y,line] of plans[data.route])for(const [i,c] of [...line].entries())map[y][x+i]=c;
  const points=Object.fromEntries(Object.entries(marks).filter(([s])=>data.guards==='Two'||s!=='C'&&s!=='D')
    .map(([s,key])=>[s,data[key]]));
  const markers=new Set(Object.values(points));
  const keys=[],flags=[];
  for(let y=0;y<height;y++)for(let x=0;x<columns;x++){
    const k=cell(x,y);
    if(markers.has(k))map[y][x]='.';
    else if(data.paint[y][x]!==' ')map[y][x]=data.paint[y][x];
    if(map[y][x]==='*')keys.push(k);
    if(map[y][x]==='F')flags.push(k);
  }
  const neighbors=map.flat().map((kind,k)=>{
    if(kind==='#')return [];
    const x=k%columns,y=Math.floor(k/columns);
    return [[1,0],[0,1],[-1,0],[0,-1]]
      .filter(([i,j])=>map[y+j]?.[x+i]&&map[y+j][x+i]!=='#')
      .map(([i,j])=>cell(x+i,y+j));
  });
  const world={map,points,keys,flags,neighbors,total:keys.length};
  world.patrols=[[data.a,data.b]];
  if(data.guards==='Two')world.patrols.push([data.c,data.d]);
  world.paths=world.patrols.map(([from,to])=>path(world,from,to));
  return world;
}

// Uniform walking cost. The same flood fill drives hearing, authored patrols,
// chases and the editor's reachability hints.
export function distances(world,from){
  const costs=new Int16Array(columns*height).fill(-1),queue=[from];
  costs[from]=0;
  for(const here of queue){
    for(const k of world.neighbors[here]){
      if(costs[k]!==-1)continue;
      costs[k]=costs[here]+1;queue.push(k);
    }
  }
  return costs;
}
export function path(world,from,to){
  const cost=distances(world,to);
  if(cost[from]<0)return [];
  const route=[from];
  while(from!==to){
    from=world.neighbors[from].find(n=>cost[n]===cost[from]-1);
    route.push(from);
  }
  return route;
}
export function problem(world){
  const broken=world.paths.findIndex(route=>!route.length);
  if(broken>=0)return 'Open a path between '+(broken?'C and D.':'A and B.');
  const costs=distances(world,world.points['@']);
  if(costs[world.points.G]<0)return 'Clear a route from Start to Exit.';
  const key=world.keys.find(k=>costs[k]<0);
  if(key!==undefined)return 'Open a route to the key in column '+(key%columns+1)+', row '+(Math.floor(key/columns)+1)+'.';
  return '';
}
export function pack(d){
  const {title,...level}=readLevel(d);
  return {format:'gamebrain.patrol',version:1,level};
}
export function unpack(raw,title){
  if(!raw||raw.format!=='gamebrain.patrol'||raw.version!==1||Object.keys(raw).length!==3||
    !raw.level||Object.hasOwn(raw.level,'title'))throw new Error('Choose a GameBrain patrol JSON file.');
  return readLevel({...raw.level,title});
}
