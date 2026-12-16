// Authored practice material. Never put the private pitch into a player's
// objective, a public build, or a specialist's mouth.
export function firstStory(title) {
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
