// Each editor provides measurements already offered in Guide. Hold one
// reading in this page's memory. No access to a full project or replay.
const exercises={
  scroll:['sidescroller-specialist','Platformer',
    'Try the same jump twice. Jump a little later on the second attempt. Can the player tell why they fell?',
    'How can I test whether the jump window is fair without making the whole route easier?'],
  stealth:['stealth-action-specialist','Stealth',
    'Cross one sight line twice. Approach slowly, then rush. Watch for the first cue a guard is about to notice you.',
    'Give me a test for how early the detection warning is readable.'],
  shooter:['first-person-shooter-specialist','First person',
    'Repeat a turn from the same starting point. Compare aim, missed pulses and time to find the next target.',
    'How can I separate a control problem from a hard-to-see objective?'],
  quest:['rpg-specialist','Role-playing',
    'Try a route without recruiting help, then another with an ally. Check what you learn before you spend resources.',
    'Suggest one test for whether progress feels earned and the tradeoff is clear.'],
  life:['3d-life-simulation-specialist','Life simulation',
    'Change one routine. Compare trust and supplies at the same hour on both days. What did the residents give up?',
    'Suggest a test for whether the routine has a cost the player can see coming.'],
  voxel:['voxel-specialist','Voxel world',
    'Walk across the same seam in both directions. Count unexpected jumps and check whether landmarks stay visible.',
    'Give me a route test for traversal and visibility as sections of terrain load.'],
  combat:['action-combat-designer','Combat',
    'Step through the warning. Try guarding just before the window, then inside it. Can the player tell which happened?',
    'Suggest a timing change and a repeatable test for the warning and guard window.'],
  systems:['game-economy-designer','Systems',
    'Try a different first action. Compare stock and experience on the same turn. Does one route make the others pointless?',
    'Give me a small balance test for a dominant recipe or progression bottleneck.']
};

function differences(first,now){
  const changes=[];
  for(const name of new Set([...Object.keys(first),...Object.keys(now)])){
    if(first[name]!==now[name])changes.push(name+' '+(first[name]??'—')+' → '+(now[name]??'—'));
  }
  return changes;
}

export function playCoach(kind,observe,controls){
  const pick=typeof kind==='function'?kind:()=>exercises[kind];
  let held=null;
  return ()=>{
    const [specialist,name,exercise,question,compareHint]=pick();
    const row=observe();
    const reading=row&&{line:row[0]+' · '+row[1],controls:controls(),assisted:row[0]!=='Playtest'};
    function render(){
      const pair=held&&reading&&held!==reading;
      const changes=pair?differences(held.controls,reading.controls):null;
      const mark=name+(reading?' · '+reading.line:held?' · Held A · '+held.line:' · Try a run');
      const assist=reading?.assisted||held?.assisted;
      const hint=assist?'A replay or assisted run can check a route. Try it with your own inputs before judging how it feels.':exercise;
      const cue={role:assist?'playability-specialist':specialist,mark,hint,
        question:assist?'Give me one test a new player should try without the replay.':question};
      if(pair){
        if(compareHint&&!assist)cue.hint=compareHint;
        const both=name+' · A '+held.line+' · B '+reading.line;
        const compare=assist?'. How do I retest this without assistance?':'. What can we conclude? Give me one controlled retest.';
        const change=changes.length===1?' · '+changes[0]:changes.length?' · '+changes.length+' listed changes':'';
        const request=both+change+compare;
        cue.draft=request.length<=420?request:both+compare;
      }
      if(reading||held)cue.trial={
        before:held?.line,now:reading?.line,
        changed:changes,
        toggle(){
          held=held?null:reading;
          return render();
        }
      };
      return cue;
    }
    return render();
  };
}
