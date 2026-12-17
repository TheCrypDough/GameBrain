import { fps, panelCamera } from './gust-motion.mjs';

// A flat reference can show a change of framing at the two marks.
// It cannot predict perspective, parallax or anything outside the image.
export const frames = { wide:[16,9], scope:[239,100], square:[1,1], portrait:[9,16] };

export function panelCrop(image, format, shot, mark, point) {
  const [w,h]=frames[format];
  const aspect=w/h;
  const before=mark==='start';
  const pose=panelCamera(shot,before?0:2*fps,0,aspect,0);
  const far=panelCamera({size:'wide',move:'pull',focus:'center'},2*fps,0,aspect,0);
  const coverage=(pose.z-pose.aimZ)/(far.z-far.aimZ);
  const width=Math.min(image.width,image.height*aspect)*coverage;
  const height=width/aspect;
  const target=shot.focus==='left' ? .34:shot.focus==='right' ? .66:.5;
  const sx=point.x*image.width-width*target;
  const sy=point.y*image.height-height*.43;
  const x=Math.max(0,Math.min(sx,image.width-width));
  const y=Math.max(0,Math.min(sy,image.height-height));
  return {x,y,width,height,limited:Math.abs(x-sx)>1 || Math.abs(y-sy)>1,
    pointX:(point.x*image.width-x)/width,pointY:(point.y*image.height-y)/height};
}
