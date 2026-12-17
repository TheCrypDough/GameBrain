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
  rain:study('Where does the shelter seem to be made of metal? Listen to the drop impacts.', 4,
    'rain on wood', 'rain on tin roof'),
  shoreline:study('Can a single splash carry the beat, or does it need a whole shoreline?', 4,
    'splash', 'ocean waves on rocks'),
  storm:study('Which tells you the storm is coming before you see it?', 4,
    'wind', 'thunder rumble'),
  strings:study('Which pluck leaves space for the next line of dialogue?', 2,
    'harp', 'pizzicato strings')
};
