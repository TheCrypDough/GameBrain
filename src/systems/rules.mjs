// The editor, player and exported browser kit share one set of rules.
// No scripts or expressions are interpreted from imported documents.
export const limits={stock:10,moves:16,items:999,xp:9999,history:500};
const zeros=n=>Array(n).fill(0);
function check(ok,message='Check the format of this system.'){
  if(!ok)throw new Error(message);
}
function shape(data,keys){
  check(data&&typeof data==='object'&&!Array.isArray(data)&&Object.keys(data).length===keys.length&&
    keys.every(k=>Object.hasOwn(data,k)));
}
function num(n,max,where){
  check(Number.isSafeInteger(n)&&n>=0&&n<=max,where+' needs a whole number from 0 to '+max+'.');
  return n;
}
function words(name,label,max=38){
  check(typeof name==='string'&&name.isWellFormed()&&!/[\p{Cc}]/u.test(name)&&name.trim()&&name.trim().length<=max,
    label+' needs a name of 1 to '+max+' characters.');
  return name.trim();
}
function list(arr,max,label,read){
  check(Array.isArray(arr)&&arr.length>0&&arr.length<=max,'Use 1 to '+max+' '+label+'.');
  const seen=new Set();
  return Array.from(arr,(row,i)=>{
    const item=read(row,i);
    const id=item.name.normalize('NFKC').toLowerCase();
    check(!seen.has(id),'Name each of your '+label+' differently. Check '+item.name+'.');
    seen.add(id);
    return item;
  });
}
export function readRules(raw){
  shape(raw,['format','edition','title','stock','moves','goal']);
  check(raw.format==='gamebrain-systems'&&raw.edition===1,'Choose a GameBrain Systems file in version 1.');
  const title=words(raw.title,'The system',80);
  const stock=list(raw.stock,limits.stock,'resources',(r,i)=>{
    shape(r,['name','cap','initial']);
    const name=words(r.name,'Resource '+(i+1));
    const cap=num(r.cap,limits.items,name+' capacity');
    check(cap>0,name+' needs a capacity of at least one.');
    return {name,cap,initial:num(r.initial,cap,name+' starting amount')};
  });
  function vector(row,label){
    check(Array.isArray(row)&&row.length===stock.length,'Give every resource a value in '+label+'.');
    return stock.map((r,i)=>num(row[i],r.cap,label+' · '+r.name));
  }
  const moves=list(raw.moves,limits.moves,'actions',(r,i)=>{
    shape(r,['name','pay','gain','gate','xp']);
    const name=words(r.name,'Action '+(i+1));
    const gate=num(r.gate,limits.xp,name+' required XP'),xp=num(r.xp,limits.xp,name+' XP reward');
    const pay=vector(r.pay,name+' cost'),gain=vector(r.gain,name+' reward');
    check(xp||pay.some((n,i)=>gain[i]!==n),name+' needs to change the inventory or award XP.');
    return {name,pay,gain,gate,xp};
  });
  shape(raw.goal,['items','xp']);
  const goal={items:vector(raw.goal.items,'Goal'),xp:num(raw.goal.xp,limits.xp,'Goal XP')};
  check(goal.items.some(Boolean)||goal.xp,'Give the player a resource or XP goal.');
  return {format:'gamebrain-systems',edition:1,title,stock,moves,goal};
}

export const start=rules=>({items:rules.stock.map(r=>r.initial),xp:0,turn:0});
export const met=(goal,state)=>state.xp>=goal.xp&&state.items.every((n,i)=>n>=goal.items[i]);
export function describe(rules,amounts,xp=0){
  return [...amounts.flatMap((n,i)=>n?[n+' '+rules.stock[i].name]:[]),...(xp?[xp+' XP']:[])].join(' + ');
}

// Check availability against the original inventory. Make one new state
// only after the cost, gate and resulting inventory all pass.
export function act(rules,state,index,turn=state.turn){
  const move=rules.moves[index];
  if(!Number.isSafeInteger(index)||!move)return {error:'Choose an action.'};
  if(turn!==state.turn)return {error:'That turn has already changed.'};
  if(met(rules.goal,state))return {error:'Goal reached. Restart or undo a move.'};
  if(move.gate>state.xp)return {error:'Earn '+(move.gate-state.xp)+' more XP.'};
  const items=[];
  for(let i=0;i<rules.stock.length;i++){
    const {name,cap}=rules.stock[i];
    const n=state.items[i]-move.pay[i];
    if(n<0)return {error:'Need '+(-n)+' more '+name+'.'};
    const next=n+move.gain[i];
    if(next>cap)return {error:'Make room for '+(next-cap)+' '+name+'.'};
    items.push(next);
  }
  const xp=Math.min(limits.xp,state.xp+move.xp);
  if(xp===state.xp&&items.every((v,i)=>v===state.items[i]))return {error:'Nothing would change.'};
  return {items,xp,turn:state.turn+1};
}

export function replay(rules,steps){
  check(Array.isArray(steps)&&steps.length<=limits.history,'Keep the run to '+limits.history+' actions.');
  const states=[start(rules)];
  for(const i of steps){
    const next=act(rules,states.at(-1),i);
    check(!next.error,'Turn '+states.length+' · '+next.error);
    states.push(next);
  }
  return states;
}

export function newMove(n,name='New action'){
  return {name,pay:zeros(n),gain:zeros(n),gate:0,xp:0};
}

export function resize(rules,drop=null){
  const next=structuredClone(rules);
  if(drop===null){
    check(next.stock.length<limits.stock,'At most '+limits.stock+' resources.');
    next.stock.push({name:'Resource '+(next.stock.length+1),initial:0,cap:10});
  }else{
    check(next.stock.length>1&&Number.isInteger(drop)&&next.stock[drop],'Keep one resource.');
    next.stock.splice(drop,1);
  }
  for(const list of [next.goal.items,...next.moves.flatMap(r=>[r.pay,r.gain])]){
    if(drop===null)list.push(0);
    else list.splice(drop,1);
  }
  return next;
}
