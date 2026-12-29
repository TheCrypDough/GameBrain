import {letter} from './boards.mjs';

export function survival({stock,costs,price,stop}){
  const legs=costs.split(/ +/u);
  if(legs.length>12||legs.some(t=>!/^[-+]?(?:0|[1-9]\d?)$/u.test(t)))
    throw new Error('Enter 1–12 whole costs from −99 to 99, separated by spaces. Use a negative cost for a pickup.');
  if(stop>=legs.length)throw new Error('Choose a spending point before the last leg. 0 is at departure.');
  function journey(spend){
    let amount=stock;
    const rows=[{label:'Start',amount}],failure=()=>({rows,amount,at:rows.at(-1).label});
    for(let i=0;i<legs.length;i++){
      if(spend&&i===stop){
        amount-=price;
        rows.push({label:'Spend',amount});
        if(amount<0)return failure();
      }
      amount-=Number(legs[i]);
      rows.push({label:'Leg '+(i+1),amount});
      if(amount<0)return failure();
    }
    return {rows,amount};
  }
  const direct=journey(false),trade=journey(true);
  const line=r=>r.at?'short by '+(-r.amount)+' at '+r.at.toLowerCase():'home with '+r.amount;
  const ledger=legs.map(Number).join(' ');
  // The highest running cost must be covered before later pickups count.
  let total=0,minimum=0;
  for(const cost of legs){total+=Number(cost);minimum=Math.max(minimum,total);}
  const rescue='Without a purchase, start with at least '+minimum+' units. '+
    (minimum>99?'Reduce early costs or add an earlier pickup before retrying.':
      stock<minimum?'Restart with '+(minimum-stock)+' more or reduce early costs.':
        'If a purchase strands you, restart with the original stock and skip it.');
  const timeline=[direct,trade].map((r,i)=>({label:i?'Spend '+price:'Keep stock',state:r.rows,line:line(r)}));
  return {style:'bars',title:direct.at?'The trip needs more supplies':trade.at?'Save the supply for the trip':'Both plans get home',
    timeline,result:'Without the purchase, '+line(direct)+'. With the purchase, '+line(trade)+'. A negative balance stops the trip. Future pickups cannot pay an earlier cost.',
    stats:[['Starting stock',stock],['Legs',legs.length],['Purchase',price]],ok:true,
    facts:{rescue,clock:'Start with '+stock+' units. Each leg costs, in order, '+ledger+'. Only negative costs add stock. A purchase of '+price+' is optional before leg '+(stop+1)+'. Zero is allowed.',
      trade:'Without the purchase, '+line(direct)+'. With the purchase, '+line(trade)+'. Stop before any unaffordable action. Do not assume extra supplies.'}};
}

export function squad({units,lanes,recall,crossed,delay}){
  if(lanes>units)throw new Error('Use no more open lanes than units.');
  if(recall>units||crossed>=units)throw new Error('Select a unit in this group. Send the recall before the entire group arrives.');
  if(crossed>=recall)throw new Error('That unit already crossed. Move the recall earlier or choose another unit.');
  const queue=Array.from({length:units},(_,i)=>i+1),home=[],past=[];
  const timeline=[],take=(label,line)=>{
    timeline.push({label,line,state:{waiting:queue.slice(),past:past.slice(),home:home.slice()}});
  };
  take('Order','All units are queued in number order.');
  // Boundary is a requested count, so the gate can stop mid-batch.
  while(past.length<crossed){
    const batch=queue.splice(0,Math.min(lanes,crossed-past.length));
    past.push(...batch);take('Cross','Crossed '+batch.join(', ')+'.');
  }
  home.push(queue.splice(queue.indexOf(recall),1)[0]);
  take('Recall','Unit '+recall+' returns home. Its old order is canceled.');
  if(delay&&queue.length)take('Wait','Gate closed for '+delay+' ticks. The remaining units keep their slots.');
  const left=queue.length;
  while(queue.length){
    const batch=queue.splice(0,lanes);
    past.push(...batch);take('Cross','Crossed '+batch.join(', ')+'.');
  }
  return {style:'units',timeline,ok:true,title:'Unit '+recall+' returns home',
    result:'All other units keep their order. A recall cannot move a unit back into the crossing queue.',
    stats:[['Selected',units],['Across',past.length],['Recalled',home.length]],
    facts:{order:'Send '+units+' units in number order through '+lanes+' open lanes. After '+crossed+' arrive, recall unit '+recall+' before it crosses.'+
      (delay&&left?' Hold the gate for '+delay+' ticks after recall.':''),
      rally:'Unit '+recall+' goes home and stays there. Only units '+past.join(', ')+' cross, in that order. No new order or automatic regroup.'}};
}

