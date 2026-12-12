// Keep the designer's evidence separate from the next player's empty history.
export function playtestResult(trace, replay) {
  const moves = [...(trace.first ?? []), ...trace.moves];
  return {
    attempts: trace.first ? 2 : 1, moves: moves.length, setbacks: moves.filter(move => move.feedback).length,
    reason: trace.reason, replay: replay ?? null
  };
}

export function playerEvidence(run) {
  const { plan, trace, replay } = run;
  const attempt = moves => moves.map(({ picked, before, status, feedback }) => ({
    picked: picked.slice(0, 100), before: before?.slice(0, 64), after: status?.slice(0, 64),
    ...(feedback && { consequence: feedback.slice(0, 160) })
  }));
  return {
    revision: plan.revisionLabel, profile: plan.profile, player: plan.player.ref.model,
    objective: plan.player.objective, goal: plan.player.goalText,
    result: playtestResult(trace, replay),
    attempts: [...(trace.first ? [attempt(trace.first)] : []), attempt(trace.moves)]
  };
}

export function previousPlaytest(run) {
  return { id: run.id, missionId: run.missionId, revisionId: run.plan.revisionId, label: run.plan.revisionLabel,
    ...playtestResult(run.trace, run.replay) };
}

export function suggestImprovement(run, story) {
  const moves = [...(run.trace.first ?? []), ...run.trace.moves];
  const missed = story && moves.find(move => move.feedback && /^DECISION [1-6] \/ [1-6]$/u.test(move.before));
  if (missed) {
    const index = Number(missed.before.split(' ')[1]);
    if (story.turns[index - 1]) return {
      target: 'clue' + index,
      focus: `The player lost a chance on decision ${index} after choosing “${missed.picked}”.`,
      direction: 'Make the clue easier to interpret without giving away the answer. Keep the same situation and make the danger perceptible before the player acts.'
    };
  }
  return {
    target: story ? 'turn1' : 'code',
    focus: run.replay === 'passed' ? 'The replay passed. Review the route for a change worth testing.' :
      'Review where the run stopped. One attempt cannot tell us whether the game has a defect.',
    direction: 'Clarify what the player should try next. Keep the same objective and controls.'
  };
}
