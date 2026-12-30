import {visitPasses} from '../../figure/visit-roles.mjs';
import {connected} from './connected.mjs';

export const play={
  squad:{
    'controls-designer':['Show how the player interrupts the command.',
      ['real-time-strategy-specialist','order','rally']],
    'npc-behavior-engineer':['Implement the redirect when a slot fills.',
      ['real-time-strategy-specialist','formation','rally'],['controls-designer','cancel']],
    'menu-and-hud-specialist':['Signal what each selected unit is actually doing.',
      ['real-time-strategy-specialist','order'],['npc-behavior-engineer','action','priority']],
    'playability-specialist':['Test whether a player understands the fallback.',
      ['npc-behavior-engineer','action'],['menu-and-hud-specialist','hierarchy','priority']]
  },
  tactics:{
    'encounter-designer':['Build the encounter around two defensible moves.',
      ['turn-based-tactics-specialist','preview','intent']],
    'mechanics-designer':['Keep movement costs consistent as the encounter escalates.',
      ['turn-based-tactics-specialist','turn'],['encounter-designer','escalation']],
    'menu-and-hud-specialist':['Make a rejected move understandable.',
      ['turn-based-tactics-specialist','intent'],['mechanics-designer','rule','exception']],
    'test-engineer':['Check that the preview and the actual turn agree.',
      ['encounter-designer','beats'],['mechanics-designer','exception'],['menu-and-hud-specialist','controls']]
  },
  puzzle:{
    'gameplay-systems-engineer':['Translate the trace into states and events.',
      ['puzzle-designer','rule','solution']],
    'onboarding-designer':['Help after a wrong move without revealing the answer.',
      ['puzzle-designer','rule','hint']],
    'level-designer':['Place the clue where the player first needs it.',
      ['gameplay-systems-engineer','reset'],['onboarding-designer','lesson','hint']],
    'test-engineer':['Verify the trace and the reset independently.',
      ['puzzle-designer','solution'],['gameplay-systems-engineer','events','reset']]
  },
  survival:{
    'crafting-designer':['Turn a shortage into a recovery action.',
      ['survival-game-specialist','trade','rescue']],
    'game-economy-designer':['Count what remains after the recipe and the next loss.',
      ['survival-game-specialist','clock','trade'],['crafting-designer','recipe']],
    'gameplay-systems-engineer':['Persist the clock and the committed inventory change.',
      ['survival-game-specialist','clock'],['crafting-designer','commit'],['game-economy-designer','ledger']],
    'test-engineer':['Verify return from the lowest viable stock.',
      ['survival-game-specialist','rescue'],['gameplay-systems-engineer','events','reset']]
  },
  runmap:{
    'level-designer':['Keep the mandatory route clear of its own lock.',
      ['roguelike-specialist','path']],
    'progression-designer':['Connect the optional route to a fair reward.',
      ['roguelike-specialist','reset'],['level-designer','route','checkpoint']],
    'database-engineer':['Avoid duplicating a claim on resume.',
      ['roguelike-specialist','seed'],['level-designer','checkpoint'],['progression-designer','gate']],
    'gameplay-systems-engineer':['Define the boundary between restart and resume.',
      ['roguelike-specialist','seed','reset'],['database-engineer','record']]
  },
  racing:{
    'physics-engineer':['Keep vehicle conditions comparable on both passes.',
      ['racing-game-specialist','line','feel']],
    'controls-designer':['Make recovery work with the same controls.',
      ['racing-game-specialist','gates'],['physics-engineer','model','step']],
    'cinematographer':['Keep the entry landmark in view while steering.',
      ['racing-game-specialist','line'],['controls-designer','binding']],
    'gameplay-systems-engineer':['Account for reverse crossing and held acceleration.',
      ['racing-game-specialist','gates'],['physics-engineer','failure'],['controls-designer','cancel']]
  },
  design:{
    'mechanics-designer':['Turn the desired experience into rules a player can learn.',
      ['gameplay-designer','loop','fantasy']],
    'controls-designer':['Choose an input and a clear response for the difficult case.',
      ['gameplay-designer','loop'],['mechanics-designer','edge']],
    'gdd-specialist':['Limit the design document to the loop the team can build.',
      ['mechanics-designer','systems'],['controls-designer','controls']],
    'playability-specialist':['Design a playtest that can disprove the core assumption.',
      ['gameplay-designer','loop'],['mechanics-designer','edge'],['gdd-specialist','scope']]
  },
  npcreply:{
    'dialogue-specialist':['Let the ally answer the same need in a different voice.',
      ['npc-writer','offer','acceptLine']],
    'narrative-systems-designer':['Relate both outcomes to the keeper’s original need.',
      ['npc-writer','offer','routeLine'],['dialogue-specialist','joinedLine']],
    'facial-animator':['Contrast a refusal with a commitment in the same close-up.',
      ['npc-writer','offer','refusal','acceptLine']],
    'character-development-specialist':['Preserve the ally’s point of view under both gift rules.',
      ['dialogue-specialist','inviteLine','welcomeLine','joinedLine']],
    'film-director':['Read the two outcomes before choosing the expressions.',
      ['narrative-systems-designer','aLine','bLine','revisit']]
  },
  quest:{
    'quest-writer':['Give both routes a cost the player can understand.',
      ['rpg-specialist','cost','favor']],
    'npc-writer':['Let the response sound different after each decision.',
      ['quest-writer','first','second']],
    'narrative-systems-designer':['Remember both choices and express each consequence in character.',
      ['quest-writer','first','second'],['npc-writer','voice']],
    'progression-designer':['Make both routes reachable without losing the remembered choice.',
      ['rpg-specialist','build'],['narrative-systems-designer','memory','echoB']]
  },
  companion:connected(visitPasses,{
    'npc-behavior-engineer':'Make the response fit the player’s actual commitment.',
    'live-ai-character-engineer':'Keep only the promise the player can fulfil.',
    'animator':'Make the return feel different from the first greeting.',
    'controls-designer':'Keep the player in reach of the chosen response.'
  }),
  characters:{
    'dialogue-specialist':['Write in this voice without revealing facts the character cannot know.',
      ['npc-writer','persona','canon']],
    'npc-behavior-engineer':['Make the response visible when the player comes back.',
      ['dialogue-specialist','choice','return']],
    'live-ai-character-engineer':['Define what survives an interruption and what must be forgotten.',
      ['npc-writer','canon'],['dialogue-specialist','choice'],['npc-behavior-engineer','interrupt']],
    'test-engineer':['Try a second visit after interruption and check the remembered choice.',
      ['npc-behavior-engineer','trigger','interrupt'],['live-ai-character-engineer','remember']]
  },
  systems:{
    'game-economy-designer':['Balance the recipe against inventory limits and recovery.',
      ['crafting-designer','cost','needed','prize']],
    'progression-designer':['Set rewards around a repeatable route, including salvage.',
      ['crafting-designer','cost'],['game-economy-designer','yield','trade']],
    'gameplay-systems-engineer':['Check that the player can reach the unlock with limited space.',
      ['game-economy-designer','capacity'],['progression-designer','quota','unlock']]
  },
  combat:{
    'fictional-attacks-and-weaponry-designer':['Design a readable warning that suits the opponent.',
      ['monsters-and-enemies-designer','creature','intent']],
    'action-combat-designer':['Give the player a fair response window and a recovery.',
      ['fictional-attacks-and-weaponry-designer','warning','timing']],
    'animator':['Keep warning, response and recovery poses distinct.',
      ['fictional-attacks-and-weaponry-designer','warning'],['action-combat-designer','guard','recovery']],
    'encounter-designer':['Build a pattern a player can learn from each exchange.',
      ['monsters-and-enemies-designer','intent'],['action-combat-designer','consequence'],['animator','acting']],
    'sound-effects-designer':['Time a short guard cue to complement the visible pose.',
      ['action-combat-designer','guard'],['animator','pose'],['encounter-designer','learning']]
  },
  shooter:{
    'controls-designer':['Tune turning for the chosen pace and camera movement.',
      ['first-person-shooter-specialist','pace','motion']],
    'fictional-attacks-and-weaponry-designer':['Match the fictional recharge rhythm to the movement drill.',
      ['first-person-shooter-specialist','pace'],['controls-designer','drill']],
    'menu-and-hud-specialist':['Show when the player can act again without obscuring the target.',
      ['first-person-shooter-specialist','sight'],['fictional-attacks-and-weaponry-designer','recharge']],
    'accessibility-specialist':['Check comfort across the field of view, input response and feedback.',
      ['first-person-shooter-specialist','fov'],['controls-designer','curve'],['menu-and-hud-specialist','cue']]
  },
  life:{
    'npc-behavior-engineer':['Handle competing activities without losing the daily routine.',
      ['3d-life-simulation-specialist','first','second','routine']],
    'character-development-specialist':['Show how changing priorities affect the two characters.',
      ['3d-life-simulation-specialist','routine'],['npc-behavior-engineer','priority','retry']],
    'database-engineer':['Reopen a day without dropping queued events or personal goals.',
      ['3d-life-simulation-specialist','hour'],['npc-behavior-engineer','queue'],['character-development-specialist','drive']]
  },
  scroll:{
    'physics-engineer':['Choose a jump arc the player can read at this speed.',
      ['sidescroller-specialist','pace','forgiveness']],
    'level-designer':['Place reachable ledges and checkpoints along the route.',
      ['sidescroller-specialist','path'],['physics-engineer','rise','apex']],
    'controls-designer':['Give late inputs a fair chance near important jumps.',
      ['sidescroller-specialist','forgiveness'],['physics-engineer','apex'],['level-designer','flags']]
  },
  stealth:{
    'map-designer':['Offer a route into cover after a risky crossing.',
      ['stealth-action-specialist','exposure','recovery']],
    'npc-behavior-engineer':['Choose patrol vision and memory around the sight lines.',
      ['stealth-action-specialist','memory'],['map-designer','guards','cover']],
    'sound-effects-designer':['Give the same alert a clear sound and a visible equivalent.',
      ['stealth-action-specialist','alert'],['npc-behavior-engineer','alarm','range']]
  },
  online:{
    'multiplayer-engineer':['Decide how simultaneous claims share a limited resource.',
      ['mmorpg-specialist','size','stock']],
    'online-services-engineer':['Plan what happens if someone disconnects during a claim.',
      ['mmorpg-specialist','arrival'],['multiplayer-engineer','resolve']],
    'database-engineer':['Preserve a single outcome across a reconnect.',
      ['multiplayer-engineer','tie'],['online-services-engineer','hold','resume']],
    'test-engineer':['Reproduce a race, reconnect, then compare the saved result.',
      ['multiplayer-engineer','resolve'],['online-services-engineer','resume'],['database-engineer','record']]
  },
  voxel:{
    'terrain-generation-specialist':['Shape terrain that fits the block grid and chunk boundaries.',
      ['voxel-specialist','grid','chunks']],
    'world-streaming-engineer':['Budget the view for the densest and steepest places.',
      ['voxel-specialist','chunks'],['terrain-generation-specialist','canopy','relief']],
    'physics-engineer':['Check walkable ledges on both sides of a streaming boundary.',
      ['voxel-specialist','grid'],['terrain-generation-specialist','relief'],['world-streaming-engineer','cross']]
  },
  input:{
    'controls-designer':['Choose controls that remain usable under pressure.',
      ['gameplay-designer','beat','pressure']],
    'input-and-readability-specialist':['Make the cue follow the actual binding after a remap.',
      ['controls-designer','binding','remap']],
    'accessibility-qa-specialist':['Check that every input has a legible way back.',
      ['controls-designer','cancel'],['input-and-readability-specialist','variants','scale']]
  },
  layout:{
    'level-designer':['Turn the map into a route with recognizable landmarks.',
      ['map-designer','graph','orientation']],
    'encounter-designer':['Place a challenge where the player can retry it.',
      ['level-designer','route','checkpoint']],
    'lighting-artist':['Use lighting to guide attention through the difficult turn.',
      ['map-designer','orientation'],['level-designer','read'],['encounter-designer','beats']],
    'playability-specialist':['Try the route without directions, then return after a reset.',
      ['level-designer','route'],['encounter-designer','reset'],['lighting-artist','light']]
  },
  simulation:{
    'gameplay-systems-engineer':['Convert physical motion into predictable gameplay events.',
      ['physics-engineer','model','step']],
    'animator':['Show contact and recovery at the right moments.',
      ['physics-engineer','failure'],['gameplay-systems-engineer','events','reset']],
    'performance-qa-specialist':['Measure how timing holds up during repeated resets.',
      ['physics-engineer','step'],['gameplay-systems-engineer','reset'],['animator','spacing']]
  },
  spatial:{
    'controls-designer':['Make the action reachable and provide an easy cancel.',
      ['xr-interaction-designer','gesture','comfort']],
    'world-streaming-engineer':['Keep the interactive area loaded while a gesture is in progress.',
      ['xr-interaction-designer','space'],['controls-designer','binding']],
    'accessibility-qa-specialist':['Test an alternative input across the spatial boundary.',
      ['xr-interaction-designer','comfort'],['controls-designer','remap'],['world-streaming-engineer','crossing']]
  },
  ongoing:{
    'game-economy-designer':['Define a resource ledger with one source of authority.',
      ['mmorpg-specialist','shared','authority']],
    'multiplayer-engineer':['Rejoin a shared event without paying out twice.',
      ['mmorpg-specialist','authority','return'],['game-economy-designer','ledger']],
    'database-engineer':['Restore the last accepted event in the right order.',
      ['game-economy-designer','ledger'],['multiplayer-engineer','ordering','join']],
    'live-operations-engineer':['Choose a rollout that can be reversed without losing earned progress.',
      ['game-economy-designer','limit'],['multiplayer-engineer','event'],['database-engineer','recovery']]
  }
};
