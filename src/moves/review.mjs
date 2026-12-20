
import { StudioError } from '../studio-fields.mjs';
import { actors, poseAt, presets } from './path.mjs';

export function checkedFrame(value,spec) {
  if(!/^(?:0|[1-9]\d{0,2})$/u.test(value)||Number(value)>=spec.frames)
    throw new StudioError('Choose a frame inside this saved camera move.');
  return Number(value);
}

// The owner sees the local picture. Only this editable, text-only measurement
// can enter a crew question. No title, private notes, paths or image bytes.
export function cameraReview(take,at,game) {
  const {id,spec,version}=take,frame=checkedFrame(at,spec);
  const {eye,aim,lens,subject}=poseAt(spec,frame);
  const xyz=point=>point.map(v=>Number(v.toFixed(2))).join(', ');
  const subjectMark=spec.actor==='none'?'Empty set':actors[spec.actor]+' at ('+xyz(subject)+')';
  const readout=`${presets[spec.preset][0]} v${version} · frame ${frame} at ${spec.fps} fps · ${Number(lens.toFixed(2))} mm`;
  const question=`${readout}. Studio frame 0 is Blender frame 1. Move ${take.stamp.slice(0,12)}. `+
    `Camera (${xyz(eye)}) toward (${xyz(aim)}). ${subjectMark}. Metres, Z up. `+
    `I am providing measurements only. Camera specialist, suggest one framing change and how to test it. `+
    (game?'Gameplay designer, what should I check when control returns?':'Editor, how would you test continuity through this moment?');
  return {id,spec,frame,readout,question,crew:['blender-camera-and-shots-specialist',game?'gameplay-designer':'editor']};
}
