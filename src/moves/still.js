
import { frameView, stage } from './stage.mjs';
import { poseAt, shapes } from './path.mjs';
const preview=document.querySelector('[data-move-still]');
if(preview) {
  const spec=JSON.parse(preview.dataset.moveStill);
  const [w,h]=shapes[spec.shape];
  const unit=Math.floor(820/Math.max(w,h));
  const width=preview.width=unit*w,height=preview.height=unit*h;
  const image=frameView(stage(spec),poseAt(spec,Number(preview.dataset.frame)),width,height);
  preview.getContext('2d').putImageData(new ImageData(image.pixels,width,height),0,0);
}
