// Illustrations for the starter briefs. These questions never become
// assignments. In a mission the lead reads the creator's own brief.
const handoffQuestions = {
  'First game loop': {
    'gameplay-designer': 'What does the courier gain by ringing, and what does silence cost?',
    'controls-designer': 'How does one tap ring just once? What tells the player it worked?',
    'level-designer': 'Where should the courier stand so both the bell and its effect are visible?',
    'player-researcher': 'After one try, can a new player explain what staying quiet might change?'
  },
  'Short film': {
    screenwriter: 'Which belonging would the missing passenger never leave behind?',
    'storyboard-artist': 'What can the audience see on the empty seat before the ferry moves?',
    'blender-camera-and-shots-specialist': 'Where does the camera have to end for the seat to come into view?',
    editor: 'Does cutting on the horn or a beat later let us notice the empty seat?',
    'score-composer': 'Try the reveal once in silence and once with a single note. Which detail draws attention first?'
  },
  'Playable scene': {
    'storyboard-artist': 'What should be in view before anyone takes control?',
    'gameplay-designer': 'What still happens if the player hears the warning and never turns?',
    'sound-effects-designer': 'How could the radio crackle draw attention without directing the player to turn?',
    editor: 'Watch once without touching anything, then turn late. Does either version cut away too soon?'
  },
  'Living character': {
    'npc-writer': 'Why would the dock worker hide the truth about the missing passenger?',
    'dialogue-specialist': 'Which ordinary word could give the worker away the second time?',
    'voice-specialist': 'Does the worker hesitate before that word or rush past it?',
    'npc-behavior-engineer': 'What does the worker remember after the player leaves and returns?',
    animator: 'Try the same question twice with sound muted. Can the player spot the change in the worker’s hands?'
  },
  'Launch plan': {
    'audience-researcher': 'Which players enjoy a rescue that rewards patience?',
    'trailer-and-shorts-producer': 'Can one five-second clip show why a slower approach works?',
    'store-copywriter': 'What promise can the store page make that the clip actually proves?',
    'launch-producer': 'Show two private cuts. Which one gets viewers to ask to try the rescue?'
  }
};

const investigate = {
  'documentation-researcher': 'Which line in the manual applies to this exact version?',
  'forum-researcher': 'Did a forum report reproduce the same steps on the same setup?',
  'reddit-researcher': 'Which community suggestion still needs a controlled test?',
  'open-source-scout': 'Can a small example isolate the problem, and what does its license allow?',
  'workarounds-and-fixes-specialist': 'Which single reversible change can isolate the fault, and what else could it break?'
};

export function crewWalk(members, name) {
  const find = suffix => document.getElementById('team-' + suffix);
  const tour = find('tour');
  const who = find('who');
  const prev = find('prev');
  const next = find('next');
  let topic;

  function showStep() {
    if (tour.hidden) return;
    const at = who.selectedIndex;
    const id = who.value;
    const first = at === 0;
    const last = at === who.options.length - 1;
    const source = !first && name(who.options[at - 1].value);
    const recipient = !last && name(who.options[at + 1].value);
    prev.disabled = first;
    next.disabled = last;
    const job=topic?.tasks instanceof Map ? topic : null;
    const starter = topic === 'Engine problem' || topic === 'Platform or film delivery'
      ? investigate : handoffQuestions[topic];
    find('receive').textContent = first ? 'Reads your brief and assigns each person a different step.'
      : at === 1 ? 'Starts with the assignment from the ' + source + '.'
      : 'Builds on or challenges the suggestion from the ' + source + '.';
    const assignment=job&&(first?job.goal:job.tasks.get(id));
    find('contribute').textContent = assignment || starter?.[id] || members.get(id).querySelector('p').textContent;
    find('give').textContent = first ? 'First up · ' + recipient
      : last ? (job?.checks || 'Flags a risk and gives you a test to try.')
      : 'Flags a risk and hands one decision to the ' + recipient + '.';
  }

  prev.onclick = () => { who.selectedIndex--; showStep(); };
  next.onclick = () => { who.selectedIndex++; showStep(); };
  who.onchange = showStep;

  return (lead, chosen, starter) => {
    const preserve = topic === starter && who.value;
    topic = starter;
    tour.hidden = chosen.length < 2;
    if (tour.hidden) {
      who.replaceChildren();
      tour.open = false;
      return;
    }
    const ids = [lead, ...chosen];
    who.replaceChildren(...ids.map((id, index) =>
      new Option((index ? index : 'Lead') + ' · ' + name(id), id)));
    if (ids.includes(preserve)) who.value = preserve;
    showStep();
  };
}
