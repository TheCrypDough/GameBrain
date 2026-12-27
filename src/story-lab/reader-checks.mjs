import {options} from '../skill-choices.mjs';

// The reader has reported a feeling, not a path or a measured result.
// A specialist selects a test. Studio supplies every frame and quotation.
function checksFor({moment,reveal,handoff,reactionFrames}){
  const clue='F'+reveal,last='F'+(handoff-1),move='F'+handoff,later='F'+(handoff+reactionFrames);
  const before='F'+(reveal-1);
  if(moment==='passage')return {
    screenwriter:{
      expectation:'After the last sentence, ask “What do you expect to see first?” Write down the first image they name. Compare it with the opening.',
      motive:'Close the passage. Ask “What does the character want now?” Mark the words that gave the reader that idea.'
    },
    'narrative-continuity-specialist':{
      knowledge:'After reading, list one fact the character knows. Check the opening at F0. Does it need a fact only the reader knows?',
      pointOfView:'Read the last sentence. Who sees the action? Stop on F0 and ask whose view it could be. Mark any unannounced shift.'
    },
    'film-director':{
      focus:'Hold F0 in silence. Ask “Where did you look first?” Compare that answer with the last image evoked by the passage.',
      change:'Watch the opening in silence up to '+before+'. Can you point to something on screen that carries the last sentence forward?'
    },
    'gameplay-designer':{
      decision:'Start without reading. Stop at '+move+' and ask “What can you do here?” Check which action needs the book to explain it.',
      risk:'Start without the book and use Skip opening. At '+move+', ask “What could you lose?” Compare the answer with a reader’s.'
    }
  };
  if(moment==='film')return {
    'film-director':{
      eye:'Compare '+before+' with '+clue+'. Ask “What changed?” See whether the clue is the first change a viewer names.',
      hold:'Pause on '+last+' before control at '+move+'. Ask “What caught your eye?” Check whether the clue is still easy to find.'
    },
    screenwriter:{
      guess:'Stop at '+before+'. Ask “What do you think is about to happen?” Reveal the line at '+clue+' and ask what changed their mind.',
      voice:'Pause at '+before+'. Ask “What might the character say next?” Compare the intention of the answer with the line at '+clue+'.'
    },
    'narrative-continuity-specialist':{
      source:'At '+last+', ask “What do you know for sure?” Trace one answer back to the picture or the words. Keep guesses separate.',
      stakes:'Stop at '+last+'. Ask what is at stake. Show both actions at '+move+'. Which risk, if any, first becomes clear there?'
    },
    'gameplay-designer':{
      intent:'Watch to '+last+'. Ask “What would you do next?” Compare the answer with the two actions available at '+move+'.',
      control:'Watch the film past '+move+'. Replay as a game at '+move+'. Ask which outcome the viewer expects if they follow the film’s action.'
    }
  };
  if(moment==='handoff')return {
    'gameplay-designer':{
      goal:'Use Skip opening. At '+move+', ask “What are you trying to do?” Listen for a goal in the player’s own words before they choose.',
      tradeoff:'Skip to '+move+'. Ask “What would each move change?” Listen for two different expectations before showing either result.'
    },
    'film-director':{
      attention:'Pause at '+last+'. Ask “Where are you looking?” Step to '+move+'. Check whether the decision pulls attention away from the clue.',
      motion:'Play from the reveal at '+clue+' to '+last+'. Ask what the viewer wants to do next. Compare that impulse with the actions at '+move+'.'
    },
    screenwriter:{
      hint:'After Skip, read the reminder aloud. Ask “Which move did that line seem to favor, if any?” Mark the word that tipped the balance.',
      gap:'Read the reminder before naming the choices. Ask “What is happening?” Check whether both actions still make sense with that answer.'
    },
    'narrative-continuity-specialist':{
      fact:'Compare watching and skipping at '+move+'. Name one fact needed to choose. Can you point to it in both versions?',
      pointOfView:'Read the clue at '+clue+' and the reminder after Skip. Does the reminder reveal anything the character could only learn after choosing?'
    }
  };
  if(moment==='choice')return {
    'narrative-continuity-specialist':{
      payoff:'Try both actions. At '+later+', name what changed in each path. Check each difference against the action that caused it.',
      cause:'Compare the immediate reactions at '+move+'. Follow each one to '+later+'. Which detail still shows the cost of the decision?'
    },
    'gameplay-designer':{
      signal:'Choose each action once. Look at the first reaction at '+move+'. What tells you the game registered a different choice?',
      memory:'Try both actions. Pause at '+later+' on each path. Could a player identify their choice from that moment alone?'
    },
    'film-director':{
      contrast:'Compare the two reactions from '+move+' in silence. Cover the words. What visible difference tells the actions apart?',
      hold:'Play one reaction in silence. Stop just before '+later+'. Can you tell what changed before the later line explains it?'
    },
    screenwriter:{
      promise:'Before each move, ask “What do you think this will cost?” After the reaction, ask “What did it cost?” Compare the two answers.',
      surprise:'Ask “What did you expect when you chose that?” Then ask which detail, if any, made the outcome feel earned. Repeat for the other action.'
    }
  };
}

export function readerCheck(role,settings){
  if(!settings)return;
  const checks=checksFor(settings)?.[role];
  if(!checks)return;
  const {lines}=settings,keys=Object.keys(checks);
  const sources=lines&&Object.keys(lines);
  return options({check:keys,...(sources&&{focus:sources})},
    'Choose the test that best addresses this reader’s reaction and your question.\n'+
    keys.map(key=>key+' · '+checks[key]).join('\n')+
    (sources?'\nChoose one approved line to check first. '+sources.map(key=>key+' = '+lines[key].label).join(', '):''),
    ({check,focus})=>checks[check]+(sources?'\n\n'+lines[focus].label+' · “'+lines[focus].value+'”':''));
}
