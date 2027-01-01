import {coverage,shot} from './stage.mjs';
import {timing} from './recipe.mjs';
import {stageProfile,stageStyles} from './stage-style.mjs';

// Start wide enough to read the entire action. The second and third cameras
// teach a contrasting idea. Only existing Film stage controls go into a save.
const setups={
  cartoon:['arcade',32,'low','in',50,'right',65,'fixed','Pause on a change of direction. Does the pose read as clearly as the expression?'],
  anime:['nightcourt',40,'eye','fixed',65,'left',90,'in','The first angle holds still. Look for the instant the cloth catches up with the face.'],
  feature:['terrace',35,'eye','in',55,'right',85,'in','Watch where the eyes go before the head turns. Does the close-up start early enough?'],
  realism:['studio',50,'eye','fixed',65,'fixed',100,'left','Check contact and scale in the wide shot before judging the face. The actor is a stylized stand-in.'],
  cinema:['terrace',35,'eye','right',50,'in',85,'fixed','Compare the moving wide shot with the still close-up. Which tells you what the actor is thinking?'],
  gouache:['arcade',45,'high','out',65,'left',85,'fixed','Look for an edge where the costume blends into the set. Shift the middle camera to separate them.'],
  ink:['nightcourt',35,'low','fixed',55,'in',75,'right','Watch the arms against the background. A small change in angle can open a gap in the silhouette.'],
  clay:['studio',55,'eye','fixed',75,'fixed',100,'fixed','Step through the locked angles. On twos, each pose lasts two frames at 24 fps.'],
  pixel:['studio',65,'eye','fixed',85,'fixed',105,'fixed','Check the silhouette at game size. A locked frame makes a noisy edge easier to spot.'],
  lowpoly:['terrace',28,'high','left',50,'right',75,'fixed','Look for the camera angle where the light separates the large planes of the costume.'],
  cutout:['arcade',65,'eye','fixed',85,'fixed',105,'in','Long lenses flatten the space. Watch the cut from the body to the face.'],
  comic:['nightroof',24,'low','out',40,'fixed',55,'in','Try freezing the middle shot. Does the gesture read in one panel?'],
  neon:['nightroof',28,'low','right',45,'left',85,'in','Watch the glowing edges as the camera moves. Lower the color strength if the face loses detail.'],
  custom:['studio',40,'eye','fixed',65,'left',85,'fixed','Check your palette against a quiet background before changing the set.']
};

export function filmFitting(lead,key,record){
  const style=stageProfile(key,record);
  if(!style)return;
  const direction=key==='project'?record.look.primary:key;
  const [set,wide,height,first,mid,second,close,last,tip]=setups[direction];
  const plan=coverage(false,lead.data.light);
  const length=timing(lead.data).frames;
  // Keep the first cut on a full cycle even for the shortest run.
  const frames=Math.ceil(36/length)*length;
  Object.assign(plan,{set,style,shots:[
    {...shot('stage',frames),size:lead.data.motion==='still'?'full':'room',height,lens:wide,move:first},
    {...shot('a',48),lens:mid,move:second,yaw:direction==='pixel'?0:22},
    {...shot('a',36),size:'close',lens:close,move:last}
  ]});
  return {plan,tip,label:key==='project'?'Project look · v'+record.version:stageStyles[key]};
}
