import {crewAssignment} from './crew-client.mjs';
import {measureTitle,tryTitle} from './lettering-study.mjs';

export function titleTeam(get,{current,replay,accept,pause}){
  const panel=get('team'),preview=get('brief'),save=get('ask');
  const purpose=get('purpose'),reserve=get('reserve');
  const mine=get('mine'),theirs=get('theirs'),keep=get('accept');
  let identity,proposal,treatment;
  const assignment=crewAssignment(get,{query:'title-advice',subject:'line',ready:()=>!!identity,pause,
    receive(result){
      treatment=result.look;
      compare();
      const sidecar=result.master!=='Captioned MP4';
      get('delivery').textContent='Delivery suggestion · '+result.master+
        (sidecar?'. The viewer controls subtitle styling.':'. The words stay on the picture.');
    }
  });
  function clear(){
    assignment.clear();
    identity=proposal=treatment=null;
  }
  function compare(){
    if(!treatment)return;
    const {row,scene,ctx}=current();
    const look=tryTitle(ctx,row,scene,reserve.value,treatment);
    proposal=look.proposal;
    mine.hidden=theirs.hidden=keep.hidden=!proposal;
    get('comparison').textContent=look.message;
  }
  function refresh(){
    const data=current();
    if(!data){clear();return;}
    const {scene,row,ctx}=data;
    // The private identity stays in this closure. Even a wording change
    // that has the same length cannot reuse an earlier approval.
    // The marked area stays local. Refit the stored advice without asking again.
    const key=JSON.stringify([row.text,row.first,row.until,row.style,row.place,row.motion,row.pace,scene,purpose.value,reserve.value]);
    if(identity===key){compare();return;}
    clear();
    if(!panel.open)return;
    try{
      preview.textContent=measureTitle(ctx,row,scene,purpose.value,reserve.value);
      identity=key;
    }catch{
      preview.textContent='Write a line that fits the picture to prepare the brief.';
      save.disabled=true;
    }
  }
  panel.ontoggle=()=>{pause();refresh();};
  purpose.oninput=reserve.oninput=()=>{pause();refresh();};
  mine.onclick=()=>{if(proposal)replay();};
  theirs.onclick=()=>{if(proposal)replay(proposal);};
  keep.onclick=()=>{if(proposal)accept(proposal);};
  return {
    refresh,
    reset(){
      clear();
      panel.open=false;
      purpose.selectedIndex=reserve.selectedIndex=0;
    }
  };
}
