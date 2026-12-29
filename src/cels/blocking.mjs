import {timingPlan,exposures} from './model.mjs';

export const cast={
  courier:'Courier · graphic anime',
  pip:'Kitten · round cartoon',
  bird:'Heron · storybook'
};
export const expressions={auto:'From pose',alert:'Alert',smile:'Smile',blink:'Eyes closed',focus:'Focused',surprise:'Surprised'};
export const actions={
  rest:'Stand',look:'Look back',listen:'Listen',bow:'Bow',crouch:'Crouch',launch:'Push off',rise:'Rise',air:'Apex',
  reach:'Reach',catch:'Catch',fall:'Drop',land:'Land',recover:'Recover',wave:'Wave',step:'Left stride',
  cross:'Passing step',run:'Right stride',stop:'Brake',point:'Point',cheer:'Celebrate',blink:'Blink'
};
const words=[
  ['blink',/blink|shut eyes|eyes closed/],['cheer',/cheer|triumph|celebrat|victor/],['catch',/catch|grasp|grab|snatch/],
  ['wave',/wav|greet|salute/],['point',/point|direct/],['listen',/listen|hear|startle/],['look',/glanc|turn|look|watch|scan/],
  ['bow',/bow|kneel/],['crouch',/crouch|coil|wind.?up|squat|gather|prep|anticip|bend|compress|duck|hunch/],
  ['recover',/recover|straighten|settle|return|reset|stand up/],['land',/land|contact|impact|touch.?down|hit ground/],
  ['fall',/descen|drop|fall|downward/],['air',/hang|apex|peak|float|mid.?air|soar/],
  ['launch',/push|take.?off|spring|launch/],['reach',/reach|stretch|extend/],['rise',/jump|leap|lift|ascent|rise|rising|upward/],
  ['stop',/brake|skid|stop|halt/],['cross',/pass|cross/],['run',/run|sprint|dash|stride|chase|walk|step/]
];

export const samples={
  exchange:['Hand a prop to a partner','24 fps | 8: Listen | 5: Notice | 6: Offer | 3: Approach | 4: Reach | 2: Pass | 4: Take | 8: Surprise | 8: Smile | 12: Wave'],
  catch:['Jump and catch','24 fps | 5: Watch | 4: Crouch | 2: Push off | 3: Rise | 3: Catch | 2: Drop | 3: Land | 6: Recover'],
  run:['Run cycle','24 fps | 3: Left stride | 3: Pass | 3: Right stride | 3: Pass'],
  greet:['Turn and greet','24 fps | 4: Listen | 3: Turn | 2: Blink | 5: Wave | 3: Point | 6: Bow | 6: Rest']
};

export function blocking(sheet){
  const {fps,poses}=timingPlan(sheet);
  if(poses.length>12)throw new Error('Direct up to 12 key poses at once. Shorten the sheet or use Draw these holds.');
  return movementRows({fps,poses});
}
export function movementRows({fps,poses}){
  let foot=1;
  const rows=poses.map(({hold,note})=>{
    const label=note.toLowerCase();
    let action=words.find(([,test])=>test.test(label))?.[0]??'rest';
    if(action==='run'){
      action=/left/.test(label)?'step':/right/.test(label)?'run':foot>0?'step':'run';
      foot=-foot;
    }
    return {action,hold,note,x:0,lift:0,face:'auto',flip:false};
  });
  return {fps,poses:rows};
}
export function positionAt(scene,seconds){
  const {frames,poses}=exposures(scene);
  const frame=Math.floor(seconds*scene.fps)%frames;
  return poses.findIndex(row=>row.end>frame);
}