export function runmap({seed,rooms,reward,keeps}){
  // A fixed recipe makes a seed reproducible even if the app reloads.
  let state=seed;
  const next=n=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return Math.floor(state*n/4294967296);};
  const gate=3+next(rooms-2),key=1+next(gate-1);
  const site=[...Array(rooms)].map((_,i)=>i+1).filter(n=>n!==key&&n!==gate);
  const cache=site[next(site.length)];
  const layout=Array.from({length:rooms},(_,i)=>i+1===key?'Key':i+1===gate?'Lock':i+1===cache?'Optional':letter(next(6)));
  let bag={key:false,reward:false,keeps:false};
  const timeline=[],snapshot=(label,at,desc)=>timeline.push({label,state:{layout,at,...bag},line:desc});
  snapshot('Start',0,'The run begins empty. The durable reward has not been earned yet.');
  for(let i=1;i<=rooms;i++){
    if(i===key){
      bag.key=true;snapshot('Key',i,'Collect the key once.');
      const checkpoint=JSON.stringify({bag,room:i});
      const save=JSON.parse(checkpoint);
      bag=save.bag;
      snapshot('Resume',save.room,'Restore this room and inventory. No extra key is granted.');
    }else if(i===gate){
      if(!bag.key)throw new Error('A key is required before this room.');
      bag.key=false;bag.keeps=true;snapshot('Unlock',i,'Spend the key. Earn '+keeps+' once.');
    }else if(i===cache){
      bag.reward=true;snapshot('Detour',i,'Take '+reward+' from a side branch. The required route also works without it.');
    }else snapshot('Move',i,'Room '+i+' is open.');
  }
  bag.key=false;bag.reward=false;
  snapshot('Restart',0,'After defeat, only '+keeps+' remains.');
  return {style:'rooms',timeline,ok:true,title:'Key before lock, even after a reload',
    result:'Room '+key+' holds the key. The optional branch at room '+cache+' never blocks the lock. The route continues through room '+gate+'.',
    stats:[['Seed',seed],['Rooms',rooms],['Detour',cache]],
    facts:{seed:'Route v1, seed '+seed+', '+rooms+' rooms. Resume after room '+key+' with the key claimed once. '+(cache<key?'Keep the earlier optional pickup if taken.':'The optional pickup is ahead.'),
      path:'Room '+key+' grants the key before the lock in room '+gate+'. Room '+cache+' offers an optional '+reward+'. Reaching the lock never requires this detour.',
      reset:'Opening the lock grants '+keeps+'. After defeat, only '+keeps+' persists. Clear the key and '+reward+'.'}};
}

export function crossGate(names,prior,token){
  const {laps,index,ignored,resets}=prior;
  if(token==='R'){
    return {label:'Reset',line:'Return before '+names[index]+'. The clock continues.',state:{...prior,resets:resets+1}};
  }
  if(token!==names[index]){
    return {label:token,line:token.startsWith('-')?'Reverse crossing. No credit.':'Out of order. Pass '+names[index]+' next.',
      state:{...prior,ignored:ignored+1}};
  }
  if(index+1===names.length){
    return {label:token,line:'Lap '+(laps+1)+' complete.',state:{...prior,index:0,laps:laps+1}};
  }
  return {label:token,line:'Gate counted. Next is '+names[index+1]+'.',state:{...prior,index:index+1}};
}

export function racing({gates,events}){
  const tokens=events.split(/\s+/u),names=Array.from({length:gates},(_,i)=>letter(i));
  if(tokens.length>24||tokens.some(t=>t!=='R'&&(!/^-?[A-J]$/u.test(t)||!names.includes(t.at(-1)))))
    throw new Error('Use 1–24 entries, separated by spaces. Gates are A to '+names.at(-1)+'. Use a minus sign for reverse, or R for reset.');
  const timeline=[{label:'Start',line:'The first valid gate is A.',state:{names,index:0,laps:0,ignored:0,resets:0}}];
  for(const token of tokens)timeline.push(crossGate(names,timeline.at(-1).state,token));
  const {index,laps,ignored,resets}=timeline.at(-1).state;
  return {style:'gates',timeline,ok:true,title:'Next valid gate is '+names[index],
    result:'A reverse or missed gate never advances the lap. Reset places the vehicle before the next required gate and keeps the timer running.',
    stats:[['Completed laps',laps],['Ignored',ignored],['Resets',resets]],
    facts:{gates:'Order '+names.join(' ')+'. '+tokens.join(' ')+'. Laps '+laps+', ignored '+ignored+'. No reverse credit. Next '+names[index]+'. Reset before it. Clock runs.'}};
}
