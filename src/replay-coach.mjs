// The question is part of the saved conversation. Keep its exact wording
// stable across upgrades. A method also guides two private observations
// and the lead's explanation of either next step.
const methods = {
  game: [
    {
      check: 'Count the responses you notice. Can you match each one to an input?',
      repeat: 'Count inputs and responses separately. A mismatch tells you where to look, even if the cause is still unclear.',
      compare: 'Use the same input rhythm in both builds. Can you pick out each response more easily in the copy?',
      first: ['Inputs', 'Count what you do at your usual pace.'],
      restart: true,
      second: ['Responses', 'Repeat at that pace and count each response you notice.'],
      hint: 'If the counts differ, look for the first input with a missing or extra response. A count alone cannot tell you why.'
    },
    {
      check: 'When can you first tell what to do next? Point to the clue that helped.',
      repeat: 'Pause before you act and name the clue. That separates what the game teaches from what you remember.',
      compare: 'Switch which build you play first. If the second always feels easier, practice may explain the difference.',
      first: ['First clue', 'Before acting, name the detail that suggests your next move.'],
      restart: true,
      second: ['After restarting', 'Does that detail still help when you start over?'],
      hint: 'If the second run feels obvious, a new player could help separate a useful clue from familiarity.'
    },
    {
      check: 'Try it twice. At what point, if any, did you get a different result?',
      repeat: 'Repeat the same inputs from the same starting point. Find the first step where the results differ.',
      compare: 'Start both builds in the same state. Check whether the first difference occurs where you made the edit.',
      first: ['First run', 'Pick a starting point and note the result of each step.'],
      restart: true,
      second: ['Repeat run', 'Start there again. Where do the two runs first differ?'],
      hint: 'If the runs diverge before the proposed change, check the starting state first.'
    }
  ],
  film: [
    {
      check: 'Listen once, then watch the picture. Which cue tells you the moment has changed?',
      repeat: 'Listen with your eyes closed, then watch muted. Which cue tells you first that something changed?',
      compare: 'Play both cuts at the same volume, then mute them. Does your preference depend on the sound?',
      first: ['Listening', 'Listen without looking. What signals a change?'],
      second: ['Muted picture', 'Watch the same passage muted. What signals the change now?'],
      hint: 'If you pick different moments, decide whether the sound should prepare the change or underline it.',
      sound: true
    },
    {
      check: 'Where does your eye go first? Replay the moment and check what drew it there.',
      repeat: 'Freeze the first image you remember. What pulled your eye there before you had time to search?',
      compare: 'Watch each cut once without scrubbing. In which cut did your eye reach the intended detail first?',
      first: ['First glance', 'Watch once without scrubbing. What caught your eye?'],
      second: ['Second look', 'Watch again. Which movement, shape or contrast pulled you there?'],
      hint: 'If the first thing you saw distracted from the story, test removing one competing detail.'
    },
    {
      check: 'Describe the change in one sentence. Which detail made it clear?',
      repeat: 'Name the detail that carries the beat. If you need to explain it, try finding the missing clue.',
      compare: 'Describe each cut in one sentence. Which detail, if any, changed your reading of the scene?',
      first: ['First impression', 'Describe what just changed in one sentence.'],
      second: ['Supporting detail', 'Replay it. Which detail led you to that reading?'],
      hint: 'If your reading depends on a detail you only saw on replay, decide whether you want that delay.'
    }
  ],
  branching: [
    {
      check: 'Predict the outcome before the transition. Which detail confirms or surprises you?',
      repeat: 'Say what you expect before the transition. Compare that prediction with the first clue in the next scene.',
      compare: 'Repeat the same path. Which version makes the connection between the transition and the outcome easier to explain?',
      first: ['Prediction', 'Before the transition, write what you expect to happen.'],
      second: ['Outcome', 'Take the saved route. Which detail confirmed or challenged that prediction?'],
      hint: 'A surprise can work if you can trace it back to the choice. Look for that connection.'
    },
    {
      check: 'When did you know which path you were on? Point to the first clue.',
      repeat: 'Try naming the first clue before the ending. Later information can make a confusing transition seem clear in hindsight.',
      compare: 'Replay the same route in each version. How soon can you tell which outcome you reached?',
      first: ['First clue', 'Which detail first tells you where the route led?'],
      second: ['Later clues', 'Try the same route. What only becomes clear near the end?'],
      hint: 'If the ending carries all the meaning, try moving one clue closer to the transition.'
    },
    {
      check: 'Follow the same path twice. Did you reach the same scene at the same point?',
      repeat: 'Keep the route and timing the same. If the outcome varies, find the earliest difference before changing the scene.',
      compare: 'Use the same choice or wait in both versions. A different route could also explain a different ending.',
      first: ['First route', 'Take the saved route and describe the first moment in the next scene.'],
      restart: true,
      second: ['Repeat route', 'Start again and repeat the same choice or wait. What do you reach?'],
      hint: 'If the route leads somewhere else, verify the transition before changing how the scene looks.'
    }
  ],
  other: [
    {
      check: 'What is the first step you can take without help? Where do you hesitate?',
      repeat: 'Try the first step without hints. Name the first place you need help before choosing an edit.',
      compare: 'Try the same first step in each version. Where, if anywhere, do you still need help?',
      first: ['First attempt', 'Try the first step without help. Where did you hesitate?'],
      second: ['Repeat attempt', 'Try again. What told you how to proceed?'],
      hint: 'If the second attempt is easier, ask a new viewer to try the first step without a hint.'
    },
    {
      check: 'Describe the first thing you notice. What do you expect to happen next?',
      repeat: 'Capture your first impression before repeating the check. Familiarity can change what you notice.',
      compare: 'Reverse the order on a second pass. Does the same version still make the next step clearer?',
      first: ['First impression', 'What caught your attention and what did you expect next?'],
      second: ['Next step', 'Continue once. What actually happened?'],
      hint: 'A gap between expectation and result may be useful surprise or confusion. Decide which you intended.'
    }
  ]
};

