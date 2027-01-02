import {options} from '../skill-choices.mjs';

// A model can choose among fixed samples only, never a URL or a frame
// number. A first or last picture offers two candidates instead of three.
export const landingWindow=(picture,total)=>({
  ...(picture>1&&{Earlier:Math.max(1,picture-12)}),Here:picture,
  ...(picture<total&&{Later:Math.min(total,picture+12)})
});
export const landingGuide='Pick one listed picture. Give a short reason from the measurements and a check the creator can run. No claims of watching or testing.';
const tests={
  cinematographer:{
    horizon:'Put a finger on the horizon before you move. Does the first input put it where you expected?',
    frame:'Pick a shape near the edge. Take over and turn once. Check if it stays in frame long enough to guide you.',
    depth:'Look for a near edge and a distant one. Move forward. Can you tell how quickly the ground is approaching?'
  },
  editor:{
    hold:'Pause here before moving. Count a beat. If that makes the route clearer, try a later handoff.',
    cut:'Watch the cut, then take over at this picture. Can you point along the route without having to turn back?',
    rhythm:'Play up to this moment twice. On the second pass, step forward immediately. Does the cut interrupt the motion?'
  },
  'weather-systems-specialist':{
    distance:'Pick the farthest visible landmark. Does it stay visible through the first second of play?',
    contrast:'Look for a break in the skyline. Can you follow it against the changing sky without opening the map?',
    ground:'Face the first stop. Check whether rain or haze hides the ground between you and the marker.'
  },
  'playability-specialist':{
    hand:'Let go of the controls at the handoff. Check that the camera waits where you left it.',
    step:'Hide the map and step forward. Does the first step carry you in the direction you expected?',
    recover:'Turn away from the first stop. Can you find the route again without restarting?'
  }
};

export function landingExercise(role,plan){
  if(!plan||!Object.hasOwn(tests,role))return;
  const checks=tests[role];
  const list=Object.entries(checks).map(([key,test])=>key+' — '+test).join(' ');
  return options({side:Object.keys(plan),test:Object.keys(checks)},
    'Choose the most useful of the listed moments and one test for your own assignment. '+list,
    ({side,test})=>'Try · '+side+'\nWhy · '+plan[side]+'\nCheck · '+checks[test]);
}
