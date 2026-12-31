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

// This also runs in the offline project picker. Avoid matching story clues,
// square buildings, camera rigs and general acting requests.
export function shotIntent(brief){
  const words=brief.toLowerCase().replace(/[^a-z0-9]+/gu,' ').trim();
  const tool=/\bbloodshot\b/u.test(words);
  if(/\bcapture (?:a |the |my )?performance\b/u.test(words)||
    tool&&/\b(?:mocap|motion capture|body tracking|gesture|performance capture)\b/u.test(words)||
    /\b(?:video|recording|footage|clip)\b/u.test(words)&&
    /\b(?:mocap|motion capture|body tracking|(?:trace|capture|extract|retarget) (?:a |the |my |her |his |their )?(?:body|pose|gesture|movement|motion|wave))\b/u.test(words))return 'capturemove';
  const footage=tool||/\b(?:videos?|films?|filmed|movie|clip|footage|shot|shorts?|reel|teaser)\b/u.test(words);
  if(/\b(?:playable (?:detail|clue)s?|filmed (?:detail|clue)|(?:tap|catch|spot|click) (?:a |the |on the )?(?:moving |hidden )?(?:detail|clue|target)s?)\b/u.test(words)||
    footage&&/\b(?:tappable|clickable|playable choice|interactive (?:video|clip|detail|clue)|(?:video|clip) interactive|tap (?:on )?(?:the |a )?\w+|moving target)\b/u.test(words)||
    tool&&/\b(?:clue|choice|playable|endings?|interactive|tap)\b/u.test(words))return 'clue';
  if(/^(?:reframe|reframing)$/u.test(words)||/\b(?:(?:vertical|portrait|square) (?:crop|cut|frame|video|clip|teaser|shorts?|reel|format)|motion tracking|track (?:the |a )?subject)\b/u.test(words)||
    footage&&/\b(?:crop|cropping|reframe|reframing|tracked|tracking|follow (?:the |a )?subject|(?:to|it|for) (?:a )?(?:vertical|square|portrait)(?! (?:slice|plaza|painting|building|portrait)))\b/u.test(words))return 'reframe';
  if(tool)return /\b(?:edit|timeline|cut|montage|transition|resolve|export)\b/u.test(words)?'cut':'reframe';
  return '';
}
