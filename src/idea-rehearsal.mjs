// Authored practice material. Never put the private pitch into a player's
// objective, a public build, or a specialist's mouth.
const harbor = { objective: 'Steer the ferry into the harbor and bring three fireflies home.',
  advance: 'Follow the two rings', mistake: 'Follow the echo' };
const earlier = { objective: 'Bring three fireflies home across a midnight bay. Each crossing adds a star.',
  advance: 'Follow two bells', mistake: 'Follow one bell' };

export const ferryBrief = [
  'Moon Ferry. Use the harbor theme. ' + harbor.objective,
  'Three decisions. Keep my clues and choices. Each quoted line is a scene.',
  '1. “A reef cuts across the left channel. The right channel runs deep.”',
  'Advance with Steer right. Mistake is Steer left. The keel scrapes the reef.',
  '2. “A gust lifts the glass off your lantern.”',
  'Advance with Shield the flame. Mistake is Raise the lantern. The wick goes dark.',
  '3. “The harbor bell rings twice. A single echo comes from the rocks.”',
  'Advance with ' + harbor.advance + '. Mistake is ' + harbor.mistake + '. The ferry slips back into fog.',
  'Use wave, wind and two-bells for the three scenes in order.',
  'End with the three fireflies lighting the harbor and a rising chime.'
].join(' ');

// Preserve exact matches for both earlier versions of the exercise.
const previousPitch = ({ objective, advance, mistake }) => [
  'Use the harbor theme. In Moon Ferry, ' + objective[0].toLowerCase() + objective.slice(1) +
    ' Three decisions. Keep the clues, actions and setbacks separate.',
  '1. A reef cuts across the left channel. The right channel runs deep. Steer right or Steer left. If wrong, the keel scrapes the reef.',
  '2. A gust lifts the glass off your lantern. Shield the flame or Raise the lantern. If wrong, the wick goes dark.',
  '3. The harbor bell rings twice. A single echo comes from the rocks. ' + advance + ' or ' + mistake + '. If wrong, the ferry slips back into the fog.',
  'The first action in each pair is safe. Put just the first sentence or two on screen. End with “Harbor lit. Three small lights find their way home.”'
].join(' ');

const previewBrief = previousPitch(harbor);
const earlierBrief = previousPitch(earlier);

// Only complete practice briefs identify a starter on return. A title alone is never enough.
export const isFerryBrief = text => text === ferryBrief || text === earlierBrief || text === previewBrief;

export function firstStory(title, ferry = false, savedBrief) {
  const crossing = savedBrief === earlierBrief ? earlier : harbor;
  if (ferry) return {
    title: title.length <= 72 ? title : 'Moon Ferry',
    theme: 'harbor',
    objective: crossing.objective,
    turns: [
      { scene: 'A reef cuts across the left channel. The right channel runs deep.',
        sound: 'wave', advance: 'Steer right', mistake: 'Steer left',
        setback: 'The keel scrapes the reef. You pull free with a splintered oar.' },
      { scene: 'A gust lifts the glass off your lantern.',
        sound: 'wind', advance: 'Shield the flame', mistake: 'Raise the lantern',
        setback: 'The wick goes dark. A firefly settles on it, just long enough to bring it back.' },
      { scene: 'The harbor bell rings twice. A single echo comes from the rocks.',
        sound: 'two-bells', advance: crossing.advance, mistake: crossing.mistake,
        setback: 'The ferry slips back into the fog. You hear the rocks before you see them.' }
    ],
    ending: 'Harbor lit. Three small lights find their way home.',
    endingSound: 'chime'
  };
  return {
    title: title.length <= 72 ? title : 'Night mail',
    theme: 'harbor',
    objective: 'Get the last letter across the bay before the midnight train leaves.',
    turns: [
      { scene: 'A breaking wave lights up the rocks by the pier. The water under the bridge is smooth.',
        sound: 'wave', advance: 'Row under the bridge', mistake: 'Cut past the pier',
        setback: 'The keel scrapes a rock. The current carries you back to the bridge.' },
      { scene: 'Fog covers both docks. The postmaster rings a bell every night. A whistle answers on the left, a bell on the right.',
        sound: 'bell', advance: 'Follow the bell', mistake: 'Follow the whistle',
        setback: 'A tugboat nudges you away. The postmaster is still ringing.' },
      { scene: 'The train whistles. The mail car is moving. Its open bag slides past you while the passenger doors click shut.',
        sound: 'whistle', advance: 'Toss the letter into the bag', mistake: 'Try the passenger doors',
        setback: 'The doors stay locked. You have one last chance to reach the bag.' }
    ],
    ending: 'The letter lands. In the last window someone holds up a reply, already stamped.',
    endingSound: 'chime'
  };
}

export function firstSequence(title) {
  return {
    title: title.length <= 100 ? title : 'Night mail',
    format: 'landscape',
    intent: 'Let the audience know the train is coming before they can see it.',
    shots: [
      { title: 'The signal', picture: 'Move in on a lighthouse over the bay.',
        notes: 'Let the train creep into the quiet before the cut.',
        standIn: { scene: 'beacon', move: 'push', seconds: 4, sound: 'train', cue: 'late' } },
      { title: 'The departure', picture: 'Hold the camera still as the train crosses the frame.',
        notes: 'See how the silence changes the departure.',
        standIn: { scene: 'rail', move: 'still', seconds: 3, sound: 'silence', cue: 'start' } }
    ]
  };
}
