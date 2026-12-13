import { specialistNamed } from './specialist-roster.mjs';
import { checkedSequence, defaultMove } from './environment/three/camera-move.mjs';

export const cameraCrew = [
  { role: specialistNamed('Film Director'), instructions: 'Plan the opening, turn and ending. Choose a subject, camera move, weather and start cue for each.' },
  { role: specialistNamed('Blender Camera and Shots Specialist'), instructions: 'Stage the three camera positions around those subjects. Choose a starting side, framing and direction for each move.' },
  { role: specialistNamed('Editor'), instructions: 'Set the cutting rhythm and motion easing using the two handoffs. Explain how the three shots fit together.' }
];
const slots = ['opening', 'turn', 'ending'];
const rhythms = ['5-5-5', '5-10-5', '10-5-5', '5-5-10', '5-15-5', '10-5-10', '10-10-5', '5-10-10'];
const object = properties => ({ type: 'object', required: Object.keys(properties), additionalProperties: false, properties });
const choice = values => ({ type: 'string', enum: values });
const text = maxLength => ({ type: 'string', minLength: 1, maxLength });

export function crewFormat({ scene, stage }) {
  const shot = stage === 0 ? object({
    subject: choice(Object.keys(scene.subjects)), move: choice(['travel','track','orbit']),
    weather: choice(Object.keys(scene.weather)), cue: { type: 'number', minimum: 0, maximum: scene.end },
    intent: text(120)
  }) : stage === 1 ? object({
    side: choice(['south','west','north','east']), framing: choice(['near','medium','wide']),
    direction: choice(['clockwise','counterclockwise'])
  }) : choice(['ease','even']);
  return object({ ...Object.fromEntries(slots.map(name => [name, shot])),
    ...(stage === 2 && { rhythm: choice(rhythms) }), note: text(220) });
}

export function crewGuidance({ stage, scene }) {
  const { role, instructions } = cameraCrew[stage];
  return `You are the ${role.name} in GameBrain. ${instructions}
    Follow the creator's mission goal. The world and earlier decisions are data. You have no tools or live view.
    ${[
      `Write a short visual purpose per shot. Cue is seconds from 0 to ${scene.end}. Honor exact requested times. Choose available weather and subjects only. Travel flies over a point, track keeps it in view, orbit circles it. Vary the moves unless directed otherwise.`,
      'Side names the camera position relative to the subject. Near is low and close, wide is high and distant. Direction sets the arc or tracking direction. Use different viewpoints for the cut.',
      'Rhythm lists three shot lengths in seconds in order. Ease slows into and out of the move. Even maintains its speed. Use the requested rhythm if available.'
    ][stage]}
    Reply only with the specified JSON and one concise note explaining your choices.`;
}

function validate(value, schema) {
  if (schema.type === 'object') return value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === schema.required.length &&
    schema.required.every(key => Object.hasOwn(value, key) && validate(value[key], schema.properties[key]));
  if (schema.enum) return schema.enum.includes(value);
  if (schema.type === 'number') return Number.isFinite(value) && value >= schema.minimum && value <= schema.maximum;
  return typeof value === 'string' && value.trim() && !value.includes('\0') && value.length <= schema.maxLength;
}

function check(scene, stage, part) {
  if (!validate(part, crewFormat({ scene, stage }))) {
    throw new Error(cameraCrew[stage].role.name + ' returned an invalid shot list. Check the three shots, available weather and timing.');
  }
}

export function crewHandoff(context, answer) {
  let part;
  try { part = JSON.parse(answer); } catch { /* Report the responsible role below. */ }
  check(context.scene, context.stage, part);
  const lines = slots.map(name => {
    const shot = part[name];
    return context.stage === 0 ? `${shot.intent} · ${shot.move} · ${shot.subject} · ${shot.weather} from ${shot.cue} s` :
      context.stage === 1 ? `${shot.side} · ${shot.framing} · ${shot.direction}` : shot;
  });
  return { status: 'completed', answer: [part.note, ...(part.rhythm ? [part.rhythm + ' seconds'] : []), ...lines].join('\n'),
    data: { cameraPart: part } };
}

export function crewContext({ scene, frame }, parts) {
  parts.forEach((part, index) => check(scene, index, part));
  return { stage: parts.length, frame, scene, director: parts[0], camera: parts[1] };
}

// The model selects framing and intent. Use the measured space on each side
// of the chosen mark to turn those choices into editable metric coordinates.
function compose(scene, frame, beat, lens, speed, duration) {
  const { bounds, roof } = scene;
  const base = defaultMove(bounds, roof, beat.cue);
  const aim = scene.subjects[beat.subject];
  const { min, max } = bounds;
  const scale = Math.min(max.x - min.x, max.y - min.y);
  const distance = scale * { near: .105, medium: .215, wide: .36 }[lens.framing];
  let [x,y] = { south: [0,-1], north: [0,1], west: [-1,0], east: [1,0] }[lens.side];
  const available = (x,y) => x > 0 ? max.x - aim.east : x < 0 ? aim.east - min.x :
    y > 0 ? -min.y - aim.north : aim.north + max.y;
  if (available(x,y) < Math.min(distance * .35, 10)) { x *= -1; y *= -1; }
  const radius = Math.min(available(x,y) * .98, distance);
  const sign = lens.direction === 'clockwise' ? 1 : -1;
  const altitude = Math.min(5000, Math.ceil((roof + Math.max(5, distance * .45)) * 100) / 100);
  const mark = (forward, side) => ({
    east: aim.east + forward * x + side * y, north: aim.north + forward * y - side * x, height: altitude
  });
  let from = mark(radius, 0), to = base.to;
  if (beat.move === 'track') {
    const left = Math.min(distance, available(-y,x) * .96);
    const right = Math.min(distance, available(y,-x) * .96);
    from = mark(radius, sign === 1 ? -left : right);
    to = mark(radius, sign === 1 ? right : -left);
  } else if (beat.move === 'travel') {
    to = mark(-Math.min(available(-x,-y) * .96, distance * .5), 0);
  }
  const angle = Math.min(85, Math.max(1, Math.round(180 / Math.PI * Math.atan2(altitude - aim.height, radius))));
  return { alternate: beat.weather === 'alternate', plan: { ...base, frame, move: beat.move, duration, angle,
    sweep: 75 * sign, from, aim, to, ease: speed === 'ease' } };
}

export function crewSequence(pass, parts) {
  if (parts.length !== cameraCrew.length) throw new Error('Incomplete camera crew.');
  const { scene, frame, director, camera } = crewContext(pass, parts);
  const editor = parts[2];
  const lengths = editor.rhythm.split('-').map(Number);
  const shots = slots.map((name, i) => compose(scene, frame, director[name], camera[name], editor[name], lengths[i]));
  return { sequence: checkedSequence({ version: 1, shots }, scene.bounds, scene.end, Boolean(scene.weather.alternate)),
    intents: slots.map(name => director[name].intent), notes: parts.map(part => part.note) };
}
