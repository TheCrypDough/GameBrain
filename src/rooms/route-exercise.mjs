import {options} from '../skill-choices.mjs';

function tests({prior,picture,after,next,light,lens}){
  const focus=next??after;
  const before=prior===picture?'at the start':'from picture '+prior;
  const where=focus===picture?'on this picture':'by picture '+focus;
  const lenses={
    close:[65,'Try 65° · Check if a single edge draws the eye without losing the path.'],
    walk:[81,'Try 81° · Keep the floor and a landing in view as control returns.'],
    wide:[96,'Try 96° · Check the side rails and watch for stretching at the edges.']
  };
  const lights={
    day:'Try Day · Can you trace each change of level without waiting for motion?',
    sunset:'Try Sunset · Check whether a warm edge separates the way forward from a wall.',
    lantern:'Try Stair lights · Check each tread against the darker landing before the handoff.',
    dusk:'Try Dusk · Check whether the landing still reads in silhouette.'
  };
  delete lights[light];
  return {
    cinematographer:Object.fromEntries(Object.entries(lenses).filter(([,v])=>v[0]!==lens).map(([k,v])=>[k,v[1]])),
    'lighting-artist':lights,
    'level-designer':{
      landmark:'Pick a single landmark '+before+'. Check it can be found again '+where+'.',
      edge:'Choose the edge that should guide the turn. Ask Lighting to separate it from the background.',
      return:'Turn around here. Point back to the starting landing without following a marker.'
    },
    'playability-specialist':{
      coast:'Take over on this picture with controls released. Check that the eye stops in place.',
      move:'Take over and move forward briefly. Does the first movement match the direction you expected?',
      recover:'Turn away before moving. Check whether you can recover the original facing without restarting.'
    }
  };
}
export function routeExercise(role,plan){
  if(!plan)return;
  const asks=tests(plan);
  if(!Object.hasOwn(asks,role))return;
  const choices=asks[role];
  // No free-text observation on a measurements-only packet. The model
  // selects both a test and a second thing to inspect from this route.
  const focus={
    ...(plan.prior<plan.picture&&{entry:'Replay from picture '+plan.prior+'. Watch for the first moment you have to turn.'}),
    ...(plan.after>plan.picture&&{exit:'Pause at picture '+plan.after+'. Can you still point to the way you came in?'}),
    ...(plan.next&&{mark:'Stop at picture '+plan.next+' and try to find the same direction with the marker hidden.'}),
    transfer:'Compare this picture to the first instant under player control. Look for a jump in framing.'
  };
  const list=rows=>Object.entries(rows).map(([id,line])=>id+' — '+line).join(' ');
  return options({test:Object.keys(choices),compare:Object.keys(focus)},
    'You have measurements only. Select one test for your role and one follow-up check for the person trying it. '+
    'Test options · '+list(choices)+' Follow-up options · '+list(focus),
    ({test,compare})=>'Picture '+plan.picture+' · '+choices[test]+'\nThen · '+focus[compare]);
}
