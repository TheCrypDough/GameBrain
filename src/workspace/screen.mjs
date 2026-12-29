// Treat a measured pose rate separately from the FPS game genre.
const terms={
  '6':4,six:4,'8':3,eight:3,'12':2,twelve:2,'24':1,'twenty four':1,'twenty-four':1
};
export const rates=/\b(\d+|six|eight|twelve|twenty[- ]four)[- ]*(?:fps|(?:poses?|frames?)(?:\/s| (?:per|a) second)?)\b/iu;
export function holdFor(text){
  const explicit=text.match(/\bon (ones|twos|threes|fours)\b/iu);
  if(explicit)return ['ones','twos','threes','fours'].indexOf(explicit[1].toLowerCase())+1;
  return terms[text.match(rates)?.[1].toLowerCase()];
}

export function positivePitch(brief){
  return brief.replace(/\b(?:do not|don['’]t|not(?!\s+(?:only|just)\b)|never|avoid|without|no|skip|exclude|instead of)\s+[^.,!?;\n]*?(?=\s+but\b|[.,!?;\n]|$)/giu,' ');
}

export function formatHints(pitch){
  // A subject inside a film can mention a game. Keep a second request
  // after the subject, such as “... and a game in the same world”.
  return pitch.replace(new RegExp(rates,'giu'),' ')
    .replace(/(\b(?:film|movie|documentary|animation|(?:animated|anime|cartoon|stop[- ]?motion|live[- ]action) (?:short|scene|film)|anime|cartoon)(?:\s+at)?\s+(?:about|of)\s+)[^.!?;\n]*?(?=\s+(?:and|plus|also)\s+(?:(?:make|build|create)\s+)?(?:a |an )?(?:game|platformer|shooter|mmorpg|rpg|book)\b|[.!?;\n]|$)/giu,'$1');
}
