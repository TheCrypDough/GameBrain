import {openingStarts,positivePitch} from '../workspace/opening-crew.mjs';
import {levelKind} from './kinds.mjs';
import {StudioError} from '../studio-fields.mjs';

// The editor receives only named controls. Never copy free text into a
// playable release, a character name or a team request.
const hints={
  quest:[
    [/\b(?:winter|snow\w*|frozen|icy)\b/iu,{theme:'Snow'}],
    [/\b(?:autumn|fall|harvest)\b/iu,{theme:'Harvest'}],
    [/\b(?:future|futur\w*|neon|cyberpunk)\b/iu,{theme:'Neon',memory:'Beacon'}],
    [/\b(?:garden|flower\w*|bloom)\b/iu,{memory:'Bloom'}],
    [/\b(?:cozy|eas\w*|gentle)\b/iu,{gateXP:3,favor:1,cost:2}],
    [/\b(?:hard|difficult|demanding)\b/iu,{gateXP:7,favor:3,cost:4,yield:1}]
  ],
  voxel:[
    [/\b(?:winter|snow\w*|frozen|icy)\b/iu,{biome:'Snow',masonry:'Ice'}],
    [/\b(?:volcan\w*|basalt|lava)\b/iu,{biome:'Volcanic',paving:'Slate'}],
    [/\b(?:orchard|autumn|cherry|blossoms?)\b/iu,{biome:'Orchard'}],
    [/\b(?:forest\w*|jungle|woods)\b/iu,{canopy:'Dense'}],
    [/\b(?:desert|sparse|open field\w*)\b/iu,{canopy:'Sparse',masonry:'Sandstone'}],
    [/\b(?:plateau\w*|mountain\w*|alpine|peak\w*)\b/iu,{relief:'High peaks'}],
    [/\b(?:valley|low hills?|meadow\w*|flat)\b/iu,{relief:'Low hills'}],
    [/\b(?:high jump\w*|higher jump\w*)\b/iu,{rise:3}]
  ],
  life:[
    [/\b(?:garden|greenhouse|botanical)\b/iu,{home:'Garden'}],
    [/\b(?:rooftop|futur\w*|neon|skyscraper\w*)\b/iu,{home:'Skyline'}],
    [/\b(?:morning|10 ?am)\b/iu,{hour:10}],
    [/\b(?:midday|noon|lunch)\b/iu,{hour:12}],
    [/\b(?:afternoon|2 ?pm)\b/iu,{hour:14}],
    [/\b(?:host|innkeeper|café|cafe|bakery)\b/iu,{first:'Host',second:'Maker'}],
    [/\b(?:slow|eas\w*|gentle|cozy|relax\w*)\b/iu,{interval:1,goal:2,outage:'None'}],
    [/\b(?:difficult|hard|challenge|hectic)\b/iu,{goal:6,supply:0}]
  ],
  scroll:[
    [/\b(?:islands?|archipelago)\b/iu,{route:'Islands'}],
    [/\b(?:terrace\w*|mountain\w*|cliff\w*)\b/iu,{route:'Terraces'}],
    [/\b(?:forest\w*|trees|jungle|rainforest\w*)\b/iu,{theme:'Rainforest'}],
    [/\b(?:night\w*|moon\w*|dark)\b/iu,{theme:'Moonrise'}],
    [/\b(?:easy|gentle|beginner\w*|forgiving)\b/iu,{flags:'Frequent',edge:8,buffer:10}],
    [/\b(?:high jump\w*|float\w*|low gravity)\b/iu,{rise:4.5,apex:30}],
    [/\b(?:sprint\w*|fast|quick|speedrun\w*)\b/iu,{pace:9}]
  ],
  stealth:[
    [/\b(?:museum|gallery|exhibition)\b/iu,{route:'Gallery'}],
    [/\b(?:hangar|aircraft|airport)\b/iu,{route:'Hangar'}],
    [/\b(?:night\w*|moon\w*|purple|neon)\b/iu,{theme:'Orchid'}],
    [/\b(?:sunset|fire|ember\w*)\b/iu,{theme:'Ember'}],
    [/\b(?:only one|one|a single|single|1) (?:guard|patrol|watcher)\b/iu,{guards:'One'}],
    [/\b(?:easy|gentle|forgiving|slow)\b/iu,{pace:1,exposure:1.5}],
    [/\b(?:fast|difficult|hard|tough)\b/iu,{pace:2,exposure:.5}]
  ],
  shooter:[
    [/\b(?:sunset|evening|dusk)\b/iu,{theme:'Sundown'}],
    [/\b(?:night\w*|neon|dark)\b/iu,{theme:'Eclipse'}],
    [/\b(?:causeway|bridge\w*)\b/iu,{route:'Causeway'}],
    [/\b(?:circular|ring|arena)\b/iu,{route:'Halo'}],
    [/\b(?:steady|still|slow|easy|beginner\w*|low motion)\b/iu,{motion:'Still',comfort:'Steady',turn:14}],
    [/\b(?:fast|quick|difficult|moving targets)\b/iu,{motion:'Quick'}],
    [/\b(?:wide angle|wide fov)\b/iu,{fov:85}]
  ]
};
export function levelStart(idea,media){
  const crew=openingStarts(idea?.body,media).find(c=>c.level);
  if(!crew)throw new StudioError('Choose a level from this project’s idea.');
  return levelSetup(crew.key,idea.body);
}
export function levelSuggestions(genre,brief){
  if(!levelKind(genre))throw new StudioError('Choose a supported type of level.');
  const changes={},positive=positivePitch(brief);
  for(const [pattern,patch] of hints[genre]){
    if(pattern.test(positive))Object.assign(changes,patch);
  }
  return changes;
}
export function levelSetup(genre,brief){
  const changes=levelSuggestions(genre,brief),kind=levelKind(genre);
  const data=kind.readLevel({...kind.initial,...changes});
  return {data,genre,labels:Object.keys(changes).map(k=>kind.options[k][0]+' · '+changes[k])};
}
