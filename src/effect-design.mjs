// Short phrases checked against Earshot 1.0.0 at 7a7f7c5. The renderer
// still reports what the installed tool actually returned for each take.
// Only a fixed pair of names can reach the renderer, never a model sentence.
const study = (question, seconds, first, second) => ({ question, seconds, sounds:[first, second] });
export const effectStudies = {
  bell:study('Does a small signal feel personal, or should it call across a distance?', 3,
    'hand bell', 'church bell'),
  discovery:study('Should the discovery feel fragile or reassuring?', 2,
    'wine glass', 'piano note'),
  footsteps:study('With your eyes closed, can you place the walker on a deck or in water?', 2,
    'footsteps on wood', 'footsteps in a puddle'),
  door:study('Does the interruption start with a visitor or with the door itself?', 2,
    'door knock', 'door creak'),
  paper:study('Is the person searching for something or destroying it?', 1.5,
    'page turn', 'paper tear'),
  impact:study('Which surface tells you what the character struck?', 1,
    'wood hit', 'metal clang'),
  action:study('Which sound makes the move feel lighter? Try the same input twice.', 1,
    'whoosh', 'low thud'),
  controls:study('Which response makes the control feel like a physical switch?', 0.5,
    'wall switch', 'short beep'),
  reward:study('Is this a small pickup or the end of the challenge?', 2,
    'coin', 'level up'),
  tension:study('Should the pressure come from a ticking deadline or from inside the character?', 3,
    'clock ticking', 'heartbeat'),
  rain:study('Which rain makes the roof feel like metal? Listen to each drop.', 4,
    'rain on wood', 'rain on tin roof'),
  shoreline:study('Can a single splash carry the beat, or does it need a whole shoreline?', 4,
    'splash', 'ocean waves on rocks'),
  storm:study('Which tells you the storm is coming before you see it?', 4,
    'wind', 'thunder rumble'),
  strings:study('Which pluck leaves space for the next line of dialogue?', 2,
    'harp', 'pizzicato strings')
};

export const soundDesignerId = 'sound-effects-designer';
const listens = {
  reveal:'Play just the sound before the reveal. Does it give away too much?',
  dialogue:'Speak the line over each take. Can you still catch the last word?',
  repetition:'Play it three times in a row. Which one could you live with for a whole level?',
  action:'Wait before acting. Play the cue only when you act. Does it still feel connected?',
  space:'Close your eyes. Which space comes to mind before you see the picture?',
  silence:'Leave a beat of silence after each take. Which ending holds your attention?'
};
const keys = ['pair','first','listen'];
const options = values => ({type:'string',enum:values});
const choices = {
  pair:options([...Object.keys(effectStudies),'other']),
  first:options(['A','B']),
  listen:options(Object.keys(listens))
};

export function soundProposal(selection) {
  if (!selection || typeof selection !== 'object' || Array.isArray(selection) ||
      Object.keys(selection).length !== keys.length ||
      !keys.every(key => choices[key].enum.includes(selection[key]))) {
    throw new Error('Return one named sound pair, the side to try first and a listening test from the list.');
  }
  const {pair, first, listen} = selection;
  const snapshot = {version:1, pair, first, listen, study:effectStudies[pair] ?? null, test:listens[listen]};
  return {status:'completed', answer:proposalText(snapshot), data:{soundProposal:snapshot}};
}

export function proposalText({version, study, first, test}) {
  if (version !== 1 || !['A','B'].includes(first) || typeof test !== 'string' ||
      (study !== null && (typeof study?.question !== 'string' || !Array.isArray(study?.sounds) ||
      study.sounds.length !== 2 || !study.sounds.every(v => typeof v === 'string' && v)))) throw new Error('Invalid sound proposal.');

  return study
    ? ['Try ' + first + ' first · ' + study.sounds[first === 'A' ? 0 : 1],
       'A · ' + study.sounds[0], 'B · ' + study.sounds[1], study.question, test].join('\n')
    : 'I’d look beyond these pairs. Try describing a single sound in Sound effects, or use a recording from your Library.\n' + test;
}

export function designEffects(brief) {
  return {
    packet: { soundBrief:brief,
      pairs:Object.fromEntries(Object.entries(effectStudies).map(([id,s]) =>
        [id,{A:s.sounds[0],B:s.sounds[1],question:s.question}])), tests:listens },
    guidance:'You are the Sound Effects Designer. Read soundBrief and any attached direction. ' +
      'Choose the most useful named pair for this exact scene. Prefer the named physical source. ' +
      'Pick which side to try first and a listening test that answers the creator’s question. ' +
      'Use other when neither a literal nor a creative comparison fits. Nothing has been rendered or heard. ' +
      'Keep a film cue separate from a player action. Return only the three option IDs as JSON.',
    format:{type:'object', properties:choices, required:keys, additionalProperties:false},
    read:raw => soundProposal(JSON.parse(raw))
  };
}
