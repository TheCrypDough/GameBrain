import {StudioError} from '../studio-fields.mjs';
import {decisionKeys} from './decision-keys.mjs';

// No story bible, author rubric, cast identity, notes, POV, stage or source
// material in a visitor copy. The maker shows each included line first.
function visitorWords(scene){
  return Object.fromEntries([...decisionKeys.map(([key])=>key),'film'].map(k=>[k,scene[k]]));
}

function approved(lab,p,id,decision){
  const take=lab.approved(p,id,decision);
  return visitorWords(take.scene);
}

export function choicePreview(lab,p,id){
  const take=lab.open(p,id);
  const decision=take.reviews[0]?.id;
  if(!lab.currentApproval(take,decision))throw new StudioError('Approve the current take in Story Lab first.',409);
  return {decision,scene:visitorWords(take.scene),chapter:!!take.passage};
}

export function choiceCheck(lab,p,fields,{privateDraft=false}={}){
  if(!fields.choice&&!fields.decision&&!fields.includeChoices)return null;
  const {choice,decision}=fields;
  if(!choice||!decision||(!privateDraft&&fields.includeChoices!=='include')||fields.ending)
    throw new StudioError('Review the approved choices and both endings before downloading.');
  const scene=approved(lab,p,choice,decision);
  return ()=>{
    const current=approved(lab,p,choice,decision);
    if(JSON.stringify(scene)!==JSON.stringify(current))
      throw new StudioError('Review the changed scene before making another copy.',409);
    return current;
  };
}