const readout = {
  check: 'Compare the text result with the changes you noticed along the way. Could you follow each step?',
  repeat: 'Read the result once. Then repeat the inputs at the same pace and look for the individual changes.',
  compare: 'Repeat the same inputs in both builds. If the text ends up the same, which build made the steps easier to follow?',
  first: ['Text result', 'Run the recorded inputs. What text could you read at the check?'],
  restart: true,
  second: ['During play', 'Restart and repeat at the same pace. What changes could you pick out before the check?'],
  hint: 'If the result is right but a step was hard to see, try changing how long the feedback lasts before changing the input rules.'
};

const stopped = {
  check: 'Replay up to the first unfinished step. What happened immediately before it and at that step?',
  repeat: 'Try the unfinished step from the same starting state. Record what happened, even if it worked for you.',
  compare: 'In each build, repeat the steps up to the interruption. Check whether the first difference happens earlier.',
  first: ['Before the stop', 'Open the linked report. Recreate the starting state and any completed steps. What was ready?'],
  second: ['At the stop', 'Try the unfinished step yourself. How does the result compare with the report?'],
  hint: 'If it works by hand, compare the starting state, device and timing with the browser run. Keep the recorded failure for the team.'
};

const mix = {
  check: 'Watch the same moment with the mix and muted. Does the change seem to happen at the same point?',
  repeat: 'Keep the picture fixed and replay from the same point. Notice whether the sound leads or follows the change you see.',
  compare: 'Watch each cut with its mix, then muted. Which timing difference remains when the sound drops out?',
  first: ['With the mix', 'Watch with sound. What first tells you that something changed?'],
  second: ['Muted', 'Replay from the same point without sound. When do you notice the change now?'],
  hint: 'If the moment feels later muted, sound may be preparing the transition. Decide whether to keep that anticipation.',
  sound: true
};

const route = {
  check: 'Trace the saved route into its opening image. What links the two?',
  repeat: 'Repeat the same route and look for the first detail that connects the new scene to what came before.',
  compare: 'Keep the route fixed across both versions. Which opening image makes the transition easier to explain?',
  first: ['Before the transition', 'What detail stands out just before you take the saved route?'],
  second: ['Opening image', 'What detail carries through or changes when you arrive?'],
  hint: 'If the connection only makes sense after a second viewing, consider carrying one detail across the transition.'
};

function additionalMethod(reference) {
  if (reference?.medium === 'game' && reference.view?.source === 'web') {
    if (reference.gameCheck === 'text') return readout;
    if (reference.gameCheck === 'stopped') return stopped;
  }
  if (reference?.medium === 'film' && reference.view?.source === 'preview' && reference.render?.cues?.length) return mix;
  if (reference?.medium === 'branching' && reference.playable && reference.render) return route;
}

export function replayMethods(medium, reference) {
  const available = methods[medium];
  if (!Array.isArray(available)) throw new Error('Reopen the original experiment.');
  const extra = medium === reference?.medium && additionalMethod(reference);
  return extra ? [extra, ...available] : available;
}

export function replayPractice(reference, check) {
  return replayMethods(reference.medium, reference).find(method => method.check === check);
}

export function replayLesson(reference, check, recommendation) {
  const method = replayPractice(reference, check);
  return recommendation === 1 ? method?.repeat : recommendation === 2 ? method?.compare : undefined;
}

// Keep this explanation identical for the creator and the planning crew.
export function replayLimit(reference) {
  const extra = additionalMethod(reference);
  if (extra === readout) return 'The browser matched the text at the check. Only a player can say whether each change was easy to follow.';
  if (extra === stopped) return 'The browser stopped at the indicated step. The report alone cannot tell us why.';
  if (reference.playable) return 'The saved path tells us how to reach the scene. You can judge whether the transition makes sense.';
  if (reference.render) return 'The render settings describe the layers. You can judge which cue draws attention first.';
  if (reference.tests?.length) return 'The browser result covers the recorded steps. You can judge how the game felt.';
  if (reference.medium === 'game') return 'There is no matched browser test here. Try the same inputs yourself before choosing an edit.';
  if (reference.medium === 'film') return 'Your screening can reveal what the picture and sound communicate together.';
  return 'The team has your description. Your first impression can reveal what still needs explaining.';
}
