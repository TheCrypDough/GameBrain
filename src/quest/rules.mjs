import {places,exits,pack,unpack} from './track.mjs';

export function begin(){
  return {here:0,hero:'',pledge:'open',stock:0,key:false,friend:false,route:'',end:'',
    paid:false,finished:false,xp:0,visits:[1,0,0,0,0,0,0],steps:0};
}
const cost=(d,m)=>d.cost-(m.hero==='maker'?1:0);
const gift=(d,m)=>d.favor-(m.hero==='envoy'?1:0);
export function objective(d,m){
  if(m.finished)return 'Journey complete';
  if(!m.hero)return 'Choose how you travel';
  if(m.paid&&m.xp>=d.gateXP)return m.here===6?'The pass is open':'Leave by '+d.gate;
  if(m.end&&!m.paid)return m.here===0?'Collect your reward':'Return to '+d.keeper+' at '+d.town;
  if(m.route&&!m.end)return m.here===5?'Choose what happens next':'Carry '+d.item+' to '+d.tower;
  if(!m.paid&&(m.key||m.friend))return m.here===4?'Recover '+d.item:'Visit '+d.vault;
  const path=[];
  if(!m.key)path.push(d.shop+' · '+cost(d,m)+' '+d.supply);
  if(!m.friend)path.push(d.camp+' · '+gift(d,m)+' '+d.supply);
  return (m.paid?'Earn 2 XP at ':'Choose a route · ')+path.join(' or ');
}
export function moment(d,m,skipped=false){
  const where=d[places[m.here]],line=(speaker,text)=>({speaker,text});
  if(m.finished)return line(where,m.end==='first'?d.echoA:d.echoB);
  if(!m.hero)return line(d.keeper,d.offer);
  switch(m.here){
    case 0:
      if(m.end)return line(d.keeper,m.end==='first'?d.aLine:d.bLine);
      if(m.route)return line(d.keeper,'Take '+d.item+' to '+d.tower+'. The decision is yours.');
      if(m.pledge==='refused')return line(d.keeper,d.refusal);
      if(m.pledge==='accepted')return line(d.keeper,'Open '+d.vault+' with '+d.tool+' or ask '+d.ally+' to help.');
      return line(d.keeper,d.offer);
    case 1:return line(where,'Gather '+d.supply+' to trade at '+d.shop+' or '+d.camp+'. Carry up to 12.');
    case 2:return line(where,m.key?'You have '+d.tool+'.':'Make '+d.tool+' with '+cost(d,m)+' '+d.supply+' and earn 2 XP.');
    case 3:return line(d.ally,m.friend?'I’ll walk with you. You keep the promise.':
      gift(d,m)?'Bring me '+gift(d,m)+' '+d.supply+'. I’ll show you the way.':'I know your people. Come with me.');
    case 4:return line(where,m.route?'The relic has been taken.':m.friend||m.key?'Choose how to take '+d.item+'.':
      'Bring '+d.tool+' or recruit '+d.ally+' at '+d.camp+'.');
    case 5:
      if(d.interlude&&m.route){
        const c=d.interlude;
        return line(where,m.end?(m.end==='first'?c.replyA:c.replyB)+' '+c.echo:
          (skipped?c.reminder:c.line)+' '+c.clue);
      }
      return line(where,m.end?'You chose “'+d[m.end]+'”. This choice will be remembered.':m.route?
      'Use '+d.item+' once. Return to '+d.keeper+' to see what changed.':'Find '+d.item+' in '+d.vault+'.');
    case 6:return line(where,m.paid?(m.xp>=d.gateXP?'The way is open.':'You need '+(d.gateXP-m.xp)+' more XP. Earn it on the other route.'):
      'You need a reward from '+d.keeper+' and '+d.gateXP+' XP to pass.');
  }
}
export function actions(d,m){
  const result=[];
  const add=(key,label,blocked='')=>result.push({key,label,blocked});
  if(m.finished)return result;
  if(!m.hero){
    add('maker',d.maker+' · craft for '+(d.cost-1));
    add('envoy',d.envoy+' · recruit for '+(d.favor-1));
    return result;
  }
  switch(m.here){
    case 0:
      if(m.end&&!m.paid)add('claim','Collect '+(m.end==='first'?d.xpA:d.xpB)+' XP');
      if(!m.end&&m.pledge!=='accepted')add('accept',m.pledge==='refused'?'Reconsider':'Accept');
      if(!m.end&&m.pledge==='open')add('decline','Decline for now');
      break;
    case 1:
      add('gather','Gather '+Math.min(d.yield,12-m.stock)+' '+d.supply,m.stock===12?'Bag full':'');break;
    case 2:
      if(!m.key)add('craft','Craft '+d.tool+' · +2 XP',m.stock<cost(d,m)?'Gather at '+d.mine:'');
      break;
    case 3:
      if(!m.friend)add('recruit','Recruit '+d.ally+' · +2 XP',m.stock<gift(d,m)?'Gather at '+d.mine:'');
      break;
    case 4:
      if(!m.route){
        if(m.key)add('unlock','Use '+d.tool);
        if(m.friend)add('guide','Follow '+d.ally);
      }
      break;
    case 5:
      if(m.route&&!m.end){add('first',d.first);add('second',d.second);}
      break;
    case 6:if(m.paid&&m.xp>=d.gateXP)add('leave','Cross the pass');break;
  }
  for(const to of exits(d,m.here))add('go'+to,d[places[to]]);
  return result;
}
export function turn(d,m,key){
  const action=actions(d,m).find(a=>a.key===key);
  if(!action||action.blocked)throw new Error('This step is unavailable.');
  const v={...m,steps:m.steps+1};
  switch(key){
    case 'envoy':case 'maker':v.hero=key;break;
    case 'accept':v.pledge='accepted';break;
    case 'decline':v.pledge='refused';break;
    case 'gather':v.stock=Math.min(12,m.stock+d.yield);break;
    case 'craft':v.stock-=cost(d,m);v.key=true;v.xp+=2;break;
    case 'recruit':v.stock-=gift(d,m);v.friend=true;v.xp+=2;break;
    case 'unlock':case 'guide':v.route=key;break;
    case 'first':case 'second':v.end=key;break;
    case 'claim':v.paid=true;v.xp+=m.end==='first'?d.xpA:d.xpB;break;
    case 'leave':v.finished=true;break;
    default:
      v.here=Number(key.slice(2));
      v.visits=[...m.visits];v.visits[v.here]++;
  }
  return v;
}
export function replay(d,moves){
  if(!Array.isArray(moves)||moves.length>2048)throw new Error('Use a play save up to 2,048 turns.');
  let current=begin();
  for(const key of moves)current=turn(d,current,key);
  return current;
}
export function saveRun(data,moves){
  replay(data,moves);
  return {version:1,format:'gamebrain.quest-run',quest:pack(data),moves:[...moves]};
}
export function readRun(data,raw){
  if(raw?.format!=='gamebrain.quest-run'||raw.version!==1||Object.keys(raw).length!==4||
    JSON.stringify(pack(unpack(raw.quest)))!==JSON.stringify(pack(data)))throw new Error('Choose a play save for this version of the quest.');
  replay(data,raw.moves);
  return [...raw.moves];
}
