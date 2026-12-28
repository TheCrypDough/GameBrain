import {columns,height,blank,cell,center,connections,distances} from '../levels/tile-grid.mjs';
export {columns,height,visible,blank,cell,center} from '../levels/tile-grid.mjs';

export const options={
  route:['Arena',['Courtyard','Halo','Causeway','Empty']],
  theme:['Sky',['Lagoon','Sundown','Eclipse']],
  heading:['Start facing',['East','South','West','North']],
  pace:['Walk speed · m/s',[3,5,7]],
  fov:['Field of view · degrees',[55,70,85]],
  motion:['Target motion',['Still','Drift','Quick']],
  turn:['Turn per 100 px · degrees',[14,22,32]],
  curve:['Stick response',['Linear','Precision']],
  recharge:['Recharge · seconds',[0.2,0.4,0.8]],
  reticle:['Aim mark',['Circle','Cross','Corners']],
  feedback:['HUD',['Compact','Detailed']],
  comfort:['Movement',['Steady','Bob']]
};
export const brushes={
  '#':['Wall','Blocks both the player and the light pulse.'],
  '=':['Fence','Stops movement. Aim over the top to hit a distant target.'],
  '*':['Beacon','Light every floating target before walking to the exit.'],
  '@':['Start','Move the player here. Choose a starting direction in Route.'],
  G:['Exit','The green portal opens when all beacons light up.'],
  '.':['Erase','Clear an obstacle or a beacon. Use Start or Exit to move either marker.'],
  ' ':['Restore','Reveal the starting layout under your paint.']
};
export const icons={'#':'▰','=':'═','*':'◎','@':'◉',G:'↗','.':'×',' ':'↶'};
export const initial={
  genre:'shooter',title:'New beacon course',route:'Courtyard',theme:'Lagoon',heading:'East',
  pace:5,fov:70,motion:'Drift',turn:22,curve:'Precision',recharge:0.4,reticle:'Circle',feedback:'Detailed',comfort:'Steady',
  start:cell(2,7),gate:cell(21,7),paint:blank()
};
export function readLevel(d){
  if(!d||d.genre!=='shooter'||Object.keys(d).length!==Object.keys(initial).length||
    !Object.keys(initial).every(k=>Object.hasOwn(d,k)))throw new Error('Check this first-person level.');
  if(typeof d.title!=='string'||!d.title.trim()||d.title.length>80||/\p{Cc}/u.test(d.title)||!d.title.isWellFormed())
    throw new Error('Use a name of up to 80 characters on one line.');
  const out={genre:'shooter',title:d.title.trim()};
  for(const [key,[label,values]] of Object.entries(options)){
    if(!values.includes(d[key]))throw new Error('Check '+label.toLowerCase()+'.');
    out[key]=d[key];
  }
  if(d.gate===d.start||![d.start,d.gate].every(k=>Number.isInteger(k)&&k>=0&&k<columns*height))
    throw new Error('Use separate tiles for Start and Exit.');
  if(!Array.isArray(d.paint)||d.paint.length!==height||
    ![...d.paint].every(line=>typeof line==='string'&&line.length===columns&&!/[^.#=* ]/u.test(line)))
    throw new Error('Check the course tiles.');
  return {...out,start:d.start,gate:d.gate,paint:d.paint.slice()};
}
export function mark(data,x,y,brush){
  const at=cell(x,y);
  if(brush==='@'||brush==='G'){
    const name=brush==='@'?'start':'gate',other=name==='start'?'gate':'start';
    if(data[other]===at)data[other]=data[name];
    data[name]=at;
  }else{
    const line=data.paint[y];
    data.paint[y]=line.slice(0,x)+brush+line.slice(x+1);
  }
}
const plans={
  Courtyard:[
    [2,1,'###...==...##.....##'],[11,2,'*.......*'],[6,3,'##....##...##'],
    [2,4,'==...*..==.....#....#'],[7,5,'#...#.....*='],[11,6,'#...=='],
    [6,7,'*=.......*'],[11,8,'#....##..=='],[4,9,'##..=..#..==..*'],
    [8,10,'*....*...##...#'],[1,11,'###...==...##.....=='],[10,12,'#']
  ],
  Halo:[
    [6,1,'===...*.==='],[3,2,'#.*....#...#.....*'],[4,3,'###..##.....###'],
    [10,4,'==..==......#'],[5,5,'=..*......*..='],[5,6,'=...#####....='],
    [10,7,'#####...='],[2,8,'*..=...#####....=..*'],[5,9,'=..*......*'],
    [8,10,'##....##'],[4,11,'###....==....###'],[11,12,'*']
  ],
  Causeway:[
    [2,1,'*....*...===....*'],[2,2,'###..##......####'],[7,3,'#...*..#....=='],
    [4,4,'##...====..#..*..#'],[7,5,'#......#..=='],[8,6,'==...##...*'],
    [4,7,'==.....*'],[7,8,'#...===....##'],[3,9,'#..*..#....==..*#'],
    [3,10,'###...#..##...#'],[7,11,'===...*'],[6,12,'#.....##...===']
  ],
  Empty:[]
};

export const blocked=tile=>tile==='#'||tile==='=';
export const wallHeight=tile=>tile==='#'?1.5:.42;
export const yawFor=heading=>options.heading[1].indexOf(heading)*Math.PI/2;
export function layout(d){
  const map=Array.from({length:height},()=>Array(columns).fill('.'));
  for(const [x,y,line] of plans[d.route])for(const [i,c] of [...line].entries())map[y][x+i]=c;
  const beacons=[],blocks=[];
  for(let y=0;y<height;y++)for(let x=0;x<columns;x++){
    const k=cell(x,y);
    if(k===d.start||k===d.gate)map[y][x]='.';
    else if(d.paint[y][x]!==' ')map[y][x]=d.paint[y][x];
    const kind=map[y][x];
    if(kind==='*')beacons.push({k,...center(k)});
    if(blocked(kind))blocks.push({k,x,y,height:wallHeight(kind)});
  }
  const neighbors=connections(map.map(row=>row.map(tile=>blocked(tile)?'#':tile)));
  return {map,beacons,blocks,neighbors,start:d.start,gate:d.gate,total:beacons.length};
}
export function problem(w){
  if(!w.total)return 'Add a Beacon to light up.';
  if(w.total>40)return 'Use up to 40 beacons in one course.';
  const costs=distances(w,w.start);
  if(costs[w.gate]<0)return 'Open a route from Start to Exit.';
  const missed=w.beacons.find(b=>costs[b.k]<0);
  if(missed)return 'Leave floor access to the beacon at column '+Math.ceil(missed.x)+', row '+Math.ceil(missed.y)+'.';
  return '';
}
export function pack(d){
  const {title,...level}=readLevel(d);
  return {format:'gamebrain.beacons',version:1,level};
}
export function unpack(raw,title){
  if(!raw||raw.format!=='gamebrain.beacons'||raw.version!==1||Object.keys(raw).length!==3||
    !raw.level||Object.hasOwn(raw.level,'title'))throw new Error('Choose a GameBrain first-person JSON file.');
  return readLevel({...raw.level,title});
}
