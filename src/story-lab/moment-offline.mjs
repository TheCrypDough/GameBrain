import {stageWalk} from './story-stage.mjs';
import {mountDesk} from './moment-desk.mjs';
import {connectOpening} from './first-desk.mjs';

function opening(root,canOpen){
  // Only the installed blank document is embedded in the writer.
  // Opening a file substitutes four validated values, never its HTML.
  const blank=()=>{
    const stored=root.querySelector('[data-blank-player]').dataset.blankPlayer;
    return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(stored),c=>c.charCodeAt(0)));
  };
  return connectOpening(root,canOpen,{blank});
}

// A fixed, fictional example for the offline launch guide. Never read
// lines, file names or arbitrary draft content from a URL.
const ferry={
  title:'The last ferry',
  actor:'Nell',
  want:'Bring my father home without taking his place.',
  opening:'The last ferry came home empty.',
  clue:'My father’s voice was calling from the hold.',
  line:'If I bring him home, who has to leave?',
  openingCut:'72',
  left:'Search the hold',
  leftReply:'A wedding ring falls through my open palm.',
  leftValue:'My father returns. The town has forgotten me.',
  leftLater:'He takes my hand. My mother asks him who I am.',
  right:'Cut the ferry loose',
  rightReply:'The wet rope snaps through my glove.',
  rightValue:'I stay on the pier. His voice stays at sea.',
  rightLater:'I am home by dawn. His voice answers every foghorn.',
  reminder:'My father vanished at sea. Tonight his boat came home empty.',
  film:'left',
  setting:'tide'
};
mountDesk(()=>stageWalk,null,opening,location.hash==='#ferry'?ferry:null);
