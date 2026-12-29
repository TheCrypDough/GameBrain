import {matchesFirstCheck,matchesRelatedCheck} from './skill-first-check-topics.mjs';

// An exercise for a particular defect can be actively misleading during design.
// These are ways to work on the creator's game before that defect is in evidence.
const work=new Map([
  ['npc-writer',[
    'Write from the character’s immediate want and what they have actually witnessed. Give them a recognizable way of speaking. Change a line or behavior in response to the player’s choice.',
    'Read the exchange aloud. Could you identify the speaker without a label? Check what the character could know at each meeting.',
    /\b(?:return\w*|gave|give\w* back|hand\w* back|exchange\w*)\b/iu,
    /\b(?:owner\w*|belongs?|stolen|lost|found|recover\w*|items?|property)\b/iu
  ]],
  ['npc-behavior-engineer',[
    'Turn the character’s goal into a decision based on facts it can perceive. Describe the action, the player-visible response and what changes the next decision. Keep persistent memory separate from immediate perception.',
    'Change one thing the character can perceive. Check its response before, during and after the change, then try a change it cannot perceive.'
  ]],
  ['first-person-shooter-specialist',[
    'Build the first-person game around the stated player action. Coordinate view motion, movement and readable feedback. Keep the object of attention visible, including with camera shake reduced.',
    'Play the interaction at rest and on the move. Check that the intended target and the result stay readable with reduced camera motion.'
  ]],
  ['3d-life-simulation-specialist',[
    'Let personality, surroundings and current needs explain what a resident chooses. Give a visible cue before the choice and a lasting consequence. Leave the player room to intervene.',
    'Start two residents with different priorities in the same place. Check that their behavior reveals the difference and reacts to the player.'
  ]],
  ['rpg-specialist',[
    'Connect a role or prior decision to a new option. Show its immediate cost, how another character responds and what changes on a return visit. Preserve the creator’s commitments and leave a way forward.',
    'Try the same situation with two different commitments. Check that the difference matters now and remains legible when the player returns.',
    /\b(?:equip\w*|gear|armor|armour|items?|inventory|stats?|modifiers?|bonuses|bonus)\b/iu,
    /\b(?:stack\w*|swap\w*|unequip\w*|replac\w*|duplicat\w*|reload\w*|remove\w*|sav(?:e|ing)\w*)\b/iu
  ]],
  ['mmorpg-specialist',[
    'Design for a living shared world. Make a solo player’s contribution visible alongside a group’s. Separate persistent world changes from personal progress and show how someone returning later catches up.',
    'Compare a newcomer, a regular group and a returning player. Can each make a meaningful contribution and see what changed?',
    /\b(?:rewards?|awards?|claims?|receipts?|credit|rank\w*|loot|shared prize|vote\w*)\b/iu,
    /\b(?:duplicate\w*|again|twice|reconnect\w*|host|leader\w*|eligib\w*|distribut\w*|authority|missing|offline|once)\b/iu
  ]],
  ['sidescroller-specialist',[
    'Compose the playable space across the screen. Use silhouettes and camera lead to reveal the next decision before the player commits. Give a readable cue for recovery and preserve the intended pace.',
    'Play the section slowly and at full speed. Check when the next decision becomes visible on a narrow screen and what happens on a reversal.'
  ]],
  ['stealth-action-specialist',[
    'Give the player a way to read the space and choose a route or a diversion. Tie changes in awareness to something a character could actually perceive. Let a mistake create a new choice.',
    'Try a careful approach and a deliberate distraction. Check whether the player can explain the difference and recover from a mistake.'
  ]],
  ['real-time-strategy-specialist',[
    'Show how a player chooses a goal, gives an order and reads its effect across the group. Make competing priorities and delayed units visible. Preserve the ability to redirect an order.',
    'Issue one order, interrupt part of the group and redirect it. Check what the player can see and which units should still follow the original plan.',
    /\bbridges?\b/iu,/\b(?:couriers?|messengers?)\b/iu
  ]],
  ['turn-based-tactics-specialist',[
    'Show the board before commitment. Let position, initiative and the stated rules create two meaningful options. Make the opponent’s intent visible and spell out the change at the turn boundary.',
    'Compare the preview and result of two legal choices. Check that waiting or passing follows the same turn rules.',
    /\b(?:cost\w*|points?|budget\w*|remaining)\b/iu,/\b(?:mov\w*|tiles?|routes?|paths?)\b/iu
  ]],
  ['puzzle-designer',[
    'Build around one discovery. Place a clue before the player needs it and make one experiment reveal a useful relationship. Respect the requested spoiler level.',
    'Try a plausible wrong idea. Can the player learn something and make another attempt without being told the solution?',
    /\b(?:undo|reset\w*|counter\w*|revers\w*|solution trace|dead ends?|minimal\w*|fewest)\b/iu
  ]],
  ['survival-game-specialist',[
    'Make the source of pressure visible before it becomes urgent. Set up a trade between immediate relief and future safety. Give the player a credible recovery from a poor choice.',
    'Play through one warning. Check that two distinct responses are possible and that the player can read the next risk.',
    /\b(?:stock\w*|inventory|suppl\w*|resources?|balance\w*|rations?)\b/iu,
    /\b(?:loss|los\w*|return\w*|gather\w*|empty|deplet\w*|count\w*|rate\w*|trade\w*)\b/iu
  ]],
  ['roguelike-specialist',[
    'Distinguish what varies each run from what the player learns or retains. Offer a risk that can change a build. Preserve a viable route when the player declines it.',
    'Play two different runs. Check that each offers a viable choice and that carrying something forward affects a later decision.',
    /\b(?:seeds?|generat\w*|random\w*|determin\w*)\b/iu,
    /\b(?:replay\w*|paths?|resume\w*|reproduc\w*|routes?|rooms?|exits?|loot|cosmetic\w*)\b/iu
  ]],
  ['racing-game-specialist',[
    'Connect a driving decision to a visible track cue and a readable handling response. Compare the cost of an aggressive line with a forgiving one. Give a way back into the race.',
    'Drive the same section twice with one input changed. Check the difference in handling and what warns the player before committing.',
    /\b(?:checkpoint\w*|lap\w*|gates?|sector\w*)\b/iu,
    /\b(?:count\w*|miss\w*|time\w*|reset\w*|reverse\w*|shortcut\w*|record\w*|duplicat\w*)\b/iu
  ]]
]);

export function gameAssignment(role,request,other){
  const entry=work.get(role);
  if(!entry)return;
  if(matchesRelatedCheck(role,request)){
    return other?{method:other.steps?.join(' '),test:other.scope}:undefined;
  }
  if(matchesFirstCheck(role,request))return;
  const [method,test,...specific]=entry;
  if(specific.length&&specific.every(pattern=>pattern.test(request)))return;
  return {method,test};
}
