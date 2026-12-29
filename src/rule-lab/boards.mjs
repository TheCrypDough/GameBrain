// Bounded, local state searches for two small design exercises. No solver
// consumes a model response. Every switch and tile is a creator setting.
export const letter=n=>String.fromCharCode(65+n);
const bits=(v,n)=>v.toString(2).padStart(n,'0');
const count=v=>[...v].filter(x=>x==='1').length;
const presses=moves=>moves.map(letter).join(' ');

function shortest(start,goal,moves,size){
  const seen=new Set([start]),queue=[[start,[]]];
  for(let i=0;i<queue.length&&i<size;i++){
    const [value,path]=queue[i];
    if(value===goal)return path;
    for(const [action,next] of moves(value)){
      if(!seen.has(next)){
        seen.add(next);
        queue.push([next,[...path,action]]);
      }
    }
  }
}

// Each switch flips the same fixed subset of lights on every press. A
// shortest answer never needs the same switch twice, regardless of order.
export function circuit(settings){
  const {initial,target,wiring}=settings,n=initial.length;
  const masks=wiring.trim().split(/\s+/u);
  if(n<2||n>12||!(/^[01]+$/u.test(initial)&&/^[01]+$/u.test(target))||n!==target.length)
    throw new Error('Use the same number of lights in Start and Goal. Enter 2–12 digits. 1 means on and 0 means off.');
  if(!masks.length||masks.length>12||masks.some(m=>m.length!==n||!/^[01]+$/u.test(m)||!m.includes('1')))
    throw new Error('Use up to 12 switches. Each needs '+n+' digits and at least one 1. Separate switches with spaces.');
  const numbers=masks.map(m=>parseInt(m,2)),goal=parseInt(target,2);
  const toggle=(state,id)=>bits(parseInt(state,2)^numbers[id],n);
  const solve=state=>shortest(parseInt(state,2),goal,v=>numbers.map((m,i)=>[i,v^m]),2**n);
  return {masks,toggle,solve};
}
export function puzzle(settings){
  const {initial,target,wiring,attempt}=settings,{masks,toggle,solve}=circuit(settings);
  const answer=solve(initial);
  const trial=attempt.toUpperCase().replace(/ +/gu,'');
  if(trial.length>48||[...trial].some(c=>!/^[A-L]$/u.test(c)||c.charCodeAt(0)-65>=masks.length))
    throw new Error('Try up to 48 switch presses. Use '+(masks.length===1?'A':'A to '+letter(masks.length-1))+'.');
  let current=initial;
  const timeline=[{label:'Start',state:initial}];
  for(const c of trial){
    current=toggle(current,c.charCodeAt(0)-65);
    timeline.push({label:c,state:current});
  }
  const playable=!!answer?.length,solved=current===target;
  const mismatch=count(bits(parseInt(current,2)^parseInt(target,2),initial.length));
  const progress=trial?solved?'The proposed moves work.':'The proposed moves leave '+mismatch+(mismatch===1?' light wrong.':' lights wrong.'):'Test a solution with the switches on the board.';
  const proof=playable?presses(answer):'';
  return {style:'lights',timeline,masks,proof,ok:playable,
    title:!answer?'No path to this goal':!answer.length?'Already solved at the start':trial&&solved?'Goal reached':trial?'Try another sequence':'This puzzle has a solution',
    result:!answer?'Change a switch or the goal. Every reachable pattern was checked.':!answer.length?'Change Start or Goal to make a playable challenge.':progress,
    stats:[['Lights',initial.length],['Pressed',trial.length],['Fewest',answer?.length??'—']],
    facts:playable?{rule:'Start '+initial+'. Goal '+target+'. 1 is on. Each press flips the marked lights. '+
      masks.map((m,i)=>letter(i)+' '+m).join(', ')+'.',
      hint:'Compare light '+([...initial].findIndex((bit,i)=>bit!==target[i])+1)+' with its goal. Which switches touch it? If a move changes the wrong light, press that same switch again to undo it.',
      solution:'Shortest verified sequence from '+initial+' to '+target+' is '+proof+' ('+answer.length+(answer.length===1?' press). Undo':' presses). Undo')+' repeats the last flip.'}:{}};
}

export function tactics(settings){
  const {width,height,start,route,other,budget,blocked,warning}=settings;
  const all=Array.from({length:width*height},(_,i)=>letter(i%width)+(Math.floor(i/width)+1));
  const walls=new Set(blocked?blocked.split(/\s+/u):[]);
  const target=[start,route,other];
  if([...walls,...target,warning].some(s=>!all.includes(s)))
    throw new Error('Use cells on the board, from A1 to '+all.at(-1)+'. Separate blocked cells with spaces.');
  if(target.some(p=>walls.has(p))||new Set(target).size!==3||walls.has(warning))
    throw new Error('Choose three distinct open cells for the start and destinations. Put the warning on an open cell.');
  const adjacent=cell=>{
    const i=all.indexOf(cell);
    const x=i%width;
    return [x+1<width&&all[i+1],all[i+width],x>0&&all[i-1],all[i-width]]
      .filter(t=>t&&!walls.has(t)).map(t=>[t,t]);
  };
  const paths=[route,other].map(end=>{
    const steps=shortest(start,end,adjacent,all.length);
    const allowed=!!steps&&steps.length<=budget;
    return {end,steps,allowed,risk:(allowed?end:start)===warning,
      line:!steps?end+' blocked':end+' costs '+steps.length+(allowed?'':' (over budget)')};
  });
  const legal=paths.filter(t=>t.allowed);
  const remarks=paths.map(t=>t.line+(t.allowed?t.risk?', exposed':', safe':', stay at '+start)).join('. ')+'.';
  const timeline=paths.map(t=>({label:t.end,state:t.steps?[start,...t.steps]:[start],line:t.line,
    detail:t.allowed?budget-t.steps.length+' points left. '+(t.risk?'Exposed.':'Safe.'):'Move refused. No cost and no turn spent.'}));
  return {style:'board',timeline,all,paths,ok:true,
    title:legal.length===2?'Both moves fit the budget':legal.length===1?'Only one move fits':'Neither move fits',
    result:'The warning resolves on '+warning+' after a committed turn. Crossing it earlier is safe. Refused moves leave the turn open.',
    stats:[['Points',budget],['Cost to '+route,paths[0].steps?.length??'—'],['Cost to '+other,paths[1].steps?.length??'—']],
    facts:{turn:width+' by '+height+' grid. Start '+start+'. '+budget+' points, one per orthogonal step. Blocked cells are '+([...walls].join(' ')||'none')+'. A valid move or wait ends the turn. Refuse illegal moves at no cost.',
      preview:remarks,intent:'Only '+warning+' is dangerous at turn end. Moving through is safe. Waiting at '+start+' is '+(warning===start?'dangerous':'safe')+'.'}};
}
