import {begin,actions,turn,moment,objective} from './rules.mjs';

export function assemble(size,stock=0){
  if(![2,3,4].includes(size))throw new Error('Choose two, three or four seats.');
  return {heroes:Array.from({length:size},()=>({...begin(),stock})),votes:Array(size).fill(''),finder:null};
}
export const tieBreaker=(group,rules)=>rules?.tie==='P1'?0:group.finder;
export function verdict(group,rules){
  const {votes}=group;
  if(votes.includes(''))return '';
  const a=votes.filter(v=>v==='first').length;
  return a*2===votes.length?votes[tieBreaker(group,rules)]:a*2>votes.length?'first':'second';
}
export function opportunities(d,group,seat,rules){
  const m=group.heroes[seat];
  const list=actions(d,m).map(action=>{
    if(action.key!=='first'&&action.key!=='second')return action;
    return {...action,label:'Vote · '+action.label,blocked:group.votes[seat]===action.key?'Your vote':''};
  });
  if(m.stock>0&&!m.finished)group.heroes.forEach((other,i)=>{
    if(i!==seat&&(other.here===m.here||rules?.share==='Anywhere')&&other.hero&&!other.finished&&other.stock<12)
      list.push({key:'give'+i,label:'Give 1 '+d.supply+' to P'+(i+1),blocked:''});
  });
  return list;
}
export function partyTurn(d,group,seat,key,rules){
  const available=opportunities(d,group,seat,rules).find(a=>a.key===key&&!a.blocked);
  if(!available)throw new Error('This action is unavailable. Check your location and supplies.');
  const {heroes,votes}=structuredClone(group);
  let {finder}=group;
  const m=heroes[seat];
  if(key==='first'||key==='second'){
    votes[seat]=key;
    m.steps++;
    const decision=verdict({votes,finder},rules);
    if(decision)for(const player of heroes)player.end=decision;
  }else if(key.startsWith('give')){
    heroes[Number(key.slice(-1))].stock++;
    m.stock--;m.steps++;
  }else{
    heroes[seat]=turn(d,m,key);
    if(key==='guide'||key==='unlock'){
      finder=seat;
      for(const player of heroes)player.route=key;
    }
  }
  return {heroes,votes,finder};
}
export function directions(d,group,seat,rules){
  const m=group.heroes[seat];
  const line=moment(d,m);
  let goal=objective(d,m);
  if(m.hero&&m.route&&!m.end){
    const voted=group.votes[seat],n=group.votes.filter(Boolean).length;
    goal=voted?'Waiting for '+(group.heroes.length-n)+' more vote'+(n===group.heroes.length-1?'':'s'):
      m.here===5?'Cast your vote':'Vote at '+d.tower;
    if(m.here===5){
      const prompt=d.interlude?d.interlude.reminder+' '+d.interlude.clue+' ':'';
      line.text=prompt+(voted?'You chose “'+d[voted]+'”. You can change your vote here until everyone votes.':
        'Everyone votes here. P'+(tieBreaker(group,rules)+1)+' breaks a tie.');
    }
    if(m.here===0)line.text='The party has '+d.item+'. Meet at '+d.tower+' to vote.';
  }
  if(m.here===4&&m.route)line.text='P'+(group.finder+1)+' recovered '+d.item+' for the whole party.';
  return {line,goal};
}
