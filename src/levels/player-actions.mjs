import {drawCast} from '../cels/cast-drawing.mjs';
import {newClip} from '../cels/model.mjs';
import {actions} from '../cels/blocking.mjs';
import {readStyle} from './player-roles.mjs';

export const actionNames={idle:'Standing',run:'Running',jump:'Jumping',fall:'Falling'};
export function drawPlayerActions(value,title){
  const {feeling,character,palette,gesture,stride,takeoff,descent}=readStyle(value);
  const actor={Courier:'courier',Kitten:'pip',Heron:'bird'}[character];
  const theme={Sunrise:'sun','Blue hour':'night','Ink and paper':'ink',Woodland:'moss','Electric violet':'plum'}[palette];
  const face=feeling.toLowerCase();
  const show={Listen:'listen','Look back':'look',Wave:'wave',Bow:'bow',Point:'point',Cheer:'cheer'}[gesture];
  const [long,short]={Quick:[2,1],Even:[3,3],Bounding:[5,2]}[stride];
  const peak={Reach:'catch',Tuck:'rise',Spread:'air'}[takeoff];
  const drop={Balance:'fall',Brace:'crouch',Glide:'air'}[descent];
  const cues={
    idle:[['rest',16],['listen',5],['blink',2,'blink'],[show,11],['recover',4],['rest',8]],
    run:[['step',long],['cross',short],['run',long],['cross',short]],
    jump:[['launch',2],['rise',3],[peak,4]],
    fall:[['air',2],['fall',3],[drop,4]]
  };
  return Object.fromEntries(Object.entries(cues).map(([key,rows])=>{
    const poses=rows.map(([action,hold,expression=face])=>({
      action,hold,face:expression,x:0,lift:0,flip:false,note:actions[action]
    }));
    const source={...newClip(),size:'square',name:title+' · '+actionNames[key]};
    return [key,drawCast(source,{poses,fps:24},{actor,theme,scenery:false}).clip];
  }));
}
