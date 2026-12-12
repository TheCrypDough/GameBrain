// Authored examples can be played before a model is installed. Keep the acceptance routes with the briefs.
export const threeStarters = {
  rain: {
    brief: 'Make Rainwright. Grow a tree on the animated floating island set in the lagoon palette. Start dry, with zero leaves and no flowers. The three buttons are Rain, Sun and Bloom. Rain adds one water, then if water reaches two the island floods and you lose. Sun spends one water to grow a leaf. Set the score to the total leaves. If dry, give a hint. Only Bloom can win. With at least two leaves, Bloom opens the flowers on the island and wins. Otherwise hint to grow two leaves.',
    route: 'tap #left\ntap #action\ntap #left\ntap #action\ntap #right\nexpect text #scene | Dry · In bloom',
    game: {
      title: 'Rainwright', palette: 'lagoon', goal: 'Grow two leaves, then bloom. Rain twice in a row floods the island.',
      left: 'Rain', action: 'Sun', right: 'Bloom',
      setup: "g.island.water=0; g.island.leaves=0; g.island.flowers=false; g.say('Fill the pond with rain.');",
      onLeft: "g.island.water++; if(g.island.water>=2) g.lose('The pond overflowed.'); else g.say('Bring out the sun.');",
      onAction: "if(!g.island.water){g.say('The roots need rain.');return;} g.island.water--; g.island.leaves++; g.score(g.island.leaves); g.say(g.island.leaves>=2?'Ready to bloom!':'One more leaf.');",
      onRight: "if(g.island.leaves>=2){g.island.flowers=true; g.win('The whole island is in bloom.');} else g.say('Grow two leaves first.');",
      update: '', tap: ''
    }
  },
  wind: {
    brief: 'Make Windkeeper. Fly a balloon to a mountain beacon using the animated balloon set and dusk palette. Start at the center at height zero, with the beacon one lane west. Buttons in order: West subtracts one lane, Rise attempts to climb, East adds one lane. Clamp the lane between -1 and 1. Rise in a wrong lane loses. Rise in the target lane adds one height, sets the total score to that height and moves the beacon to the center. Reach height two to win. Guide the player in words.',
    route: 'tap #left\ntap #action\ntap #right\ntap #action\nexpect text #scene | Center · Level 2 · Beacon Center',
    game: {
      title: 'Windkeeper', palette: 'dusk', goal: 'Line up with the beacon before each ascent. Reach level two.',
      left: 'West', action: 'Rise', right: 'East',
      setup: "g.flight.lane=0; g.flight.height=0; g.flight.target=-1; g.say('The first beacon is west.');",
      onLeft: "g.flight.lane=Math.max(-1,g.flight.lane-1); g.say(g.flight.lane===g.flight.target?'Clear to rise.':'Follow the beacon.');",
      onAction: "if(g.flight.lane!==g.flight.target){g.lose('The wind swept you off course.');return;} g.flight.height++; g.score(g.flight.height); g.flight.target=0; if(g.flight.height>=2) g.win('Above the clouds!'); else g.say('The next beacon is in the center.');",
      onRight: "g.flight.lane=Math.min(1,g.flight.lane+1); g.say(g.flight.lane===g.flight.target?'Clear to rise.':'Follow the beacon.');",
      update: '', tap: ''
    }
  }
};

export function threeExample(brief) {
  const match = Object.values(threeStarters).find(({ game }) => brief.toLowerCase().includes(game.title.toLowerCase()));
  return match ? '\nWorking Studio example for this starter. Adapt its source to the owner’s brief, preserving working behavior unless asked to change it.\n' +
    JSON.stringify(match.game) : '';
}
