import {moods,replyLimit} from './replies.mjs';
import {names} from './track.mjs';

export const replyShapes={
  'npc-writer':'keeperVoice',
  'dialogue-specialist':'allyVoice',
  'narrative-systems-designer':'keeperReturn',
  'facial-animator':'keeperActing',
  'character-development-specialist':'allyActing',
  'film-director':'returnActing'
};
const speech=(key,guide)=>[key,...names[key],guide];
const looks=Object.values(moods);
const codes=new Map(Object.entries(moods).map(([code,name])=>[name,code]));
function face(cue,label){
  return [cue+'Face',label,Math.max(...looks.map(value=>value.length)),
    'One expression for this moment. Use an exact label from '+looks.join(', ')+'.',looks];
}

export const replyDirections={
  keeperVoice:'You play the keeper. Address the player as you. In refusal, the player has told you no. In acceptLine the player has agreed to help. In routeLine they already hold the relic. Give each answer a physical detail.',
  allyVoice:'You play the ally. Use one memorable speech habit from your trade. The gift is common supplies. The player must keep the relic. In inviteLine ask for supplies without naming the goods, a price or the relic. Welcome is the free route. In joinedLine you are already walking beside the player.',
  keeperReturn:'Speak as the keeper to a player who is already back home. The decision is OVER. Use past or present tense. Open each line on a specific sound, object or person that changed because of the action. Include both the gain and the cost. Never predict, advise or offer to act later.',
  keeperActing:'Act the keeper receiving four answers from a player. The player can accept or decline. The keeper reacts to that answer.',
  allyActing:'Act only the ally. The gift is supplies. Contrast asking for help, making an exception and keeping the promise.',
  returnActing:'Direct the keeper in two close-ups after the decision. Quote one detail from each return to explain how the face tells the player what the choice cost.'
};

export const replyForms={
  keeperVoice:[
    speech('offer','Ask the player for help. Let something personal slip out.'),
    speech('refusal','The PLAYER just said no. As the keeper leave the door open in a specific, gracious way.'),
    ['acceptLine','After accepting',replyLimit,'The player just agreed. Thank them in the keeper’s voice and let them choose the route.'],
    ['routeLine','Relic in hand',replyLimit,'The player has the relic but has not decided its fate. Leave the decision to them.']
  ],
  allyVoice:[
    ['inviteLine','Ally asks for a gift',replyLimit,'Ask for ordinary supplies as payment. Name no object or amount. The game shows both.'],
    ['welcomeLine','Ally waives the gift',replyLimit,'Recognize a kindred spirit and offer a free passage. No trade.'],
    ['joinedLine','Recruited ally',replyLimit,'In the same voice, say why you are staying beside the player.']
  ],
  keeperReturn:[
    speech('aLine','Back home. The first action already happened. As keeper, name one concrete sign of its success and one loss.'),
    speech('bLine','Back home after the second action. In the same voice, show a different visible result and its cost.'),
    ['revisit','Remembered fact',146,'What will the keeper remember on a later visit? This is a note for the director.']
  ],
  keeperActing:[
    face('offer','Offering the quest'),face('refused','Hearing no'),
    face('accepted','Hearing yes'),face('relic','Seeing the relic')
  ],
  allyActing:[face('invite','Requesting a gift'),face('welcome','Welcoming an envoy'),face('joined','Joining the party')],
  returnActing:[
    face('first','First return'),face('second','Second return'),
    ['subtext','Acting note',148,'Explain where the face agrees with or contradicts the keeper’s words.']
  ]
};

export function replySetting(shape,key,value){
  const field=replyForms[shape]?.find(row=>row[0]===key);
  if(!field||typeof value!=='string'||!value.trim()||value.length>field[2]||/[\p{Cc}\u2028\u2029]/u.test(value))return null;
  if(field[4])return codes.has(value)?{control:key,value:codes.get(value)}:null;
  if(['revisit','subtext'].includes(key))return null;
  return {control:key,value};
}
export const replyContract={shapes:replyShapes,forms:replyForms,setting:replySetting};
