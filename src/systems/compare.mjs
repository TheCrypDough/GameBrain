import {tag,button} from './pieces.mjs';
import {changes,followRun,outcome,compareRequest,turns} from './changes.mjs';

export function comparisons(root,{ask,model,apply,draft}){
  const $=name=>root.querySelector('[data-sy="'+name+'"]');
  const dialog=$('compare'),body=$('measure'),note=$('compare-note');
  const library=$('library');
  let serial=0,worker;
  function stop(){
    serial++;
    worker?.terminate();worker=null;
  }
  dialog.addEventListener('close',stop);
  function render(saved,current,[before,after]){
    const delta=changes(saved.rules,current.rules);
    const old=followRun(saved,current.rules);
    const risk=r=>r.trap?'After '+turns(r.trap.length):r.partial?'Unknown':!r.route?'No solution':'None found';
    const trade=r=>r.loop?'+'+r.loop.xp+' XP':r.partial?'Unknown':'None found';
    const results=tag('table');
    const caption=tag('caption','','Routes from turn zero');
    const line=(name,a,b,heading=false)=>{
      const row=tag('tr');
      const field=tag('th','',name);
      field.scope=heading?'col':'row';
      row.append(field,tag(heading?'th':'td','',a),tag(heading?'th':'td','',b));
      results.append(row);
    };
    results.append(caption);
    line('Measure','Saved v'+saved.version,current.label,true);
    line('Path to goal',outcome(before),outcome(after));
    line('Dead end',risk(before),risk(after));
    line('No-cost trade',trade(before),trade(after));
    note.textContent=saved.rules.title+' compared with '+current.rules.title+'.';
    body.append(results);
    if(before.partial||after.partial)body.append(tag('p','sy-risk','A search limit was reached. A known path can be longer than the shortest path.'));
    const savedSteps=saved.steps.length;
    if(savedSteps){
      const text=old.reason?'Stops after '+old.path.length+' of '+savedSteps+' turns. '+old.reason:
        'All '+savedSteps+' turns still work. '+(old.won?'The goal is reached.':'The goal stays out of reach on this run.');
      body.append(tag('h3','','Replay by action name'),tag('p','',text));
      if(old.path.length&&!current.staged){
        body.append(button('Replay '+turns(old.path.length),()=>{
          if(!confirm('Replace the current unsaved turn history? The rules will stay the same.'))return;
          dialog.close();apply(old.path);
        }));
      }
    }else body.append(tag('p','sy-caption','This saved version has no recorded turns to replay.'));
    if(delta.length){
      const table=tag('table'),wrap=tag('details');
      wrap.append(tag('summary','',delta.length+' changes to inventory, actions or goal'));
      const head=tag('tr');
      for(const name of ['Rule','Saved',current.label])head.append(tag('th','',name));
      table.append(head);
      for(const {name,from,to} of delta){
        const row=tag('tr');row.append(tag('th','',name),tag('td','',from),tag('td','',to));table.append(row);
      }
      wrap.append(table);body.append(wrap);
    }else body.append(tag('p','sy-caption','The inventory, action descriptions and goal match.'));
    const field=tag('input'),label=tag('label','','Desired shortest route in turns (optional)');
    field.type='number';field.min='1';field.max='100';field.step='1';field.placeholder='1–100';
    label.append(field);
    const msg=tag('p','sy-caption');msg.setAttribute('role','status');
    field.oninput=()=>{
      if(!field.value||!field.validity.valid){msg.textContent='';return;}
      const difference=after.route?.length-field.valueAsNumber;
      msg.textContent=after.partial?'A partial search cannot confirm the target.':!after.route?'The current goal cannot be reached.':
        difference===0?'Matches your target.':turns(Math.abs(difference))+' '+(difference<0?'shorter':'longer')+' than your target.';
    };
    const write=button('Prepare crew request',()=>{
      if(!field.reportValidity())return;
      const first=compareRequest(before,after,old,field.value);
      dialog.close();draft(current.rules,after,first);
    });
    body.append(tag('h3','','Give the crew a target'),label,msg,write);
  }
  return async id=>{
    stop();
    const run=serial;
    library.close();dialog.showModal();
    note.textContent='Checking both designs…';body.replaceChildren();
    function fail(message){
      if(run!==serial)return;
      stop();note.textContent=message;
    }
    try{
      const current=model();
      const saved=await ask(root.dataset.systems+'/'+id+'/compare');
      if(run!==serial||!dialog.open)return;
      worker=new Worker(new URL('./check.mjs',import.meta.url),{type:'module'});
      const reports=[];
      worker.onmessage=({data})=>{
        if(run!==serial)return;
        if(data.error){fail(data.error);return;}
        reports.push(data);
        if(reports.length===2){
          stop();render(saved,current,reports);
        }
      };
      worker.onerror=()=>fail('The comparison could not run. Try the balance check again.');
      worker.postMessage(saved.rules);
      worker.postMessage(current.rules);
    }catch(err){fail(err.message||'Check your rules and reopen Versions.');}
  };
}
