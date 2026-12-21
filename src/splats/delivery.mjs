import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { StudioError } from '../studio-fields.mjs';
import { lighting } from './radiance.mjs';
import { aligned } from './align.mjs';
import { cameraPlan,preview } from './plan.mjs';
import { mixChoice,scorePass } from './music.mjs';

const authorized=new WeakMap();
export const stamp=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const changed=()=>new StudioError('The picture, review or mix changed. Reopen this camera pass and listen again.',409);
export function track(take,choice) {
  const mix=mixChoice(choice),path=preview(cameraPlan(take.plan));
  const {images,stops,contacts}=path;
  if(images.length!==take.report.frames||!isDeepStrictEqual(take.report.stops,stops)||
    contacts.length!==take.report.contacts)throw changed();
  const score=scorePass({frames:images.length,stops,contacts},mix);
  const digest=stamp([take.digest,choice.review,mix,score.sha]);
  return {mix,path,score,digest};
}
export function picture(take,model,choice) {
  const {mix,path,score,digest}=track(take,choice);
  if(choice.audio!==digest)throw changed();
  const {data,size,center}=aligned(model.points,take.plan.scale);
  const {report}=take;
  if(model.count!==report.count||model.points.length/14!==report.sampled||data.length/16!==report.visible||
    model.directional!==report.directional||stamp([size,center])!==stamp([report.size,report.center]))throw changed();
  // Only aligned, filtered numbers and lens poses enter the offline browser.
  if(take.renderer===3&&!model.degree)throw changed();
  const light=take.renderer===3?lighting(model,take.plan.scale):null;
  const plan={version:take.renderer??1,fps:24,branch:'splat',frames:path.images.length,images:path.images,
    data:Buffer.from(data.buffer,data.byteOffset,data.byteLength).toString('base64'),
    ...(light&&{light:{degree:light.degree,axes:light.axes,
      values:Buffer.from(light.values.buffer,light.values.byteOffset,light.values.byteLength).toString('base64')}})};
  authorized.set(plan,{stamp:stamp(plan),digest:take.digest,review:choice.review,mix,audio:digest,pcm:score.pcm});
  return plan;
}
export function attest(plan,expected) {
  const entry=authorized.get(plan);
  if(!entry||entry.stamp!==stamp(plan)||expected&&(entry.review!==expected.review||entry.digest!==expected.digest))throw changed();
  return {mix:entry.mix,audio:entry.audio,stamp:entry.stamp};
}
export function soundtrack(plan){
  attest(plan);
  return authorized.get(plan).pcm.slice();
}
