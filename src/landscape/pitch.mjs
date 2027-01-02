import {positivePitch} from '../workspace/screen.mjs';
import {landFields,originalLand} from './plan.mjs';
import {surfaces} from './surfaces.mjs';

// Offer the moving landscape first for outdoor scenery. Keep a cast or
// a specific set in Film stage, even if the weather is part of the pitch.
export function landscapeLead(brief){
  const s=positivePitch(brief).toLowerCase();
  if(/\b(actors?|cast|people|person|characters?|men|women|man|woman|girls?|boys?|children|child|kids?|couple|friends?|performers?|animals?|dogs?|cats?|walks?|walking|runs?|running|danc\w*|wav(?:e|ing)|talk\w*|dialogue|sing\w*|duet|portraits?|interiors?|rooftops?|rooms?|studio|stage)\b/u.test(s))return false;
  return /\b(landscapes?|aerial|blizzards?|flurr(?:y|ies)|snow\w*|winter|alpine|tundra|dunes?|desert|canyons?|coast\w*|ocean|beach\w*|islands?|sea|shore\w*|mountains?|peaks?|hills?|valleys?|forests?|woodland|meadows?|inlets?|coves?)\b/u.test(s);
}

// Only named controls travel to the editor. No title, sentence, place
// name, character or free-text prompt becomes part of a playable file.
export function worldDirection(brief){
  const s=positivePitch(brief).toLowerCase(),land={...originalLand};
  const surface=/\b(blizzards?|flurr(?:y|ies)|snow\w*|winter|alpine|icy|tundra)\b/u.test(s)?'alpine':
    /\b(sandstone|desert|mesa|canyon|arid)\b/u.test(s)?'mesa':
    /\b(autumn\w*|fall foliage)\b/u.test(s)?'autumn':
    /\b(luminous|bioluminescent|neon|alien|glowing forest)\b/u.test(s)?'lunar':'grove';
  if(/\b(mountains?|mountainous|peaks?|ridges?|alpine|highlands?)\b/u.test(s)){
    land.landform='mountains';land.relief='high';
  }else if(/\b(coast\w*|ocean|beach\w*|islands?|waves?|sea|shore\w*|surf)\b/u.test(s))land.landform='coast';
  if(/\b(dunes?|plains?|flat|gentle hills)\b/u.test(s))land.relief='low';
  if(/\b(coves?|inlets?)\b/u.test(s))land.scale='coves';
  if(/\b(treeless|bare|barren|desert|open ground)\b/u.test(s))land.trees='open';
  if(/\b(sunset|dusk|evening|twilight)\b/u.test(s))land.light='dusk';
  else if(/\b(night\w*|midnight|moon\w*|starlight|stars)\b/u.test(s))land.light='moon';
  else if(/\b(day\w*|noon|afternoon|sunny|sunlight|sunlit|midday)\b/u.test(s))land.light='day';
  if(/\b(blizzards?|snow[ -]?storms?|heavy snow(?:fall)?|whiteouts?)\b/u.test(s))land.weather='blizzard';
  else if(/\b(flurr(?:y|ies)|snowfalls?|snowing|snowflakes?|(?:falling|drifting|light|gentle|blowing) snow|snow (?:is )?fall(?:s|ing)?)\b/u.test(s))land.weather='flurry';
  else if(/\b(storm\w* (?:is |slowly )?(?:clears?|clearing|lifts?|breaks?)|after (?:the |a )?storm|clearing storm)\b/u.test(s))land.weather='lift';
  else if(/\b(storm\w*|thunder\w*|tempest|downpour)\b/u.test(s))land.weather='storm';
  else if(/\b(shower\w*|rain\w*)\b/u.test(s))land.weather='shower';
  else if(/\b(fog\w*|mist\w*|haze)\b/u.test(s))land.weather='mist';
  if(/\b(gales?|hurricane)\b/u.test(s))land.wind='gale';
  else if(/\b(windy|strong winds?|gust\w*)\b/u.test(s))land.wind='fresh';
  else if(/\b(calm|windless)\b/u.test(s))land.wind='calm';
  else if(land.weather==='blizzard'&&!/\bbreez\w*\b/u.test(s))land.wind='fresh';
  const toward=s.match(/\b(?:blow(?:s|ing)?|gust(?:s|ing)?|wind)\s+(?:towards? (?:the )?)?(east|north|west|south)(?:ward|wards)?\b/u);
  if(toward)land.bearing=toward[1];
  if(/\b(breakers|crashing waves|rough sea|big waves)\b/u.test(s))land.surf='breakers';
  else if(/\b(ripples?|calm|still water)\b/u.test(s))land.surf='ripple';
  if(/\bhigh tide\b/u.test(s))land.tide='flood';
  else if(/\blow tide\b/u.test(s))land.tide='ebb';
  const travel=/\b(track|slide|pan) left\b/u.test(s)?'left':/\b(track|slide|pan) right\b/u.test(s)?'right':
    /\b(pull back|pull out)\b/u.test(s)?'out':'in';
  const summary=[surfaces[surface],...['landform','light','weather'].map(k=>landFields[k][1][land[k]])].join(' · ');
  return {land,surface,travel,summary};
}
