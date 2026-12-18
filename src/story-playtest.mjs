// The player has three to six turns. Keep selectors and operations independent of model text.
// Values go directly to text comparisons, never through the free-form playtest parser.
export const storyRuns = {
  setbacks: 'Lose both chances, restart and recover from a mistake at each decision.',
  victory: 'Check each clue and both choices, then take the winning route and verify the ending.'
};

// Older revisions place the winning move by text length. Keep that layout
// when a continuity edit changes the length of a clue.
export function advanceButton(turn, index) {
  return turn.advanceButton ?? ((turn.scene.length + index) % 2 ? 'B' : 'A');
}

export function storyChoiceOrder(turn, index) {
  return advanceButton(turn, index) === 'B'
    ? { advance: '#other', mistake: '#action' } : { advance: '#action', mistake: '#other' };
}

export function storyChecks(game, run, profile) {
  const steps = [];
  const phone = profile === 'phone';
  const count = game.turns.length;
  const text = (selector, value) => steps.push({ operation: 'expect text', selector, value: String(value) });
  const input = selector => steps.push({ operation: phone ? 'tap' : 'click', selector });
  const hidden = selector => steps.push({ operation: 'expect hidden', selector });
  const decision = i => 'Decision ' + (i + 1) + ' / ' + count;
  const route = game.turns.map(storyChoiceOrder);
  function restart() {
    input('#reset');
    text('#turn', decision(0));
    text('#moves', 0);
    text('#lives', '◆ ◆');
    text('#feedback', '');
  }
  function finish(moves) {
    text('#turn', 'Complete');
    text('#scene', game.ending);
    text('#moves', moves);
    hidden('#action');
    hidden('#other');
    steps.push({ operation: 'expect visible', selector: '#reset' });
  }
  text('#moves', 0);
  text('#turn', decision(0));
  if (run === 'setbacks') {
    input(route[0].mistake);
    text('#moves', 1);
    input(route[0].mistake);
    text('#turn', 'Game over');
    text('#lives', '◇ ◇');
    text('#moves', 2);
    hidden('#action');
    hidden('#other');
    // Start each retry with two chances. Each wrong choice must allow a correction.
    for (const [i, turn] of game.turns.entries()) {
      restart();
      for (let j = 0; j < i; j++) input(route[j].advance);
      input(route[i].mistake);
      text('#lives', '◆ ◇');
      text('#turn', decision(i));
      text('#feedback', turn.setback);
      text('#scene', turn.scene);
      input(route[i].advance);
      text('#feedback', '');
      if (i + 1 < count) text('#turn', decision(i + 1));
      else finish(count + 1);
    }
    restart();
  } else if (run === 'victory') {
    text('h1', game.title);
    text('#goal', game.objective);
    for (const [i, turn] of game.turns.entries()) {
      if (i) text('#turn', decision(i));
      text('#scene', turn.scene);
      text(route[i].advance, turn.advance);
      text(route[i].mistake, turn.mistake);
      for (const selector of ['#action', '#other']) {
        steps.push({ operation: phone ? 'expect touch' : 'expect visible', selector });
      }
      input(route[i].advance);
      text('#moves', i + 1);
      text('#lives', '◆ ◆');
    }
    finish(count);
  } else throw new Error('Choose a supported illustrated game check.');
  return steps;
}
