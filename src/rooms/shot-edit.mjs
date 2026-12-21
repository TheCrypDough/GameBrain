import { furniture } from './plan.mjs';
import { requestMove } from './correction.mjs';

const initial='15° left';
const sample='15 cm east, 10 cm north, 15° left';
const advice='Compare the original film view. Use Geometry and turn off standing height, Look back and any reference picture.';

export function shotEdit($,{state,pause,propose,note}){
  const panel=$('direct'),form=$('prop-direction'),prop=$('actor-prop'),input=$('move-request');
  const submit=$('move-compare'),message=$('move-status'),example=$('move-sample');
  const drafts=new Map();
  let current=null,pending=false;

  function populate(plan){
    current=plan;
    drafts.clear();
    prop.replaceChildren(new Option('Choose a prop',''));
    const counts=new Map();
    for(const p of plan.props){
      const n=(counts.get(p.kind)||0)+1;
      counts.set(p.kind,n);
      prop.add(new Option(furniture[p.kind][0]+' '+n,p.id));
    }
    input.value=initial;
    message.textContent='';
    panel.open=false;
  }
  function read(){
    const {plan,saving,exact}=state();
    let move=null;
    try{
      if(!exact)throw new Error(advice);
      if(!plan.props.some(item=>item.id===prop.value))throw new Error('Tap a furnishing in the shot or select it here.');
      move=requestMove(input.value);
      const distance=Number(Math.hypot(move.east,move.north).toFixed(4));
      const turn=Math.abs(move.turn)===180?'Half turn':Math.abs(move.turn)+'° '+(move.turn>0?'left':'right');
      const step=distance<1?Number((distance*100).toFixed(2))+' cm':distance+' m';
      message.textContent=[distance?step:'',move.turn?turn:''].filter(Boolean).join(' · ')+
        '. Keeping this changes the whole shot and walk.';
    }catch(e){message.textContent=e.message;}
    submit.disabled=pending||saving||!move;
    return move;
  }
  function sync(){
    const {plan,count,frame,saved,saving}=state();
    if(current!==plan)populate(plan);
    panel.hidden=!plan.props.length||!count;
    if(panel.hidden||!panel.open)return;
    const active=!pending&&!saving;
    prop.disabled=!active;
    input.disabled=example.disabled=!active||!prop.value;
    submit.textContent=pending?'Preparing…':(saved?'Compare':'Save plan & compare')+' frame '+(frame+1);
    if(!pending)read();
    else submit.disabled=true;
  }
  function choose(){
    input.value=drafts.get(prop.value)??initial;
    if(prop.value)note('Selected '+prop.selectedOptions[0].textContent+'. Left turns are counterclockwise from above.');
    else note('');
    sync();
  }
  function select(id){
    if(pending)return;
    pause();
    sync();
    if(panel.hidden)return;
    const {plan,exact}=state();
    if(!exact){note(advice);return;}
    if(!plan.props.some(item=>item.id===id)){
      prop.value='';
      choose();
      note('Tap a furnishing, or use “Try a prop move” to choose one from the list.');
      return;
    }
    prop.value=id;
    panel.open=true;
    choose();
    form.scrollIntoView({block:'nearest'});
  }
  panel.ontoggle=()=>{if(panel.open){pause();sync();}};
  prop.onchange=choose;
  input.oninput=()=>{drafts.set(prop.value,input.value);read();};
  example.onclick=()=>{input.value=sample;input.oninput();};
  form.onsubmit=async e=>{
    e.preventDefault();
    const {frame,saving}=state();
    if(pending||saving||panel.hidden||!panel.open)return;
    pause();
    const move=read();
    if(!move)return;
    pending=true;sync();
    let failed;
    try{await propose({target:prop.value,move,focus:frame});}
    catch(e){failed=e.message;}
    finally{
      pending=false;sync();
      if(failed)message.textContent=failed;
    }
  };
  return {sync,select};
}
