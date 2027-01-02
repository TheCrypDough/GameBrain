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

// Route a drivable prototype separately from a gate-count or lane puzzle.
// The brief still owns its format. A race in a screenplay stays a film.
export const raceWords=/\b(?:(?:3[- ]?d|drivable|hovercraft|hover[- ]?bike|hover|off[- ]road|cross[- ]country|terrain|open[- ]world)[ -](?:races?|racers?|racing|time trials?)|(?:race|drive|pilot) (?:an? |the |my )?hovercraft|time trial (?:in|on) (?:an? |the )?hovercraft)\b/iu;

export function drivingPitch(text){
  const brief=positivePitch(text);
  const handling=/\b(?:3[- ]?d|drive|drivable|steer|free[- ]roam|hovercraft)\b/iu.test(brief)&&
    /\b(?:racing game|racing sim|driving game|kart racer|time trial|race track)\b/iu.test(brief);
  return raceWords.test(brief)||handling;
}

// Keep a medium adjective between "playable" and "film" with that film.
// Bare "playable" also describes levels, demos and characters.
export const interactivePicture=/\b(?:interactive|playable|branching)[ -](?:(?:2[- ]?d|3[- ]?d|cgi?|animated|anime|cartoon|stylized|stylised|hand[- ]drawn|live[- ]action|stop[- ]?motion|(?:photo|hyper)?[- ]?realistic|cinematic|immersive|silent|feature(?:[- ]length)?|short|sci[- ]fi|fantasy|futuristic)\s+){0,5}(?:films?|cinema|movies?|stor(?:y|ies)|videos?)\b/iu;

// A number is meaningful only with a performer noun. Two doors, camera
// angles or seconds should never introduce another member of the cast.
export function twoPerformers(text){
  return !/\b(?:solo|single (?:actor|performer|character)|alone|monologue)\b/iu.test(text)&&
    /\b(?:(?:two|2|(?:pair|duo|couple) of)\s+(?:(?:animated|cartoon|anime|young|old|masked|rival|lost|silent|stranded|space|human|robot|alien)\s+){0,2}(?:people|adults?|men|women|boys?|girls?|children|humans?|actors?|performers?|characters?|figures?|friends?|siblings?|brothers?|sisters?|rivals?|strangers?|couriers?|messengers?|guards?|dancers?|agents?|explorers?|travell?ers?|runners?|detectives?|heroes|kids?|robots?|pilots?|astronauts?|sailors?|knights?|soldiers?|players?|companions?|survivors?)|(?:couple|duo|pair)(?!\s+of\b)|dialogue|duet|conversation|two[- ]shot|each other|face[- ]off|duel)\b/iu.test(text);
}

export function sceneHandoff(text){
  return twoPerformers(text)||/\b(?:take (?:over|control)|control (?:the|a) (?:actor|hero|character)|walk (?:over |up )?to|explore (?:the|a)|pick between|choose between|inspect|first[- ]person|walkable|entry hall|hand (?:over )?control|step into|control (?:returns|passes))\b/iu.test(text);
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
  const print=/\b(?:artwork|print|emblem|crest|badge|logo|decal|motif|patch|insignia)\b/u.test(words);
  const cloth=/\b(?:cloak|jacket|coat|shirt|fabric|cloth|clothing|flag|cape|costume|curtain|scarf|banner|sleeve|uniform|garment|dress|mantle)\b/u.test(words);
  if(/^(?:pin artwork|playable print|surface tracking)$/u.test(words)||
    tool&&/\b(?:surface tracking|track (?:a |the )?surface|cloth tracking|pin artwork)\b/u.test(words)||
    print&&(footage||cloth)&&/\b(?:pin|track|stick|apply|place|printing|tappable|tap|clickable|click|follow|interactive|playable)\b/u.test(words)||
    cloth&&footage&&/\b(?:surface tracking|pin a design|stamp)\b/u.test(words))return 'printmark';
  if(/\b(?:playable (?:detail|clue)s?|filmed (?:detail|clue)|(?:tap|catch|spot|click) (?:a |the |on the )?(?:moving |hidden )?(?:detail|clue|target)s?)\b/u.test(words)||
    footage&&/\b(?:tappable|clickable|playable choice|interactive (?:video|clip|detail|clue)|(?:video|clip) interactive|tap (?:on )?(?:the |a )?\w+|moving target)\b/u.test(words)||
    tool&&/\b(?:clue|choice|playable|endings?|interactive|tap)\b/u.test(words))return 'clue';
  if(/^(?:reframe|reframing)$/u.test(words)||/\b(?:(?:vertical|portrait|square) (?:crop|cut|frame|video|clip|teaser|shorts?|reel|format)|motion tracking|track (?:the |a )?subject)\b/u.test(words)||
    footage&&/\b(?:crop|cropping|reframe|reframing|tracked|tracking|follow (?:the |a )?subject|(?:to|it|for) (?:a )?(?:vertical|square|portrait)(?! (?:slice|plaza|painting|building|portrait)))\b/u.test(words))return 'reframe';
  // A named editor is not always a crop request. Keep performance,
  // interaction and explicit reframing above general post-production terms.
  const timeline=tool||footage||/\b(?:clips|shots|footage|videos|timeline|rough cut|shot order|saved cut|another order for (?:my |the )?shots)\b/u.test(words);
  const grade=/\b(?:colou?r (?:grade|grading|correction|matching)|grade|grading|exposure|contrast|saturation|white balance|lut|compare (?:the )?looks|match (?:the )?(?:light|colou?rs?))\b/u;
  const mix=/\b(?:mix|remix|mixing|sound (?:cue|cues|edit|levels?|mix)|audio (?:cue|cues|edit|levels?|mix)|lufs|loudness|room tone|foley|(?:balance|clean up|rebalance|sync) (?:the |my )?(?:sound|dialogue|music|voice|audio))\b/u;
  if(tool){
    if(grade.test(words)||/\b(?:colou?rs?|look|palette|brightness|warmth)\b/u.test(words))return 'grade';
    if(mix.test(words)||/\b(?:audio|sound|speech|dialogue|voice|music|effects volume|sfx)\b/u.test(words))return 'soundpost';
  }
  if(timeline){
    if(/\b(?:grade|grading) (?:the |a |my |these |this )?(?:footage|clips?|shots?|films?|videos?|movie|cut)\b/u.test(words)||
      /\b(?:colou?r (?:grade|grading|correction|matching)|compare (?:the )?looks|match (?:the )?(?:light|colou?rs?))\b/u.test(words))return 'grade';
    if(mix.test(words)&&/\b(?:mix|remix|balance|edit|clean|sync|measure|audio|sound|lufs|loudness)\b/u.test(words)&&
      /\b(?:audio|sound|dialogue|sfx|voice|levels?|music|foley|lufs|loudness)\b/u.test(words))return 'soundpost';
    if(/\b(?:shot order|another order|combine clips|change the opening|order of (?:the |my )?(?:shots|clips)|rough cut|reorder|recut|re edit|assemble|stitch (?:the |my )?(?:shots|clips))\b/u.test(words))return 'cut';
  }
  if(tool)return /\b(?:edit|editing|timeline|cuts?|clips?|order|assembly|montage|trims?|trimming|transition|resolve|export)\b/u.test(words)?'cut':'reframe';
  return '';
}
