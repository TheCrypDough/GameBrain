// Authored practice material. Never put the private pitch into a player's
// objective, a public build, or a specialist's mouth.
export const ferryBrief = [
  'Use the harbor theme. In Moon Ferry, bring three fireflies home across a midnight bay. Each crossing adds a star. Three decisions. Keep the clues, actions and setbacks separate.',
  '1. A reef cuts across the left channel. The right channel runs deep. Steer right or Steer left. If wrong, the keel scrapes the reef.',
  '2. A gust lifts the glass off your lantern. Shield the flame or Raise the lantern. If wrong, the wick goes dark.',
  '3. The harbor bell rings twice. A single echo comes from the rocks. Follow two bells or Follow one bell. If wrong, the ferry slips back into the fog.',
  'The first action in each pair is safe. Put just the first sentence or two on screen. End with “Harbor lit. Three small lights find their way home.”'
].join(' ');

// An explicit starter selection can follow an edited brief. On reopening,
// recognize only the complete, unchanged example. Never guess from a title.
export function firstStory(title, ferry = false) {
  if (ferry) return {
    title: title.length <= 72 ? title : 'Moon Ferry',
    theme: 'harbor',
    objective: 'Bring three fireflies home across a midnight bay. Each crossing adds a star.',
    turns: [
      { scene: 'A reef cuts across the left channel. The right channel runs deep.',
        sound: 'wave', advance: 'Steer right', mistake: 'Steer left',
        setback: 'The keel scrapes the reef. You pull free with a splintered oar.' },
      { scene: 'A gust lifts the glass off your lantern.',
        sound: 'wind', advance: 'Shield the flame', mistake: 'Raise the lantern',
        setback: 'The wick goes dark. A firefly settles on it, just long enough to bring it back.' },
      { scene: 'The harbor bell rings twice. A single echo comes from the rocks.',
        sound: 'two-bells', advance: 'Follow two bells', mistake: 'Follow one bell',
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
