import { placementFromGlb } from './prop-file.mjs';

// The File stays in this chooser only for the bounded header read. Hold
// just the placement while the creator decides whether to compare it.
export function propReturn($,state,propose){
  const input=$('prop-file'),button=$('prop-compare'),result=$('prop-result'),frame=$('prop-frame');
  let source,reading=false,pending=false,proposal,notice='',ticket=0;
  function sync(linked,exporting){
    const {frames,dirty,saved,saving,plan}=state();
    const stamp=linked&&!dirty&&saved&&plan.props.length?saved.id:null;
    if(stamp!==source){
      ticket++;source=stamp;input.value=frame.value='';
      reading=false;proposal=null;notice='';
    }
    input.disabled=!source||pending||reading||saving||exporting;
    $('prop-label').textContent=proposal?'Choose a different GLB':'Choose a GLB';
    frame.max=Math.max(1,frames.length);
    $('prop-angle').hidden=!frames.length;
    frame.disabled=input.disabled||!proposal;
    button.disabled=input.disabled||!proposal;
    result.textContent=reading?'Checking the selection…':pending?'Preparing a comparison…':
      !plan.props.length?'Add a furnishing first.':!source?'Save the current plan and export a linked set first.':
      notice||'Use a prop from the linked set for v'+saved.revision+'.';
  }
  $('prop-open').onclick=()=>{
    const view=$('prop-return');
    view.hidden=!view.hidden;
    $('prop-open').setAttribute('aria-expanded',String(!view.hidden));
  };
  const refresh=()=>sync($('output').value==='linked',$('output').disabled);
  input.onchange=async()=>{
    const file=input.files[0],job=++ticket;
    input.value='';proposal=null;notice='';frame.value='';
    if(!file||!source){refresh();return;}
    reading=true;refresh();
    try{
      const selected=await placementFromGlb(file);
      if(job!==ticket)return;
      proposal=selected;
      notice=selected.name+' · X '+selected.east+' m · Y '+selected.north+' m · turn '+selected.turn+'°. Review before keeping.';
    }catch(e){
      if(job===ticket)notice=e.name==='Error'?e.message:'The GLB could not be read. Choose the exported prop again.';
    }finally{
      if(job===ticket){reading=false;refresh();}
    }
  };
  button.onclick=async()=>{
    if(!source||!proposal||button.disabled)return;
    const job=ticket;
    if(frame.value&&!frame.reportValidity())return;
    const focus=frame.value?frame.valueAsNumber-1:'auto';
    pending=true;refresh();
    try{await propose({fromBlender:proposal,focus});}
    catch(e){if(job===ticket)notice=e.message;}
    finally{pending=false;refresh();}
  };
  return sync;
}
