import {limits,newMove,resize,readRules} from './rules.mjs';
import {button,gem,tag} from './pieces.mjs';

export function design(root,initial,apply,announce){
  const $=name=>root.querySelector('[data-sy="'+name+'"]');
  const panel=$('edit'),tabs=root.querySelectorAll('[data-panel]');
  let active,model,tab='recipe',index=initial.moves.length>1?1:0;
  function changed(){return JSON.stringify(active)!==JSON.stringify(model);}
  function check(){
    const dirty=changed();
    let error='';
    try{readRules(model);}catch(err){error=err.message;}
    $('issue').textContent=error;
    $('status').textContent=dirty?'Unapplied edits':'In play';
    $('apply').disabled=!!error||!dirty;
    $('discard').disabled=!dirty;
    for(const name of ['save','fork','rules','run'])$(name).disabled=dirty;
    return !error;
  }
  function edit(parent,key,label,max,attr){
    const wrap=tag('label'),field=tag('input');
    if(label)wrap.append(tag('span','',label));
    if(typeof max==='number'){
      field.type='number';field.inputMode='numeric';field.min='0';field.max=String(max);field.step='1';
    }else field.maxLength=attr==='title'?80:38;
    field.value=parent[key]??'';
    field.dataset.input=attr;
    field.setAttribute('aria-label',label||attr);
    field.oninput=()=>{
      parent[key]=field.type==='number'?field.valueAsNumber:field.value;
      check();
    };
    wrap.append(field);
    return wrap;
  }
  function note(value){panel.append(tag('p','sy-caption',value));}
  function resources(){
    note('Name each item. Start is the initial quantity. Capacity limits how many the player can carry.');
    model.stock.forEach((row,i)=>{
      const item=tag('div','sy-resource');
      const line=tag('div','sy-line');
      const drop=button('Remove',()=>{
        if(!confirm('Remove this resource from every action and the goal in the draft?'))return;
        model=resize(model,i);render('resources');
      });
      drop.disabled=model.stock.length===1;
      drop.setAttribute('aria-label','Remove resource '+(i+1));
      line.append(gem(i),edit(row,'name','',null,'Resource '+(i+1)),drop);
      const quantities=tag('div','sy-pair');
      quantities.append(edit(row,'initial','Start',limits.items,'initial-'+i),edit(row,'cap','Capacity',limits.items,'cap-'+i));
      item.append(line,quantities);panel.append(item);
    });
    const add=button('+ Add resource',()=>{
      model=resize(model);render('resources');
      panel.querySelectorAll('.sy-resource input[type=text], .sy-resource input:not([type])').item(model.stock.length-1)?.select();
    });
    add.disabled=model.stock.length>=limits.stock;
    panel.append(add);
  }
  function amounts(field,i,label){
    const wrap=edit(field,i,'',limits.items,label);
    wrap.querySelector('input').setAttribute('aria-label',label+' · '+(model.stock[i].name||'Resource '+(i+1)));
    return wrap;
  }
  function vector(move){
    const grid=tag('div',move?'sy-matrix':'sy-matrix sy-end');
    grid.append(tag('span','','Resource'));
    if(move)grid.append(tag('span','','Spend'),tag('span','','Receive'));
    else grid.append(tag('span','','At least'));
    model.stock.forEach((r,i)=>{
      const label=tag('div','sy-line');
      label.append(gem(i),tag('span','',r.name||'Resource '+(i+1)));
      grid.append(label);
      if(move)grid.append(amounts(move.pay,i,'Spend'),amounts(move.gain,i,'Receive'));
      else grid.append(amounts(model.goal.items,i,'Target'));
    });
    panel.append(grid);
  }
  function recipe(){
    const tools=tag('div','sy-line sy-select');
    const select=tag('select');
    select.setAttribute('aria-label','Action to edit');
    for(const [i,a] of model.moves.entries())select.add(new Option(a.name||'Action '+(i+1),String(i)));
    select.value=String(index);
    select.onchange=()=>{render('recipe',Number(select.value));panel.querySelector('select').focus();};
    const add=button('+ Add',()=>{
      const n=model.moves.length+1;
      model.moves.push(newMove(model.stock.length,'Action '+n));
      render('recipe',n-1);panel.querySelector('[data-input=action]').select();
    });
    add.disabled=model.moves.length>=limits.moves;
    add.setAttribute('aria-label','Add action');
    tools.append(select,add);
    panel.append(tools);
    const move=model.moves[index];
    const title=edit(move,'name','Action name',null,'action');
    title.querySelector('input').addEventListener('input',()=>{select.options[index].textContent=move.name;});
    panel.append(title);
    vector(move);
    const xp=tag('div','sy-pair');
    xp.append(edit(move,'gate','XP needed',limits.xp,'gate'),edit(move,'xp','XP earned',limits.xp,'xp'));
    panel.append(xp);
    note('XP unlocks actions and stays with the player. The inventory changes only if the full exchange fits.');
    const line=tag('div','sy-line');
    const duplicate=button('Duplicate',()=>{
      const copy=structuredClone(move);
      copy.name=Array.from(move.name).slice(0,16).join('')+' '+(model.moves.length+1);
      model.moves.push(copy);render('recipe',model.moves.length-1);
      panel.querySelector('[data-input=action]').select();
    });
    const remove=button('Remove action',()=>{
      if(!confirm('Remove this action from the draft?'))return;
      model.moves.splice(index,1);render('recipe',Math.max(0,index-1));
    });
    duplicate.disabled=model.moves.length>=limits.moves;
    remove.disabled=model.moves.length===1;
    line.append(duplicate,remove);panel.append(line);
  }
  function goal(){
    panel.append(edit(model,'title','System name',null,'title'));
    note('Reach all of these amounts together. Use zero for anything that does not count toward the goal.');
    vector();
    panel.append(edit(model.goal,'xp','Minimum XP',limits.xp,'target-xp'));
  }
  function render(name,position=index){
    tab=name;index=Math.min(position,model.moves.length-1);
    for(const button of tabs)button.setAttribute('aria-pressed',String(tab===button.dataset.panel));
    panel.replaceChildren();
    if(tab==='resources')resources();
    else if(tab==='recipe')recipe();
    else goal();
    check();
  }
  function reset(rules){
    active=rules;model=structuredClone(rules);render(tab);
  }
  for(const button of tabs)button.onclick=()=>render(button.dataset.panel);
  $('apply').onclick=()=>{
    if(!check()||!changed())return;
    apply(readRules(model));
  };
  $('discard').onclick=()=>{reset(active);announce('Draft discarded. The playtest is unchanged.');};
  reset(initial);
  function stage({index,resource,value}){
    if(changed()&&!confirm('Replace your unapplied rule edits with this suggested change?'))return;
    model=structuredClone(active);
    model.moves[index].gain[resource]=value;
    render('recipe',index);
    const field=panel.querySelectorAll('[data-input=Receive]')[resource];
    field.focus();field.scrollIntoView({block:'center'});
    announce('Proposed return highlighted. Apply and restart to test the change or discard the draft.');
  }
  return {changed,reset,stage,preview:()=>readRules(model)};
}
