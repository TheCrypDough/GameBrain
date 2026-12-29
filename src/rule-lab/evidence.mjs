import {letter} from './boards.mjs';

// Describe only this prefix of a playtest. Never read a later move, the
// creator's trial attempt, the crew's drafts or a saved puzzle solution.
function observations({key,settings:s},t,events){
  const active=events.at(-1)==='undo';
  const last=active?'Undo. ':events.length?'':'Before play. ';
  switch(key){
    case 'puzzle':{
      const difference=[...t.value].findIndex((b,i)=>s.target[i]!==b);
      const current='Board '+t.value+'. Goal '+s.target+'.';
      const visible=active?'Undo returned the lamps to '+t.value+'.':last+current;
      const hint=difference<0?'Ask which lamps changed. Replay from reset without naming the winning switches.':
        'Compare lamp '+(difference+1)+' to the goal. Which switches touch that lamp? A second press reverses a switch.';
      const masks=s.wiring.split(' ').map((v,i)=>letter(i)+' flips '+v).join(', ');
      return {result:visible,lesson:'Read 1 as on, 0 as off. Each switch flips its marked lamps. '+current,hint,
        recovery:'Undo restores the previous pattern in one step. Start over returns to '+s.initial+'.',
        genre:[['rule','Start '+s.initial+'. Goal '+s.target+'. '+masks+'.'],['hint',hint]]};
    }
    case 'tactics':{
      return {result:last+'At '+t.at+'. '+t.measure+'. '+t.heading+'.',
        lesson:'Preview one marked exit. Count every step and look for the storm at '+s.warning+' before confirming.',
        recovery:'Cancel a preview to choose again. Undo a commitment to return to its preview.',
        genre:[['turn',s.width+' by '+s.height+' grid. Start '+s.start+'. '+s.budget+' points. One per orthogonal step. '+
          'Blocked cells are '+(s.blocked||'none')+'. Only a confirmed legal move or wait ends this turn.'],
          ['preview',t.preview?t.line:'Current path '+t.route.join(' to ')+'. '+t.measure+'. '+t.heading+'.'],
          ['intent','Only '+s.warning+' is dangerous at turn end. Passing through earlier is safe. Waiting at '+s.start+' is '+
            (s.start===s.warning?'dangerous':'safe')+'.']]};
    }
    case 'squad':return {result:last+'Across '+(t.past.join(', ')||'none')+'. Home '+(t.home.join(', ')||'none')+'. '+t.heading+'.',
      lesson:'Identify unit '+s.recall+'. Count arrivals before giving the recall. The other units keep their places.',
      recovery:'Undo an order to restore the previous queue and count.',
      genre:[['order','Move '+s.units+' through '+s.lanes+' lanes. Recall '+s.recall+' when '+s.crossed+' have crossed. A recall cancels the old order.']]};
    case 'survival':return {result:last+'Leg '+t.leg+'. '+t.measure+'. '+t.heading+'.',
      lesson:'Read the cost of the next leg before spending. Later pickups cannot pay earlier costs.',
      recovery:'Undo to return to the prior balance and current leg. Restart to reset the purchase.',
      genre:[['clock','Start with '+s.stock+' units. Costs in order '+s.costs+'. Negative costs add stock. Optional price '+s.price+' after '+s.stop+' legs. Zero is allowed.']]};
    case 'runmap':return {result:last+'Room '+t.at+'. Carrying '+(t.pack.join(', ')||'nothing')+'.',
      lesson:'Compare the bag before and after a checkpoint reload. Reload restores the saved inventory.',
      recovery:'Undo restores the prior room and bag. Restart after the lock keeps only the permanent reward.',
      genre:[['seed','Seed '+s.seed+' with '+s.rooms+' rooms. Now at room '+t.at+'. '+(t.save?'Checkpoint at the key room.':'No active checkpoint.')]]};
    case 'racing':{
      const g=t.progress;
      const result=last+'Counted '+(g.laps?s.gates:g.index)+' of '+s.gates+'. Resets '+g.resets+'. '+
        (g.laps?'Lap finished.':'Next '+letter(g.index)+'.');
      return {result,lesson:'Cross gates in order from A. A reverse or wrong gate does not count.',
        recovery:'Return to track keeps counted gates and the running clock. Start over clears both.',
        genre:[['gates','A to '+letter(s.gates-1)+' forward only. Return before the next required gate without restarting the clock. '+result]]};
    }
  }
}

export function replayEvidence(game,state,events,option,brief){
  const {result,lesson,hint,recovery,genre}=observations(game,state,events);
  const names=events.map(x=>x==='gear'?'shift':x).join(' → ');
  const moves=names.length>92?'Last action · '+events.at(-1):names||'Before play';
  const observed=moves+'. '+result;
  const choices=[
    ['onboarding-designer','lesson',lesson],
    ...(hint?[['onboarding-designer','hint',hint]]:[]),
    ['debugging-specialist','repro',observed],
    ['test-engineer','steps','Repeat the saved moves. Check the observed result. '+result],
    ['playability-specialist','attempt','Saved attempt · '+observed],
    ['independent-evidence-reviewer','claim','Only the replayed state is established. '+result],
    ['player-researcher','limits','A replay captures moves. It does not establish intent or confusion.'],
    ['accessibility-qa-specialist','task','Try the same outcome without precise pointer input. '+result],
    ['controls-designer','cancel',recovery],
    ['gameplay-systems-engineer','reset',recovery],
    ...genre.map(([field,value])=>[option.designer,field,value])
  ];
  let room=option.capacity-brief.length;
  const fixed=[];
  for(const [id,field,value] of choices){
    const slot=option.slots.find(r=>r.id===id&&r.field===field);
    if(!slot||value.length>slot.max||value.length+slot.cost>room)continue;
    room-=value.length+slot.cost;
    fixed.push([id,field,value]);
  }
  return fixed;
}
