import {directTeam} from '../figure/crew-client.mjs';
import {firstMove,moveFields} from './move-design.mjs';

export function cameraProposals(host,crew,changed){
  if(!crew)return;
  const root=host.querySelector('[data-ls-camera-team]');
  const fields=Array.from(host.querySelectorAll('[data-direct-field]'));
  const data={...(crew.choices??firstMove)};
  const describe=(key,value)=>moveFields[key][1][value];
  const readout=root.querySelector('[data-ls-camera-settings]');
  function show(){
    for(const input of fields)input.value=data[input.dataset.directField];
    readout.textContent=Object.entries(data).map(([k,v])=>moveFields[k][0]+' · '+describe(k,v)).join('   /   ');
  }
  const team=directTeam({root,data,saved:crew.credits,offers:JSON.parse(root.dataset.lsCameraTeam),
    describe,refresh:()=>{show();changed();}});
  for(const input of fields)input.onchange=()=>{
    data[input.dataset.directField]=input.value;
    team.changed();
    show();
    changed();
  };
  root.querySelector('[data-ls-try-move]').onclick=()=>host.querySelector('[data-ls-direct]').click();
  show();
  return ()=>({choices:data,workflow:crew.workflow,sources:team.selected()});
}
