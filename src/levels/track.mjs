export const columns=64,height=14,visible=24;
export const options={
  route:['Route',['Bridges','Islands','Terraces','Empty']],
  flags:['Checkpoints',['Middle','Frequent','None']],
  theme:['Landscape',['Apricot','Moonrise','Rainforest']],
  pace:['Run speed · tiles/s',[5,7,9]],
  lead:['Look ahead · tiles',[0,2,4]],
  rise:['Jump height · tiles',[2.5,3.5,4.5]],
  apex:['Time to peak · frames',[18,24,30]],
  edge:['Late jump · frames',[0,4,8]],
  buffer:['Early press · frames',[0,5,10]]
};
export const brushes={
  '#':['Stone','Solid from every direction.'],
  '=':['Ledge','Jump through it from below.'],
  '~':['Ferry','A one-tile platform travels two tiles right and back.'],
  '+':['Spring','Land here to bounce one and a half times as high.'],
  '*':['Spark','Pick up these optional lights to improve your score.'],
  '!':['Spikes','Touch the red tips to return to the last checkpoint.'],
  'F':['Flag','Touch on solid footing to move the restart point.'],
  '@':['Start','Move the player. Put a stone or a ledge underneath.'],
  'G':['Gate','Move the exit. Reach this tile to finish.'],
  '.':['Erase','Remove any terrain here, including the starting route.'],
  ' ':['Restore','Remove your paint here to uncover the route underneath.']
};
export const blank=()=>Array(height).fill(' '.repeat(columns));
export const initial={title:'New crossing',route:'Bridges',flags:'Middle',theme:'Apricot',pace:7,lead:2,rise:3.5,
  apex:24,edge:4,buffer:5,start:columns*10+2,gate:columns*10+61,paint:blank()};
export function readLevel(d){
  if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).length!==Object.keys(initial).length||
    !Object.keys(initial).every(k=>Object.hasOwn(d,k)))throw new Error('Check the level format.');
  if(typeof d.title!=='string'||!d.title.trim()||d.title.length>80||/\p{Cc}/u.test(d.title)||!d.title.isWellFormed())
    throw new Error('Use a name of up to 80 characters on one line.');
  const out={title:d.title.trim()};
  for(const [key,[label,choices]] of Object.entries(options)){
    if(!choices.includes(d[key]))throw new Error('Check '+label.toLowerCase()+'.');
    out[key]=d[key];
  }
  if(d.gate===d.start||![d.start,d.gate].every(k=>Number.isInteger(k)&&k>=0&&k<columns*height))
    throw new Error('Place the start and gate in different squares.');
  if(!Array.isArray(d.paint)||d.paint.length!==height||
    ![...d.paint].every(line=>typeof line==='string'&&line.length===columns&&!/[^.#=~+*!F ]/u.test(line)))
    throw new Error('Check the painted tiles.');
  return {...out,start:d.start,gate:d.gate,paint:[...d.paint]};
}
export function atCell(index){return {x:index%columns,y:Math.floor(index/columns)};}
export function mark(d,x,y,brush){
  if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||x>=columns||y<0||y>=height||!Object.hasOwn(brushes,brush))return;
  const index=y*columns+x;
  if(brush==='@'&&index!==d.gate)d.start=index;
  else if(brush==='G'&&index!==d.start)d.gate=index;
  else if(index!==d.start&&index!==d.gate&&brush!=='@'&&brush!=='G'){
    const line=d.paint[y];
    d.paint[y]=line.slice(0,x)+brush+line.slice(x+1);
  }
}
function terrain(d){
  const rows=Array.from({length:height},()=>Array(columns).fill('.'));
  const place=(x,y,s)=>{for(let i=0;i<s.length;i++)rows[y][x+i]=s[i];};
  const rock=(x,end,top=11)=>{
    for(let y=top;y<height;y++)place(x,y,'#'.repeat(end-x+1));
  };
  if(d.route==='Empty'){
    rock(0,5);rock(58,63);
    return rows;
  }
  if(d.route==='Terraces'){
    rock(0,7);rock(8,11,10);rock(12,15,9);rock(16,21);rock(23,25,10);
    rock(27,33);rock(34,37,10);rock(38,41,9);rock(42,45,8);rock(47,51,10);rock(53,63);
    place(17,7,'====');place(20,10,'+');place(43,7,'*');place(48,9,'!');place(17,6,'*');
  }else if(d.route==='Islands'){
    for(const [a,b] of [[0,7],[9,12],[15,18],[20,23],[26,32],[35,37],[40,43],[45,48],[51,55],[58,63]])rock(a,b);
    place(10,8,'==');place(28,8,'===');place(38,10,'~');place(52,10,'+');place(52,5,'*');
  }else{
    rock(0,17);rock(20,32);rock(35,40);rock(42,47);rock(50,63);
    place(8,9,'===');place(14,8,'===');place(22,10,'+');place(25,7,'====');
    place(32,9,'~');place(39,8,'===');place(43,10,'!');place(51,10,'!');
    place(52,8,'===');place(9,8,'*');place(27,6,'*');
  }
  if(d.flags!=='None')place(30,10,'F');
  if(d.flags==='Frequent'){place(16,10,'F');place(47,d.route==='Terraces'?9:10,'F');}
  for(const x of [6,12,18,24,33,40,49,54,59]){
    const y=rows.findIndex(row=>row[x]==='#')-2;
    if(y>0&&rows[y][x]==='.')place(x,y,'*');
  }
  return rows;
}
export function layout(d){
  const map=terrain(d),ferries=[];
  let total=0;
  for(let y=0;y<height;y++)for(let x=0;x<columns;x++){
    const i=y*columns+x;
    if(i===d.start||i===d.gate)map[y][x]='.';
    else if(d.paint[y][x]!==' ')map[y][x]=d.paint[y][x];
    if(map[y][x]==='~')ferries.push({x,y});
    if(map[y][x]==='*')total++;
  }
  return {map,total,ferries,start:atCell(d.start),gate:atCell(d.gate)};
}
export function problem(world){
  const {map,start}=world,below=map[start.y+1]?.[start.x];
  if(below!=='#'&&below!=='=')return 'Place stone or a ledge directly under Start.';
  if(world.ferries.length>32)return 'Use at most 32 ferries. Erase a few to play.';
  if(world.ferries.some(f=>f.x>columns-3))return 'A ferry needs two tiles to its right.';
  return '';
}
export function pack(d){
  const {title,...level}=readLevel(d);
  return {format:'gamebrain.platformer',version:1,level};
}
export function unpack(raw,title){
  if(!raw||raw.format!=='gamebrain.platformer'||raw.version!==1||Object.keys(raw).length!==3||
    !raw.level||Object.hasOwn(raw.level,'title'))throw new Error('Choose a GameBrain platform level JSON file.');
  return readLevel({...raw.level,title});
}
