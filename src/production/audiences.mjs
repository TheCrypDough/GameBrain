// A pitch is an experiment for this audience. No offer of access, release
// date, sales claim or private creative material belongs in a starter.
const approaches={
  game:[
    ['First victory','Players who enjoy learning a rule by trying it.','Show a mistake, the clue a player can notice and a second attempt that pays off.','Show a short playthrough without commentary. Ask what they would try first.'],
    ['One more run','Players who like to compare different solutions.','Open with two approaches to the same obstacle. Pause before the second outcome.','Ask which route they would take. Check whether they can explain the tradeoff.']
  ],
  mmo:[
    ['Bring a friend','Pairs of players who want to do something together from the first session.','Show one action changing what another player can do. Keep both points of view visible.','Ask one player to explain the activity to a friend. Check whether the second role sounds worth playing.'],
    ['A world that remembers','Players who enjoy returning to a place they helped shape.','Contrast the same place before and after a shared decision. Show only changes the build can repeat.','Ask what someone expects to find on returning. Compare the answer with the actual saved state.']
  ],
  ar:[
    ['In your space','People who want to place something meaningful in a familiar space.','Follow the change from an empty surface to a useful interaction at real scale.','Show an example and ask where they would try it. Note concerns about camera access or space.'],
    ['Change your angle','Explorers who like to notice something new by moving around an object.','Reveal a detail that only becomes clear from a second viewpoint.','Ask someone to describe the movement they expect. Check it against a safe, supported interaction.']
  ],
  vr:[
    ['Within reach','First-time headset users who value a comfortable seated experience.','Show the moment a new player understands what their hands can do. Include the way back.','Ask what feels within reach and what might cause discomfort before inviting anyone to try.'],
    ['A sense of scale','People curious about how a place feels from inside it.','Compare one familiar object at hand level with a wider reveal from the same position.','Ask which detail made the space feel real. Check whether the preview sets accurate expectations.']
  ],
  film:[
    ['The dilemma','Viewers drawn to difficult character decisions.','Build the invitation around a choice. Let the last reaction carry the question without giving away the answer.','Screen the moment once. Ask what the character stands to lose and whether they would keep watching.'],
    ['Sound first','Viewers who discover films through atmosphere.','Let a sound suggest the place before the picture reveals it. End on a detail worth looking at twice.','Compare sound-first and image-first openings. Ask which one raised a clearer question.']
  ],
  animation:[
    ['The key pose','Viewers who enjoy expressive character animation.','Use a brief sequence of held poses to reveal a change of heart without words.','Try a silent loop. Ask when the intention changed and which drawing made it clear.'],
    ['How it moves','Artists and fans interested in the craft of animation.','Match the rough action to its finished version so the movement stays easy to follow.','Show both passes. Ask what change made the character feel alive.']
  ],
  feature:[
    ['A performance','Animation fans who remember a face or gesture.','Let one small gesture turn an ordinary exchange into a question about what the character wants.','Show the acting beat without dialogue. Ask what each character understood.'],
    ['Beyond the frame','Viewers who love exploring unfamiliar places.','Follow one character from a close detail to a wide reveal that changes its meaning.','Ask what they want to see next and which detail they would remember tomorrow.']
  ],
  stopmotion:[
    ['Made by hand','Viewers who like tactile worlds and handmade characters.','Pair the movement in the finished scene with one detail of the physical set.','Ask what felt alive and what drew attention away from the performance.'],
    ['One impossible move','People who discover short animation through looping clips.','Build a loop around one surprising physical transformation and its return.','Ask what they noticed on the second viewing and whether the loop felt intentional.']
  ],
  series:[
    ['The next question','Viewers who follow an unfolding mystery.','Close the opening with a question that matters now. Keep the answer for the episode.','Ask what they would watch another episode to find out. Check that the story follows through.'],
    ['Stay for the cast','Viewers who return for changing relationships.','Show the same pair in two moments that suggest a shift in trust.','Ask who they would follow and which relationship they expect to change.']
  ],
  interactive:[
    ['Make the choice','Film viewers curious about making a decision inside a scene.','Set up one decision, show the moment control changes hands and stop before the consequences.','Ask viewers when they knew it was their turn and what they thought was at stake.'],
    ['Play both sides','Players who enjoy testing alternate outcomes.','Show two ways to enter the same moment. Leave the audience to predict what each route changes.','Ask which path they would replay. Check whether the promised difference exists after skipping the scene.']
  ],
  book:[
    ['The first page','Readers who pick a book by its opening voice.','Use one short passage that reveals how the narrator sees the world. Leave a question only the next page can answer.','Ask a reader where they wanted to turn the page and which line earned their attention.'],
    ['A costly choice','Readers who enjoy arguing over a character’s decision.','Frame one decision and its price without disclosing the outcome.','Ask what the character should do. Check that readers disagree about the choice and understand its cost.']
  ],
  ad:[
    ['Show the benefit','People already experiencing the problem the offer addresses.','Show a familiar frustration followed by one demonstrable change and a clear invitation.','Ask what was offered after one viewing. Track misunderstandings before testing distribution.'],
    ['Answer the doubt','People curious about the offer who still have a practical objection.','Address one objection with a demonstration the audience can check.','Ask what they still need to see before deciding. Verify each claim before reuse.']
  ],
  trailer:[
    ['The promise','People deciding whether the full experience is for them.','Open with one moment that represents the full work. Leave a question the next scene can answer.','Ask what experience they expect. Compare their answer with the actual work.'],
    ['The reveal','People browsing short previews without sound.','Build a visible change into the opening and keep the next step readable on a small screen.','Compare two opening images. Ask which made the next shot worth watching.']
  ],
  short:[
    ['One small surprise','People who discover new creators in a short-video feed.','Show a clear situation, a quick reversal and a final image that rewards another look.','Play it muted on a phone. Ask which image they would share and why.'],
    ['Show the process','People who save useful techniques to try later.','Lead with the result, then show the one step that makes it possible.','Ask a viewer to describe the step in their own words. Note what they miss.']
  ],
  other:[
    ['First encounter','People trying this kind of experience for the first time.','Show one change they can notice and the smallest action that brings it about.','Ask someone what happened, what mattered and what they would try next.'],
    ['For a regular','People already familiar with this form who have a reason to try something different.','Compare two ways to experience the same moment and make one difference visible.','Ask which version better served their purpose and what they would keep.']
  ]
};
export const startingAngles=kind=>approaches[kind].map(([name,audience,positioning,goal])=>({name,audience,positioning,goal}));
