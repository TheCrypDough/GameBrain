import { stageOptions } from './animatic.mjs';
import { replyWords } from './short-replies.mjs';
import { choice, StudioError } from './studio-fields.mjs';

export const panelArtist = 'storyboard-artist';
export const panelSizes = { wide:'Wide', medium:'Medium', close:'Close', detail:'Detail' };
export const panelPlaces = { left:'Left', center:'Center', right:'Right' };
const controls = { size:panelSizes, focus:panelPlaces, move:stageOptions.move };
const modes = ['film','play'];

export function pairOfCues(decision) {
  if (decision?.outcome !== 'accepted' || decision.replaced_by) return;
  const lines = decision.direction.split(/\r?\n/u);
  const cue = label => lines.filter(line => line.startsWith(label+' · ') && line.slice(label.length+3).trim());
  const film = cue('Film'), play = cue('Play');
  if (film.length===1 && play.length===1) return { film:film[0], play:play[0] };
}

export function panelRequest(role, message, requested, decisions, limit) {
  if (role!==panelArtist) {
    if (requested) throw new StudioError('Choose the Storyboard Artist for two panels.');
    return;
  }
  if (requested==='open') return;
  const asksForPair = /\b(?:one (?:board )?panel each|two (?:board )?panels) for (?:film (?:and|&) play|play (?:and|&) film)\b/iu.test(message);
  if (!requested && !asksForPair) return;
  const available = decisions.filter(pairOfCues);
  if (!requested && !available.length) return;
  if (!requested && available.length>1) throw new StudioError('Choose which decision to board, or choose an open reply.');
  const decision = requested ? available.find(d=>d.id===requested) : available[0];
  if (!decision) throw new StudioError('Select a current accepted decision with separate Film and Play lines.',409);
  const {film,play} = pairOfCues(decision);
  const minimum = replyWords(film+'\n'+play) + 6;
  if (minimum>(limit ?? 150)) throw new StudioError('Keep at least '+minimum+' words for both cue lines and the two camera plans.');
  return decision.id;
}

function exact(value, keys) {
  if (!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length!==keys.length ||
      keys.some(key=>!Object.hasOwn(value,key))) throw new StudioError('Return just the two camera plans.');
}

const shotFormat = {type:'object',additionalProperties:false,required:Object.keys(controls),
  properties:Object.fromEntries(Object.entries(controls).map(([name,labels])=>[name,{type:'string',enum:Object.keys(labels)}]))};
const format = {type:'object',additionalProperties:false,required:modes,properties:{film:shotFormat,play:shotFormat}};

// The artist owns composition. Studio supplies both trigger lines from the
// frozen decision. Neither a model's text nor a later edit can rewrite them.
export function panelPlan(consultation, decisions) {
  const decision = decisions?.find(d=>d.id===consultation.panelId);
  const cues = pairOfCues(decision);
  if (!cues || consultation.roleId!==panelArtist) throw new StudioError('Check the saved direction for the Storyboard Artist.');
  const limit = consultation.maxWords ?? 150;
  const moves = limit - replyWords(cues.film+'\n'+cues.play) - 6;
  const guidance = 'Compose a pair of storyboard panels from the selected direction. Studio keeps both approved cues. ' +
    'Choose the framing, part of the image to focus on and camera movement for each version. ' +
    'In film consider what the audience should see when the cue lands. In play consider what helps the player notice the effect of acting. ' +
    'Keep other decisions, guides and questions as context only. Supply JSON only. ' +
    'size: wide, medium, close or detail. focus: left, center or right. move: still, push or pull.' +
    (moves < 2 ? (moves ? ' Use still for at least one panel.' : ' Use still for both.') : '');
  function read(raw) {
    const result = JSON.parse(raw);
    exact(result,modes);
    const shots = {};
    const lines = [];
    for (const mode of modes) {
      exact(result[mode],Object.keys(controls));
      const shot = shots[mode] = {};
      const camera = Object.entries(controls).map(([key,labels])=>{
        const selected = shot[key] = choice(result[mode][key],labels,key);
        return labels[selected];
      });
      lines.push(cues[mode],camera.join(' · '));
    }
    // The two cues and camera settings are indivisible. The title is a
    // convenience when it fits. It is always retained on the underlying task.
    if (replyWords([decision.title,...lines].join('\n'))<=limit) lines.unshift(decision.title);
    return {answer:lines.join('\n'),status:'completed',data:{panelPair:{source:decision.id,...shots}}};
  }
  return {format,guidance,read,direction:{title:decision.title,direction:decision.direction}};
}
