import {act,describe,met,replay,limits} from './rules.mjs';
import {chargeTrade} from './loops.mjs';
import {tag,gem,button} from './pieces.mjs';

export function play(root,changed,announce,draft,stage){
  const $=name=>root.querySelector('[data-sy="'+name+'"]');
  let rules,steps=[],states=[],guide=null,worker=null,items=[],buttons=[];
  function goal(){return describe(rules,rules.goal.items,rules.goal.xp);}
  function result(){
    for(const b of $('report').querySelectorAll('button'))b.disabled=false;
    $('check').disabled=false;
  }
  function change(){
    paint();
    changed();
  }
  function advance(index,follow=false){
    if(steps.length>=limits.history)return;
    const next=act(rules,states.at(-1),index,steps.length);
    if(next.error){announce(next.error);return;}
    if(!follow)guide=null;
    steps.push(index);states.push(next);change();
  }
  function build(){
    items=rules.stock.map((row,i)=>{
      const frame=tag('div','sy-item'),num=tag('strong'),bar=tag('progress'),label=tag('div');
      bar.setAttribute('aria-label',row.name+' capacity');
      bar.max=row.cap;
      label.append(tag('span','',row.name),num,bar);
      frame.append(gem(i),label);
      return {frame,num,bar};
    });
    $('inventory').replaceChildren(...items.map(i=>i.frame));
    $('goal').textContent=goal();
    buttons=rules.moves.map((move,i)=>{
      const action=button('',()=>advance(i),'sy-action');
      action.dataset.action=i;
      const left=tag('span'),cost=describe(rules,move.pay),gain=describe(rules,move.gain,move.xp);
      left.append(tag('strong','',move.name),tag('small','',(cost||'Free')+' → '+(gain||'Spend')+(move.gate?' · Requires '+move.gate+' XP':'')));
      action.append(left,tag('span','sy-hint'));
      return action;
    });
    $('actions').replaceChildren(...buttons);
  }
  function logLine(n){
    const before=states[n],after=states[n+1];
    const changes=after.items.flatMap((value,i)=>{
      const delta=value-before.items[i];
      return delta?[(delta>0?'+':'')+delta+' '+rules.stock[i].name]:[];
    });
    if(after.xp>before.xp)changes.push('+'+(after.xp-before.xp)+' XP');
    return rules.moves[steps[n]].name+' · '+changes.join(' · ');
  }
  function paint(){
    const now=states.at(-1),won=met(rules.goal,now);
    $('turn').textContent='Turn '+now.turn;
    $('xp').textContent=now.xp+' XP';
    $('goal').closest('.sy-target').classList.toggle('sy-win',won);
    for(const [i,{num,bar}] of items.entries()){
      num.textContent=now.items[i]+' / '+rules.stock[i].cap;bar.value=now.items[i];
    }
    $('undo').disabled=!steps.length;
    $('restart').disabled=!steps.length&&!guide;
    $('log-title').textContent='Turn history · '+steps.length;
    $('log').replaceChildren(...steps.map((_,i)=>tag('li','',logLine(i))));
    for(const [i,button] of buttons.entries()){
      const {error}=act(rules,now,i);
      button.disabled=!!error||steps.length>=limits.history;
      button.querySelector('.sy-hint').textContent=won?'Finished':steps.length===limits.history?'Turn limit':error||'Play →';
    }
    const end=guide&&guide.steps.length===now.turn;
    $('last').textContent=won?'Goal reached in '+now.turn+' turn'+(now.turn===1?'':'s')+'.':
      end&&guide.loop?'Earned '+guide.loop.xp+' XP on the highlighted exchange without using up any items.':
      end&&guide.trap?'This inventory cannot reach the goal. Try undoing the last turn.':
      steps.length===limits.history?'500 turns recorded. Undo or restart to continue.':
      !buttons.some(b=>!b.disabled)?'No available actions. Try different costs or starting amounts.':
      now.turn?logLine(now.turn-1):'Start with any available action.';
    $('step').hidden=!guide||end;
    if(guide&&!end)$('step').textContent='Next · '+rules.moves[guide.steps[now.turn]].name;
  }
  function trace(path,trap,loop){
    guide={steps:path,trap,loop};
    steps=[];states=replay(rules,steps);change();
    const destination=path.length?$('step'):$('last');
    destination.scrollIntoView({block:'center'});
    if(path.length)destination.focus({preventScroll:true});
  }
  function reset(model,trail){
    if(worker)worker.terminate();
    worker=null;guide=null;
    rules=model;steps=[...trail];states=replay(rules,steps);
    $('report').replaceChildren(tag('p','','Find a route and check for choices that prevent recovery.'));
    result();build();paint();
  }
  $('undo').onclick=()=>{
    if(!steps.length)return;
    guide=null;steps.pop();states.pop();change();
  };
  $('restart').onclick=()=>{guide=null;steps=[];states=replay(rules,steps);change();};
  $('step').onclick=()=>{if(guide&&steps.length<guide.steps.length)advance(guide.steps[steps.length],true);};
  function show(data){
    const board=$('report');
    worker?.terminate();worker=null;
    board.replaceChildren();
    if(data.error){board.append(tag('p','',data.error));result();return;}
    const {count,route,partial,trap}=data;
    board.append(tag('p','sy-caption',count.toLocaleString()+' distinct states · '+(partial?'Search limit reached':'Search complete')));
    function display(steps,trap){
      const labels=steps.map(i=>rules.moves[i].name);
      const lead=trap?'No recovery after ':partial?'One route · ':'Shortest route · ';
      const title=lead+steps.length+' turn'+(steps.length===1?'':'s');
      const block=tag('div',trap?'sy-path sy-risk':'sy-path');
      block.append(tag('strong','',title),tag('p','',labels.join(' → ')),
        button(trap?'Try this dead end':'Try this route',()=>trace(steps,trap)));
      board.append(block);
    }
    if(route?.length)display(route,false);
    else if(route)board.append(tag('p','','The player already has the goal at the start.'));
    else board.append(tag('p','sy-risk',partial?'No route found in this search. Reduce the amounts or number of actions to check more of the system.':
      'The goal is unreachable. Check resources with no source, XP requirements and storage limits.'));
    if(trap)display(trap,true);
    else if(partial)board.append(tag('p','','The search ended before every choice was checked. Recovery remains unknown.'));
    else if(route?.length)board.append(tag('p','','Every reachable inventory can still finish.'));
    const {loop}=data;
    if(loop){
      const list=path=>path.map(i=>rules.moves[i].name).join(' → ');
      const block=tag('div','sy-path sy-risk');
      block.append(tag('strong','','XP without a net cost'));
      if(loop.entry.length)block.append(tag('p','','First · '+list(loop.entry)));
      block.append(tag('p','',list(loop.steps)+' gives '+describe(rules,loop.gain,loop.xp)+' without losing items.'),
        button('Try this exchange',()=>trace([...loop.entry,...loop.steps],false,loop)));
      const fix=chargeTrade(rules,loop);
      if(fix){
        const {index,resource,value}=fix;
        block.append(tag('p','',rules.moves[index].name+' could return '+value+' '+rules.stock[resource].name+
          ' instead of '+rules.moves[index].gain[resource]+'. Check the path again after applying.'),
          button('Preview lower return',()=>stage(fix)));
      }
      board.append(block);
    }
    board.append(button('Rebalance with a crew',()=>draft(rules,data)));
    if(route?.length||trap||loop)board.append(tag('p','sy-caption','Trying a route restarts the current playtest. Save any turns you want to keep first.'));
    result();
  }
  $('check').onclick=()=>{
    if(worker)return;
    $('check').disabled=true;
    $('report').textContent='Checking reachable inventories…';
    try{
      const run=new Worker(new URL('./check.mjs',import.meta.url),{type:'module'});
      worker=run;
      run.onmessage=event=>{if(worker===run)show(event.data);};
      run.onerror=()=>{if(worker===run)show({error:'Could not start the balance check. Reopen Studio to retry.'});};
      run.postMessage(rules);
    }catch{show({error:'This browser could not start the balance check.'});}
  };
  return {reset,trail:()=>[...steps]};
}
