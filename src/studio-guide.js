// Local coaching uses page capabilities only. Never harvest project text, listen
// to the microphone, or contact a model. The project owns recipients and permission.
(() => {
  const main = document.querySelector('main#content');
  if (!main || window.top !== window || !HTMLDialogElement.prototype.showModal) return;
  const find = selector => main.querySelector(selector);
  const path = location.pathname;
  const canvas = find('.lc[data-medium]');
  const film = canvas?.dataset.medium === 'film' || !!find('form[action="/studio/idea/video"]');
  const project = path.match(/^\/studio\/projects\/[^/]+/u)?.[0];
  const key = 'gamebrain.guide.v1';
  let dock = 'right';
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'left' || saved === 'off') dock = saved;
  } catch { /* keep this tab's choice */ }

  const launch = document.createElement('button');
  launch.type = 'button';
  launch.className = 'gb-coach';
  launch.setAttribute('aria-haspopup', 'dialog');
  launch.setAttribute('aria-label',path==='/studio/sign-in'?'Studio sign-in guide':'Open Studio guide');
  launch.innerHTML = `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
    <circle cx="12" cy="12" r="9.5"/><path d="m16 8-2.4 5.6L8 16l2.4-5.6z"/></svg><span>Guide</span>`;
  const panel = document.createElement('dialog');
  panel.className = 'gb-tutor';
  panel.setAttribute('aria-labelledby', 'gb-tutor-label');
  panel.innerHTML = `<div class="gb-tools"><strong id="gb-tutor-label">Studio guide</strong>
    <button type="button" data-move></button><button type="button" data-close aria-label="Close guide">×</button></div>
    <div class="gb-lessons">
      <label>What would you like to do?
        <select autofocus></select>
      </label>
      <details class="gb-ask"><summary>Ask for help</summary>
        <label>Find a lesson on this device
          <input type="search" autocomplete="off" maxlength="220" placeholder="How do I switch to Claude?">
        </label>
        <div data-matches></div>
      </details>
      <div aria-live="polite"><p class="gb-part"></p><h2></h2><p class="gb-tip"></p></div>
      <div class="gb-actions"></div>
      <div class="gb-draft" hidden><label>Question for the team<textarea rows="3" autocomplete="off"></textarea></label>
        <small data-transfer></small>
        <button type="button">Move draft to Canvas</button>
        <button type="button" data-pick>Draft and choose crew</button><p role="status"></p></div>
      <div class="gb-page"><button type="button" data-back>Back</button><button type="button" data-next>Next step →</button></div>
      <div class="gb-foot"><small>Local help · No AI usage</small><button type="button" data-hide></button></div>
    </div>`;
  const get = selector => panel.querySelector(selector);
  const select = get('select');
  const draft = get('textarea');
  const playable = find('[data-ip-editor]');
  if (project && !playable) {
    const open = canvas?.querySelector('[data-field-guide]');
    const study = document.createElement(open ? 'button' : 'a');
    if (open) {
      study.type = 'button';
      study.textContent = 'Field guide';
      study.setAttribute('aria-haspopup', 'dialog');
      study.onclick = () => { panel.close(); open.focus(); open.click(); };
    } else {
      study.href = project + '/canvas#field-guide';
      study.target = '_blank';
      study.rel = 'noopener noreferrer';
      study.textContent = 'Field guide on Canvas ↗';
    }
    get('.gb-ask').append(study);
  }
  const composer = find('[data-compose] #lc-text');
  const address = find('[data-compose] button[type=button][data-address]');
  const canPick = () => address && !address.disabled && address.getClientRects().length;
  const lessons = [];
  const add = (label, steps, question, crew) => lessons.push({label, steps, question, crew});
  const invitation = find('[data-ip-invite] textarea[name=note]');
  if (playable) get('.gb-actions').after(get('.gb-page'));
  const branch = find('[data-ip-department]');
  const pages = {
    cut:'Turn a shot into a playable choice',
    meeting:'Give a character a memory',
    voice:'Hear both characters speak',
    crew:'Direct a playable scene with a crew',
    build:'Save and share a playable movie'
  };
  if (playable) {
    add(pages.cut, [
      ['Decide when to give control', 'Stop after the viewer understands the problem. Choose the last frame before someone acts. Too early, and the choice has no context. Too late, and it has already been made.', '[data-edit=at]'],
      ['Play the move you recorded', 'Choose Captured gesture for one response. Compare it with Guard or Jump on the other mark. Try the opening once, then skip it.', '[data-ip-moves]:not([hidden])'],
      ['Choose the playable actor', 'Pick who will move. The other actor can remember a conversation. Swapping them can hold earlier voice takes out of playback.', '[data-edit=slot]'],
      ['Write for a player who skips', 'Ask one clear question. Name the cost of waiting or acting. Try it without the opening and check whether the choice still makes sense.', '[data-edit=question]'],
      ['Play two different consequences', 'Give each mark a verb. Show the result in an ending or cut to the first and last shots of a reaction. Test both paths from the same frame.', '[data-ip-side=left] [data-field=label]'],
      ['Take control', 'Choose Take control or watch the opening. Pick a mark and confirm. If the scene is paused, resume it. Restart resets the meeting and lets you try the other path.', '[data-ip-skip]:not([hidden]), [data-ip-restart]']
    ], 'Suggest two choices with different costs and a visible result for each. Keep the question clear even after skipping the opening.', 'film');
    if (branch) {
      add(pages.meeting, [
        ['Meet the other actor', 'Include this conversation. Bring in a saved character, write the lines or try an example in an empty draft. The original film stays as it was.', '[data-edit=speak]'],
        ['Make a promise', 'Write something the player could honestly promise. Let the other actor protect one detail when pressed. On returning, reveal a consequence of that promise.', '[data-dialogue=choice]'],
        ['Leave a way out', 'Use After the return to open one path. Keep the other possible without talking so a player can refuse. Both paths can remain open if only the dialogue should change.', '[data-dialogue=gate]'],
        ['Test the memory', 'Take control and talk. Press for more, make the promise, step away and return. Then restart and try stepping away without promising. Compare what the character remembers.', '[data-ip-talk]:not([hidden]), [data-ip-stage]']
      ], 'Give the other actor a reason to hold back. Propose a promise, a response on return, one unlocked action and another way out.', 'meeting');
      add(pages.voice, [
        ['Choose a voice for each actor', 'Finish the conversation first. Open Cast recordings. Use a pinned recording or make a local table read. You can leave any line silent. The words are always shown.', '[data-ip-booth] > summary'],
        ['Prepare the table read', 'Set two local voices and their pace, then review the four lines. Approval mode lets you check the mission. Automatic mode can start recording on submit.', '[data-ip-table] > summary'],
        ['Listen before you pin', 'Keep this tab open. When the mission finishes, check for takes. Listen to the words, then pin and use the readings you want. Changing a line or speaker holds the earlier take back.', '[data-ip-table-refresh]'],
        ['Use a recording you made', 'Pin an MP3 or WAV to this project, refresh recordings and choose the line. Listen, check for extra sounds, then use this take. Each recording can last up to 24 seconds.', '[data-ip-part]'],
        ['Check the performance', 'Take control, talk and use Hear again. Watch the speaker’s mouth and listen for a clear handoff. Imported models use their own animation.', '[data-ip-stage]']
      ]);
    }
    add(pages.crew, [
      ['Choose who directs', branch ? 'Try the film crew for camera cuts and reactions. Try the encounter crew for conversations and game decisions. Each has a lead and six specialists.' : 'The film crew can direct the title, camera cuts and reactions. Add a partner on Film stage to plan a playable conversation as well.', branch ? '[data-ip-department]' : '[data-ip-team] > summary'],
      ['Keep your wording', 'The team receives the brief, handoff frame, actor mark and shot list. In an encounter, check individual lines to share and hold them fixed. Changing a line clears its check.', '[data-ip-invite] textarea'],
      ['Review before asking', 'Prepare the discussion. Check recipients, models and words there before starting. The crew has no permission to change the original film.', '[data-ip-invite] button'],
      ['Try the replies', 'Return from the discussion. Try the set, then undo or choose individual fields. Review wording checks before saving. A field you rewrite no longer credits that suggestion.', find('[data-ip-all]') ? '[data-ip-all]' : '[data-ip-crew]']
    ], 'Propose two playable outcomes and a reaction for each. Check which one still reads clearly if the player skips the film.', 'film');
    if (find('[data-ip-build]')) add(pages.build, [
      ['Stop anywhere', 'Save rehearsal keeps an unfinished line and a private crew note. Open History to compare versions. Return to one and save again to try another direction.', '[data-ip-save-draft]'],
      ['Keep the choices', 'Save choices downloads the words and directions. Reopen the file on a scene with matching actors and shots. A playable revision also keeps the selected recordings.', '[data-ip-save]'],
      ['Build a private revision', 'Name this version. Confirm you can use the media. Check every included take, including the parts of the original recordings you might not expect others to hear.', '[data-ip-build] [name=label]'],
      ['Check the offline copy', 'Download the HTML file after building. Open it offline in a WebGL 2 browser. Test watch, skip, both choices and mute. Anyone with the file can extract the included media.', find('[data-ip-download]') ? '[data-ip-download]' : '[data-ip-package] > summary'],
      ['Connect another scene', 'Use a saved build as the start of a branching film. Link a second build to an exit, then return to the first choice and try the other way.', find('[data-ip-connect]') ? '[data-ip-connect]' : '[data-ip-package] > summary']
    ]);
  }
  const game = ['Give the player one choice', 'Try this brief. A lighthouse keeper has one flare. Signal a passing boat now or save it for the storm. Make both outcomes visible and include a retry.', 'textarea[name=brief]'];
  const movie = ['Plan two shots and a sound', 'Try a wide shot of an empty station. Cut to a hand tightening around a ticket. Let the brakes squeal just before the cut. What does the viewer know before they see the train?', 'textarea[name=brief]'];
  const permissions = find('[data-setup-plan]')
    ? ['Choose how your team works', 'Set up team chat creates a private planning workspace. Choose approval to review each mission or Scoped YOLO for automatic replies. Suggest a crew reaches the Project Lead. Include studio lead reviews also enables planning by the Producer and Creative Director.', '[data-setup-chat], [data-address]:not([hidden])']
    : ['Check who gets the request', 'Pick a lead for one decision. Read the recipients, model and permission before sending. A comparison can include another request to the lead. Scoped YOLO can run immediately.', '[data-address], [data-team-models]:not([hidden]) summary, a[href*="/missions?agents"]'];
  const review = ['Keep the original', 'Make one change, replay the same starting point and write down what improved or got worse. Keep the earlier version until you can tell the difference.', '#choose-version, #compare-outcomes, #next-revision, [data-revision] select[name=view]'];
  const audience = ['Separate the pitch from the brief', 'Write a public line that promises one thing people will actually play or see. Keep the twist and production notes in the private brief.', 'textarea[name=description]'];
  const team = find('.lc-try') && find('[data-trial-key]:not([data-trial-key=""])')
    ? ['Try one suggestion', 'Open Check advice on a team reply, pick a recommendation and choose Try it here. Compare what you expected with what happened. Your notes stay in this tab until you prepare and send a reply.', '[data-trial-key]:not([data-trial-key=""])']
    : ['Ask for a test', 'Name the exact moment and what surprised you. Ask for one small change and one way to prove it worked. Check the draft before you post.', '#lc-text, a[href$="/canvas"], a[href$="/team"]'];
  const firstRun = ['Test with fresh eyes', 'Try the first input without a hint. Fail on purpose, retry and check the reward happens once. If the game saves progress, reopen it and check again.', '#lc-preview, #agent-player, #story-checks, a[href*="/browser-qa"]'];
  const cut = ['Watch it muted', 'Pause just before the cut. Where are you looking? Step past it. If you have to search for the subject, try matching its position before adding another effect.', '#lc-preview, video, .shot-room, .stage-films'];
  const listen = ['Listen without the picture', 'Play the transition with your eyes closed. Can you hear the place change? Shift only the first sound earlier and compare both passes at the same volume.', '[data-mark], audio, .sound-room, .listening'];
  const settings = ['Find a working client', 'Open Providers & models from the project team. Check ChatGPT through Codex, Claude through Claude Code or Google through Antigravity. Refresh after signing in on the host. A listed model still needs a successful reply.', '.provider-strip, a[href$="/providers"], a[href$="/team"]'];
  const scope = ['Choose one owner', 'Give one person the decision and a second person the test. Name the revision, what must stay the same and when to stop. Check whether dispatch is held.', '#scope, #organization, a[href$="/team"], a[href$="/missions"]'];

  if (find('[data-art]')) add('Animate your own pictures', [
    ['Choose a sequence', 'Open Use your own artwork. Add numbered drawings for the whole shot, then choose a phase to replace just that action. Try a separate backdrop.', '[data-art] > summary'],
    ['Check the drawing order', 'Choose a phase under Which drawings play to jump there. Empty or backdrop-only frames have no foreground. Sheet CSV names the exact source slot for every exposure.', '[data-rl="jumps"] button, [data-art] > summary'],
    ['Line up a pose', 'Select a thumbnail and open Frame this picture. Drag it or type the placement. Overlay the preceding picture to align the feet or a contact point.', '[data-art-framing] > summary, [data-art] > summary'],
    ['Keep an editable copy', 'A .gbshot includes every loaded picture and the active timing. Choose Save both timings to keep A and B together. Keep it private. Use pictures only brings your drawings onto a different timing without changing the controls.', '[data-art-write], [data-art] > summary'],
    ['Choose the output', 'The project take saves rendered pictures to the Library. For games, the pixel sheet exports a transparent sprite strip and matching atlas. The crew receives settings without pictures.', '[data-rl=take]']
  ]);
  if(find('#crew-retry form'))add('Resume the crew',[
    ['Keep the finished replies','Check the list of stopped assignments and the model beside each. Finished work stays where it is.','#crew-retry'],
    ['Retry the missing fields','Approve to start the listed work. Reopen Studio conversation to see the new answers and who receives each field.','#crew-retry form']
  ]);
  if (find('[data-crew-inbox]')) add('Crew inbox', [
    ['Find a conversation', 'Each conversation groups the Canvas replies for one assignment. Private chats stay out until you share the answer on Canvas.'],
    ['Take an idea back', 'Open the related work or the original task. Ask about a reply to prepare a follow-up. Check the recipients before sending.'],
    ['File it for later', 'Filing keeps the original work and your decisions. Look under Filed to bring it back. A new answer returns the conversation to your inbox.']
  ]);
  if (find('#catch-up')) add('Finish the discussion', [
    ['Keep the useful replies', 'Open each answer to see what the team already covered. Earlier replies stay linked to the original tasks.', '#catch-up'],
    ['Review the missing voices', 'Check the model for each missing specialist. In an ordered handoff, they also receive the saved assignment and the preceding reply. A comparison lead gets the full set when ready.', '#catch-up form'],
    ['Choose one next step', 'On Canvas, choose a sentence each from two or three people in Combine replies. In Next step, choose a reader, a short film or a playable scene.', '#catch-up a[href$="/canvas"]']
  ]);
  if (find('[data-rehearse-control]')) add('Test a playable choice', [
    ['Check what the player knows', 'Try the choice after watching, then after Skip. Before pressing either button, say what’s at stake. The answer should be clear on both routes.', '[data-rehearse-control]'],
    ['Follow the reaction', 'Pick one action. Use Next beat to find the consequence. What changed in the world because of that decision?', '[data-theater] [data-next-beat], [data-handoff="watch"]'],
    ['Compare both paths', 'Return to the choice review and play the other action. Use the Guide on either result to prepare a question about that moment.', '[data-handoff="skip"]']
  ]);
  if (find('[data-mt-form]')) add('Meet the department heads', [
    ['Frame one decision', 'Describe the part you’re torn about and what must stay true. Pick a workflow if you already know the next step.', '[data-mt-topic]'],
    ['Choose the perspectives', 'Start with the suggested departments. Open Change departments to replace one, or preview the whole studio. In a small meeting the first department speaks directly to Main.', '[data-mt-choices]:not([hidden]) summary, [data-mt-pick]'],
    ['Read the order', 'Check who gets the director’s proposal and what the producer passes along. Saving keeps the meeting private. Review the models in Canvas before you send.', '[data-mt-heading]']
  ]);
  if (find('.rl-edit[data-edit]')) add('Ask for one change', [
    ['Start with a choice', 'Set the controls first. Ask for an edit shows changes the editor can try. A specialist can choose one or ask for input.', '[data-ed=open], [data-ed=role]'],
    ['Bring a detail', 'With a saved sheet or crew reply, open Use a crew reply or sheet. Check only the lines each invited person should see. The credits travel with them.', '[data-ed=references]:not([hidden]) summary, [data-ed=goal], [data-ed=open]'],
    ['Review the request', 'Set a goal and a required outcome. Check the recipients, shared wording and model in Canvas before sending. You decide which changes to keep.', '[data-ed=save], [data-ed=open]']
  ]);
  if (find('[data-ws-request]')) add('Choose a crew', [
    ['Describe the outcome', 'Try “Give an NPC a memory that changes the next conversation” or “Turn a chapter into an animated scene.” Name a tool or target if it matters. Find my crew uses a local suggestion.', '#ws-intent'],
    ['Explore the jobs', 'Open the workflow list to search by role, activity or department. Try “cel”, “Unreal” or “Steam”. Pick the outcome that sounds closest. Save and review three steps adds an opening specialist and someone to check or build on the work.', '[data-ws-browse]'],
    ['Assign the work', 'Keep one lead. Give each contributor a specific result the next person can use. Set a check you can perform yourself, then save. Nothing is sent while you edit.', '[data-ws-plan], [data-ws-suggest]']
  ]);
  if (find('[data-ln-open]')) add('Plan several teams', [
    ['Describe one experience', 'Name what you want someone to see or do. For a game, try a character who remembers a choice. For film, try a silent reveal.', '#ws-intent'],
    ['Invite more than one team', 'Open Plan several teams. Check the suggested format. Try a three-step start to preview a smaller group before replacing the order. You can undo that change.', '[data-ln-open]'],
    ['Work in stages', 'Save the lineup to choose your first assignments. Later you can send selected details to a different team. No one runs while you plan.', 'a[href$="/workspace/lineups"]']
  ]);
  if (find('[data-ln-form]') && !find('[data-ln-dialog]')) add('Arrange the work', [
    ['Pick a format', 'Changing the format suggests a new order. For a hand-drawn scene choose Drawn animation. Choose every step starts with an empty list.', '[data-ln-kind]'],
    ['Try a short start', 'Preview three steps and a question you can test. Use the three steps to replace the order. Undo restores the last one. You can keep your request unchanged.', '[data-ln-short] summary, [data-ln-search]'],
    ['Add a specialist', 'Search by a craft like lighting. Pick a whole workflow or an individual. Add puts the choice at the end. Move it earlier if someone else needs that work.', '[data-ln-search]'],
    ['Keep the plan', 'Save the lineup to open each step, edit assignments or choose a few missions in the Producer room. Saving here starts no work.', '[data-ln-save]']
  ]);
  const editorsLesson=()=>add('Work without sending a request', [
    ['Open editors', 'Save several assignments privately. You can write a production sheet or try timing, game rules and 3D staging on compatible steps.', '[data-ln-editors]']
  ]);
  if (find('[data-ln-editors]')&&!find('[data-pr-form], [data-rc-form]')) editorsLesson();
  if (find('[data-le-lineup]')) add('Make something with this team', [
    ['Read the assignment', 'Check Who does what. Each person has a job, and each step has a result to look for. Jump to a step for a long order.', '[data-le-jump], [data-le-row] summary, [data-le-row]'],
    ...(find('[data-le-pick]') ? [
      ['Choose blank steps', 'Choose the work you want to start. Use Customize first for a different assignment. A step waiting for a handoff stays with that team.', '[data-le-pick]'],
      ['Save privately', 'Saving opens up the matching editors. It keeps the request here without asking a model or running a mission.', '[data-le-save]']
    ] : []),
    ...(find('[data-le-work]') ? [
      ['Try an idea', 'Open an editor or use a sheet to write your own version. Return here for the latest work linked to the assignment. Record decisions on the assignment itself.', '[data-le-row] .rl-entry a, [data-le-row] [data-sheet-link], [data-le-work]']
    ] : []),
    ['Invite the crew when ready', 'In the Producer room, check each request and model before sending. You choose which replies to take into another step.', '[data-le-lineup] a[href*="?room="]']
  ]);
  if (find('[data-ln-producer]')) add('Run your lineup', [
    ['Choose the first decision', 'Open a step to tailor the assignment. Work in any order. Use the Producer room when several people can start independently.', '[data-ln-start]'],
    ['Start independent work', 'In the Producer room check who will receive your request and which model they use. Leave any step that needs a reply unselected.', '[data-ln-producer]'],
    ['Bring results together', 'Use Crew replies to share exact fields, or edit the result in a Production sheet first. Recording a decision in the workflow updates progress.', 'a[href*="?replies="], [data-ln-completed]']
  ]);
  if (find('[data-ch]')) add('Find a saved crew', [
    ['Look up a specialty', 'Search this project by crew title, department or specialty. The search leaves private requests and replies alone.', '[data-ch-input]'],
    ['Continue with this team', 'Open a result to see individual assignments and the most recent lead review. You can restaff a copy without changing the original.', '[data-ch-results], [data-ch-find]']
  ]);
  if (find('[data-ch-progress]')) add('Pick up with the team', [
    ['Find the next decision', 'Review holds and drafts first. Open a ready assignment for the reply. Refresh status after work finishes.', '[data-ch-progress]'],
    ['Compare the work', 'Open Crew desk to choose ideas or ask for lead reviews. You choose which proposals move forward.', '[data-ch-next]']
  ]);
  if (find('[data-lr]')) add('Ask department heads', [
    ['Pick the evidence', 'Choose one idea or check from each proposal worth carrying forward. Change the menu to omit anything private. Each assignment stays with its named reviewer.', '[data-lr-group], [data-lr] nav'],
    ['Give them one question', 'For example, which idea would you try with the sound off? Choose Use my original brief to share it, or write a new question.', '[data-lr-question]'],
    ['Read each request', 'The preview shows every excerpt and the person receiving it. Saving creates a lineup. Start work from the Producer room after checking the models.', '[data-lr-preview]']
  ]);
  if (find('[data-brief-check]')) add('Compare suggestions with your brief', [
    ['Check the order', 'Open the shared suggestions. Compare who acts and what happens first with your original brief. A timing or approval hint is just a word to check.', '[data-ws-shared] summary'],
    ['Keep the useful parts', 'Leave out any suggestions that change the idea. You can add one line for the team about what must stay true.', '[data-brief-check]'],
    ['Read the new version', 'Saving makes a separate assignment. Review it before sending. Existing missions keep their original instructions.', '[data-brief-save]']
  ]);
  if (find('[data-dc]')) add('Call across departments', [
    ['Start with one question', 'Each specialist gets this brief with a different assignment. If one person needs to read another answer first, plan a collaboration instead.', '[data-dc-brief]'],
    ['Choose who starts', 'Try Leads for a first direction or search for a craft. The selection survives filtering. Open an assignment to read its request.', '[data-dc-view]'],
    ['Check the models', 'Review everyone, including people outside the current filter. A subscription receives the request through its own client. Scoped YOLO can start right away.', '[data-dc-review]'],
    ['Compare what came back', 'Open Crew desk to compare proposals. Choose the details you want to put to a lead or the department heads.', '[data-dc] nav a[href*="?desk="]']
  ]);
  if (find('[data-pr-comparison]')) add('Bring the leads together', [
    ['Trace the route', 'Expand each comparison to check its source names and the exact field each person can share.', '[data-pr-comparison] summary'],
    ['Check the handoffs', 'Connect all reviews to fill the suggested handoffs. Edit the choices before you start. All sources for a comparison must finish first.', '[data-pr-comparison]']
  ]);
  if (find('[data-pr-form]')) add('Direct the Producer room', [
    ...(find('[data-wp-use]')?[['Restore your team', 'Bring back the saved steps and handoffs. Check the current models before you choose to send.', '[data-wp-use]']]:[]),
    ['Connect steps', 'Pick an earlier step and a receiving team. For example, send a costume silhouette to the storyboard artist. To compare results from several teams, choose After several steps. Every named source must finish first.', '[data-pr-pick], [data-pr-form] aside a, [data-pr-heading]'],
    ...(find('[data-pr-weave]') ? [['Combine earlier answers', 'Open Bring the teams together to compare fields. Choose Use these handoffs to fill the form. Review, change or clear the choices before sending.', '[data-pr-weave] summary']] : []),
    ['Choose who sees what', 'Everyone on a receiving team sees the fields you choose. Inside that team, keep replies separate or let the lead coordinate an ordered handoff.', '[data-pr-method], [data-pr-stage]'],
    ['Check the mode', 'Read the model names, shared text and mode. Draft missions wait for approval. Scoped YOLO can start permitted work as soon as it is queued.', '.pr-tag, [data-pr-form] aside'],
    ['Use the replies', 'Track each specialist below. When a mission finishes, open the editor to try its proposals. Pause updates stops the display only. Pause handoffs keeps later teams from starting.', '[data-pr-replies], [data-pr-refresh]']
  ]);
  if (find('[data-lb-help], [data-wp-directions]')) add('Give each pass a job', [
    ['One focus at a time', 'Add a direction to each step. For example, have a Storyboard Artist frame the whole room, then have the same artist draw the reaction close up. The shared brief stays with both.', '[data-wp-directions] summary, [data-lb-help]']
  ]);
  if (find('[data-ho-review]')) add('Review before passing work on', [
    ['Compare the statements', 'Read the proposed fields and check the original request. Use Ask for a revision to prepare a private question for one author.', '[data-ho-part]'],
    ['Check the mode', 'Read the whole team request and check the models. Draft waits for mission approval. Queue lets the next team start automatically.', '[data-ho-release]']
  ]);
  if (find('[data-wp-panel]')) add('Keep the workflow', [
    ['Save your setup', 'Before sending, select regular steps and the answers to pass. Name the workflow here. Find it in My workflows to use it again with a fresh brief.', '[data-wp-panel] summary']
  ]);
  if (find('[data-wp-start]')) add('Reuse your team', [
    ['Give them a fresh brief', 'Name the next lineup and describe the result you want. Create a private lineup, then choose Use saved handoffs in the Producer room.', '[data-wp-brief]']
  ]);
  if (find('[data-fc-history]')) add('Test a suggestion', [
    ['Try a proposal', 'Open a specialist reply. Choose Record what happened to note what you heard in the cut or saw in the build. My checks keeps your observations here.', '[data-fc-history]']
  ]);
  if (find('[data-fc-record]')) add('Try it for yourself', [
    ['One proposal', 'Pick the exact line you tried. Name the version, then describe the action and what actually happened.', '[data-fc-record] legend'],
    ['Keep it private', 'This saves your account beside the original line. You can repeat the check or prepare a question after saving.', '[data-fc-save]']
  ]);
  if (find('[data-fc-reply]')) add('Use your observation', [
    ['Try again', 'Repeat the same proposal on a new version and keep both results.', '[data-fc-repeat]'],
    ['Choose what to share', 'Pick a specialist. Tick only the details you want in the request. Check the preview before saving. Sending is a separate choice.', '[data-fc-role]']
  ]);
  if (find('[data-rc-form]')) add(find('[data-rc-sheet]')?'Pass on a sheet edit':'Combine crew replies', [
    ['Choose a few details', 'Search by name or a word inside a field. Choose up to six. Read each one for quoted text before sharing it with everyone on the next assignment.', '[data-rc-search]'],
    ...(find('[data-rc-sheet]')?[['Separate direction from reference', 'Use as my direction tells the team to follow that detail. Leave ideas as references. This keeps a link to the exact sheet version. Check the result yourself.', '[data-rc-direct], [data-rc-search]']]:[]),
    ['Choose the next owner', 'Pick a later open step if available, a new workflow or one specialist. Tell them what to make and how you will judge the result.', '[data-rc-to]'],
    ['Review before running', 'Save a private workflow. Open its shared details and check the exact message. You decide whether to send it.', '[data-rc-save], [data-rc-summary]']
  ]);
  if (find('[data-ln-editors]')&&find('[data-pr-form], [data-rc-form]')) editorsLesson();
  if (find('[data-sheet-credits]')) add('Write a production sheet', [
    ['Pick the useful parts', 'Insert a draft or type your own text. The title and at least one specialist detail are required. Next empty field takes you to a missing detail.', '[data-next-missing], [data-sheet-role] summary'],
    ['Know who wrote it', 'An unchanged insert keeps its contributor credit. If you change a field it becomes your edit here. Earlier replies stay available.', '[data-sheet-expand]'],
    ['Save a version', 'You can compare versions, export the wording or send selected fields into another private workflow. No assignment starts on save.', '[data-write] [type=submit]']
  ]);
  if (find('a[href$="/brief"]') && find('.sh-section')) add('Use this sheet', [
    ['Choose the version', 'Check the version above the title. Older versions keep their own wording. Brief another team uses the one you are reading.', '.ws-top .ws-kicker'],
    ['Share just one detail', 'Brief another team lets you choose a few fields and say which are directions. Sheet titles and overall direction stay here.', 'a[href$="/brief"]'],
    ['Export for an editor', 'Markdown is readable text. JSON keeps the structure and credits for other software. Both include your full sheet, so check the contents before sharing.', 'a[href$="/md"]']
  ]);
  if (find('[data-ws-decision]')) add('Put the team to work', [
    ['Choose how people hear from you', 'Use an ordered handoff when the next person needs the earlier work. For a second opinion ask separately. Read the message and model choices in Canvas before sending.', '[data-ws-canvas]'],
    ['Check the handoff', 'Open a mission to see task status and replies. A draft waits for approval. Scoped YOLO can start permitted work when you send. A role on the roster still needs a working model.', '.ws-replies'],
    ['Write a production sheet', 'Choose which fields to keep, edit them or write your own. The saved sheet can brief another team with only your chosen details.', '[data-sheet-link]'],
    ['Keep the decision yours', 'Record what you actually observed and link the revision if there is one. Link a follow-up to keep the sequence. Private notes do not become the next request.', '[data-ws-decision]']
  ]);
  if (find('[data-systems]')) add('Balance a game system', [
    ['Set the goal', 'What should the player have at the end? Choose Goal in Rules to set the inventory and XP targets.', '[data-panel="goal"]'],
    ['Try an action', 'The left side shows the cost. The right side shows the reward. If a move is unavailable, the reason appears on the action.', '[data-sy="actions"]'],
    ['Tune a recipe', 'Choose Actions in Rules. Check costs, rewards and the experience needed to unlock it. Apply restarts the playtest.', '[data-sy="apply"]'],
    ['Look for a trap', 'Even when one route works, a different purchase might strand the player. Check both and try the proposed turns.', '[data-sy="check"]'],
    ['Keep a version', 'Save the rules and this run together. New & files can export an editable copy for another project.', '[data-sy="save"]']
  ]);
  if (find('[data-highlight]')) add('Make a highlight', [
    ['Pick the beat', 'Pause on the action. Highlight here keeps this game tick in the movie, even between frames. Add a hold to give it more time.', '[data-hl-mark="beat"]'],
    ['Choose a camera', 'Try a wide view to see the lanes. Vertical split keeps the opponent and player in the frame on a phone.', '[data-hl-opt="format"]'],
    ['Listen to the action', 'The sound cues follow movement and contact. Jump to one, then press Play. Download the effects track separately.', '[data-hl-count]'],
    ['Continue editing', 'Save the clip. On a render-enabled Studio host make an MP4, then start a rough cut with that version in your Library.', '[data-hl-save]']
  ]);
  if (find('[data-replay]')) add('Review a playtest', [
    ['Jump to a decision', 'The moment list includes missed inputs. Step through the warning and the first contact. Each tick lasts one sixtieth of a second.', '[data-er-cues]'],
    ['Stay on the evidence', 'Choose the closest moment. The brief shows the lanes, timing, last inputs and result at this tick. Pause to keep it still.', '[data-er-time]'],
    ['Invite the right crew', 'Pick a team and read exactly what they will receive. Prepare a workflow, then decide whether to start a mission.', '[data-er-team]']
  ]);
  if (find('[data-q-company]')) add('Cast several replies', [
    ['Choose the words', 'Select the replies you want to hear together. Include the refusal as well as the offer to hear how the relationship changes.', '[data-q-company]'],
    ['Direct each part', 'Try different voices for the keeper and the ally. Leave room for the player to answer.', '[data-q-company]'],
    ['Keep what works', 'Play the readings in order, then choose which replies to keep. Your other takes are still available.', '[data-q-company]']]);
  if (find('[data-lv-advice]')) add('Play a suggestion from Canvas', [
    ['Compare one change', 'Try a setting under a line, then play. Undo that change and play again. If no control matches the words, watch for the effect yourself.', '[data-lv-advice] summary'],
    ['Keep the result', 'The editor uses the settings you see. Save the level and take the offline game. Your private Canvas lines stay here.', '[data-lv-save]']]);
  if (find('[data-q-map-view]')) add('Build a branching RPG quest', [
    ['Try a refusal', 'Choose a class and decline the offer. You can still gather material, make a tool or recruit an ally, and return to the keeper.', '[data-q-actions]'],
    ['Play a scene on the map', 'Open Story at the decision site and compare a take you approved in Story Lab. Use these paths to try it. Watch the opening, then skip. Can you still see the clue and choose for yourself?', '[data-q-source]'],
    ...(find('[data-q-newer]:not([hidden])')?[["Keep the game's wording", 'Compare the new take. Keep my line preserves that line in the quest. Try the opening and choose both paths before saving.', '[data-q-source]']]:[]),
    ['Make a choice matter', 'Write two actions. Change what the keeper says on return and what happens at the exit. The two choices can award different XP.', '[data-q-field="first"]'],
    ['Plan travel', 'Open Places & roads. Choose a marker, move it on the map and check the roads to its neighbors. Every place needs a route from home.', '[data-q-marker]'],
    ['Try every ending', 'Open Check both endings and rehearse routes. Use Play from decision to take over before an outcome. The play save is separate from the quest file.', '[data-q-test]'],
    ['Bring in a team', 'Open Quest team. You can try their lines and rules in Level Studio. Save a version to keep what you like. Read every line before sharing a build.', '[data-lv-save]']
  ]);
  if (find('[data-vx]')) add('Build a voxel island', [
    ['Edit a boundary', 'Choose Find seam to focus on four neighboring chunks. Add a block above the selected one. Turn the view to check the corners. Restore returns to the generated terrain.', '[data-vx-seam], [data-vx-add]'],
    ['Shape the island', 'Try another landscape or season. Each block you placed stays at the same coordinates. The map shows the full route from camp to the gate.', '[data-vx-option="seed"], [data-vx-option="biome"]'],
    ['Join the walk', 'Choose Watch route. Take over at a light, then pick Jump before a direction. If you get stuck, return to the last light or ask for the next step.', '[data-vx-run], [data-vx-hint]'],
    ['Direct the team', 'Ask for terrain, materials, streaming distance and movement. Keep your own settings or try the team together. Save a version to take the set into a film or build the game for review.', 'a[href$="?job=voxel"], [data-ac-team] summary, .ac-head a[href*="/workspace/"]']
  ]);
  if (find('[data-life-hour]')) add('Direct a household', [
    ['Watch their intentions', 'Auto shows what each person wants and why. Choose Next hour to see the result. Direct just one resident and leave the other on Auto to see how they adapt.', '[data-life-action], [data-life-step]'],
    ['Share the workbench', 'Ask both to Make in the same hour. Check the daybook to see who got the room and what the other person did. Undo the hour, change Room priority and try again.', '[data-life-key="priority"], [data-life-log]'],
    ['Miss a meeting', 'At the meeting hour, send one person to Rest. Look for a new appointment. Try a different response in Edit household and notice how the next decisions change.', '[data-life-meet], [data-life-key="moodA"]'],
    ['Keep your place', 'Save level keeps the household rules. Save progress downloads the choices that recreate this day. Use Load progress with the same household. Both files can contain the character names.', '[data-life-save]'],
    ['Invite the crew', 'Ask the Household team for routines, reservation rules, reactions and a rewind interval. Compare their choices to yours before saving a version.', 'a[href$="?job=life"], [data-ac-team] summary, .ac-head a[href*="/workspace/"]']
  ]);
  else if (find('[data-lv-game] [data-rg-view]')) add('Build a first-person course', [
    ['Aim at a beacon', 'Choose Play level. Move with WASD or the left stick, aim with a drag or the right stick, then click or use Pulse. The green exit opens after every light is on.', '[data-lv-start], [data-rg-pulse]'],
    ['Set a clear sight line', 'Try a fence between the player and a beacon. It stops movement but you can still aim over it. Replace it with a wall and compare.', '[data-lv-brush="="], [data-lv-screen]'],
    ['Follow the route', 'Choose Rehearse course and watch the result. Drag to a tricky turn and take over. If the camera feels too quick, try Steady and a smaller turn angle.', '[data-lv-test], [data-lv-seek]'],
    ['Tune the controls', 'During play, open Controls & comfort. Remap a key or swap sticks. These personal preferences last for this visit. Save the level to keep the course settings.', '[data-rg-options], [data-lv-tab="motion"], [data-lv-pause]'],
    ['Continue outside Studio', 'A saved version offers an offline game and an editable Godot project. Take the 3D set into Film stage to plan a shot on the same course.', '[data-lv-kit], [data-lv-save], [data-lv-fork]']
  ]);
  else if (find('[data-lv-game] [data-lv-watch]')) add('Build a stealth level', [
    ['Read the patrol', 'Watch the patrol before moving a wall. Notice where the view narrows. Crates block sight. Sound can travel around a corner.', '[data-lv-watch], [data-lv-screen]'],
    ['Cross quietly', 'Choose Play level. Hold Shift to move quietly. Stand still or move quietly in cover to hide. Try a decoy to send a guard toward a sound.', '[data-lv-start], [data-lv-screen]'],
    ['Compare routes', 'Collect the keys and find the exit. Try Find a quiet route to see when to wait. Pause or drag the slider and take over to test an alternate path.', '[data-lv-test], [data-lv-seek]'],
    ['Keep your work', 'Save the level. Try the web game offline, edit the Godot project or take the model into Film stage. Each new version keeps its own settings.', '[data-lv-kit], [data-lv-save], [data-lv-fork]']
  ]);
  else if (find('[data-lv-game]')) add('Build a platform level', [
    ['Try a crossing', 'Press Play level. Hold Space or Jump for height. Touch a flag before trying a risky move. Reach the gate with as many sparks as you can.', '[data-lv-start], [data-lv-screen]'],
    ['Draw the route', 'Back in edit mode, choose Stone or Ledge and draw. Erase clears a square. Restore reveals the original route beneath your paint. Tap the map to move.', '[data-lv-brush], [data-lv-map]'],
    ['Try the crossing', 'Find a route tests real moves at 60 steps per second. Watch the run, pause or drag the tick slider, then take over at a difficult landing. A short search can miss other paths.', '[data-lv-test], [data-lv-seek], [data-lv-screen]'],
    ['Tune a jump', 'In Movement try a different speed or peak and turn on the jump guide. The dotted arc assumes a full jump with no obstacles. Test the real landing.', '[data-lv-tab="motion"], [data-lv-screen]'],
    ['Work with a team', 'Use Platformer team to ask for a route, physics and controls. Keep the proposals that play well. Save the level for an offline game or a private revision.', '[data-ac-team] summary, [data-lv-save], [data-lv-fork]']
  ]);
  if (find('[data-level-photo]')) add('Frame a game photo', [
    ['Pick the moment', 'For a platformer, first-person course or stealth level, play first. Choose Take photo near Pause. In a household, island or RPG, frame the view beside the game. A separate 3D view keeps the camera image without the buttons.', '[data-photo-open], [data-lv-start], [data-ac-canvas]'],
    ['Make the shot readable', 'Try a tall frame. Zoom in a little and drag the picture until the action is easy to read. On a keyboard, focus the picture and use the arrow keys.', '[data-photo-open], [data-lv-start], [data-ac-canvas]'],
    ['Move between game and film', 'Pin photo keeps a private PNG. Stage a shot here puts a performer against that still. For the private project home, choose Try as project art.', '[data-photo-open], [data-lv-start], [data-ac-canvas]']
  ]);
  if (find('[data-lv-color-panel]')) add('Check colors in play', [
    ['Borrow a look', 'Choose a project version. Keep an eye on the next step, target or character as you play.', '[data-lv-color]'],
    ['Check the original', 'Switch Show colors off and on to compare. Reduce Strength if a detail disappears. Choose Original art to remove the look before saving.', '[data-lv-tones]']
  ]);
  if (find('[data-lv-invite]')) add('Direct your level team', [
    ['Start from a save', 'Open the team for this version. Change the request to describe what a player should feel. Add the measured result only if you want the team to use it.', '[data-lv-invite] summary'],
    ['Hold a decision', 'Open a specialist and choose settings they must keep. Their teammates can build on their answer. A checked value goes into the request.', '[data-lv-invite] .lv-person summary'],
    ['Compare before changing', 'Prepare the assignments, review them in Workspace and start a mission when ready. Use Return to your level to try proposals on the same map. Save the ones that play well.', '[data-lv-compare], [data-lv-prepare]']
  ]);
  if (find('[data-cue-edit]')) add('Play a sound on an action', [
    ['Choose the event', 'Open Action sounds. Start with a successful action or a decision whose result you want the player to notice.', '[data-cue-edit] summary'],
    ['Give it a sound', 'Open Sound edit to shape and pin a short mix, then refresh sounds here. Pick a mix and write the caption a player needs with the volume down.', '[data-cue-choice], [data-cue-text]'],
    ['Try both ways', 'Turn Action sounds on. Try the move twice. Turn the sound off and check whether the caption is enough. Save the level to keep the assignments.', '[data-cue-power], [data-lv-save], [data-lv-fork]']
  ]);
  if (find('[data-encounter]')) add('Teach an encounter', [
    ['Start slowly', 'Choose Half speed and press Play. Moving arrows show which lanes are about to be hit. The first warning gives you 30 extra frames.', '[data-ec-speed]'],
    ['Dodge or guard', 'Change lanes before the signal reaches you, or guard during the last part of the warning. A lit counter button means you can answer the attack.', '[data-ec-buttons]'],
    ['Find a fair window', 'Reset, then try Step +1 to move one frame at a time. Look at the last moves. Give a newcomer enough time to read the first cue.', '[data-ec-step]'],
    ['Bring in the team', 'Open Combat team for five specialist proposals. Try one setting or a whole group here. Save to keep the encounter with the choices you accepted.', '[data-ac-team] summary, [data-ec-setting="creature"]'],
    ['Keep the evidence', 'On a saved version, record a new run. Keep the replay and pause on the moment you want the team to review.', '[data-ec-record], [data-ec-keep-run], [data-ec-save]']
  ]);
  if (find('[data-atlas]')) add('Turn a performer into sprites', [
    ['Choose a sheet', 'For a side-scroller, start with All six moves facing right. For an overhead game, choose Eight directions, a raised camera and one action.', '[data-atlas-field="view"]'],
    ['Check the feet', 'Select a row and play it. The cross marks the floor under the actor. Check for a jump in height when the cycle repeats.', '[data-atlas-row]'],
    ['Pick the finish', 'Compare outlines, cel shading and the 64-pixel style. Try a light backdrop to see the silhouette. The PNG keeps a transparent background.', '[data-atlas-field="look"]'],
    ['Use the sheet', 'Download the image and timing data or keep a private copy to adjust the states and review the animation for export.', '[data-atlas-keep], [data-atlas-png], [data-atlas-state]']
  ]);
  if (find('[data-actor-game]')) add('Play your character', [
    ...(find('[data-gesture-menu]') ? [
      ['Choose a signature move', 'Try a pinned performance on this actor. The torso, head and arms follow the capture. Choose Original wave to switch back.', '[data-gesture-menu]'],
      ['Perform it in play', 'Press E or tap Gesture to start the captured move. Press again to stop. The kit will include the move you see here.', '[data-gesture] [data-game-act="greet"]'],
      ['Give the player control', 'Include all six moves before pinning to let this character walk and react. Leave it off to save just the current gesture.', '[data-include-moves]'],
      ['Direct this actor', 'Pin the current look and move together. Film Stage holds the whole gesture in one shot. Keep the hand in frame before cutting closer.', '[data-film-gesture]']
    ] : []),
    ['Choose a view', 'Try Side view for a platformer. Switch to Overhead to see more of the course. Each view starts a fresh run.', '[data-game-modes]'],
    ['Feel the stride', 'Hold a direction. Turn on Run and check how long it takes to reach the gold marker. To slow down without shortening a step, edit Tempo on the take.', '[data-game-pad]'],
    ['Time a jump', 'Hold a direction, then jump. Watch the crouch, the movement in the air and the landing. The legs push off before you travel.', '[data-game-act="jump"]'],
    ['Use it in a game', 'The GLB includes all six actions in place. Your controller supplies the travel so it can respond to walls and turns.', '[data-game-model]'],
    ['Take the controls with you', 'Download the kit and unzip it. Open index.html offline to share the playtest, or import project.godot in Godot 4 to edit the controller.', '[data-game-kit]']
  ]);
  if (find('[data-sc-hear-mix]')) add('Hear the sound crew’s choices', [
    ['Play the same beat twice', 'Select a setting or try the crew choices. Hear original and Hear choices start at the same point. Listen for enough space before the reply.', '[data-sc-hear-original]'],
    ['Listen to a cue', 'Tap a specialist’s listening point to hear one second. An entrance, peak or end is an estimate from signal levels. Silence or a missing line makes that point unavailable.', '[data-sc-point]'],
    ['Keep the changes you prefer', 'Turn off a suggestion to retain that part of the original performance. Save the remaining choices in a new scene. The source stays available.', '[data-sc-save]']
  ]);
  else if (find('section[data-camera-review]')) add('Review a camera proposal', [
    ['Look at the original', 'Start with the timing and camera that prompted the brief. Each specialist can suggest one or more changes.', '[data-sc-original]'],
    ['Try the handoff', 'Use the crew choices or select individual settings. A suggestion that needs another actor or more time stays unavailable.', '[data-sc-all]'],
    ['Compare the timing', 'Switch on the same frame. Replay cut starts just before this shot. Watch what happens to the next shot if the duration changes.', '[data-sc-replay]'],
    ['Save a separate scene', 'Keep the choices and credits with a fresh copy. The original performance and any existing movie stay intact.', '[data-sc-save]']
  ]);
  if (find('[data-title-studio]')) add('Design an opening', [
    ['Name the piece', 'Start with the words a player or viewer should remember. Use a series name above and a short invitation below.', '[data-ot-form] [name=title]'],
    ['Give the title room', 'Open Look. Pick a picture, place the title opposite your subject and adjust Shade until the words read at phone size.', '#ot-t1'],
    ['Choose what follows', 'Open Opening. Keep a title card, start an exact saved level or play a pinned MP4 or WebM. Add the controls and credits you want viewers to read.', '#ot-t2'],
    ['Animate the title', 'Open Motion and drag the frame control to see the reveal. Save the design, then make an MP4. Create a new cut with that clip alone or place it before a selected film.', '#ot-t3'],
    ...(find('[data-ot-build]') ? [['Play the first move', 'Save the titled game to Canvas, then start a run. End it from Menu. Ask the team which parts of the opening prepared you to play.', '[data-ot-build]']] : []),
    ['Try it offline', 'Save a version. Download the game or film with its title, then open the HTML file and test the start button. Each edit saves separately.', '[data-ot-save]'],
  ]);
  if (find('[data-film-stage]')) add('Direct a scene', [
    ['Choose your cast', 'Open Cast to bring in another saved performance. Delay the second actor by 24 frames for a one-second pause.', '[data-fs-tab="cast"]'],
    ['Choose a setting', 'Open Set & light and choose a Landscape version from this project. Try the lookout and Find an open view. The stage keeps the saved terrain intact.', '[data-fs-tab="set"]'],
    ['Make the set playable', 'Open Set & light and Dress the set. Place an entry hall. Suggest two choices assigns the door and the arch. Try a choice on this set, then watch or skip and confirm an action.', '[data-fs-tab="set"]'],
    ['Direct a glance', 'Open Set & light and Dress the set. Place a dining room and select a chair. Pause and use Direct a glance. Remove the chair and play from the start. What does your actor see?', '[data-fs-tab="set"]'],
    ['Show what they see', 'Choose a piece of scenery and use Frame object. Try Find a clearer angle. A 12-frame cutaway gives the audience half a second, then the original camera continues.', '[data-fs-tab="set"]'],
    ['Plan the reaction', 'Play the scene and pause before the reaction. Choose Cut here, then follow the actor who reacts. Both performances keep their timing.', '[data-fs-split]'],
    ['Direct the light', 'Try a set or choose a pinned background. Turn a panorama with the lens, or reframe a still. Match the shadow under the feet to the direction of the light.', '[data-fs-tab="set"]'],
    ['Compare two finishes', 'Open Look and try Anime. Compare colors keeps the same pose on each side. On twos, the actors hold each pose for two frames while the camera keeps moving.', '[data-fs-tab="look"]'],
    ['Rehearse a story', 'In Try a choice, play through a clue or skip the opening. Confirm an action and wait for the payoff. Save from the choice to keep the film and the link to this decision.', '[data-fs-story]'],
    ['Try a choice', 'Pause before the decision. Use Try a choice to pick the actor and handover frame, then direct both paths. Compare watching the opening with taking control right away. Back to edit returns to the same frame.', '[data-fs-choice]'],
    ['Keep an editable cut', 'Save the scene and render its MP4. Start rough cut gives each camera shot its own clip for editing, sound and captions.', '[data-fs-save]']
  ]);
  if (find('[data-fs-capture]')) add('Keep a still', [
    ['Check the camera', 'Pause the scene. Compare both sides of a cut, then return to the finished camera view. Look for a foreground outline hiding a face or the prop.', '[data-fs-time]'],
    ['Try a private cover', 'Pin frame keeps a full-size PNG without saving the draft. Try as project art lets you crop that still for your private project. A public cover needs its own decision.', '[data-fs-capture], [data-fs-still]']
  ]);
  if (find('[data-film-stage]')) add('Record dialogue and time the mouth', [
    ['Place a line', 'Open Voices, select A or B and seek to the entrance. Choose a pinned voice or record against the silent picture. The microphone waits for you to start.', '[data-fs-tab="voices"]'],
    ['Hear the pause', 'Play the line. Drag the waveform to the last sound. Check the first silent frame. Does the listener react too soon?', '[data-fs-listen]'],
    ['Correct the mouth', 'For a Studio actor, press Closed, Round or Open to set a shape. Hear one second to check it. Auto returns this frame to the loudness estimate.', '[data-fs-window]'],
    ['Ask for direction', 'Save the scene. Choose Ask the sound crew for timing and mix suggestions. The brief uses measurements and your note. Compare choices before saving a new version.', '[data-fs-ask-sound]']
  ]);
  if (find('[data-bf-layout]')) add('Direct a branching film', [
    ['Link two scenes', 'Add a playable revision and choose which action leads there. Leave an action on End film to finish that path.', '[data-bf-library]'],
    ['Keep a clue alive', 'Open a scene under Story captions. Read the reminder after Skip and both payoffs. Check the tracks to include in this movie.', '[data-bf-tracks] summary'],
    ['Trace a decision', 'Choose an action and compare what happens later with the next clue. Go back and try the same moment another way.', '[data-bf-rehearse]'],
    ['Change what they remember', 'Use Remember a choice in a later scene. A different answer needs a new payoff. Leave out that track or give the changed result a scene of its own.', '[data-bf-memory] summary']
  ]);
  if (find('[data-actor-shot]')) add('Film a performance', [
    ['Frame the action', 'Use a wide view for a running start or vertical for a close gesture. Choose a backdrop that separates the outline from the scene.', '[data-shot-option="frame"]'],
    ['Direct the camera', 'Set the first angle. Choose End camera and ease closer to a reaction. Play it once. To keep the composition still, stop on a favorite frame and choose Hold this angle.', '[data-shot-point="end"]'],
    ['Keep both versions', 'Save a shot, then try a new framing. Each shot remembers this performance and its own camera settings.', '[data-shot-save]'],
    ['Finish the shot', 'On a host with movie rendering, render the saved shot. Open a rough cut to add a voice or cut to the next shot.', '[data-shot-render]:not([hidden]), [data-shot-editor]:not([hidden]), [data-shot-cut]:not([hidden]), [data-shot-save]']
  ]);
  if (find('[data-performance]')) add('Direct a full-body performance', [
    ['Start with the gesture', 'Watch the walk from the side. Scrub until the heel lands. Test the weight shift in silhouette before adding detail.', '[data-ac-side]'],
    ['Dress the actor', 'Under Actor choose proportions and a face. Wardrobe changes the outfit and fabric colors. Look for hands or pockets disappearing during the motion.', '[data-ac-tab="body"]'],
    ['Check the contact', 'In Motion try a walk or run. Choose Travel forward to include forward movement in the GLB. Otherwise move the character in your game at the speed shown.', '[data-ac-tab="motion"]'],
    ['Use the take', 'Save a version and download the GLB to edit in Blender or import in a game. PNG captures only the current pose. The preview lighting and camera stay in Studio.', '[data-ac-save], [data-ac-fork]']
  ]);
  if (find('[data-play-desk]')) add('Hand a shot to a player', [
    ['Choose the moment', 'Use the slider. Find a frame where a character is visible with space on both sides. A skip will land here too.', '[data-pc="scrub"]'],
    ['Cast the player', 'Choose a drawn figure or the courier. Set the time to cross one full screen. Higher numbers slow the walk.', '[data-pc="actor"]'],
    ['Direct the choice', 'Write the question and button text. A player can walk either way. After the walk, stay in the shot or cut to another saved take.', '[data-pc="question"]'],
    ['Try both ways', 'Start the scene. Try taking control early. Then restart and let the opening play through. The walk should begin at the same frame.', '[data-scene="stage"]'],
    ['Keep your work', 'Save a private scene. The offline game includes visible artwork from the opening and both endings. Review a build on Canvas before any release.', '[data-pc="save"]']
  ]);
  if (find('[data-multiplane]')) add('Direct a layered shot', [
    ['Watch the depth', 'Play the shot. In the starter, look at the branches, then the mountains. The camera moves the same distance but the nearby branches cross faster.', '[data-pl="play"]'],
    ['Move a layer', 'Pause on a frame. Select a layer, then drag its image or change Across and Up. The diamond remembers that pose.', '[data-pl="stack"]'],
    ['Change the camera', 'Choose Camera. Truck moves sideways and Dolly changes the distance to the artwork. Zoom with the lens and compare how much of the background you can see.', '[data-pl="image"]'],
    ['Use your own drawings', 'Choose a saved action and add it as a layer. Use the backdrop and figure separately for depth. Each layer keeps its exact drawing version.', '[data-pl="add-from"]'],
    ['Keep this take', 'Save before rendering. The movie goes into your private Library. Start a film cut to edit the timing or add sound.', '[data-pl="save"]']
  ]);
  if (find('[data-cels]')) add('Animate a drawing', [
    ['Block one pose', 'Place your subject with a brush or a simple shape. Ink sits on top of Color. The backdrop stays put for the whole action.', '[data-cel="pad"]'],
    ['Find a second pose', 'Duplicate this drawing and choose Move layer. Drag the copy across the frame. Pink shows where you started.', '[data-cel="copy"]'],
    ['Give it weight', 'Hold the first pose a little longer, then play. A long hold before a quick movement builds anticipation.', '[data-cel="hold"]'],
    ['Smooth the change', 'Choose the first of the two poses. Insert in-between drawings if the motion feels too sudden. Compare it with even spacing.', '.ce-tween summary'],
    ['Keep a version', 'Save the drawings here. Export an editable file for another Studio or a sheet and its timing for a game.', '[data-cel="save"]']
  ]);
  if (find('[data-landscape]')) add('Make a world you can play and film', [
    ['Shape the route', 'Try two ground treatments with the same seed. The hills and roots stay put. Change the seed for a different route.', '[data-ls-surface]'],
    ['Ask about your terrain', 'Open Ask a specialist or crew below. Choose Add settings from this editor and pick a line such as Terrain or Water. Review it with the weather team or a specialist.', '[data-ls-screen]'],
    ['Choose your player', 'Pick a saved performance in Play as. Play outside follows that actor. Tap Follow to see the face and Perform to try the saved action. Photos include the actor in these views.', '[data-ls-player]'],
    ...(find('[data-ls-watch]:not([hidden])') ? [['Watch, then play', 'Slide to a picture and take control there. Back to picture resets the walk and pauses at the same moment. Skip to play uses the last shot. With a visitor you start at the meeting.', '[data-ls-watch]']] : []),
    ...(find('[data-movie-ask]')?[['Ask about the handoff', 'Pause the movie. Ask the crew opens a draft in Canvas about this picture. Follow the reply back to the saved scene. Open Crew replies and try the suggestion and the original. Step into both to compare the first move.', '[data-movie-ask]:not([hidden]), [data-movie-seek], [data-movie-print]']]:[]),
    ...(find('[data-movie-match]')?[['Play a frame', 'Render your saved shots locally, then move the slider to the cut. Step into this frame lets you steer from the camera. Choose Playable to for a download that hands over control here. Back to movie keeps your edits.', '[data-movie-match]:not([hidden]), [data-movie-print]']]:[]),
    ['Stand inside the scene', 'Walk toward the first stop. Fly over the ridge and land on the other side. The distance and direction help you find the route.', '[data-ls-trip]'],
    ['Bring in your cast', 'Save a version and choose Film here with actors. On Film stage, position your cast at any of the four route stops and turn the set to face the view.', '.ls-stage a, [data-ls-screen]'],
    ['Film a crossing', 'Choose Plan camera moves. Try a sequence or frame one move. Review the first and last frame to check where the path takes you.', '[data-ls-direct]'],
    ['Take it into production', 'Choose GLB for a still scene, Blender for camera cuts and lighting, or Godot for a walk. Enable camera shots to carry the same framing into Blender and the playable opening.', '[data-ls-blender]']
  ]);
  if (find('[data-sound-edit]')) add('Edit sound against picture', [
    ['Start with the picture', 'Pick a pinned movie or open one here. Its sound is muted. Set the picture rate before you mark contact.', '[data-se-video]'],
    ['Spot the action', 'Move to the frame where the foot meets the ground. Add a Foley track there, using a pinned recording or a sound on this device.', '[data-se-time]'],
    ['Perform the sound', 'Choose Record here and try the two-second count-in. Tap the prop when it touches the surface on screen. Compare the result, then adjust Start frame.', '[data-se-record]'],
    ['Protect the performance', 'Let the words finish before an effect comes in. Select a waveform to change its start and fades. Solo lets you hear one track.', '[data-se-kind]'],
    ['Turn the listener', 'On a track, enable Place in space. Set a source on the map. Try a different distance at the end. Check whether a single speaker keeps the clue clear.', '[data-se-mono]'],
    ['Try a quiet pass', 'Add captions for important events. Mute all and check the result against picture. Download Captions for a WebVTT file.', '[data-se-silent]'],
    ['Keep the sources', 'Save edit keeps the audio sources. Pin the mix, then choose Print MP4 on a host with film printing and a pinned picture. The originals stay in Library.', '[data-se-save]']
  ]);
  if (find('[data-light-table]')) add('Time an action', [
    ['Choose the pictures', 'Add pictures or take a photo. Check the order before setting the rhythm. Try keeping the feet in the same place between poses.', '[data-light-table] [data-add]'],
    ['Feel a pause', 'Hold counts the frames spent on this picture. At 12 fps, a hold of 6 gives half a second. Try a short lift and a longer landing.', '[data-light-table] [data-hold]'],
    ['Keep an edit', 'Save the timing with the pictures. A saved take can become a movie or a player action.', '[data-light-table] [data-save]'],
    ...(find('[data-motion-team]')?[['Bring in the crew', 'Ask the team for a new rhythm. To protect a pause, choose Keep one hold and enter its length. The Animator will adjust the other steps.', '[data-motion-team] summary']]:[]),
    ...(find('[data-light-table] [data-compare]')?[['See both versions', 'Play both edits from the same start. Pause at the moment of contact. You can try the new timing before you save it.', '[data-light-table] [data-compare]']]:[])
  ]);
  if (find('[data-design-desk]')) add('Design across three views', [
    ['Choose a study', 'Pick a subject. Try Prop states to show what the object looks like before, during and after use. The lead artist changes with your choice.', '[data-ds-study]'],
    ['Start with a pose', 'For a character, open 3D actor. Try a saved performance or choose a Studio rig. Check the silhouette from every angle before drawing the details.', '[data-ds-actor]'],
    ['Match the views', 'Draw on one view, select the next and turn on Trace. Align the ground line and check where the shoulders land. Adjust the guides below.', '[data-ds-ghost]'],
    ['Check a small screen', 'Choose Compare all. Try Light and dark under Preview and export. Does the important detail still stand out?', '[data-ds-all]'],
    ['Turn the views into motion', 'Open Make it move. Play the loop. Hold one step longer and watch for a clearer gesture. Save take preserves that timing for film or play.', '[data-ds-animate]'],
    ['Bring in the team', 'Open Visual development to see the artist for this study. Keep the useful details in your view notes. Sheet PNG includes your notes. The clean strip leaves them out.', '[data-ds-people]']
  ]);
  if (find('[data-look-studio]')) add('Set the visual direction', [
    ['Choose a technique', 'Start with shape and movement. Mix in a second style at a smaller weight. A future city can use ink, physical miniatures or realistic materials.', '[data-primary]'],
    ['Check a real frame', 'Open an image or clip on this device. Play the look, slow a movement or loop a section. Move the comparison line across the face or player target to see what vanishes in shadow. Pause for a detailed frame.', '[data-wipe]'],
    ['Check the light', 'Choose Check light. Try Grayscale at phone size, then Clipping. Select the edge of the subject to compare its brightness before and after. Try Reduce clipping, then compare the whole frame. Keep a change in your draft or add the readings to a brief.', '[data-light-review="color"]'],
    ['Pick a reference', 'Match a palette samples this frame or another image. Choose the swatch to change, then tap the reference. Try the palette on your own frame before saving.', '[data-find-colors]'],
    ['Explain what matters', 'Open Brief. Describe one detail the audience should notice and one thing to avoid. Only the written direction describes changes to acting and shapes.', '[data-pane="brief"]'],
    ['Keep an alternative', 'Save a version for comparison. Use for project chooses the direction for future work. Earlier versions remain available.', '[data-use]'],
    ['Direct the art team', 'Describe one subject and what should stand out. Keep the settings you want. Prepare the brief, review and send. Check for replies here to try the artists’ choices.', '[data-lk-ask] summary'],
    ['Choose a crew', 'Open Crew and pick the next job. Read each person’s task, then take the saved version into Canvas. Change the lead or the order before sending.', '[data-pane="crew"]']
  ]);
  if (find('[data-steam-review]')) add('Rehearse a Steam release', [
    ['Choose a promise', 'Write down one feeling and three connected actions. Compare your description to the first thing another player does.', '[data-step="idea"]'],
    ['Check the player’s experience', 'Separate development tools, player content made ahead of time and generation during play. Include translations. Review each source and safeguard.', '[data-step="inventory"]'],
    ['Limit the demo', 'Select a build and write the intended paths before comparing them. A file can hide an entire chapter inside it. Inspect the export too.', '[data-step="target"]'],
    ['Check the delivery', 'Save a review, then compare an installed copy using the SteamPipe kit. Save again to link a matching result. Log a clean launch separately from the update test.', '[data-step="record"], [data-commit], [data-review-snapshot]']]);
  const moon=find('.tour-intro form[action$="/moon"]');
  if(moon){
    const hint=moon.querySelector('[role=status]'),before=hint.textContent;
    moon.addEventListener('submit',event=>{
      hint.textContent=event.submitter?.formAction.endsWith('/tour/light')?
        'Preparing both mixes and two endings. Keep this tab open…':'Preparing the paper moon and both mixes…';
    });
    window.addEventListener('pageshow',()=>{
      hint.textContent=before;
    });
  }
  if (find('.tour-intro')) add('Try the studio', [
    ['Take the controls', 'Watch the ferry scene once. Then choose Watch & play and wait past the second bell. Notice when the timing becomes your decision.', '.tour-intro a[href="/studio/second-bell"]'],
    ['Change a game', 'Steer to the nearest raft. In Test and edit rescue, move just that raft. Play it again and check if you spot the crew sooner.', '.tour-intro form[action$="/rescue"] button'],
    ...(moon?[['Play the paper moon', 'Watch until the shadow opens its eye. Who gets the last light? Try both choices, then revise the words before approving a take.', '.tour-intro button[formaction$="/light"]']]:[]),
    ...(moon?[['Mix a short film', 'Play both versions of Thread of Hope. Switch to the snip alone, then back to the paper rustle. Change the thread level to hear a third version.', '.tour-intro form[action$="/moon"] button:not([formaction])']]:[]),
    ['Direct the courier', 'Check the courier’s landing. With local media tools, review all four shots and make a film cut. The sprite exercise lets you change the poses.', '.tour-intro form[action$="/wick"] button'],
    ...(find('.tour-intro button[formaction$="/chime"]')?[['Hear two cuts', 'Watch the light on the letter box. Choose Check another cut, replay each cue and listen for the first glass note. Which timing makes the box feel alive?', '.tour-intro button[formaction$="/chime"]']]:[]),
    ['Turn the page into a decision', 'Open A Borrowed Hour. Read the selected lines. Watch what Mara does, then play and choose for her. Use Direct the opening for a standalone film.', '.tour-intro form[action$="/hour"] button'],
    ['From shot to game', 'Look through the left window at frame 38. Play the shot, then choose Walk from here. Can you cross both doors? In Linked set you can draft a question for the crew.', '.tour-intro button[formaction$="/tide"]'],
    ['Choose your crew', 'Find a designer to make one change and a tester to check it. In tour mode you direct the work. Automatic assignments stay off.', '.tour-intro a[href="#organization"]'],
    ['Pitch the whole idea', 'Describe your audience, the experience you want and where you want them to play or watch. Keep the big ambition in your brief.', '#idea-brief']]);
  if (find('[data-dm-editor]')) add('Cut from film to play', [
    ['Choose the opening', 'Use one edited video or choose a source for each shot. The marked frame is the last picture before the choice.', '#movie summary'],
    ['Pick the right range', 'Count from zero at 24 frames per second. A repeated shot can use a different start. Sound stays off until you include it.', '.dm-slot select'],
    ['Screen it privately', 'Check your footage, then make a movie and try both outcomes. Watch once, skip once and listen for anything you want to keep private.', '[data-dm-check], [data-dm-make]']]);
  if (find('.sl-linked[data-joined]')) add('Watch, skip and take control', [
    ['Watch for the turn', 'Watch through the marked frame. The shot directions use the Director timeline. The scene waits for the player before a consequence can happen.', '[data-link-play], [data-link-return]'],
    ['Test the reminder', 'Return to the mark, skip the opening and try the other action. Look for the clue you need to choose.', '[data-link-skip], [data-link-retry]'],
    ['Compare with the page', 'Follow the citation to the chapter. Does the playable result preserve what the character knew at the moment of the choice?', '[data-linked-passage]']]);
  if (find('[data-wr-start]')) add('Invite the sequence readers', [
    ['Choose the part to test', 'Try neighboring beats for pace. Choose a story arc to follow a setup to a distant payoff. Choose a beat to move and check the connections before inviting anyone.', '[data-wr-span]'],
    ['Look between the beats', 'A reveal can depend on a quiet scene many chapters earlier. Check which moves preserve that setup, even if you leave its text out of the discussion.', '[data-wr-effects], [data-wr-count]'],
    ['Compare the advice', 'Check who receives the selected words. Each reader works alone before the lead compares the proposals. Try a move, undo it or save an alternative.', '[data-wr-preview]']
  ]);
  if (find('[data-outline]')) add('Try a different story order', [
    ['Start with a moment', 'Name what changes. A beat can be an idea or point to a particular chapter version.', '[data-ol-title]'],
    ['Follow a clue', 'Open Who knows what? Name the decision. Choose when a character and the audience learn the fact. Look for intentional surprises and clues the player could miss after Skip.', '[data-kn-desk] summary'],
    ['Test a reveal', 'Choose what needs to happen first. Move the reveal earlier and check what the audience can know.', '[data-ol-needs]'],
    ['Keep both paths', 'Save this order. From a saved outline, save an alternative and compare the two. This leaves all chapter approvals where they are.', '.ol-save button']]);
  if (find('[data-rc-desk]')) add('Try another order', [
    ['Choose one shot', 'Select the image that carries the scene and an intent. For a playable film, the return to control keeps the last shot in place.', '[data-rc-setup]'],
    ['Watch the difference', 'Try a new order, then switch between A and B. Turn on Stay on the same shot to compare what leads into it.', '[data-rc-orders]'],
    ['Invite the crew', 'Preview the brief. Pick the specialists you want to hear from. Try any of their orders without changing the original cut.', '#sequence-team'],
    ...(find('[data-rc-print]')?[['Check the sound', 'On a Bloodshot host, render A and B with the shot sound or extra tracks. Try the rate of your footage if the final frame falls outside a clip.', '[data-rc-print]']]:[]),
    ['Keep both versions', 'With B selected, give it a name. Keep extra tracks only if they still line up. Save the alternate as its own editable cut.', '[data-rc-save]']
  ]);
  if (find('[data-as-room]')) add('Make a rough cut', [
    ['Find a take','Choose a pinned video. Play it, pause where the action begins and use Start here. End here sets the first moment you want to leave out.','[data-as-file]'],
    ['Check the trim','Use Play trim to check the original sound. Add shot puts this piece at the end of your sequence. You can reuse a video with different times.','[data-as-add]'],
    ['See the order','Use the arrows beside a shot to change its place. Choose Edit, then Update shot or Cancel edit before watching the sequence.','[data-as-order]'],
    ['Keep your cut','Check the silent picture pass. Name your cut and choose a frame format before leaving the page. The source videos stay intact.','[data-as-title]']
  ]);
  if (find('[data-cs-home]')) add('Find your next shot', [
    ...(find('[data-cs-screen]')?[
      ['Watch the picture','Play the source trims silently or jump to a shot number. Use the slider to choose a moment. Open cut to change the actual edit.','[data-cs-seek]'],
      ...(find('[data-cs-job]')?[['Hear it or make it playable','Choose Title this moment, Balance the sound or Make a playable choice. Check the range in Bloodshot before rendering.','[data-cs-job="sound"]']]:[])
    ]:[]),
    ['Start a cut','If Assemble clips is available, use it to trim and arrange pinned videos. For an empty cut, name the cut and choose a frame format. You can add MP4 or WebM footage pinned in the Library.','#new-cut input'],
    ...(find('a[href$="/content/details/titles"]') ? [['Title a shot','Start with a short MP4 or open a title ZIP. Edit and download on this device. Pin a finished copy only when you want it in Studio.', 'a[href$="/content/details/titles"]']] : []),
    ...(find('a[href$="/content/details/print"]') ? [['Reopen a moving print','In Edit and release, Open print ZIP loads a project with the original clip and track. Use Pin artwork on a tracking host to start from footage.', 'a[href$="/content/details/print"]']] : []),
    ['Find a specialist','Search for a tool or department. Open the team link to review the lead, their specialists and the handoffs before starting work.','[data-cs-filter]']
  ]);
  if (find('[data-bs-open]')) add('Edit outside Studio', [
    ['Open an editable copy', 'Check the shot order and frame rate first. The ZIP includes the complete source files. Your original cut stays here.', '[data-bs-open]']
  ]);
  if (find('[data-watch]')) add('Hear a short edit', [
    ['Listen across the join', 'Pause near a picture change. Choose three seconds, center on the playhead and render a preview. Check the sound just before and after the change. The MP4 stays private.', '[data-watch] > summary']
  ]);
  if (find('[data-study]#bloodshot')) add('Learn from this specialist', [
    ['Try a Bloodshot study','Open the exercise. Test the advice on your own picture. Prepare a question to add your observation and review the destination before sending.','[data-study] > summary'],
    ['Change perspective','Open the next specialist in a new tab with the same frame numbers. Each person brings a different check. Your question and their answer stay here.','[data-study-next]']
  ]);
  if (find('[data-start-detail]')) add('Turn a video into a choice', [
    ['Choose a clue','Pin a video in the Library. Start with one shot where you can see the point of the choice. What changes if someone misses it?','[data-start-detail]']
  ]);
  if (find('#camera-team')) add('Try the camera crew’s ideas', [
    ['Ask a specialist','Pick the crew and review their question. They can judge measurements and propose a check. Only you see the footage.','#camera-team > summary'],
    ['Hear the answers','Review the mission. After it finishes, check for replies and choose one specialist.','[data-line-update]'],
    ['See what would change','Compare the two crops and watch them together. Apply the framing on this page or close the comparison.','[data-line-apply], [data-rf-apply]'],
    ['Keep your choice','Save a version when the movement works. Earlier versions keep their own framing and discussions.','[data-rf-keep]']
  ]);
  if (find('[data-pose-desk]')) add('Capture a performance', [
    ['Read a gesture','Play the practice wave. Follow the gold wrist as it changes direction. Step one pose at a time.','.gmp [data-play]'],
    ['Check which side leads','Actor left is their own left. Check the pose with the longer reach. Mirror take swaps the entire performance and keeps your original safe.','.gmp [data-reflect]'],
    ['Direct the movement','Let five specialists plan one gesture from a written brief. They can suggest a framing and a joint to check. You choose whether to try the settings.','.gmp [data-move-plan], .gmp [data-move-offer]:not([hidden]) summary'],
    ['Trace your own move','Use a steady clip of one performer, with room around the feet and fingertips. Trace a short section on this device.','.gmp [data-pick], .gmp [data-trace]'],
    ['Choose your section','Try crew settings before tracing. Restore my settings brings your start and timing back. The recording stays on this device.','.gmp [data-move-try]'],
    ['Fit in 3D','Start with Steady. Only the body points, directions and timing go to your Studio host. The picture and sound stay on this device.','.gmp [data-solve]'],
    ['Inspect the gesture','Check the joint suggested by rigging. Inspect jumps to the largest visible gap between that joint and the trace. Look at the picture before moving it.','.gmp [data-move-inspect]'],
    ['Check the match','Use Largest gap and compare the white rings with the original. Try Adjust a joint if the trace missed a hand. Fit the change to see the result.','.gmp [data-gap], .gmp [data-edit] summary'],
    ['Keep the performance','Pin the reviewed actor to use it in a scene or download the GLB with its movement. Use BVH for a compatible skeleton.','.gmp [data-export]'],
    ['Play the gesture','Pin your performance, then try it on a character. Switch game actor lets you compare the same move across the cast.','.gmp [data-game]']
  ]);
  if (find('[data-sky-panel]')) add('Light a room', [
    ['Place the sun','In Walk or Film, try Low sun and face a window. Turn until a pool of light lands on the actor’s mark.','[data-sky-panel] summary'],
    ['Check the shadows','Switch to a familiar light at the same frame. On a cloudy day, use exposure to judge the room without a direct beam.','[data-sky-compare], [data-sun]'],
    ['Take the light with you','Use Measured sky and save the plan. In the offline walk, hold a still and tap the sun to compare both looks.','[data-sky-controls]']
  ]);
  const lessonStages = new Map();
  function stageLesson(where, label, steps) {
    lessonStages.set(where, label);
    add(label, steps);
  }
  if (find('[data-watch-letters]')) stageLesson('[data-watch-letters][open]', 'Time a title', [
    ['Bring your words','Import a plain SRT or VTT timed from the first frame of this preview. Matching times keep your design. If the lines land on the wrong moment, choose Undo.', '[data-bt-import] > summary'],
    ['Try it on the picture','Pick a line and change its words. Try Cinema at the top if the actor’s hands are carrying the scene. The picture updates as you type.', '[data-bt-words]'],
    ['Leave a breath','Scrub to where the audience needs the words. Use −1 or +1 to move a single frame. Start here and End here include the frame you see. For a new title, stop in a gap and choose Add at playhead.', '[data-bt-frame]'],
    ['Let the words settle','Try Rise or Move closer on a title. Replay line shows the entrance. Jump to the still frame, then check how long the words hold. Still keeps the whole cue for reading.', '[data-bt-motion]'],
    ['Check at normal speed','Play through the whole line. If your eyes stay on the words through the next action, shorten them or give the line more time.', '[data-bt-play]'],
    ['Keep an action clear','Open Keep a detail visible and mark two corners around an important action. Include its whole movement. The local check covers the title and its backing. It can move the title without changing its words.', '[data-bt-protect] > summary'],
    ['Compare a second look','Ask the title team shows the reading measurements. Reserve space for the action. Save and review the assignment before running a connected handoff. Replay each option and keep a change only if it works.', '[data-bt-team] > summary'],
    ['Share a copy','Make captioned MP4 prints the letters on a new movie. Save SRT or VTT to let a viewer turn them off on the clean preview.', '[data-bt-render]'],
    ['Use the shot in Studio','After making the MP4, open Keep the captioned shot in Studio. Give the shot a title, then Pin to Library. The finished picture goes to your project. Open the pinned version to try a cut or follow a detail.', '[data-bt-library] > summary'],
    ...(find('[data-bt-cut]')?[['Return to your film','Open Subtitle the full cut. Compare the old and new words. Create subtitled cut keeps a separate copy with the saved mix. Timing is already on the cut clock.', '[data-bt-cut] > summary']]:[]),
    ['Keep editing','Prepare and download the title ZIP. It includes the unlettered movie and text. Reopen it in Content Studio under Edit and release.', '[data-bt-pack]']
  ]);
  if (find('[data-title-picker]')) stageLesson('[data-title-picker]', 'Start or reopen titles', [
    ...(find('[data-title-project]')?[['Use a project shot','Select a pinned MP4, then Open pinned shot. Check the version before adding more words. If the first titles are already visible, use the clean clip or the editable ZIP to replace them.', '[data-title-versions]']]:[]),
    ['Write on a shot','Choose a short MP4. Pause where the words should appear. Set the start and end, then play the line back.', '[data-title-source] input'],
    ['Bring the whole edit','Choose the private title ZIP. The clean picture lets you replace the words. If you already have a project open, save it first.', '[data-title-picker] input']
  ]);
  if (find('[data-print-empty]')) stageLesson('[data-print-empty]', 'Start a moving print', [
    ['Bring in a shot', 'Pin a version of your MP4 or WebM to this project in the Library. Return to Pin artwork and look for a seam that stays in view.', '[data-print-empty] a.action'],
    ['Plan with the crew', 'A costume on a moving character needs a mark the audience can read. Give the team the motif and what it means if someone answers.', '[data-qs-plan], [data-qs-back]']
  ]);
  if (find('[data-print-open]')) stageLesson('[data-print-picker]:not([hidden])', 'Open a print project', [
    ['Choose the editable ZIP', 'Pick the intact project you saved in GameBrain. The clean shot, track, print and endings open in this browser. You can change the art without tracking again.', '[data-print-picker] input'],
    ['Keep the original', 'Save a new project ZIP before you leave. An MP4 is a finished movie. For another edit you need the original ZIP.', '[data-su-package] summary']
  ]);
  if (find('[data-clip-start][data-artwork]')) stageLesson('[data-qs-form]:not([hidden])', 'Plan a moving print', [
    ['Choose your shot', 'Play a pinned clip and pause when a seam, crease or pattern is clear. A patch of one flat color gives the tracker little to follow.', '[data-qs-source]'],
    ...(find('[data-qs-plan]') ? [['Bring in the crew', 'Ask six specialists to plan the print and its consequences. Return here from the assignment to try their proposal.', '[data-qs-plan]']] : []),
    ...(find('[data-qs-try]') ? [
      ['Try the crew’s settings', 'Check the team notes. Try these settings applies the proposed timing and print. Restore my settings brings yours back.', '[data-qs-try]'],
      ['Choose the words separately', 'Check the action and both outcomes. Tick Bring these lines into the editor to use the wording you see. Your original assignment stays intact.', '[data-qs-words]']
    ] : []),
    ['Find an edge', 'Tap the picture or use the arrows to place the square. Hold Shift for larger steps. Keep the square on one surface.', '[data-qs-aim]'],
    ['Fit the patch', 'Change Area to follow until the square catches detail that moves with the fabric. Avoid a mix of costume and background.', '[data-qs-size]'],
    ['Listen before tracking', 'Keep the excerpt inside one shot. Choose whether to include clip sound. The same sound travels with the print.', '[data-qs-sound]'],
    ['Follow the fabric', 'Track the surface sends the selection to your Studio host. Bloodshot follows a grid forward and back from this frame.', '[data-qs-run]']
  ]);
  if (find('[data-surface]')) {
    const keepPrint = ['Keep an editable copy', 'Prepare and download a project ZIP before leaving. Keep it private. It includes the clean shot, your artwork, words and any endings with sound.', '[data-su-package] summary'];
    stageLesson('[data-su-film][open] [data-su-review]:not([hidden])', 'Keep a finished shot', [
      ['Review the printed movie', 'When the render finishes, play it here. Watch one corner of the artwork as the fabric turns. Listen for any sound that should stay private.', '[data-su-result]'],
      ['Take the film', 'Download MP4 keeps the printed shot as a linear movie. You can stop here for a film.', '[data-su-download]'],
      ['Keep editing the film', 'Give the shot a title and pin it to your project Library. Start a cut opens this whole clip in a new tab. You can trim it before adding it.', '[data-su-library] summary'],
      ['Invite the player in', 'Make the print playable adds a decision to visible ink. If that option is missing, check opacity and placement in the print editor.', '[data-su-choice]'],
      keepPrint,
      ['Return to the fabric', 'Back to print lets you adjust the design. During a render this button cancels the render.', '[data-su-close]']
    ]);
    stageLesson('[data-su-film][open] [data-su-game]:not([hidden])', 'Return control to the player', [
      ['Play the scene', 'The traveler waits while the movie is open. Try answering on the first visit, then let the moment pass on a second visit.', '[data-crossing-open], [data-su-game-scene] [data-press-start]'],
      ['Keep the decision', 'Skip an ending or continue after watching it. An answer leads to the lantern bridge. Passing opens a route by the river.', '[data-choice-skip], [data-choice-continue]'],
      ['Take control', 'Hold the right arrow or D to walk toward the tower and light three lanterns. A or the left arrow walks back. Try a different path with Play again.', '[data-crossing-right]'],
      ['Use your own game', 'Return to choices and prepare the game ZIP. The GameBrainFilm folder and the instructions in README.md show how to open the scene in another browser game.', '[data-su-game-back]']
    ]);
    stageLesson('[data-su-film][open] [data-su-writing]:not([hidden])', 'Make the print playable', [
      ['Ask one question', 'Give the audience a reason to touch the print. Try “Will you risk a signal?”', '[data-su-prompt]'],
      ['Name the action', 'Use a short verb on the button. Someone using a keyboard can answer while the button is active.', '[data-su-action]'],
      ['Time the choice', 'Drag to a frame and set the start or end there. Use longest stretch gives the player one continuous chance. Entire shot restores every chance without changing the movie.', '[data-su-opportunity] summary'],
      ['Make both decisions matter', 'Write what changes when someone answers, then what changes if they wait. Make each line work even if the ending is skipped.', '[data-su-found]'],
      ['Show the consequence', 'Each outcome can have its own shot. Add one or leave it as text. Check that the picture agrees with the words.', '[data-su-found-add]'],
      ['Rehearse both paths', 'Try answering first. Play again and let the moment pass. Check that the prompt makes sense on a small screen.', '[data-su-try]'],
      ['Check playability', 'Compare your attempts and inspect the frame with the least ink. You can save the counts for your QA team. Review and start the assignment in Workspace, then return here for advice.', '[data-su-drill] summary'],
      ['Try a game', 'Use the choice in a game opens a playable example. Prepare game HTML makes one file to play. Prepare game ZIP gives you the player for your own browser game.', '[data-su-browser] summary'],
      ['Take the scene to a game engine', 'Choose an engine, then Prepare engine ZIP. Your Studio host converts only the finished footage. Download and extract the folder. Open README.md to try the scene in your engine.', '[data-su-native]'],
      ['Save the playable movie', 'Prepare offline movie, then download the HTML. It includes the printed picture, words and any chosen endings and sound. Check rights before sharing.', '[data-su-save]'],
      keepPrint
    ]);
    stageLesson('[data-su-film][open] [data-su-picker]:not([hidden])', 'Choose an ending shot', [
      ['Find a reaction', 'Pick a pinned video for this outcome. If the list is empty, cancel and save your project before visiting the Library.', '[data-su-pin]'],
      ['Set the first frame', 'Pause the video and choose Start here, or enter a frame number. The first frame is zero.', '[data-su-from]'],
      ['Give the reaction time', 'End here includes the frame you see. Keep at least two frames and up to six seconds.', '[data-su-until]'],
      ['Choose sound for this ending', 'Silence can give a decision weight. To hear the source, choose Keep clip audio if present and listen to the prepared ending.', '[data-su-audio]'],
      ['Check the cut', 'Preview ending prepares just this excerpt. Watch for a stray frame from the following shot.', '[data-su-cut]'],
      ['Keep or adjust', 'Use this ending attaches it to the outcome. Change frames lets you try again. Cancel leaves the earlier version in place.', '[data-su-use]']
    ]);
    stageLesson('[data-su-film][open] [data-su-test]:not([hidden])', 'Play both outcomes', [
      ['Try the other path', 'Play the shot. After either choice, Play again takes you to the beginning. Opening this guide pauses playback.', '[data-press-start]'],
      ['Look for the ink', 'Pause or drag to a frame with visible ink. Tap the mark or use the action button. Transparent parts let a touch pass through.', '[data-press-time]'],
      ['Let it pass', 'Choose Let it pass or wait for the end of the shot. You should get the same result.', '[data-press-pass]'],
      ['Keep the consequence', 'With an ending attached, try Skip ending. Check that the words still describe what happened.', '[data-press-skip]'],
      ['Make a change', 'Return to edit the question, wording or endings. Save the playable file when both decisions feel clear.', '[data-su-revise]']
    ]);
    stageLesson('[data-su-sketch]:not([hidden]), [data-su-cover][open]:not([hidden])', 'Keep an object in front', [
      ['Catch the first crossing', 'Pause on the first frame where the object crosses the print. Draw an outline or hide the whole print. A single key protects just one frame.', '[data-su-draw], [data-su-time]'],
      ['Trace the edge', 'Tap around the object in order and finish the outline. Use three to 24 corners. Avoid crossing lines. With a keyboard, use the arrows and Enter for each point.', '[data-su-picture]'],
      ['Follow the motion', 'Move to the last frame you need. Drag inside the dashed guide to move it. Drag a corner to reshape it. Set key here holds the same shape. The outline changes smoothly between keys.', '[data-su-pin-cover], [data-su-time]'],
      ['Check the middle', 'Play the shot with this panel closed. Add a key wherever the outline slips. Undo change reverses your last adjustment.', '[data-su-cover] summary'],
      ['Protect the choice', 'A covered part of the print ignores taps. Check the playable shot on a covered frame. Save an editable ZIP to keep the foreground for later.', '[data-su-package] summary']
    ]);
    stageLesson('[data-surface]:not([hidden])', 'Check the print', [
      ['Follow a seam', 'Show the grid and play the shot. Watch one crossing against a seam or stone. If it slides, try a different patch or reference frame.', '[data-su-grid]'],
      ['Check the gaps', 'Red on the strip means the track broke. The print hides there. First gap jumps to the first missing frame when there is one.', '[data-su-gap]'],
      ['Compare with the original', 'Switch Original on and off at a fold. Look for hands or objects that should pass in front of the artwork.', '[data-su-original]'],
      ['Keep an object in front', 'Does the print cover a hand or prop? Pause at the crossing. Draw an outline and set keys to keep the foreground clear.', '[data-su-cover] summary'],
      ['Choose the mark', 'Compare the star, swift and tide at the size people will see them. Keep a recognizable outline.', '[data-su-preset]'],
      ['Try your own art', 'Choose a PNG with a transparent background. Keep it under 4 MiB and at most 2,048 pixels per side. It stays in this browser.', '[data-su-file]'],
      ['Let the light through', 'Use Surface light to carry shadows through the ink. Adjust opacity if the fabric should show through.', '[data-su-shade]'],
      keepPrint,
      ['Make the movie', 'Make printed MP4 renders the design with your selected sound. The grid and Original switch only affect this preview. Next you can add a playable choice.', '[data-su-movie]']
    ]);
  }
  if (find('[data-mv]')) add('Compare three paths', [
    ['Try the same detail','Choose Compare three paths and pick a textured part of the picture. The host checks the same clip three times.','[data-qs-method], [data-dt-method]'],
    ['Spot drift','Scrub to a turn. Choose A, B and C at the same frame. Does the ring stay on the subject or slip onto the background?','[data-mv-cards]'],
    ['Check the gaps','Each bar shows where a match was found. Jump to a disagreement or play through the gaps. The longest track may be wrong.','[data-mv-jump], [data-mv-play]'],
    ['Take one path','Use the path that follows your subject. You can repair individual frames before saving.','[data-mv-use]']
  ]);
  if (find('[data-crop-setup]')) add('Make the framing playable', [
    ['Choose the clue','Use the original story when available, work from the camera marks or place your own ring. Look at the longest stretch to see how long a player can act.','.rf-start fieldset'],
    ['Check the crop','Use Next gap to see what happens when the subject leaves the picture. Place a new pin only if the clue is visible.','[data-dt-gap]'],
    ['Time the choice','Keep the start and end on frames when a player has time to react. Full shot restores the positions beyond that range.','[data-dt-start]'],
    ['Watch both outcomes','Tap the clue once, then try again and let the shot pass. Save to keep a separate version in Playable details.','[data-dt-try]']
  ]);
  if (find('[data-rf-shelf]')) add('Revisit camera takes', [
    ['Pick a take','Open a saved take to see its source and framing. You can return to any earlier version and try a different crop from there.','[data-rf-shelf] > summary']
  ]);
  if (find('[data-rf]')) add('Reframe a shot', [
    ...(find('[data-qs-aim]')?[
      ['Find the subject','Start with a pinned clip. Play it and tap the detail you want to follow. Include sound here if you might want it in the final movie.','[data-qs-aim]'],
      ['Make a starting path','Hold here gives you a starting position. Bloodshot can also try to follow a moving detail. Pick a tight patch with clear edges.','[data-qs-run]']
    ]:[]),
    ['Choose the shape','Compare the box on the source with the clean picture. Place a runner on the left to leave more room in front of them.','[data-rf-ratio]'],
    ['Direct a pan','If the tracking breaks up, choose Ease between my pins. Pause and tap the original on two different frames. Play to check the move.','[data-rf-camera]'],
    ['Keep the camera','Name the take and save it. Open its history to try a change from any earlier version. All those options share the same clip.','[data-rf-keep]'],
    ['Keep the result','Render a clean movie, watch it, then download the MP4 or pin it to the Library for another cut.','[data-rf-make], [data-rf-save]'],
    ['Turn it into a game','Start a playable detail from the saved version. The camera can move through a gap. The clue needs a position of its own.','[data-rf-scene], [data-rf-play]']
  ]);
  if (find('[data-clip-start]') && !find('[data-rf], [data-artwork]')) add('Make a playable shot', [
    ['Find your moment','Pick the exact take you want. Move the playhead until the clue is clear.','[data-qs-source]'],
    ['Place the ring','Tap the picture or use the arrows. A clear edge is easier to track than a flat patch of sky.','[data-qs-aim]'],
    ['Decide how it moves','Hold here starts with a stationary ring. You can pin a path by hand later. With Bloodshot enabled, try following the patch automatically.','[data-qs-method]'],
    ['Set the pace','Keep enough time to notice the detail and act. Choose whether to keep the sound. Check that the excerpt stays in one shot.','[data-qs-window]'],
    ['Look for drift','Prepare the shot, then scrub the path. Pause and tap where the ring belongs to correct one frame.','[data-qs-run], [data-dt-frame]'],
    ['Give the choice a consequence','Write both outcomes and try catching the ring. Play again and let it pass. After saving you can film both endings.','[data-dt-prompt]']
  ]);
  if (find('[data-detail-load]')) add('Revisit a playable detail', [
    ['Try different consequences','Open the team below your saved choice. Compare a sound test on the saved version, ask for a playtest check, or include the three saved lines for alternate endings. Try a reply on your path before you borrow a line. The choice is yours.','[data-line-team] > summary'],
    ['Watch the path','Check the target at slow points and quick changes in direction. Reset frame returns to the original estimate at that moment.','[data-dt] > summary'],
    ['Time the reveal','Move to the first moment that should count, then use Start here. Set End here at the last. Full shot restores the path outside those frames.','[data-dt-start]'],
    ['Try each ending','Tap the ring once. Replay and let it pass. What should change for the viewer who spotted the detail?','[data-dt-try]'],
    ['Keep the alternative','Save a new version and open its history. You can go back and change the first version in a different way.','[data-dt-keep]'],
    ['Film both endings','Open the saved version. Pick two finished clips to show what changes when the viewer spots the detail.','[data-film-both]']
  ]);
  if (find('[data-film-desk]')) add('Film both endings', [
    ['Make the choice visible','Find the moving detail in the opening. That is the moment when your audience can act.','.gbc-opening'],
    ['Show the consequence','Compare the two clips. Without reading either line, can you tell what changed?','.gbc-outcomes'],
    ['Try both paths','Tap the ring on your first play. This time try waiting. Pause and scrub if you need a closer look.','[data-film-play]'],
    ['Take it with you','Choose the single file for a short movie. Use the browser ZIP to connect the result to your game.','.gbc-summary']
  ]);
  if (find('[data-film-cues]')) add('Subtitle a film', [
    ['Check the clock','Open a subtitle file or screen test. The first moment of this cut is zero. Check the last cue against the length of the cut.', '[data-film-cues] > summary'],
    ['Review the words','Compare the proposed lines with your draft. Use in caption form fills the editor. Undo import restores your earlier text until you type or save.', '[data-film-cues] [data-accept], [data-film-cues]'],
    ['Save the track','Set the label and language, then choose Save captions. Download SRT or WebVTT to take the words and timing to another editor.', '#captions textarea[name=cues]']
  ]);
  if (find('[data-bloodshot]')) add('Edit in Bloodshot', [
    ['Find the cut', 'Select a shot number and check its opening and final frame. The monitor uses the original clip. Added voices and cues play in the exported edit.', '[data-bs-deck]'],
    ...(find('[data-watch]')?[['Time an action to sound', 'Select Find sound cues and render. Open Balance the mix to hear a different level. Jump to a sharp rise, hear it in context and mark a frame. Use Make this frame playable to place a ring and write two outcomes. Prepare timing project takes the preview and markers to Bloodshot, Blender and game engines. Save before changing the range.', '[data-watch] > summary']]:[]),
    ...(find('[data-watch]')?[['Check the picture and sound', 'Open Ask about this frame. Inspect five frames and listen to the short mix. Include the measured gap only if it matches the action you care about.', '[data-study-picker] > summary']]:[]),
    ...(find('[data-watch]')?[['Add titles and captions', 'Render a preview, then open Titles and captions. Write a line or use the saved track. Change the style and set the first and last frame. Save a movie or a separate subtitle file.', '[data-watch-type]']]:[]),
    ...(find('[data-watch]')?[['Make a moving clue', 'Inspect a frame, then open Follow a detail. Pick a textured patch and check where the ring goes. It disappears at gaps. Pin corrections and try the scene. Save it in Studio to edit later or download the private HTML.', '[data-study-picker] > summary']]:[]),
    ...(find('[data-dt-method] [value="surface"]') ? [['Print on fabric or scenery','Inspect a frame, then open Follow a detail. For Motion, choose Pin artwork to fabric or scenery. Put the square over an edge on the surface and track it.', '[data-dt-method], [data-study-picker] > summary']] : []),
    ...(find('[data-bs-camera]')?[['Revisit a room movie', 'Choose a shot filmed in a room. Open saved camera returns to its saved movie. Open this frame in Film, then try Walk from here. Near frame means you are comparing two different frame rates.', '[data-bs-room], [data-bs-deck]']]:[]),
    ...(find('[data-pair-room]')?[['From film to a set', 'Use Compare two frames with your view in B. Open Match B in a room under the split, choose the same set and open original B. In the new tab, mark a detail on the set, then its twin in the shot. Use points at different depths and leave one to check the result.', '[data-pair] > summary']]:[]),
    ...(find('[data-pair]')?[['Compare two frames', 'Pick a cut or set A and B from the monitor. Drag the split. Find a still patch of wall. Choose Adjust B to try saved colors or match the light. Full look adds ink, glow, grain and pixel size. Open B in Look Studio to build a new look. Compare four looks in Review in motion. Render original to check B across looks. Use on B brings the displayed alternative to the frame. Keep this shot in the project pins the adjusted movie to your Library. After saving, choose Refresh colors to see new versions.', '[data-pair] > summary']]:[]),
    ['Ask about this frame', 'Choose a craft question. Use current frame refreshes the numbers. Open a specialist to read the check and prepare a question with just the shot and timing.', '[data-study-picker] > summary'],
    ['Compare two edits', 'Choose the edited JSON under Compare an edited Bloodshot project. Look at both versions on the same frame. Keep the change in a separate cut only if it helps.', '[data-br-desk] summary'],
    ['Check the tracks', 'Choose whether separate sound files and captions should travel. Check rights and any private material outside the trims.', '.bs-package form'],
    ['Open the project', 'Extract the ZIP and keep cut.json next to the media folder. Run the validate command in the included guide before rendering.', '[data-bs-get]']
  ]);
  if (find('[data-jt]')) add('Shape the cuts', [
    ['Choose a change of shot', 'Pick the two clips that share a cut. Check the direction of a look or gesture in the last and first images.', '[data-jt-choose]'],
    ['Change one side first', 'Try ending one frame earlier, then three. Find the last moment when the action is still clear.', '[data-jt-step]'],
    ['Hear and see the difference', 'Play the edit, then switch to the original. This quick check uses clip sound only. Render the new cut to check the final mix.', '[data-jt-after]'],
    ['Bring in the crew', 'Save a rehearsal to keep the entire edit. Choose a single change of shot for the crew, protect either side and share only the observation they need.', '[data-jt-invite] > summary'],
    ...(find('[data-jt-ab]')?[['Watch two timings', 'Choose a team reply. A uses the saved rehearsal and B changes that join. Play or export both, then try B on the timeline. Undo keeps the choice reversible.', '[data-jt-ab] > summary']]:[]),
    ...(find('[data-jt-try]')?[['Compare the suggestions', 'Each timing is a hypothesis. Try it, play the rehearsal for comparison and undo if the reaction feels rushed.', '[data-jt-try]']]:[]),
    ['Keep both versions', 'Give the edit a name. A new cut leaves the first one intact. Check the caption and sound timing after shortening it.', '[data-jt-title]']
  ]);
  if (find('[data-sq]')) add('Review a film sequence', [
    ['Find a gap', 'The numbers follow your saved script. Open lines without a board to direct the missing action. A shot board alone means the team has a plan.', '.sq-gaps, .sq-part, .sq-scenes article'],
    ...(find('[data-sq-pick]')?[
      ['Compare deliveries', 'Pick one movie for each passage. Tap a picture to play just that movie. Watch selection plays the chosen scenes in script order.', '[data-sq-preview]'],
      ['Decide where to cut', 'Keep each movie together to edit a long section. Split movies into shots to trim each angle. Either way the original footage stays intact.', '[data-sq-split]']
    ]:[['Bring in footage', 'Rehearse a board or stage a performance in 3D. Save the movie in this project and return here.', '.sq-board, #assemble']])
  ]);
  if (find('[data-edition-script]')) add('Take passages into a screenplay', [
    ['Choose your sources', 'Only chapter versions approved for adaptation can become scenes. Check sources shows where a different version is in use.', '[data-edition-script] nav'],
    ['Find a moment', 'Step through short passages. Highlight a smaller part if only a few words matter. Add scene keeps this exact occurrence.', '[data-es-source]'],
    ['Keep the author’s words', 'Keep the passage as a reference, or choose to copy it as action. Save the draft, then write each scene in the screenplay editor.', '[data-es-draft]']]);
  else if (find('[data-breakdown]')) add('Break down a script', [
    ['Check one scene', 'Open an asset’s scenes. Follow its link back to the saved screenplay and verify who should use it.', '[data-breakdown] [data-entries] summary, [data-breakdown] .sb-key summary'],
    ['Keep the page clean', 'Codes inside private notes are optional here. Use notes for wardrobe and voice direction that should stay off the exported script.', '[data-toggle-notes]'],
    ['Find unplanned work', 'Choose Needs attention. Check the existing variant and pin before commissioning another file.', '[data-breakdown] [data-show]']]);
  else if (find('[data-screenplay]')) add('Write for the screen', [
    ['Name the moment', 'Write where we are and the time of day. Try an interior at dusk or an exterior at dawn.', '[data-sc-heading]'],
    ['Start from action', 'Describe something we can see. For dialogue, type @ and the speaker’s name, then put their words on a new line.', '[data-sc-body]'],
    ['Mark a costume or voice', 'Search Mark assets by name or state. Pick each scene that needs it. Codes stay in private notes. Choose Follow the latest only if a future correction should change this plan.', '[data-sc-mark-assets]'],
    ['Read it back', 'Preview this scene, then read the entire script. Private notes and source links stay off the page.', '[data-screenplay] [data-mode=scene]'],
    ['Keep your version', 'Save a draft or an alternative before choosing a version for production. Your chapter remains intact.', '[data-sc-save], [data-sc-fork]']]);
  if (find('[data-passage-progress]')) add('Follow a passage into production', [
    ['Verify the source', 'Check the chapter version and line. A later draft keeps its own approval. Ask the writing room to work on the selected passage.', '[data-passage-progress] blockquote'],
    ['Try the moment', 'Watch a shot or try a choice. Check the clue again after skipping the opening. The crew links let you review the assignments before sending.', '[data-passage-progress] .pg-jump'],
    ['Check the edition', 'Play a saved revision before asking the review council. A release keeps the exact version it used.', '[data-passage-progress] #editions']]);
  if (find('[data-story-finder]')) add('Track a detail across the story', [
    ['Look for a repeated detail', 'Try a name or a short phrase. Search uses the words you entered, ignoring case. Add earlier versions to see what changed.', '[data-story-finder] input[type=search]'],
    ['Follow a source', 'A chapter can have an approved version and a newer draft. Check the label. The link opens the original occurrence in another tab.', '[data-sf-kind] a, [data-story-finder] select']]);
  if (find('[data-ct-peer]')) add('Get a second opinion', [
    ['Pick one suggestion', 'Compare the direction first. The other specialist can check the method alone or read the exact suggestion and both lines if you include them.', '.ct-proposed[open] [data-ct-peer], .ct-proposed summary'],
    ['Compare both viewpoints', 'Follow Second opinion back here. Try either direction, undo or write your own. A second view cannot approve the first.', '.ct-second .ct-stance, .ct-second a, #connection']]);
  if (find('[data-ct-connection]')) add('Test a story connection', [
    ['Choose the question', 'The team can suggest a check without any story text. In Canvas, include both guidance lines to focus the team on a detail from your own words.', '.ct-ask, #connection'],
    ['Keep the last word', 'Try one suggestion in a new draft. Undo it or edit freely. Using the new version as guidance is a separate choice.', '[data-ct-try], [data-ct-answer], #connection']]);
  if (find('[data-ct-together]')) add('Review linked changes', [
    ['Start with the cause', 'Compare your new motive with the one in use. Select the first clue you want to carry forward. You can leave other links paused.', '[data-ct-include]:enabled'],
    ['Follow the effect', 'Read the proposed clue and payoff in order. Keep the earlier wording or revise it. Private notes and the exact pinned passage stay with each link.', '[data-ct-line-editor]:not([hidden]) textarea, [data-ct-impact]'],
    ['Make the decision', 'Review each change before you use the versions together. Earlier wording stays in the history. These selections never rewrite a chapter.', '[data-ct-confirm]:not([hidden]), [data-ct-check]']]);
  if (find('[data-look]')) add('Notice a question or a possible answer', [
    ['Choose the version', 'Try an outline, approved chapters or the latest drafts. Use a single chapter to compare with earlier words.', '.lk-find'],
    ['Read before deciding', 'A repeated word might lead to a clue. Read it in context. Creating a draft leaves every earlier choice in place.', '[data-found-passage], #found']]);
  if (find('[data-qp]')) add('Check what the audience knows', [
    ['Plant one question', 'Name what the audience wants to know. Save it and choose Use as guidance. You can still change your mind later.', '.qp-new a'],
    ['Check each format', 'A novel can explain the clue while the film leaves it open. Follow one question to a payoff or mark it as a deliberate mystery.', '[data-qp-row], .qp-tabs'],
    ['Try a different order', 'Pick saved outlines to see when the payoff appears. Link both moments to exact passages for the order check.', '.qp-tools summary']]);
  if (find('[data-ct]')) add('Keep the story consistent', [
    ['Write one constraint', 'Try a voice note, a motive or something the viewpoint character cannot know. A source passage is optional. Private notes stay outside the invitation.', '[data-ct-edit] textarea[name=guidance], .ct-detail h2'],
    ['Pick the working version', 'Save a draft. Use as guidance makes it available for a future request. You decide which references to include separately for each team.', '[data-ct-decide], [data-ct-save], .ct-history summary'],
    ['Follow the consequence', 'Link a clue to a motive, then add a payoff to the clue. Check again shows earlier links affected by a change. Read the original words before replacing them.', '[data-ct-filter], [name=follows]']]);
  if (find('[data-director-player]')) add('Review a decision in time', [
    ['Watch the cut', 'Play through the change. Does the sound arrive before or after your eye finds the new subject?', '[data-dr-play]'],
    ['Find the frame', 'Move one frame at a time with the arrow keys on the timeline. A shot can appear twice. Choose the right appearance.', '[data-dr-frame]'],
    ['Keep the original', 'Start a draft and move the playhead. Your draft stays anchored. Copy the words and approve the timing in Director before leaving.', '[data-dr-mark], [data-dr-editor]']]);
  else if (find('[data-director-home]')) add('Bring a sequence into Studio', [
    ['Try the lift', 'The same wide shot appears twice. Watch for the moment the doors move on the return.', '[data-dr-example]'],
    ['Keep the footage separate', 'Use a sequence of approved text cues. Bring footage into your own storyboard later.', '[name=sequence]']]);
  else if (find('[data-ending-movie]') && !find('[data-ending-invite]')) add('Make one movie', [
    ['Watch the path', 'Check the opening and the ending. Choosing an action and doing nothing can lead to the same clip.', '.outcome-review'],
    ['Choose the pause', 'Try 0 frames for an immediate cut. Try 24 to leave a second for the audience to anticipate the consequence.', '[data-ending-movie] summary'],
    ['Review the result', 'The MP4 plays without buttons. The ZIP adds optional story text. Check spoken lines and sound cues separately before sharing.', '[data-ending-movie]']
  ]);
  else if (find('[data-ending-invite]')) add('Try a different ending', [
    ['Revisit the moment', 'Check which choice played. If the film chose for you, wait for the timer when testing the change.', '.outcome-review'],
    ['Direct this path', 'A new tab keeps your direction beside the three shots. The film crew sees only what you put in its brief and confirm.', '[data-ending-invite] a'],
    ['Compare the new cut', 'When you’ve saved a new playable movie, return to this note. Choose the new revision and the corresponding path. Judge one change at a time.', '.outcome-review [name=candidate]']
  ]);
  else if (find('[data-source-desk]')) add('Rehearse the saved movie', [
    ['Compare the endings', 'Play once with unlimited time. Restart, skip the opening and try the other action. Then turn the timer back on and wait.', '.saved-movie .web-player'],
    ['Keep the right path', 'The timer and a button can lead to the same picture. Use Note this path for the ending you just played. Reload to clear the checklist.', '.saved-movie .practice-cue'],
    ['Go back to the source', 'This link leads to the exact cut or take. A new approval or a missing pin takes you back to the original writing. The saved movie stays here.', '[data-source-desk] a']
  ]);
  else if (find('[data-three-films]')) add('Try both endings', [
    ['Take your time', 'Opening Guide pauses the movie. During the five-second choice, it gives you unlimited time. Uncheck the box to restart the timer.', '[data-three-films] .play-settings'],
    ['Let someone point', 'At the choice, put A and B on two things the viewer can see. Try the picture and the buttons. Which lets you act without rereading?', '[data-place-actions] button'],
    ['Revisit a shot', 'Change one sound or replace a shot in a new tab. The current rehearsal stays here while you compare.', '[data-film-sources] summary'],
    ['Review your scene', 'Open the author review to keep working with these three films. A rehearsal alone never approves a take or creates a revision.', '[data-three-films] footer a']
  ]);
  else if (find('[data-chapter-cut]')) add('When the player takes over', [
    ['Check the last picture', 'Watch the opening. Has the audience seen the detail they need to make a choice?', '[data-chapter-cut] video'],
    ['Compare two timings', 'Replay both from the same starting picture. Does the extra moment help you catch the clue? Choose the held frame to return to your notes.', '[data-both]'],
    ['Try a shorter path', 'Compare the spoken line with the reminder after Skip. Can you still name what you risk losing?', '[data-cut-path=skip]'],
    ['Follow the choice', 'Try both choices, then open What changes later? Run the timer once without choosing. The timer stays off here until you try it.', '[data-choose-cut=left]'],
    ...(find('[data-select-endings]')?[['Use two films', 'Direct A or B from the choice you approved. Make a rehearsal for each path, then choose those films here. Can you tell what changed as shot 3 starts?', '[data-select-endings] summary']]:[]),
    ['Ask about this frame', 'The editor, sound designer, gameplay designer and continuity specialist can each give you a test. Review the draft first. Only include dialogue if you want them to read it.', '[data-ask-cut]'],
    ['Keep the cut', 'Make a private revision. Try both outcomes, then wait five seconds on a third run to check the scripted ending.', '[data-print-movie] button, [data-chapter-cut] aside a.action']
  ]);
  else if (find('[data-held-frame]')) add('Keep the handoff', [
    ['Check the moment', 'Go back to the held frame after you try another timing. The last number counts frames from the start of this shot.', '[data-seek-held]'],
    ['Prepare both parts', 'Review the scene and make a rehearsal in separate tabs. Come back here and choose Check again. You can bookmark this private page.', '[data-prepare-actions]'],
    ['Watch the handoff', 'Choose the exact movie to keep. Check the last picture and the choices together before making a playable cut.', '[data-open-cut], .ms-pass-list a']
  ]);
  else if (find('[data-passage-compare]')) add('One passage in different forms', [
    ['Pick a detail', 'Look for a detail in the passage that changes what the reader knows. Can you find it in the adaptation?', '[data-view=read]'],
    ...(find('[data-view=watch]')?[['Watch for a change', find('[data-example-film="clock"]')?
      'In Watch, jump to shot 3. Compare frames 183, 199 and 204. Who moves first, Mara or the key? Show directions here lets you check the script.':
      find('[data-example-film="pier"]')?
      'In Watch, jump to shot 3. Move seven frames forward. Look at the shoes when the engine stops. What do you know now?':
      find('[data-try-cut]')?
      'Try Take control here just before the clue appears. Use Back to film and try again just after. When does the choice make sense?':
      'Pause just before the important detail appears. What would someone expect to see next?', '[data-view=watch]']]:[]),
    ...(find('[data-blocks]')?[['Check the take', 'Read what stopped the rehearsal. Open the saved take and revise the scene there.', '[data-view=play]']]:
      find('[data-view=play]')?[['Try the other choice', 'Play once. Play again and skip the opening. Reach the later consequence on both paths to compare them.', '[data-view=play]']]:[])]);
  else if (find('.ms-aloud')) add('Hear your draft', [
    ['Choose a voice', 'In Direct, use one narrator or add voices. Match a previous voice can recall a role from your film or game. Choose who speaks each line.', '[data-na-direct]'],
    ['Check the section', 'Read the lines in this section before you record. For a shorter selection, return to the chapter and highlight just the words you want to hear.', '[data-na-back]'],
    ['Listen again', 'In Listen, open the mission for approval or progress. Refresh when it finishes. Choose a line and use Find in chapter to return to those words.', '[data-na-listen]'],
    ['Join a longer reading', 'Use Assemble to look for matching recordings across this draft. Fill a gap or try an earlier take for a single line. Play your selection before downloading it.', '[data-na-assemble]'],
    ['Keep a listening copy', 'After every line finishes, open Listen offline and choose the pause. The file contains all the spoken lines in this reading.', '[data-na-listen]']]);
  else if (find('[data-book-form]')) add('Make a reading copy', [
    ['Choose your draft', 'Pick a version beside each chapter and use Add. You can include an earlier draft without changing the version used for the film or game.', '#available'],
    ['Set the order', 'Use Earlier and Later to place the chapters. Remove leaves the draft in your manuscript.', '#in-copy'],
    ['Preview before downloading', 'Check your title and byline. Leave the author blank if you prefer to read anonymously.', '[data-book-form] button[type=submit]']]);
  else if (find('.ms-book .ms-edition')) add('Read a saved edition', [
    ['Check the versions', 'Open a chapter or compare it with the newest draft. This edition keeps its order and text even after a rewrite.', '[data-preview-text]'],
    ['Compare two editions', 'When you have more than one edition, choose another here. Look for a chapter added, omitted or moved, then compare the actual words.', '.ms-edition'],
    ['Try a new order', 'Make another edition starts with the same chapters. Rearrange or replace a draft, preview and save. Every earlier edition stays available.', '.ms-book-check form[method=post]']]);
  else if (find('[data-preview-text]')) add('Check your reading copy', [
    ['Read a chapter', 'Open each title to check the text. Change selection brings back this order and these exact versions.', '[data-preview-text]'],
    ['Keep the order', 'Save a private edition to return to these chapter versions after you revise. Choose Saved editions on the Reading copy page to find it.', '.ms-book-check form'],
    ['Choose a format', 'Use EPUB in a reading app or HTML in a browser. Keep the file private. It includes the complete text you chose.', '.ms-book-check form']]);
  else if (find('[data-book-pitch]')) add('Plan with the team', [
    ['Choose formats', 'Pick the formats you want to try together. Choose Just my words to describe a different mix.', '[data-book-pitch] select'],
    ['Give the team a decision', 'Describe what someone wants and what they stand to lose. The whole chapter stays private. Only type what the team can use.', '[data-book-pitch] textarea'],
    ['Read the brief together', 'Save your pitch here. Review the plan and ask for a discussion when you are ready. You can return to your draft at any time.', '[data-book-pitch] button[type=submit]']
  ]);
  else if (find('[data-impact-review]')) add('Check an adaptation', [
    ['Look at the same words', 'Read the sentence around the marked words. Even a perfect match can mean something else if the speaker or the setting changed.', '.mi-quotes'],
    ['Check the film or game', 'Open the work from this selection. Can a viewer see the important detail? Can a player find it after skipping the opening?', '[data-screen-source]'],
    ['Keep control', 'Return to the chapter when you are ready. Reviewing a passage leaves the current approval and every adaptation intact.', '.ms-heading a']]);
  else if (find('[data-edition-map]')) add('Follow a book into production', [
    ['Check the source', 'A book edition can use a different version from the source you approved for film or play. Check source highlights missing approvals and differences.', '.mp-filter'],
    ['Follow one selection', 'Open a chapter. Compare versions, follow the exact words into production or try the film and playable scene together. The chapter number comes from this edition.', '.mp-list']]);
  else if (find('[data-chapter-map]')) add('Follow a chapter', [
    ['Find the source', 'A newer draft can sit beside an approved version while you keep writing. Filter by Newer draft to see which chapters have both.', '.mp-filter'],
    ['Look for a changed source', 'An earlier approval stays with the film or game that used it. Reopening the original words lets you judge whether that adaptation still works.', '.mp-list [data-chapter]'],
    ['Compare the same moment', 'Open a chapter and choose a passage. Read, watch and play appears when a board and scene use the same passage under the same approval.', '[data-chapter][open] [data-chapter-compare]']]);
  else if (find('[data-beat-desk]')) add('From beat to chapter', [
    ['Choose what to reveal', 'Start with the saved beat. Let the writers see nearby events only if they help. An unchecked ending stays private.', '#writing-room summary'],
    ['Review the invitation', 'Read the selected beats and guidance, then check each model. Writers get a common plan before the critic and editor compare their work.', '[data-wr-preview], [data-wr-package] summary'],
    ['Keep your words', 'Write here or add a proposal and edit it. Save the draft and outline together, then approve the chapter separately when you are ready.', '[data-beat-save] textarea']]);
  else if (find('[data-draft-desk]')) add('Direct the writing room', [
    ['Select the passage', 'Highlight up to 1,500 characters in a saved draft and choose For team. You can include a separate whole-project rule and selected continuity references.', '[data-team-excerpt]'],
    ...(find('[data-wr-continue]')?[['Finish a discussion', 'Keep the replies that came through. Check which roles and models would run next before continuing.', '[data-wr-continue]']]:[]),
    ['Invite different perspectives', 'Choose two to four writers. Check the words and models in the invitation. The critic compares their drafts. The editor suggests a combination.', '[data-wr-preview], [data-wr-package] summary'],
    ['Make your own edit', find('[data-one]')?'Try a suggestion in the selected passage and undo it before trying another. If you have changed the draft, add the suggestion at the end to keep those edits.':'Add the words you like from either draft or a team proposal. Edit them yourself and save a new private version.', '#your-draft textarea[name=body]']]);
  else if (find('[data-manuscript] [data-compose]')) add('Write a private chapter', [
    ...(find('[data-file-desk]')?[['Already have a chapter?', 'Open a local text or Markdown file. Select a passage, add it to the draft and check your words before saving.', '[data-file-desk] summary']]:[]),
    ['Begin with a decision', 'Try a moment when someone can do one of two things. Let the reader see what is at stake.', '[name=body]'],
    ['Keep a draft', 'Save your prose. You choose separately when to make a version available for adaptation.', '[data-compose] button[type=submit]']]);
  else if (find('[data-rework]')) add('Rework an adaptation', [
    ['Choose the new words', 'Read the lines on each side of a match, then choose Use this match. If the wording changed, browse by paragraph or highlight a passage in the approved chapter.', '[data-rematch]'],
    ...(find('[data-reel-open]')?[['Try the timing', 'Start with the three original shots. Preview the final cut after changing one picture, sound cue or duration. Previous footage and reviews stay on the old board.', '[data-reel-open]']]:[]),
    ['Keep the original', 'Save a separate board or a new take. Use Chapter map to check the film and game point to the same words in this approval.', '[data-adapt] button[type=submit]']]);
  else if (find('[data-manuscript] [data-adapt] input[name=parent]')) add('Check the new source', [
    ['Choose a passage', 'Select the moment in this version that should guide the existing scene.', '[data-body]'],
    ['Read both passages', 'Compare what the character knew. Do they still have a reason to make each choice?', '[data-adapt] input[name=parent] ~ h3'],
    ['Keep the previous take', 'Save another take. Check the scene against its new source and revise the lines before approving again.', '[data-adapt] button[type=submit]']]);
  else if (find('[data-adapt] [data-reel-open]')) add('Direct a film from a chapter', [
    ['Start with the passage', 'Choose the exact words you want to film. What should someone understand from the pictures?', '[data-body]'],
    ['Give each shot a job', 'Try a place, a change and a reaction. Use silence or a sound to connect them.', '[name=picture1]'],
    ['Check the timing', 'At 24 frames a second, twelve extra frames give someone half a second more to notice a detail. Try it before you save.', '[data-reel-open]']]);
  else if (find('[data-manuscript] [data-adapt]')) add('From page to play', [
    ['Choose a passage', 'Highlight a moment in the chapter or use the paragraph buttons. Check the excerpt before continuing.', '[data-body]'],
    ['Invite the crew', 'Give the six specialists one thing to protect. Check who receives your words, then try their suggestions in empty fields. Your book stays intact.', '[data-crew] summary'],
    ['Plant one clue', 'Write just enough for someone who skips the opening. Keep private motives out of the captions.', '[name=clue]'],
    ['Follow both paths', 'Try changing what the player can do later. Choose one outcome for the film, then test both in Story lab.', '[name=film]']]);
  else if (find('[data-manuscript]')) add('Choose the adaptation source', [
    ['Read this version', 'What has to stay true in every adaptation? Keep a note of anything the audience should only learn later.', '[data-body]'],
    ...(find('[data-plan-book]')?[['Ask the team to help', 'Write a separate pitch for the leads in this project. You can explore a book, film and game together while the chapter is still a draft.', '[data-plan-book]']]:[]),
    ['Approve a version', 'Use this chapter as a private source for a film and game. A new draft leaves that source intact until you approve the change.', '.ms-decision button']]);
  else if (find('[data-join]')) add('Make two films playable', [
    ['Choose your cuts', 'Select a pinned rehearsal of each path. Use one frame shape for both.', '[data-join-form]'],
    ['Find the decision', 'Check the last opening frame. Try Skip and use the same two choices. The viewer should still know what is at stake.', '[data-join-review]'],
    ['Test the turn', 'Look at the first reaction after each choice. Try See payoff to jump ahead to the later consequence.', '.jf-branch'],
    ['Screen the movie', 'The finished player has sound. Try both paths and wait once to see which one plays automatically.', '[data-print-movie], [data-join-saved]']]);
  else if (find('[data-short-form]')) add('Direct a short film', [
    ...(find('[data-canvas-lines]')?[['Try the selected lines', 'Place a line into a picture or sound. Try one line per shot if you have several. Preview the timing before asking the film crew for a different cut.', '[data-canvas-lines]']]:[]),
    ...(find('[data-sound-check] summary')?[['Hear both timings', 'Use one pinned effect on two copies of your ending. A starts on the cut. B rounds your delay to a frame. Switch at the same picture and listen for what changed.', '[data-sound-check] summary']]:[]),
    ...(find('[data-ending-review]')?[['Work from the note', 'A timer and a choice can reach the same shot. Check which one your note belongs to. Try one change in the pictures below. The note stays private when you prepare a brief.', '[data-ending-review]']]:[]),
    ...(find('[data-ending-source]')?[['Show the consequence', 'Try each action as a picture. Shot 3 shows the consequence. You can give the film crew these three pictures and the approved outcome for this path.', '[data-ending-source]']]:[]),
    ['Find the turn', 'Let the first shot pose a question. Use the second to change what the first picture means.', '[name=picture1]'],
    ['Let it land', 'Write the image we should leave with. Try ending on a detail from the first shot.', '[name=picture3]'],
    ...(find('[data-choice-source]')?[['Keep one path', 'Compare the opening, action and later consequence. Review the exact brief and models before sending. Your short film gets its own storyboard.', '[data-choice-source]']]:[
    ['Ask the film crew', 'You can ask six people for a different cut. Type a brief or copy two pictures. Try their timing before you fill anything.', '[data-short-form] [data-crew] > summary']]),
    ['Watch the cut', 'Play the three shots. If you spot the clue too early, add frames to shot 1. Each second takes 24 frames.', '[data-short-monitor] [data-film-play]'],
    ['Keep the timing', 'Save a private storyboard. Open Shot timing from version one to add footage and make an MP4.', '[data-short-form] [type=submit]']]);
  else if (find('[data-desk] [data-lines]')) add('Rehearse your idea', [
    ...(find('[data-canvas-lines]')?[['Try a suggestion in play', 'Place a line in the opening or the clue. Give the player two ways to act on it and a different result for each. A draft crew brief stays here until you send it.', '[data-canvas-lines]']]:[]),
    ['Start with the cost', 'Make the last line of the previous scene visible here. Try a new choice that only exists because of that ending.', '[data-previous-choice]'],
    ['Invite the crew', 'The character line is private. Include it if useful, then prepare and edit the brief. Nothing is sent until you ask.', '[data-include-character]'],
    ['Try two lines', 'Read, watch and play the same opening. Reveal the second line when you feel ready. Try that timing in the cut, then copy the two lines if they work.', '[data-look-open]'],
    ['Build a choice', 'With both lines on the desk, prepare a brief. Six specialists can suggest two actions and their cost. Compare your opening with the proposal under Full scene.', '[data-cue-brief]'],
    ['Find the moment', 'Name something a camera can show. A detail that changes what the player believes makes a good clue.', '[name=opening]'],
    ['Try the opposite', 'Give each action a different consequence. Which ending should someone see if they only watch?', '[name=left]'],
    ...(find('[data-fixed-turn]')?[['Decide what stays', 'Use What must the crew keep? to copy both actions, the two world changes or both pairs. Check the copied brief. Only sending gives the crew your selected words.', '[data-fixed-turn] summary']]:[]),
    ['Check the handoff', 'Open What survives the choice? and try Start after Skip. Is the cost clear from the clue and one line? Check both paths before saving.', '[data-continuity] summary']]);
  else if (find('[data-lab] [data-example]')) add('Walk into a film', [
    ['See the director’s cut', 'Watch Mara’s choice. When do you first suspect the price of winding the clock?', '[data-begin="film"]'],
    ['Take control', 'Play, then skip the opening. Drag to look and use the pad to move. Try the other action. You can choose it even without walking.', '[data-begin="play"]'],
    ['Make it yours', 'Save an editable copy to change the story, select another layout or move the decision to a new camera mark.', '[data-keep-example]']]);
  else if (find('[data-lab] [data-scene-form]')) add('Write a playable scene', [
    ['Compare a moment', 'Choose a moment and edit its wording. Switch between the saved take and My draft to compare the same moment, even if the timing changed.', '[data-compare-cue]'],
    ['Try a suggestion', 'Highlight just the words you want in a scene note. Try selected words puts them in your draft. You can undo the selection before saving.', '[data-borrow]'],
    ['Pick a reason', 'Interview your character. Start with what they need, what they know and what they cannot bring themselves to say.', '[data-actor] summary'],
    ['Keep a clue', 'Give the player a reason to hesitate. Write two different consequences, then decide which one belongs in the film.', '[name="clue"]'],
    ['Try it both ways', 'Try changes, choose Play and skip the opening. Can you still decide what to do? Save a proposal to compare the results.', '[data-preview]']]);
  else if (find('[data-transition]')) add('Read across the cut', [
    ['Compare the last and first lines', 'Play the cut. Use the slider to find the first frame of the new scene. Try After Skip and see which facts you lose.', '[data-run-cut]'],
    ['Ask about one action', 'The crew starts with timing. Review the selected lines in Canvas if you want the specialists to read them. A private observation stays on Canvas.', '[data-ask-transition]'],
    ['Try your own line', 'Change just the opening. Switch between Approved and My line. Keeping a proposal leaves your earlier versions intact.', '[data-opening-form] textarea']]);
  else if (find('[data-morning]')) add('Four endings', [
    ['Take the other boat', 'Watch the original cut, then play. Try winding the clock and look at the coat hooks the next morning.', '[data-play-story]'],
    ['Compare two films', 'Finish both choices. Watch my choices repeats your route as a film. Watch film returns to the original cut.', '[data-story-run]'],
    ['Look behind the scene', 'Open Inside the scene to pause. Try a writing exercise in an editable copy or continue watching.', '[data-lessons]']]);
  else if (find('[data-first-reader]')) add('First reader', [
    ['Try it yourself', 'Compare the same decision after watching and after Skip. Try this check beside a specialist’s reply opens the saved scene.', '[data-open-rehearsal]'],
    ['Compare one line', 'In rehearsal, open Try a different line. Alternate between Approved and My line. Saving starts a new proposal for you to review.', '[data-open-rehearsal]'],
    ['Bring a question', 'Prepare a different test for each specialist. Canvas shows the questions and any lines you choose to include before sending.', '[data-ask-reading]'],
    ['Return to the same reader', 'Use Reader notes on a Canvas reply to open this exact discussion. Check the original edition before changing the scene.', '#reader-notes'],
    ['Review the whole story', 'A reader can keep the excerpt and every ending they see. Replay this version before inviting anyone.', '.cue-heading a'],
    ['Give one person a turn', 'Open a separate guest browser. The first person to start gets the rest of the 15 minutes. You can close the link here.', '[data-first-reader] section + section'],
    ['Learn from one moment', 'Read the note alongside the original version. If the choice was unclear, skip the opening and check which clues survive.', '#responses']]);
  else if (find('a[href$="/first-reader"]')) add('Read, watch and play', [
    ['Switch viewpoints', 'Watch the film, then choose Play story. Return to the passage at the decision and check what you expected to happen.', 'iframe.web-player'],
    ['Ask one reader', 'First reader creates a private link for the selected excerpt and all endings. Your reader can leave without sharing a note.', 'a[href$="/first-reader"]']]);
  else if (find('[data-route-review]')) add('Your route film', [
    ['Check the cut', 'Select a shot to pause on its first frame. Check the last payoff against the next opening.', '[data-film-frame]'],
    ['Keep the timing', 'Download the movie and captions together. Both use the same 24 frames per second.', 'a[href*="?captions="]'],
    ['Open the sets', 'Download the Blender film to adjust a camera or caption in a separate copy. Your saved movie stays in the Library.', '[data-route-blender]'],
    ['Try another edit', 'Make a separate storyboard with the shots already trimmed. Experiment there without changing the original scenes.', '[data-route-place], [data-route-board]']]);
  else if (find('[data-story-paths]')) add('What happens next?', [
    ['Follow a decision', 'Watch follows the scene marked Film and game. Play lets you choose. Compare the first decision with the world you enter next.', '[data-story-run]'],
    ['Watch your choices', 'Finish the story in Play. Watch my choices turns that route into a film for this tab. Watch film still follows the original cut.', '[data-watch-route]'],
    ['Invite a reader', 'Open the passage and check every word. You can save a separate private version that lets a reader watch the same scene or choose a different ending.', '[data-reading-path]'],
    ['Make one ending a film', 'Choose a route or finish a playthrough and select Use my choices. Check the actions before you make the film.', '[data-route-film]'],
    ['Edit the chosen ending', 'Stage the sets on this route and download the Blender film. In Film.blend, mute channel 2 to see if the pictures tell the story without words.', '[data-route-blender]'],
    ['Let the audience choose', 'Render the playable movie to let viewers pick their way through the footage. Try waiting at both choices, then play again with unlimited time.', '[data-path-movie]'],
    ['Build on the story', 'Try Play.html in the Three.js download. For the other engines, stage each set first. Follow README.md in your download to change one ending and test every path.', '[data-path-engines]'],
    ['Read across the cut', 'Choose an approved scene after one action. Read its first line next to the earlier ending. Could both be true?', '[data-path-form] select'],
    ['Write what follows', 'Start from one action and its result. Write the next scene yourself or prepare a short brief for the scene crew.', '[data-write-next]'],
    ['Ask the crew', 'Choose the action that worries you. You can replay its transition, compare lines and bring the crew’s notes back here.', '[data-test-transition]'],
    ['Keep this version', 'Save the browser version, then download its offline HTML to check both routes. Sharing has a separate review.', '[data-path-build], [data-path-saved]']]);
  else if (find('[data-lab]')) add('Follow the choice', [
    ['Act it out', 'Use Act out this choice in 3D, then Try a choice. Watch for the clue. Restart and take control immediately. Does the reminder tell you enough to decide?', '[data-stage-choice]'],
    ['Connect scenes', 'What happens next? lets you follow each action into another approved scene. Try both paths before sharing the browser version.', '[data-connect-story]'],
    ['Return to the choice', 'Read the consequence and the new opening together. After approval, Preview this path lets you try the two scenes.', '[data-continued-from]'],
    ['Screen both endings', 'Pick each response once. Try Skip to choice. Does the clue still make sense? Wait five seconds on another run to check the film ending.', '.sl-movie'],
    ['Play in Godot', 'Download the approved walkable cut. Import project.godot and press F5. Watch the film, then choose Play and skip the opening to test the other ending.', '[data-engine-cut] summary'],
    ['Edit in Three.js', 'Open Play.html to see the original. Change rightLater in the project copy, then try the second choice. The included guide walks you through running your edit.', '[data-three-cut] summary'],
    ['Try it in Unity', 'In Unity Hub open the project folder, then choose GameBrain → Open Playable Scene. Press Play. Use P, K and 1 or 2 to check both endings against Play.html.', '[data-unity-cut] summary'],
    ['Try it in Unreal', 'Open Play.html first. Then follow README.md to build the Unreal editor target and assemble the set. Walk through a doorway and try both choices before packaging.', '[data-unreal-cut] summary'],
    ['Test the handoff', 'Watch the film, then play the scene twice. Skip the opening on your second play. Can you still spot the clue?', '[data-theater]:not([hidden]) [data-begin="play"], [data-edit], [data-changed]'],
    ['Trace the result', 'Compare what changed in the world and what happened later. Ask the scene team for a second opinion on Canvas.', '[data-checks]'],
    ['Stage the choice', 'Pick three marks. The first is where you take control. The two others are where each action leads. Watch, skip and walk the same room.', '[data-direct] summary'],
    ['Keep the final say', 'Use Author review to decide what holds. Explain any exception. An approved take can become a storyboard or a playable download.', '#review']]);
  if (find('[data-launch-clip]')) add('Make a launch clip', [
    ['Show one idea', 'Start with a question. The second shot needs one number a viewer can check. End with one invitation. Compare those three shots without sound first.', '[data-mg-go="1"]'],
    ['Let the number settle', 'Jump to the middle shot. Give the viewer a beat to understand the number before you ask for anything. Check the type in the vertical layout too.', '[data-mg-go="2"]'],
    ['Listen once', 'Turn on the score and play the clip. Does the last sound help the invitation land? Approve only what you checked. A private render also saves silent shots to use again.', '[data-mg-sound]']]);
  if (find('[data-follow-shot]') && find('#stage-settings[data-draft]')) add('Try the two shots', [
    ['Start with the first cut', 'The lead suggested two ways in. Play first cut tries them together with silent stand-ins. Read the direction below each shot. What do you notice first?', '[data-original]'],
    ['Make room for one detail', 'Give the first shot another second. Will viewers have time to see the detail that changes how they read the next shot?', '#stage-settings [name=seconds0]'],
    ['Compare the timing', 'Play my edit uses your latest shots and settings. Try both cuts. Which gets the point across sooner?', '.stage-controls [data-edit]'],
    ['Keep your version', 'Save private storyboard keeps your fields even if you just watched the first cut. It leaves your chapter and release plan alone.', '.stage-monitor [data-next] button']]);
  if (find('[data-extend-cut]')) add('Finish with a third shot', [
    ['Find the change', 'Play your edit. What can we see at the end that we could not see at the start?', '.stage-controls [data-edit]'],
    ['Carry the cut forward', 'Add a third shot opens your current words, frame shape and shot lengths in a new tab. Use the last image to show the change. Saving there creates a separate storyboard.', '[data-extend-cut] button']]);
  if (find('[data-shot-review]')) add('Read a cut', [
    ['Check the source clock', 'Study the main picture before edits. If Studio planned this film, compare the known shot times with a pass based only on the picture.', '[data-shot-list], [data-window] summary'],
    ['Watch one join', 'Pick a shot after the opening. Check the change in brightness, the subject’s eyes and the direction of movement. You decide whether the camera moved.', '[data-motion], [data-run-scan]'],
    ['Try less time', 'Look at the proposed outgoing and incoming frames. Check each word across the cut. Save a separate edit and render both to hear what changed.', '[data-trim]:not([hidden]), [data-join]']]);
  if (find('[data-auditions]')) add('Test two characters', [
    ['Find the listener', 'The light diamond is you. Move near the operator, then back to the middle. Each actor only hears you within the distance you set.', '[data-walk]'],
    ['Cut a line short', 'Ask for a green light and press Interrupt before the line finishes. The lamp should stay red. Try again, then ring for departure.', '[data-ask-signal="first"]'],
    ['Change the reading', 'Cast two project characters or save this pair. Choose a different recording for each line. Lose audio tests the written backup.', '[data-cast-fields], [data-cast-crew]']]);
  if (find('[data-fs-cut-check]')) add('Check a camera cut', [
    ['Read the movement', 'After you have two shots, choose Check a cut. The left picture ends one shot. The right starts the next. Show marks to follow the performers and a prop.', '[data-fs-cut-check]'],
    ['Land the reaction', 'Try a frame earlier. The two shots trade one frame while the voices stay in place. Choose Use and play to hear the join, or close to keep your current timing.', '[data-fs-cut-check]']]);
  if (find('[data-opening-check]')) add('Test an opening', [
    ['Look once', 'Try the first two seconds muted. Name what moved or changed and predict the next shot. If you only remember the title, try leading with the action.', '[data-opening-check]'],
    ['Compare the sound', 'Replay with sound if the clip has it. Notice whether the picture still makes sense on its own. Write down the detail you missed before asking the trailer team for two alternatives.', '[data-opening-check]']]);
  if (find('[data-trailer-edit]')) add('Cut a trailer', [
    ['Find the action', 'Play to the moment just before the decision. Set the start, find the result and set the end. Check both with Play range.', '.pt-monitor'],
    ['Make one promise', 'Write a question the footage can answer. Choose Hook beside Play to see the card. Use an invitation that works today.', '.pt-edit'],
    ['Check the sound', 'Most browser playtests are silent. Try a score, then use a short voice take. Type one line for the whole range or give each cue a time.', '[name=sound]']]);
  else if (find('[data-trailer]')) add('Finish the trailer', [
    ['Keep the action clear', 'Check the invitation, treatment of sound and total length. A second shot should leave the key move visible.', '.pt-list'],
    ['Share deliberately', 'The MP4 stays private in Library. Preview it in an announcement and check which captions will appear before you publish.', '#watch']]);
  if (find('[data-flight-plan]')) add('Place the ground', [
    ['Select a camera', 'Choose a pinned camera instead of entering an origin by hand. Set tile width and the number of columns and rows. The map opens after the grid settings.', '[name=cameraVersion]'],
    ['Choose the focus', 'Open Place terrain under the shot. Follow a frame or choose a landmark. Center moves the grid. Fit adjusts width to include your focus and the flight.', '[data-flight-plan] summary, [name=cameraVersion]'],
    ['Review the bounds', 'Check the footprint and coverage. Undo placement keeps the previous edges. A download sends the requested area to the elevation provider only when you submit.', '[data-flight-report], [name=span]']]);
  if (find('[data-earth-preview]')) add('Find a landmark in your shot', [
    ['Bring the camera', 'In Earth Studio, export 3D Tracking Data with the camera and track points. Choose Global if you are unsure where the local axes start. Pick the JSON to see the path on this device.', '[data-earth-file]'],
    ['Find the moment', 'Move the frame slider to follow the flight. Choose a landmark and try Best framing. Check the real shot for walls or hills between the camera and your point.', '[data-earth-best], [data-earth-frame], [data-earth-file]'],
    ['Build the set', 'With Blender connected, keep the scene and its tracking file in Library. Use independent elevation and building data for the set.', '[data-earth-preview] .action, [data-earth-file]']]);
  if (find('[data-splats] [data-link-survey]')) add('Build from a scan', [
    ['Use all the levels', 'In Build an editable room, choose Connect the floors. Check where the lift stops appear on the plans. A new staircase is a design choice.', '[data-to-room] summary']]);
  if (find('[data-splats] [data-trail]')) add('Make a scan playable', [
    ['Walk every leg', 'Make a pass at player height, draw any walls and check each turn. A wall crossing or a path beyond the walking area needs an edit. Approve the picture after watching it.', '[data-verdict]'],
    ['Clue the next angle', 'Under Find the shot, write a clue for each camera mark after the first. Play in a new tab. Face mark aims you toward the spot. Match angle helps with the last turn.', '[data-trail]'],
    ...(find('[data-scan-build]') ? [[
      'Ask for a playtest', 'Name a private revision and choose Save game to Canvas. Have someone try your first clue without help. A game gets its own review before release.', '[data-scan-build]'
    ]] : []),
    ['Take it offline', 'Review the credit and rights. The portable game includes the display points and your route. Open the HTML in a WebGL 2 browser and try walking from a film frame.', '[data-trail]']]);
  if (find('[data-splats] [data-mix]')) add('Check the sound', [
    ['Compare the mix', 'Listen with picture. Try the dry room, then compare the gallery. Make sure the foot rhythm and echoes fit the camera.', '[data-mix] [data-audition]'],
    ['Keep a mix', 'Listen all the way through. A new setting needs another listen. Check the mix before keeping the recording.', '[data-mix] [data-create], [data-mix] [data-wav]']]);
  else if (find('[data-splats] [data-film-output]')) add('Inspect the camera film', [
    ['Check a stop', 'Use the stop buttons under the finished movie. Does the framing match the saved view? Check sound in motion too.', '[data-film-frame]'],
    ['Make a different version', 'Save a copy of this camera pass to make another mix. Use Edit recording for trims and other footage.', '[data-film-output] a']]);
  else if (find('[data-ll] [data-film-output]')) add('Check a camera cut', [
    ['Look for the tower', 'Play the last shot. Does the rise make the view easier to read? Jump back to the bend and watch the change again.', '[data-film-frame="228"]'],
    ['Keep the camera plan', 'Place the four shots on a board to retain the camera directions and trims. For a timing change, edit the recording and use Studio plan to find the shots.', '[data-place-film] button, [data-film-output] a']]);
  else if (find('[data-ll] [data-print-film]')) add('Film the walk', [
    ['Inspect the full set', 'Turn off Blockout. Watch all four shots. The movie will include the score even with preview sound off.', '[data-view=film]'],
    ['Save the movie', 'Your Studio computer makes the MP4. Keep this page open until the movie appears. The game and the engine kit stay separate.', '[data-print-film] button']]);
  else if (find('[data-reel] [data-film-output]')) add('Review the three shots', [
    ...(find('.ms-moon')?[['Hear the paper', 'Start both movies at frame 0. Mix B drops the first sound. Make a softer version and compare it with the original.', '.ms-moon [data-soften]']]:[]),
    ['Compare the cuts', 'Jump to each cut. Does the third picture change how you understand the first?', '[data-film-frame]:nth-child(3)'],
    ...(find('[data-reel-listen]')?[['Compare sound', 'Switch mixes at the same frame. Replay the change. Take both mixes offline to get a listener’s frame note. Open the file with A and B in the same order. Close to return to your draft.', '[data-compare-sound]']]:[]),
    ['Keep the timing', 'Placing the shots creates a new board version. For very short shots or a board with edits, work on the movie as one recording.', '[data-film-output] form button, [data-film-output] a[href*="/content/recordings"], [data-film-output] a']]);
  else if (find('[data-reel] [data-print-film]')) add('Screen a rehearsal', [
    ['Choose a picture', 'Start with written directions. Pin a still or video from the Library to this project, then select it here.', '[name=still1]'],
    ['Find the first frame', 'Scrub a clip and choose Start here. With enough footage in shot 1, Fill shots 2 and 3 continues the take. Choose sound for each shot.', '[data-clip-trim]:not([hidden]) [data-start-here], [data-print-film] details summary'],
    ['Place one sound', 'Choose a pinned sound. Count from zero within the shot. If it starts at F120, frame 7 puts your effect at F127. The MP4 plays the mix.', '[data-reel-fx] > summary'],
    ['Save a private movie', 'Leave this page open while Studio checks the frames. Change a picture, its timing or its sound to save another pass.', '[data-print-film] button[type=submit]']]);
  else if (find('[data-film-output]')) add('Review the film', [
    ['Check the handoff', 'Play the reaction shot. Does the audience see a consequence, and does it match the film choice?', '[data-film-frame]:nth-child(3)'],
    ['Make an edit', 'Edit the recording to change pacing. Placing the shots on the storyboard keeps the original directions on version 1.', '[data-place-film] button, [data-film-output] a[href*="/content/recordings"], [data-film-output] a']]);
  else if(find('[data-print-film]')) add('Make a film', [
    ['Choose the ending', 'Play the film from start to finish. Check which decision the character makes and who sees the result.', '[data-begin="film"]'],
    ['Send it to your host', 'Render a private movie on the Studio computer. Leave this page open. The film keeps the captions and score. The playable file includes both paths.', '[data-print-film] button']]);
  if (find('.rm[data-compare]')) add('Check one change', [
    ['Match the views', 'Slide between both views. Select Highlight or Plan to find a small object. Inspect a film frame from the same position.', '[data-show="split"]'],
    ['Circle a detail', 'Choose Mark this view. Circle the edge of the door and pick Player clearance. Save the drawing. The team can use the region and measurements. Your picture and note stay private.', '[data-pen], [data-palette]'],
    ['Ask the crew', 'The link beside a saved drawing prepares a question about that area. The crew link near the decision asks about both versions. Check the draft and crew before sending.', '[data-mark-crew][href], [data-layout-crew]'],
    ['Keep or dismiss', 'Check the route and compare both versions before saving a new revision. You can restore its source while that revision is current.', '[data-choice]']]);
  if (find('[data-workshop]')) add('Try a block edit', [
    ['Open a new passage', 'Choose Cut and a brush width of 15. Leave ground protection on. Tap low on a wall, then tap above the opening for headroom. Undo restores a cut.', '[data-tool="cut"]'],
    ['Walk through', 'Choose Walk. Drag to look and hold the arrows to move. Check whether your opening clears the top of the view and both shoulders.', '#walk'],
    ['Check the same edit twice', 'Test speed rebuilds every section and then just the neighbors. Inspect the six stills before judging frame times.', '[data-tab="test"]'],
    ['Keep this version', 'Save to the project in Studio, then ask the crew or render the saved orbit as a private MP4. Save also offers editable HTML, VOX and PNG.', '#save']]);
  if (find('[data-route-editor]')) add('Direct a route', [
    ['Try a move', 'Play the automatic climb, change the landing and set a lens. The frame slider holds on a moment so you can compare the view.', '.lw-preview'],
    ['Take control', 'Pause when the exit first comes into view. Choose Take control. Release the controls and check that the picture stays still. Walk a few steps. Back to shot returns to the same frame without saving.', '#walk-now, [data-route-editor] #cut'],
    ['Record your own', 'Record my walk starts from the selected landing. Walk, turn and stop at the image you want a player to find. Undo recording brings back the last move.', '[data-route-editor] #record'],
    ['Keep the camera move', 'Save this route at 24 frames a second. Changing the lens or light creates a new take when you save again.', '[data-route-editor] #keep'],
    ['Make a movie', 'Render a saved route in silence or with footsteps. Pause to draw a frame note or match that moment in 3D. Save again after changing the light to compare the two films.', '[data-walk-film]'],
    ['Compare a look', 'Change the lens or light on a saved route. Drag the divider. Try Walk saved look and Walk new look from the same picture. Which one makes the first step clearer? Return to the shot before saving.', '#look-wipe, [data-route-editor] #light'],
    ['Ask about this moment', 'Pause a saved route. Ask the location team to check a lens, lighting, the way through or the moment you take control. The team receives measurements only.', '[data-picture-crew]'],
    ['Keep a working scene', 'Open this set in another editor saves one ZIP. Use Film in the Godot project and choose Walk here on any picture. You can also edit levels in Blender or take the models to your engine.', '[data-set-kit]'],
    ['Give someone the camera', 'Use a saved route for a game on Canvas. The player can follow the marks, match the last shot or take control while watching. Review all the geometry before making a copy.', '[data-walk-game]']]);
  if (find('[data-location-editor]')&&!find('[data-route-editor]')) add('Connect floors', [
    ...(find('[data-survey-draft]') ? [
      ['Keep the same position', 'The scan supplies the spacing. Tap a plan to move the gold stairs on both levels. Blue rings show where the scan used a lift.', '[data-survey]'],
      ['Check the copy', 'Use Walk in 3D to test each flight. Saving makes one private room per level. You can then edit the estimates in Rooms.', '[data-survey-draft] [data-agree]']
    ] : [['Pick your floors', 'Use a saved plan on both levels or choose two different ones. To start from scratch, open Rooms and save a large rectangle with the Room tool. Refresh plans when you return.', '[data-location-editor] [data-refresh]']]),
    ['Line up the stairs', 'Tap a clear area on each plan. The gold centres meet. Keep both dashed landing areas inside their rooms. Fit stairs tries a few lengths and directions.', '.fl-drawings'],
    ['Measure a floor', 'Floor spacing includes walls and any ceiling. The length runs along the floor. If the flight is too steep, make it longer or find a larger room.', '.fl-main [data-section]'],
    ['Walk both ways', 'Choose Walk in 3D. Try the steps, then turn around or start at the top. Take control during a moving shot to check the view. A third floor needs space for a different flight.', '.fl-tools [data-walk]'],
    ['Keep this arrangement', 'Save the location and choose Direct a route to film a path or let a player follow it. To change a floor, edit the source in Rooms and pick the new version here.', '.fl-main [data-save]']]);
  if (find('[data-rooms]')) add('Walk the set', [
    ['Read the plan', 'Open Plan. Tap opposite corners to draw a room. Place a door on a wall and set Start in front of it. Trace only a plan you can use.', '[data-mode="plan"]'],
    ['Try the opening', 'Switch to Walk. Drag to look and use the arrows or WASD to move. A person needs 56 cm of width and 1.8 m of headroom here. Glass stops movement.', '[data-mode="walk"]'],
    ['Stage a shot', 'In Walk add a camera mark at each end of your move. Open Film to play it. Try the blockout at the same frame as the furnished set.', '[data-mode="film"]'],
    ['Change one width', 'Select a door, window or furnishing. Try 10% wider, compare the results and ask your specialists. A local preview can run without an account.', '[data-tests] summary'],
    ['Keep a version', 'Save the plan and its marks together. The tracing image stays in your private Library. Saving a layout does not prove it matches a real building.', '[data-rooms] [data-save]'],
    ['Direct a change', 'In Film, tap a furnishing to hold the shot. Try 15 cm east, 10 cm north, 15° left. The move applies throughout the set. Compare your frame, check the doors and decide whether to keep it.', '[data-rooms] [data-direct] summary, [data-rooms] [data-mode="film"]'],
    ['Walk through a doorway', 'Try Connect two spaces on the front door of The Tide Room. Match Lantern court and inspect the arrow. Play the crossing, take control, then undo or save a new layout.', '[data-link-tools] summary'],
    ['Check the view back', 'With an aligned photo model, open Film and check both directions. Inspect the shortest bar and step into the view. Save a shot list before taking more photos. Compare the same frames after the next solve.', '[data-mode="film"]'],
    ['Match two photo models', 'Fit a floor and a measured distance for each model. Save both layouts with the same doorway. Match them and select Line up both photo models. Look back for gaps and compare the view with Geometry.', '[data-link-tools] summary'],
    ['Make a movie', 'In Film, choose Make a movie. Try Score with footsteps. Save the MP4, pause at the door and step a frame at a time. Open that frame in Film to walk from it, or ask the crew to check the handoff.', '[data-rooms] [data-engine] summary'],
    ['Change blocks', 'Open Block workshop to build a separate island, cut a wall, walk through it and compare performance. Keep block edits in your project or take an editable HTML copy offline.', '[data-block-tools] summary'],
    ['Share the set', 'Select Linked set for Blender. Ask the crew to plan one change. Open Inspect.html to find the part, edit its file and reopen Stage.blend at the same frame.', '[data-rooms] [data-engine] summary'],
    ['Bring a prop back', 'In the linked set, select one furnishing in Props.blend and move it in Object Mode. Export a GLB with Selected Objects and Custom Properties on. Bring back a prop compares the placement. Try a frame from Inspect.html.', '[data-prop-open], [data-rooms] [data-engine] summary'],
    ['Try another screen', 'Choose Playable page for one offline file, Engine kit for Godot or GLB, or OpenUSD for Unreal and film tools. Compare a doorway at the same camera mark. Review any scan before sharing.', '[data-rooms] [data-engine] summary']]);
  if (find('[data-camera-dialog]')) {
    stageLesson('[data-camera-dialog][open] [data-camera-team][open]', 'Ask the camera crew', [
      ['Give them a purpose','Choose Set up a shot to judge the composition. For a return to play, think about where the player will stand and what they see first.', '[data-camera-purpose]'],
      ['Show the problem','Choose Deep shadows if you lose a corner in the dark. Read what the crew receives. It includes the fit errors and your choices. The picture and the positions of your marks stay out of the assignment.', '[data-camera-concern]'],
      ['Invite the specialists','Save the assignment and keep this window open. Open the assignment to review the five jobs and authorize the handoff. Saving alone starts no agents.', '[data-camera-ask], [data-camera-assignment]'],
      ['Compare their view','After the handoff, check for advice. Try their view, then choose My view to compare. The camera stays where it was. You decide whether to use it.', '[data-camera-theirs], [data-camera-replies]']
    ]);
    stageLesson('[data-camera-dialog][open] [data-camera-review]:not([hidden])', 'Check the camera', [
      ['Read both errors','Fit error measures the pairs that placed the camera. Last pair measures one point the camera never used. A big miss there can catch a false match even when the first number is tiny.', '[data-camera-check]'],
      ['Find the drift','Open Inspect a detail. The circle is your tap on the photo. The cross is where that part of the set lands. Move the slider over the corner, then try the dissolve.', '[data-camera-tools] > summary, [data-camera-gate]'],
      ['Repair a pair','Use Correct pair to place both marks again. In Practice a repair, try Put pair back. The camera stays still as the last error falls because only the check changed.', '[data-camera-answer]:not([hidden]), [data-camera-worst]:not([hidden]), [data-camera-adjust]'],
      ['Get another opinion','Ask the camera crew for a way to judge this angle. Tell them if harsh light or color makes it harder to see. Their suggestions change how you compare the pictures.', '[data-camera-team] > summary'],
      ['Keep the position','Use in Walk tests the view with room to stand. Use in Film changes a draft camera mark. Compare the film frame first if your photo has a different shape. Check the route before saving.', '[data-camera-gate]:not([hidden]), [data-camera-walk]:not(:disabled), [data-camera-film]']
    ]);
    stageLesson('[data-camera-dialog][open]', 'Match a photo', [
      ...(find('[data-camera-borrowed]:not([hidden])')?[['Start from frame B','Check the shot number, frame and edit rate. Need a better angle? Walk and retry holds the frame in this tab and clears the points. Approach your position and choose Retry frame B. Close releases the picture.', '[data-camera-move]']]:[]),
      ['Learn with this room','Try a practice angle to see nine pairs in The Tide Room. For a challenge, choose Practice a repair. One point will slip. Choose Find camera and compare the two errors.', '[data-camera-practice]:not([hidden]), [data-camera-run]'],
      ['Start near the camera','For your own photo, walk near where it was taken first. Face the same way. Choose a level photo that still has its original edges. Avoid a panorama or a tilted phone.', '[data-camera-open-file]'],
      ['Choose a solid corner','Pick one corner in your set, then the same corner in the photo. A door frame works well. Shadows, plants and reflections can move between pictures. Hold and drag to magnify.', '[data-camera-target][aria-disabled=false], [data-camera-scene][aria-disabled=false]'],
      ['Give the camera depth','Mark at least seven details. Spread them high and low and from side to side. Include something near you and something behind it. A single flat wall leaves too many possible angles.', '[data-camera-count]'],
      ['Reserve one check','End with a detail you can identify independently. Choose Find camera. The picture stays on your device. Only the fitting points and view settings go to the Studio host.', '[data-camera-run]']
    ]);
  }
  if (find('[data-rooms] [data-origin]')) add('From a photo to a player', [
    ['Choose a camera', 'In Walk, open Start at a photo. Choose a view and go to the camera. Preview scale means your distances still need a real measurement.', '[data-origin] > summary, [data-mode="walk"][aria-pressed="false"]'],
    ['Check the edges', 'Choose Compare. Slide past a doorway or a column. Which details disappear? Try Eye level, then Keep photo lens and tilt at eye level. Which view shows less missing scenery?', '[data-origin-compare]'],
    ['Rehearse the handoff', 'At the camera, open Put this camera in Film. A two-second handoff replaces the route and start in your draft. Play it. At frame 48, pick Walk from here. Undo to restore the original.', '[data-origin-landing], [data-take]'],
    ['Find the scene again', 'Keep the camera on your subject. If the screen goes blank after turning, choose Face the scene. You stay in place. Try Geometry to check the path.', '[data-face-model], [data-look-behind]']]);
  if (find('[data-distance]')) add('Check a second distance', [
    ['Use a separate length', 'Measure a fixed feature or two lens positions. Use a second length to test the scale. Try the lamp bases in the practice set.', '[data-distance] [data-kind]'],
    ['Try a printed marker', 'For the marked practice room, set the scale using #0 and #1 at 3.3 m. Compare #2 and #3 against 3 m. For another place use the distances you measured yourself.', '[data-distance] [data-targets] summary'],
    ['Compare the endpoints', 'Mark one end in two photos. Repeat at the other end. Change a view to see whether the predicted marks land on the same details.', '[data-distance] [data-image]'],
    ['Decide how close is enough', 'A distant background can hide a difference that would spoil a doorway. Choose your tolerance. Save and ask the crew before committing to the build.', '[data-distance] [data-verdict]']]);
  if (find('[data-survey]')) add('Ground the photo model', [
    ['Match one detail', 'Try a floor seam or the bottom corner of a post. Pick the same detail in two views. The gold line narrows the search. Use zoom to get closer.', '[data-survey] [data-image]'],
    ['Use a marker', 'If you placed printed markers, find them on this host. Match sheets A and B to their centres, then choose C away from the line. Check the suggested images before saving.', '[data-survey] [data-targets] summary'],
    ['Check a third view', 'Once the pair matches, change one photo. The hollow ring predicts this detail. If it misses, return to the marked views and adjust.', '[data-survey] [data-camera]'],
    ['Set the scale', 'Use a measured length from A to B when available. Place C off that line on the same ground. If you have no measurements, try a human-scale preview using a typical camera height.', '[data-survey] [data-span]'],
    ['Trace the base', 'Tap both ends of a wall where it meets the floor. Check the line in another photo. Add doors in Plan.', '[data-survey] [data-edge]'],
    ['Block the furniture', 'Trace two front corners and a point on the back edge at floor level. Adjust the gold box against both photos, then add it to the plan. Try walking past it in Geometry.', '[data-survey] [data-object]']]);
  if (find('[data-reconstruction] [data-add-photos]')) add('Check a photo set', [
    ['Plan the angles', 'Choose room, façade or object. Move between overlapping views. Use the practice room to try this without a location.', '[data-add-photos]'],
    ['Take a ruler', 'Before a shoot, print the four sheets and measure between their centres. Or put virtual markers on the practice floor to learn how scale works.', '[data-add-photos] a[href="/ground-markers"]'],
    ['Keep one lens', 'Use still photos in order with one zoom setting. First to last means a straight line, even if you walked a curve. Leave it empty for preview scale.', '[data-choose]'],
    ['Look for gaps', 'Check cameras first. If one view drops out, try an intermediate angle from each side. Add a group to the saved images and check again.', '[data-job]']]);
  if (find('[data-reconstruction] [data-report]')) add('Read the reconstruction', [
    ['Compare one edge', 'Pick a camera and slide between the original and the model. Check the outline of a door and look for doubled edges. Points show matches before training.', '[data-compare]'],
    ['Check a new angle', 'In Test a new angle, use a picture you kept out of the pass. Find its camera and compare an edge. In a trained model, open Show differences. Light and movement also affect the colours.', '[data-new-view] summary'],
    ['Verify coverage', 'Trace the path on the map. A gap needs new evidence. Camera positions alone cannot reveal a room behind a wall.', '[data-map]'],
    ['Test the scale', 'Even a full camera match can be wrong. Compare a second length you know. Look closely at repeated patterns.', '[data-check-span]'],
    ...(find('[data-go-photo]') ? [['Step into the picture', 'Choose a trained view, then select Step into photo. With a saved floor you go straight to Walk. Otherwise match three ground points before entering.', '[data-go-photo]']] : []),
    ['Plan the next pass', 'Try a draft first. Reflections can move and fine details may smear. Open Splat camera to frame a film. Use a measured layout to test a walking route.', '[data-train], .rc-cta']]);
  if (find('[data-places] [data-lookup]')) add('Choose a location', [
    ['Name the place', 'Use the public name and pick the right match. For a private location, enter coordinates below without searching.', '[data-lookup]'],
    ['Check the angle', 'Heading zero looks north. Choose 90° for east. Save the place to compare viewpoints and gather photos.', '[data-new-place] summary']]);
  if (find('[data-places] [data-around]')) add('Build the reference set', [
    ['Choose a view', 'Open Earth or Street View to scout. Keep Google imagery on Google. Use independent records for shapes and textures.', '.pl-where'],
    ['Try two searches', 'Nearby uses this point. Subject search works when a photo has a room name but no coordinates. Check dates, people, credit and rights.', '[data-around]'],
    ['Check the doorway', 'Try to match both sides of the same door. A measured width and two views can reveal a scale error before you build the room.', '.pl-progress']]);
  if (find('[data-made-photo]')) add('Check the depth', [
    ['Look for a reversal', 'Compare photo and depth. Nearby objects should be light. If your map shows them dark, try the inverted setting when you make a new version.', '[data-made-photo] summary'],
    ['Test one edge', 'Run the short move and watch where a foreground object meets the background. A gap means this view is missing detail. A second photo from the side can help.', '[data-splats] [data-play]'],
    ['Keep the view', 'Save a copy of the PLY for another viewer. Use a measured plan for walls and doors. The picture alone gives you an estimate.', '[data-made-photo] a']]);
  else if (find('[data-splats]')) add('Direct a camera walk', [
    ['Look for a shift', 'Watch the silent pass first. On The Orrery, notice how the small planets move past the sun as you walk. Pause and scrub to a favorite frame.', '[data-splats] [data-play]'],
    ['Find eye level', 'Open Orientation & scale. Check a known distance and the direction of the floor. Adjust your height before judging the move.', '[data-splats] [data-align]'],
    ['Keep the decision', 'Save a pass to review it. Type a note to pin a frame, then hold or approve the picture. Editing a copy keeps the previous decision in place.', '[data-splats] [data-save], [data-splats] [data-note]']]);
  if (find('[data-splats] [data-explore]')) add('Step into a shot', [
    ['Start at the door', 'Pause at eye level and choose Walk from here. Move with the pad or WASD. Back to frame returns to the same shot and keeps your note.', '[data-splats] [data-explore]'],
    find('[data-splats] [data-walls]') ?
      ['Leave a gap', 'After checking scale, draw two walls on the map with a metre between them. Walk through in both directions. Only the teal walls stop you.', '[data-splats] [data-walls]'] :
      ['Keep this pass', 'Try approaching from a different frame. To mark views or draw player walls, edit a copy. Your saved picture keeps its own decision.', '[data-splats] [data-verdict]'],
    ...(find('[data-splats] [data-climbs]') ? [
      ['Climb a step', 'Try a rise of 0.6 m with four steps over at least 1.2 m. Tap the bottom, then the top. Walk both ways. Draw walls along ledges.', '[data-splats] [data-climbs]']
    ] : []),
    ['Check the turn', 'In a draft, mark views before and after the corner. Try the new path and check where the camera cuts across a wall. You can undo the move.', '[data-splats] [data-map]']]);
  if (find('[data-splats] [data-blender]')) add('Continue in Blender', [
    ['Choose what travels', 'Use just the camera to add your own set. Include the visible scan only if you can share the points and credit. The camera starts at Blender frame 1.', '[data-splats] [data-blender]'],
    ['Check the camera', 'Compare a stop with the same frame in Blender. Use the same lens and composition before changing the shot.', '[data-splats] [data-frame]']]);
  if (find('[data-splats] [data-load-camera]')) add('Compare a Blender move', [
    ['Read a camera file', 'Choose the Scan camera JSON from this exact pass. It replaces the draft camera. Undo is available.', '[data-splats] [data-load-camera]'],
    ['Check one frame', 'Try First change, then Original and Blender. Compare how far the camera moved with how much the field of view changed. Keep your preferred move in a new pass.', '[data-splats] [data-view]']]);
  if (find('[data-scout]')) add('Scout a location', [
    ['See the whole route', 'Preview the move. Pause at a turn and choose Step into this frame. If the ground is clear, look around on foot, then return to the same frame.', '[data-scout] [data-play]'],
    ['Get to ground level', 'Choose a numbered stop on open ground, then Walk here. The first-person view can reveal a wall a flying camera misses.', '[data-scout] [data-walk]'],
    ['Test a return', 'Compare a still or take a private note at one stop. Leave the spot and return to see what changed. Save a version before moving the camera.', '[data-scout] [data-compare]']]);
  if (find('[data-ll] [data-layout-edit]')) add('Shape a street', [
    ['Scout a bend', 'Choose Drag on map and pull the middle ring. Or use the Market bend slider. Buildings on both sides will make space.', '[data-map-view]'],
    ['Follow the stars', 'Choose Walk the street. Use the arrows to collect three lights. Turn on Blockout under the picture to see the route without decorations.', '[data-view=walk]'],
    ['See the same place on film', 'Watch all four shots. Try a different light before you save. The three bends and shop positions stay the same.', '[data-view=film]']]);
  else if (find('[data-ll] [data-survey]')) add('Check the street', [
    ['Read the route checks', 'The measurements help find collisions. Look for blocked views and hard turns yourself. Ask the street team opens a draft you can change.', '[data-survey]'],
    ['Compare two versions', 'Edit a copy and move one bend. Save the change. In Map, the dashed outlines show the original position of each shop.', '.ll-controls a.action']]);
  if (find('[data-harbor] [data-settings]')) add('Make a shared world', [
    ['Choose the light', 'Choose a starting challenge. Map number changes the shore. Light changes the mood. Try the same map at dusk and midnight.', '[data-blueprint]'],
    ['Test one change', 'Seven moves rewards a perfect solo trip. Ten gives two boats room to make a mistake. Save a version before sailing.', '[name="tide"]'],
    ['Try both formats', 'A voyage lets two trusted Studio windows play together. A solo build makes a separate private revision with both boats on one device.', '.hb-panel, [data-blueprint] button.action']]);
  else if (find('[data-harbor]')) add('Bring the star chart home', [
    ['Take a boat', 'Choose Kite or Petrel. Pick a beacon on the chart, or press its named control. Light it before sailing away.', '.hb-players'],
    ['Play together', 'Only signed-in Studio windows can take a helm. The other boat can light the second beacon. Both boats share the same moves.', '[data-run-tools]'],
    ['Return to port', 'Once both beacons shine, sail to the observatory, recover the chart and take it to port. Use the voyage log to replay a turn.', '[data-objective]']]);
  if (find('[data-planner]')) add('Plan one idea across formats', [
    ['Keep the whole idea', 'Describe the world and everything you want to make. Suggest missing pieces checks your words locally. Add any custom format by hand.', '#pp-vision'],
    ['Pick the first test', 'Select a piece. Try one district with two players or cut a single turning point. Each piece can have its own team and test.', '[data-lineup]'],
    ['Separate tools and destinations', 'Unreal is an engine, a phone is a device and Steam is a store. Leave unknowns open. Use Duplicate to compare two targets.', '[data-field="tool"]'],
    ['Give the crew a moment', 'Name one action and what changes. Save the plan to prepare a crew question, open the right tools and record evidence.', '[data-intent]']]);
  else if (find('[data-production]')) add('Make and test a piece', [
    ['Choose one piece', 'Keep the whole vision in view. Start with the piece that tells you whether the experience works.', '.pp-lineup'],
    ['Ask for a review', 'Draft a question in Canvas, choose the specialists and inspect the words before sending. Saving a plan never calls a model.', '[data-pp-crew]'],
    ['Try it', 'Use this project or create a linked one for its own release. Build the smallest complete example.', '[data-build]'],
    ['Record evidence', 'Name the target and version. Keep a strength, choose one change and repeat the same test. A passing test does not publish the work.', '#observations']]);
  if (find('[data-sheet-room]')) add('Separate panels or animate a sprite', [
    ['Pick a source', 'Try Wick for a four-action sprite. A pinned video can become separate shots or supply frames for an effect.', '[data-source]'],
    ['Check the edges', 'Choose the grid. Confirm the first and last cell. If part of a neighbor shows, adjust the gaps and margins before you render.', '[data-trim]'],
    ['Test the motion', 'Choose a cell to inspect. Watch that a repeated action stays anchored. On video panels, check that each action finishes before its own end frame.', '[data-preview]'],
    ['Keep usable work', 'Keep the best results. Download your silent clips or open a film cut. Keep all four Wick shots in order to mix the music and effects. The sprite kit runs offline.', '#results, .ed-save']]);
  if (find('[data-cover-feedback]')) add('Review cover notes', [
    ['Write your own', 'Choose a title and mark a single detail. Describe one change. Add it to the draft and check the list before you save.', '[data-cf-write], [data-cw-text], [data-cw-finish]'],
    ['Check the picture', 'Open a Vibe Package review. Studio follows the image, even after a shuffle. When two titles use the same picture, select the title the reviewer saw.', '[data-cf-file], [data-cf-match], .cf-picture'],
    ['Read the mark', 'Hide the mark for a clean look. Read the comment again. Which single change would you make first?', '[data-cf-toggle], .cf-comment'],
    ['Keep your call', 'Select the comments to keep. Mark completed changes and save a new version. A crew draft shares only counts, topics and format.', '[data-cf-include], [data-cf-save], [data-cf-crew]'],
    ['Return a copy', 'Choose notes for download. In Vibe Package work from a copy and keep the original image order. Importing notes replaces the feedback list.', '[data-cf-exchange]']]);
  if (find('[data-cover-trials]')) add('Compare covers', [
    ['Change one thing', 'Try the same title on two pictures or one picture with two titles. See which change matters.', '[data-ct-image], .ct-empty, [data-ct-again]'],
    ['Keep the subject in view', 'Tap the most important part of the picture or use the arrow keys. Switch sizes to check whether the crop loses it.', '[data-ct-format]'],
    ['Make a blind choice', 'Shuffle hides the file labels. Read at a glance and pick the one you would open. Save your reason for later.', '[data-ct-shuffle], [data-ct-tiles], [data-ct-winner]'],
    ['Choose who reviews it', 'A personal pick opens the artwork for review. It does not publish a cover. You can ask the crew how to test the choice with viewers.', '[data-ct-review], [data-ct-result], [data-ct-intro]']]);
  if (find('[data-pin-review]')) add('Private screening', [
    ['Watch the whole file', 'Check the recording and its credit. The screening keeps every audio track and file metadata. Cut sensitive parts before using it.', '[data-pin-review] video'],
    ['Ask one question', 'Pick a name you can recognize later. Ask when someone noticed a clue or where they expected control. Save to open Canvas. Sending a copy is separate.', '[data-pin-review] .panel']]);
  if (find('[data-frame-notes]')) add('Review a frame', [
    ['Find the moment', 'The first frame is zero. On a saved Studio render the clock follows the movie. For other clips, check the rate before marking.', '[data-jump]'],
    ['Listen across the cut', 'Replay cue plays up to one second on each side and returns to your frame. Listen for the first sound after the cut.', '[data-listen]'],
    ...(find('[data-still]')?[['Pick a cover', 'Pause where the picture makes you curious. Try as cover shows the frame without your marks. Save it and pick another moment to compare them at phone size.', '[data-still]']]:[]),
    ['Point to the change', 'Make a note on the paused picture. Keep it specific. Say what should change and what the viewer should notice.', '[data-correction], [data-read]'],
    ...(find('[data-check-cut]')?[['Check the next cut', 'Choose a saved note, then Check another cut. Replay both versions at the same source moment. If the frame is gone, listen at the join when available. You decide when to mark the original done.', '[data-check-cut], [data-list]']]:[]),
    ['Choose what to share', 'A crew question starts with timing and an approximate region. Exchange notes downloads the saved text and drawings. Check them before sharing.', '.fn-exchange']]);
  if (find('[data-edits]')) add('Edit a recording', [
    ['Choose a take', 'Pin a video from the Library. Choose its frame rate and mark the part to keep. End means the first frame after your selection.', '[name=main], .ed-card a'],
    ['Listen for a reason', 'Play a line once. Remove a repeated word, then switch to Original. Check that the speaker still means the same thing.', '[data-words]'],
    ...(find('[data-labels]')?[['Place a name or objective', 'Pause on a face or a game action. Open On-screen labels and type a few words. Try Middle left if the score is at the top and controls are below. Check the whole shot.', '[data-labels]']]:[]),
    ...(find('[data-channels]')?[['Check left and right', 'Voice in one ear? Load sound at a spoken line and listen on headphones. Try each side in both ears. Keep the original for separate speakers or stereo sound.', '[data-channels]']]:[]),
    ...(find('[data-pauses]')?[['Hear a shorter pause', 'Load a pause on a saved edit. Listen to A, then B. Did a breath, a beat or a game cue disappear? Try leaving more time or keep the original.', '[data-pauses]']]:[]),
    ['Bring in a second picture', 'Align a screen recording to the same clap or click. Choose a range and try Screen + presenter. The original voice stays in time.', '[data-stems]'],
    ['Compare versions', 'Render two saved versions. Switch between them at a familiar action and listen again. Start a film cut when the timing works.', '.ed-save, #print'],
    ...(find('[data-watch]')?[['Find sound cues', 'Use a saved recording. Turn on Find sound cues before rendering a preview. Compare a sharp sound change with the camera switch. Make this frame playable opens a choice. Use Prepare timing project for the short movie, markers and light. Save before changing the mix.', '[data-ed-bloodshot] > summary']]:[]),
    ...(find('[data-ed-bloodshot]')?[['Edit the layers', 'Choose the Bloodshot ZIP to move a screen or presenter independently. Use the Studio mix to keep a microphone side. Original recordings include muted and unused material.', '[data-ed-bloodshot] > summary']]:[]),
    ...(find('#preference [name=cue]')?[['Keep one moment', 'Use Mark this frame while watching A or B. Check the range and keep your own preference. Clear the frame to replay from the start of that range.', '#preference']]:[]),
    ...(find('[data-teach]')?[['Teach the crew', 'The review stays with this pair. To keep a lesson, write your own rule for this project. You can also reject a suggestion.', '[data-teach]']]:[])]);
  if (find('[data-edit-decision] form')) add('Decide what to keep', [
    ['Check the moment', 'Play A and B from the same source frame. Is this fix useful on other shots? For a one-time change, just go back.', '[data-compare-edits]'],
    ['Write the rule', 'New specialist questions can use the decision. Blind recording reviews stay independent. Include the situation, the choice and why it helps the audience. Leave out private details.', '[data-edit-decision] form']]);
  if (find('[data-shot-rule]')) add('Directing rule', [
    ['One fix or a pattern?', 'Compare notes about this shot or asset. If the problem only appears once, you can leave it in the shot log.', '[data-shot-rule] section'],
    ['Decide what carries forward', 'State when the rule applies, what to do and why. Only your decision goes into future crew guidance. You can revise it later.', '[data-shot-rule] section:last-child']]);
  if (find('[data-finish]')) add('Finish & share', [
    ['Choose the right version', 'Start with your Canvas version or choose an earlier one. Selecting it here does not move the pin. Compare the title before handing it to anyone.', '[data-edition] h2'],
    ['See what needs attention', 'The release guide checks reviews, holds, retests and release drafts. Open the suggested step to inspect the evidence.', '.finish-next'],
    ['Try it in private', 'Save a personal copy or invite someone to test the work. Sharing an offline copy gives them all the media it contains, permanently.', '.finish-review'],
    ['Follow a report', 'Open a note from this version to revisit the same build or moment. Plan a retest to ask separate specialists for checks. The draft keeps the comment private until you select it.', '.finish-note-open, #version-notes'],
    ['Find a returned note', 'Bring back a small feedback file or text from any version in this project. Studio matches it before you decide whether to keep it.', '#find-reply'],
    ['Review before publishing', 'Preview what the audience will see and bring in the launch team. Publishing happens only from the release controls.', '.finish-launch'],
    ['Create a version', 'Build a private revision first. A published release can come later.', '[data-finish] .panel']]);
  if (find('[data-play-copy]')) add('Offline playtest', [
    ['Give someone a turn', 'Share the ZIP only if you can distribute the whole game, including the art, clips and hidden paths. It works without Studio and will not expire.', '#send-copy button'],
    ['Try it without coaching', 'Ask the player to open Feedback.html after extracting the ZIP. Let them try a move and tell you what happened in their own words.', '#return input'],
    ['Check the build', 'Try the action on the same build before saving a private note. The player chooses the moment. The feedback file has no recording or identity check.', '#check blockquote']]);
  if (find('[data-note-check]')) add('Check a note', [
    ['Revisit the same version', 'Open the saved source in a separate tab. Try to repeat what the player or viewer described before you decide.', '[data-original]'],
    ['Describe your own test', 'Choose the suggestion you used, or do your own check. Say what you saw. You can save an uncertain result without passing or failing the version.', '#outcome'],
    ['Compare attempts', 'Reproduced a problem? Open Send to Workbench and describe what should have happened. The team can use your description and observation.', '#previous']]);
  if (find('[data-review-copy]')) add('Offline screening', [
    ['Prepare a copy', 'Only share a movie and captions you can distribute. The ZIP stays playable without Studio. There is no expiry or recall.', '#send-copy button'],
    ['Return a response', 'Open Watch.html inside the extracted folder. Mark a point, save the feedback file and bring it back to this revision.', '#return input'],
    ['Check before saving', 'Read the returned text and replay the mark. A copy code identifies the version. It cannot verify the person or what they watched. Save a private note only if it helps.', '#check blockquote']]);
  if (find('[data-shot-matches]')) add('Match shots', [
    ...(find('.mc-search')?[['Find unfinished work', 'Choose Needs footage for gaps, Review keeper for possible placements or Pin missing to restore the original clip. Use a code or name to narrow the list.', '.mc-search']]:[]),
    ...(find('#shoot')?[['Check shoot progress', 'A shot can have several tests but no footage on the board. Review a waiting keeper or rehearse a gap. Watch a placed performance to check the cut.', '#shoot'],
      ['Plan a rehearsal', 'Choose one shot and draft a plan. Ask the specialists separately for small tests to run yourself. Share the framing only if you choose to.', '.mc-invite']]:[]),
    ['Choose a sequence', 'Open two shots using the same registered item. Check whether each set is a plan or came from a placed take.', '.mc-boards a, #sources'],
    ['Look for a change', 'Follow one asset through the shots. A reverse angle without that asset does not break the comparison. Check the actual footage before deciding.', '.mc-strip, #sources'],
    ['Decide what to keep', 'Mark a change as intentional or flag a repair. Try the earlier reference in a private draft. Check the exact cue, file and timing before saving.', '[data-mc-form] summary, #sources']]);
  if (find('[data-take-log]')) add('Compare performances', [
    ['Start with a test', 'Open a storyboard shot. Pin a short MP4 or WebM to the project. Use Whole clip or give its in and out points in seconds. The shot keeps its code if you move it.', '[data-choose-shot], [data-tk-save], .tk-top'],
    ['Listen for one detail', 'Choose A and B and press Play both. The trims start together. Listen to one side at a time. For a longer take, choose Solo A in B.', '[data-scrub], [data-tk-filter], #log'],
    ...(find('[data-view-tools]')?[
      ['Inspect a detail', 'Wipe from one take to the other. Blend the images to see differences in pose. In Difference, unchanged pixels look black. Zoom to inspect a detail.', '[data-view-tools]'],
      ['Line up an action', 'Set the same gesture on A and B at their own times. Line up moments to play the overlap. Each mark keeps the time of its own take.', '[data-sync] summary']]:[]),
    ['Ask the crew', 'After a decision, ask the Continuity Editor, Asset Librarian and Film Director for a playback check. Check for player control in a game. Include your note only if you choose to.', '.tk-saved a'],
    ['Keep the choice private', 'Mark a moment and save a decision. Placing a keeper creates a new board version. Old takes and reference sets stay available for comparison.', '[data-note], #log, .tk-index']]);
  if (find('[data-asset-book]')) add('Keep assets consistent', [
    ['Start with the detail', 'What should the next shot preserve? Plan a coat and describe one visible feature. You can add its file later.', '[data-ar-edit] [name=cue], .ar-focus'],
    ['Find it before making it', 'Search by code, name or detail. Check Needs a file before requesting another take.', '[data-ar-search], [data-ar-edit] [name=file]'],
    ['Keep alternatives', 'Add a variant for a change within the story. Use a new version for a correction. Earlier shots keep the exact version they used.', '.ar-focus, [data-ar-edit] [name=state]']]);
  if (find('[data-references]')) add('Match shot references', [
    ['Apply a directing rule', 'Open Directing rules and choose one accepted instruction. Check the exact words and where they belong. Edit the words to make this shot an exception.', '[data-sr-rules] summary'],
    ['Check the codes', 'Mark the costume variant or voice with its register code in the picture or sound cue. Find codes in this shot shows matches and gaps. Check each version before adding a file.', '[data-reg-mentions] summary'],
    ['Use a registered asset', 'Select a code and variant, then Add to shot. Edit the cue for this shot. Changing the source file detaches the register entry.', '[data-reg-picker]'],
    ['Start with one action', 'Give the shot a visible change. Try “The lamp flickers as the pilot lands.” A saved camera path supplies the shape and timing.', '[name=action]'],
    ['Separate the jobs', 'Try a location and a prop. Choose a file for each, then say what it controls. A camera guide can set the timing without dictating the finished look.', '[data-add]'],
    ['Check the order', 'Move a reference earlier or later. Images, clips and sounds are numbered separately. Name the file that replaces a camera stand-in.', '[data-ref-strip]'],
    ['Check before sharing', 'Save a set to review the numbered direction, rights and credits. A local ZIP preserves the original files. Uploading them requires a separate decision.', '.sr-save, #review']]);
  if (find('[data-camera-editor]')) add('Direct a camera move', [
    ['Rehearse a path', 'Choose Follow the action and play it once. Watch the glider pass through the ring. The simple shapes help you judge the camera before you choose a finished look.', '[data-field=preset]'],
    ['Set a key', 'Pause at frame 72. A key saves camera and subject positions at one instant. On other frames you can add a key. Use Overhead to see how the camera follows the subject.', '[data-frame]'],
    ['Try another lens', 'A longer lens crops closer from the same spot. Try 48 mm, then Compare. Can you still see enough of the ring to understand the action?', '[data-key=lens]'],
    ['Reuse the move', 'Save your version. In Move library, give this path a reusable name. Other projects get its camera and subject movement. They choose their own stand-in.', '#shelf summary']]);
  else if (canvas && !canvas.dataset.revision && find('[data-pitch-draft]')) add('Bring your idea to a crew', [
    ...(find('[data-rehearse]')?[['Try it privately', 'Play a level or stage a shot from the brief. Check which words the rehearsal used. Open the editor to make your first change.', '[data-rehearse]']]:[]),
    ['Choose a starting point', 'Choose Draft for a crew. When a pitch spans formats, switch between them to see which lead would start and what each specialist could contribute.', '[data-pitch-draft]'],
    ['Edit your request', 'Keep just the details you want the team to see. Ask for one thing you can try. Each option keeps its own edit while this page is open.', '[data-pitch-draft]'],
    permissions], 'Which team should go first? Suggest a change I can see or hear and a way to compare it with my original idea.');
  else if (canvas && !canvas.dataset.revision) add(film ? 'Plan the first cut' : 'Plan the first playable',
    [film ? movie : game, team, permissions], film
      ? 'Help me plan two shots and a sound cue. What should each shot tell the viewer? Anchor the sound to a visible action. How can I test the timing before filming without assuming frame numbers?'
      : 'Help me plan one choice, its consequence and a retry. What can I leave out of the first playable version?');
  else if (canvas) add(film ? 'Review this cut' : 'Playtest this version', [film ? cut : firstRun, team, permissions],
    film ? 'Help me review this cut. What should I watch for at the transition? Give me one timing change to test and explain what it would change for the viewer.'
      : 'Help me test the first decision. Suggest one thing to try, what I should expect and how to tell if a retry gives the reward twice.');
  else if (find('.provider-desk')) add('Set up my subscriptions', [
    ...(find('.provider-recovery') ? [['Recover a missing model', 'Open the affected group. Check the original client and account first. If the model is gone, review a replacement for future work. A matching name on another account is a separate choice.', '.provider-recovery summary']] : []),
    settings,
    ['Switch future work', 'Start with one role or a team. Review the affected people and destination. Replacing a saved choice changes future tasks. Earlier requests keep the original model.', '#assign select[name=group], #confirm'],
    ['Check the handoff', 'Look at saved work before retiring a client. If a request is waiting on an unavailable model, inspect that mission. Changing the team cannot redirect a queued request.', '#saved-model-work summary, #assignments']]);
  else if (find('.idea-form textarea[name=brief]')) add(film ? 'Outline a short film' : 'Describe a playable idea', [film ? movie : game, audience,
    film ? ['Rehearse a cut', 'If the two-shot example is available, use it to compare timing before bringing in your own footage. Saving creates a private project.', 'button[value=rehearse]'] : firstRun]);
  else if (find('.rr-build')) add('One adjustment', [
    ['Read the result', 'Which steering style struggled? Check the original runs. Pick a setting that could help without changing the route.', '.rr-anchor'],
    ['Test your idea', 'Name the copy and check the units. The host builds one private game, verifies it and runs the simulated pilots. Play it before deciding if it is better.', '.rr-next']]);
  else if (find('.rr-method')) add('Test a technique', [
    ['Keep the strongest detail', 'What improved and what did you protect? A guide starts with a version you built after choosing one clear change.', '.rr-issue, .rr-anchor, .rr-desk h1'],
    ['Try it again', 'Use the same technique on different original material. Choose it before the new plan is ready. Keep character names, scripts and private notes out of the steps.', '.rr-method'],
    ['Choose who can use it', 'After two successful trials, review the text before saving it. When you assign the guide, the configured model can read it on future work with that role.', '.rr-outcome .rr-method, .rr-method']]);
  else if (find('.rr-desk')) add('Test one improvement', [
    ['Keep the original', 'Pick a build, a video or a recording from another engine. Find one thing worth keeping before listing the problems. A request is a private note.', '.rr-anchor, .rr-versions, .rr-desk h1'],
    ['Choose one change', 'Use a saved screenshot or describe how to repeat a problem. Choose one fix and ask how you could tell if it worked. Marking a request ready leaves execution to you.', '.rr-start, .rr-next, .rr-retest, .rr-desk h1'],
    ['Compare fairly', 'Try the same steps on a later version. Score the picture separately from the experience, and check whether your favorite detail survived. The earlier version stays available.', '.rr-outcome, .rr-retest, .rr-scores, .rr-desk h1']]);
  else if (find('.cc-study')) add('Check crew choices', [
    ['Choose the person', 'Read the task instructions before comparing. If two jobs overlap, defer to a person. Practice does not add to your totals.', '.cc-request, .cc-list'],
    ['Set the review depth', 'Would you check one claim or look at the whole task? Use a full review when permissions, spending or dependencies are uncertain.', '.cc-vote, .cc-finding, .cc-list'],
    ['Check your judgment', 'Open the seven questions to see why Studio agreed or deferred. Compare the original report. No decision here can run work or reduce safeguards.', '.cc-checks, .cc-vote, .cc-list']]);
  else if (find('.rc-duo')) add('Brief two leads', [
    ['Keep one moment in focus', 'After a successful check, name what you actually saw or heard. Ask both leads to respect the same correction. Only put details you want to share into these three fields.', '.rc-intent'],
    ['Try the roles', 'Write both replies yourself to learn the roles, or check the listed models and request two independent proposals. The rehearsal stays private.', '.rc-rehearse, .rc-lead-send, .rc-duo form, .rc-intent'],
    ['Make the call', 'Look for a repeated mistake or an invented result. A practical test describes what to try and what to look for. Your judgment stays with that pair of replies.', '.rc-compare, .rc-duo [name=correction], .rc-intent']]);
  else if (find('.rc-studio')) add('Follow a responsibility', [
    ['Name an outcome', 'Give one lead a testable promise. Use a Library pin for the exact version of a cue, or an attached build for the latest files. A saved report still needs your judgment.', '.rc-setup, #status'],
    ['Check the evidence', 'You decide when to run the local check. It can find a missing file or report. Watch the cut or play the build before judging the result.', '[data-rc-assign], .rc-buttons, #status'],
    ['Close the loop', 'A blocker stays open after a successful check. Verify the repair and record what you saw to resolve it. Three consecutive failures stop checks until you resume.', '.rc-decision summary, .rc-tick, #status']]);
  else if (path === '/studio/floor') add('Find your crew', [
    ['Choose a room', 'Each project keeps its number. Select a room or start your first project. List view still has search and attention filters.', '.fl-room, .fl-empty'],
    ['Open the work', 'A name in Crew opens that exact task. Meet opens the specialist. Pausing a mission can leave an earlier request running. Check its status before trying again.', '.fl-info:not([hidden]) .fl-work, .fl-empty'],
    ['Look for a change', 'Watch for changes briefly checks this floor while the tab is visible. Refresh when you are ready. The room colors and figure are yours to move on this device.', '[data-watch]:not([hidden]), .fl-empty']]);
  else if (path === '/studio') add('Start a project', [
    ['Pick a first experience', 'Choose a game if the audience acts, or a film if the timing is yours. For a playable film, plan the moment control returns to the player.', '.studio-starts, #idea-brief'],
    ['Begin with a game', game[1], 'a[href="/studio/idea"]'],
    ['Begin with a film', movie[1], 'a[href="/studio/idea/video"]'],
    ['Begin with a book', 'Write a chapter or open a text file. Later, choose one passage to try on screen and in play.', 'a[href="/studio/projects/new/manuscript"]'],
    ...(find('.studio-heading') ? [
      ['Meet the crew', 'Search for a craft or open a department. Choose one specialist for your first discussion, then use Back to my pitch. Explore this idea saves your choices privately.', '.studio-heading a[href="#organization"]']
    ] : [])]);
  else if (path === '/studio/sign-in') add('Open my studio', [
    ['Use your Studio access key', 'Look in the terminal where Studio started. Enter the Studio key only in the sign-in form. Keep it out of project notes and provider prompts.', 'input[name=key]']]);
  else if (path.startsWith('/studio/library')) add('Organize an asset', [
    ['Find it before importing', 'Check the existing Library for a suitable asset. Reusing the same approved source helps keep a prop consistent across shots and levels.', '.library-search input, .library-search'],
    ['Check the source', 'Record who made it, the usage terms and any credit required. Test the file at its intended size before committing it to a shot or build.', 'form[enctype]']]);
  else if (!path.startsWith('/studio')) add('Explore GameBrain', [
    ['Try a release', 'Look for the first choice or the opening shot. What did you expect to happen next? Use that moment as a starting point for feedback.', '#ratings, article a, a[href*="/games/"]'],
    ['Give useful feedback', 'Describe one moment and the device you used. Separate what happened from your suggestion. Leave private information out of public comments.', '#ratings, textarea']]);
  else if (find('[data-fp-files]')) add('Find the right footage', [
    ['Start with one clue', 'Try part of a title, a cut name, a take code or an asset variant. The search runs in this tab. Use Show to find clips outside rough cuts or those used more than once.', '[data-fp-search], [data-fp-back]'],
    ['Choose a version', 'Check the label and source. Each result is one pinned version. A marked frame lets you return to the exact moment selected at export.', '[data-fp-list] button, [data-fp-screen] button, [data-fp-back]'],
    ...(find('[data-fp-choices]') ? [['Collect a sequence', 'Use Add whole clip or choose Add trim by a cut or take. Pick the same shot twice for a return. Edit selection opens a new draft to change the order. Only Create cut saves a new cut.', '[data-fp-choices] button[type=submit], [data-fp-add], [data-fp-list] button']] : []),
    ['See where it appears', 'Look under the picture for each placement and its in and out times. Follow a take to see the review, or start a new edit with the whole clip.', '[data-fp-uses] a, [data-fp-work] a, [data-fp-list] button']]);
  else if (find('[data-shared-plan]')) add('Start from a shared idea', [
    ['Keep the pieces together', 'Check the formats. You can adjust them in the production plan. Save a rule for every piece without choosing a release or sending anything.', '[data-shared-plan]'],
    ...(find('[data-saved-picture]')?[['See the first picture', 'Try a visual piece and compare editors before saving. The plan keeps your selected piece in view once you try it. A piece with an existing save resumes that version.', '[data-saved-picture]:not([hidden]), [data-piece-go], [data-start-together]']]:[]),
    ['Try both openings', 'Read the line. Skip the film. Can you tell what the choice costs before you reveal the words from your pitch? Try the other opening and see which clue helps.', '[data-openings]:not([hidden])'],
    ['Test one moment', 'Try the same moment on the page, on camera and under player control. Pick one detail the audience should understand in every version.', '.idea-demo a, [data-shared-plan] .action'],
    ['Bring in the leads', 'You can add one specialist before the first discussion. Check the team and models. A shared rule stays private unless you put it in your team note.', '#idea-discussion'], scope]);
  else if (find('[data-idea-choices]')) add('Choose where to start', [
    ...(find('[data-first-picture]')?[['See a first pass', 'Switch editors to compare your options. For a moving picture, slide to the last frame. Try Play level or Watch & play before saving. Back to idea leaves your plan alone. Save to edit the setup you like. This does not start a team.', '[data-first-picture]']]:[]),
    ['Compare crews', 'Switch between the pieces of your pitch. Open a lead’s name to see who would take each job and how to tell if the first change worked.', '[data-idea-choices] [role=group]'],
    ['Try it by hand', 'Open the suggested editor to try the idea yourself, or Review this crew to edit the assignments. Neither action runs the team.', '[data-idea-current] .idea-first-actions'],
    ['Keep the bigger plan', 'The first task is just a starting point. Use Production plan to keep the other pieces and give each a test.', '.idea-room a[href$="/production"]']]);
  else if (find('#idea-direction')) add('Choose a format', [
    ['Who controls the moment?', 'Imagine the same turning point twice. In the film you choose when to reveal the secret. In the game the player chooses whether to open the letter. Which version gives the feeling you want?', '#idea-direction'],
    scope, team]);
  else if (find('.gbset-match')) add('Put these scenes in a game', [
    ['Pick the action', 'Play the clip. Choose what the player has just finished when this moment begins. Leave out scenes that do not belong in this version.', '.gbset-bind'],
    ['Keep the right scenes', 'An action can play one scene. If you are replacing a scene, confirm that exact action. Other actions keep their video, captions and hints.', '.gbset-existing, .gbset-bindings'],
    ['Test the return', 'Name the new revision. Open it on Canvas and try watching and skipping. The first thing the player can do next should work either way.', '.gbset-match aside']]);
  else if (find('.film-sets')) add('Move a scene from film to play', [
    ['Choose the moment', 'Start with a finished cut if you want its caption track. For raw footage, pin the exact version in the Library. You can name the event before you have a game.', '#gbset-source, #gbset-list, .gbset-empty'],
    ['Name one action', 'Use a clear name such as Gate.Opened. Open the gate in your game before playing the scene. Watching and skipping should both leave it open.', '#gbset-event, .gbset-empty'],
    ['Give control back', 'Try a marker where the next action will happen. For a sound, add a text hint and try it muted. Compare taking a step after watching and after Skip.', '.gbset-kind, .gbset-bar, .gbset-empty'],
    ['Try the player', 'Choose a Studio game to match actions or export an engine project. Test both exits again with the actual game controls.', '#gbset-save, .gbset-pick, #gbset-format, .gbset-empty']]);
  else if (/cinematic|second-bell|interactive|return/u.test(path)) add('Bridge film and play', [
    ['Return control clearly', 'Identify the last film cue and the first action the player can take. Try watching, skipping and restarting. Check that the cue fires once on each path.', '#retest, .game-cinematics, .practice-stage'], review]);
  else if (/audio|voice|sound|music|score|radio/u.test(path)) add('Check the mix', [listen, review]);
  else if (/film|shot|video|screening|edit/u.test(path)) add('Review a scene', [cut, listen, review]);
  else if (/compare|comparison|outcomes|council/u.test(path)) add('Compare revisions', [review, team]);
  else if (/play|test|qa|gameplay/u.test(path)) add('Check a build', [firstRun, review]);
  else if (find('#team-jobs')) add('Choose a working team', [
    ['Start with the result', 'Open Find a workflow and try “anime”, “crafting” or “Steam”. Workflows next to a person shows each assignment for that specialist.', '#team-jobs summary'],
    ['Follow the handoff', 'Choose Use this team to fill the lead and order. Follow a handoff lets you see each assignment and who gets the result. The brief and cues stay yours.', '#team-job-use, #team-tour, #team-jobs summary'],
    ['Pick the kind of work', 'For a discussion, write a question in Your crew. For separate assignments and deliverables, open the workflow in a new tab and review the draft there.', '#team-job-open, #team-question'],
    permissions
  ]);
  else if (/mission|team/u.test(path)) add('Coordinate the crew', [scope, settings, team]);
  else if (/publish|release|listing|marketing/u.test(path)) add('Review before sharing', [audience,
    ['Check the destination', 'Confirm the revision, who can open it and where the link goes. Rehearse the first minute on the target device before you approve wider access.', 'a[href*="/play"], a[href*="/preview"]']]);
  else if (project && find('.pj-home')) add('Find my next step', [
    ...(find('.pj-pieces')?[
      ['Choose a piece', 'Choose what to read, watch or play. Try Preview from pitch. Resume opens the latest save kept with this piece. First steps shows a separate editor and the suggested crew.', '.pj-piece summary'],
      ['Try a first version', 'Use the editor beside the piece. Pick one small change and save it. Plan crew opens an editable lineup for that piece.', '.pj-links a']
    ]:[['Pick up the work', 'Up next points to a draft or a decision. Open the workspace to talk to the team.', '.pj-action a']]),
    ['Give it a private name', 'Choose a working title to find this project in Studio. Changing it leaves the name on a release alone.', '.pj-name summary'], scope, review]);
  else if (project) add('Find my next step', [
    ['Start with the work', 'Open Canvas to check the current revision. Identify one moment you want to improve before asking the crew for changes.', 'a[href$="/canvas"]'], scope, review]);

  add('Design a game loop', [game, firstRun, review], 'Walk me through one player choice, the feedback it needs and one failure case I should play through myself.');
  add('Plan a film sequence', [movie, cut, listen], 'Ask the Editor to plan a silent viewing. What should the audience understand before sound is added?');
  add('Make a playable film', [
    ['Give control back', 'Write down two distinct moments. When the bell rings, the film ends. When the player opens the gate, the world responds. Test the full cut and skip separately.', 'a[href*="/cinematics"], a[href*="/second-bell"], [data-lead-cues]:not([hidden]) summary'], firstRun, review],
    'Help me separate the last film cue from the first player action. How should I test watching, skipping and restarting?');
  add('Direct a character', [
    ['Lock the performance', 'Use an approved face, costume and voice. Change one detail between takes. Check the silhouette, expression and identity at the actual viewing size.'],
    ['Interrupt a line', 'For a live character, talk over a line and then go quiet. Count late words, test missing audio and check that the fallback plays once. For a film, listen for a clipped breath.']],
    'Give me a short character continuity test for appearance, voice and performance. Explain which problem to fix first.');
  if (find('[data-film-mark]')) add('Write from a film frame', [
    ['Find the clue', 'Replay the last two seconds. What would you miss if you looked away? Describe the picture in a few words.', '[data-see-mark], [data-film-mark]'],
    ['Borrow one detail', 'These are the written shot directions up to your frame. Highlight only the words you want to use. A copy to the crew brief stays a draft until you send it.', '[data-reading] summary'],
    ['Give both moves a cost', 'Try the actions and their consequences after Skip, then save your proposal. Author review lets you try the approved scene with the movie.', '[data-continuity] summary']]);
  if (find('[data-desk] [data-crew-brief]')) add('Direct the scene crew', [
    ['Give one decision', 'From a book, film and game proposal, use Prepare crew brief. Or write your own under Ask the scene crew. Nothing goes to a model on copy.', '[data-starter]:not([hidden]) [data-prepare], [data-desk] [data-crew] > summary'],
    ['Choose the stakes', 'Keep both button labels, both outcomes or all four. Check which model each person will use. In automatic mode the invitation starts work immediately.', '[data-crew-compose]:not([hidden]) .ms-kept summary, [data-crew-quote]'],
    ['Compare the choices', 'Play both paths after Skip. If the crew invented a consequence, open My version and change it. Try it again and save a draft copy. Your edits stay out of the crew discussion.', '[data-crew-check-mode]:not([hidden]), [data-crew-message]']]);
  if (find('details[data-handoff]')) add('Give the player a choice', [
    ['Find the last picture', 'Pause after the clue but before the result. Open Let the player choose. Step one frame earlier. Is the clue still clear?', '[data-handoff] summary'],
    ['Choose a scene', 'The approved scene supplies both endings. If you need another one, draft and approve it in a separate tab. Then return here and choose Check again.', '[data-handoff] select, [data-write-choice]'],
    ['Try both timings', 'Open Review playable cut and replay both timings. Play each choice after watching and after Skip. Save a private cut when the moment works.', '[data-review-choice], [data-recheck]']]);
  if (find('[data-reel-example]')) add('Try the miniature film', [
    ['Borrow three shots', 'Choose “Use all three shots” to pin the tour footage once in this project. You can undo the draft before changing any picture, start frame or sound.', '[data-reel-example] [type=submit]:not([hidden]), [data-undo-example]'],
    find('[data-reel-example="clock"]')?
      ['Listen for the key', 'Try Play range on shot 3. Listen for the key moving before her hand closes. Try it without clip sound. Does the surprise still work?', '[data-picture]:last-of-type [data-clip-trim]:not([hidden]) [data-play-range], [data-undo-example]']:
      ['Listen for the cut', 'Try Play range on the school boat, then on the shoes. The silence at frame 120 gives you time to notice what is disappearing.', '[data-picture]:nth-child(2) [data-clip-trim]:not([hidden]) [data-play-range], [data-undo-example]'],
    ['Save your rehearsal', find('[data-reel-example="clock"]')?
      'Make rehearsal MP4 saves your cut privately. Open Compare this rehearsal and see if you can spot who turns the key with the sound off.':
      'Make rehearsal MP4 saves a private movie. Go back to your held frame and choose Check again to try this movie with both endings.', '[data-print-film] button[type=submit]']]);
  if (find('[data-reel-camera]')) add('Film a game scene', [
    ['Check the camera', 'Pick the approved take and the shot it should fill. Compare the staged picture with the written direction. Anything missing from the set needs to be staged or filmed separately.', '[data-reel-camera] select[name=take]'],
    ['Choose the start', 'Scrub the first game frame. The two counters show where this moment lives in the game and in your cut. Check First and Last before filming.', '[data-find-frame]'],
    ['Protect the choice', 'In a playable opening, end before control to hide the outcome. For a standalone film, you may want to show it. If the shot is too long, choose a shorter one.', '[data-before-control], [data-reel-camera] [name=from]'],
    ['Keep a clean shot', 'Film this shot saves a silent clip of the set on your host. Your other trims stay in place. Make the rehearsal to remember the three shot choices.', '[data-reel-camera] button[type=submit]']]);
  if (find('[data-keep-cut-note]')) add('Test a crew reply', [
    ...(find('[data-crew-test]') ? [['Try a suggestion', 'Use the control under a reply to try the timing, sound, timer or reminder. Listen with the volume set comfortably.', '[data-crew-test]']] :
      [['Invite the crew', 'You can send the timing question to your chosen team, or try the two stops yourself. A note needs no model.', '[data-ask-cut]']]),
    ['Record what happened', 'Describe what you actually noticed and name any frames you compared. Save the observation on the private Canvas. No crew request or change to the cut follows.', '[data-keep-cut-note] textarea']]);
  add('Build a world', [
    ['Walk a small route', 'Block a doorway, a landmark and a destination in plain shapes. Check scale at eye height and test collision before adding terrain, foliage or weather.'],
    ['Reuse a prop', 'Try the same prop under a second light and in a second scene. Check its pivot, materials and texture cost. Verify permission before using maps or scanned places.', 'a[href="/studio/library"]']],
    'Help me test scale, navigation and the hardest camera angle in one small location before expanding the world.');
  add('Edit picture and sound', [cut, listen, review], 'Help me inspect the cut and sound separately. Suggest a single timing change to audition, then tell me how to compare it with the original.');
  add('Choose agents and models', [scope, settings, permissions], 'Which specialist should own this decision and what should a separate reviewer check? Keep the next task small.');
  add('Prepare a release', [audience,
    ['Verify the exact version', 'Play or watch the export on the target device. Check credits, music rights and any live AI behavior. Preview the listing separately before deciding to publish.', 'a[href$="/play"], a[href*="/release"], #report']],
    'Give me a short pre-release checklist covering the actual export, accessibility, rights and audience promise.');

  if (find('[data-link-panel]')) add('Cut to a playable choice', [
    ['Find the last image', 'Scrub to the image you want to see just before control changes hands. The same shot can appear twice. Pick the right occurrence.', '[data-dr-frame]'],
    ['Choose a scene', 'Connect a playable choice lists approved Story lab takes from approved passages in this project. Save the mark independently of a review note.', '[data-link-panel] summary'],
    ['Check both ways in', 'Open the saved frame. Watch the directions, then skip them. Can the player still make an informed choice?', '[data-link-list] a, [data-link-panel] summary']]);
  if (find('[data-sc-guides]')) add('Give a scene crew context', [
    ['Choose the right references', 'A standalone film uses Film and Shared guidance. A playable scene uses Game and Shared guidance, including for the opening. You can choose up to four.', '[data-sc-guides] summary'],
    ['Check the extra words', 'Check a passage separately to include the source words. Preview guidance before asking the crew. Previewing leaves the models idle.', '[data-sc-preview], [data-sc-guides] summary']]);
  if (find('[data-first-writers]')) add('Get help with a first draft', [
    ['Choose one moment', 'Highlight the words where something changes. The team can work from a single saved version. You can also save a continuity note right here.', '[data-body]'],
    ['Ask for alternatives', 'Use Write with the team to see your selection, then pick writers and decide which words to share. You can try a different emphasis without changing the approved source.', '[data-first-writers]']]);

  // Follow only the tools the first pass exposes. Recipes, notes and
  // project names are private and never needed to choose a lesson.
  const firstPass = find('[data-saved-picture], [data-first-picture]');
  const firstIndex = lessons.length;
  let lastFirst;
  if (firstPass) add('Try your first pass', []);
  function teachFirstPass() {
    if (!firstPass) return;
    const current = lessons[firstIndex];
    const available = name => firstPass.querySelector('[data-ip-' + name + ']:not([hidden])');
    const kind = !firstPass.hidden && firstPass.dataset.ipKind;
    const steps = [];
    if (!kind) {
      steps.push(['Find a visual piece', 'Choose a film, animation or game in your idea. A piece with a saved version opens in its editor. You can keep writing a book in Manuscript.', '[data-ip-pick], [data-piece-go], [data-start-together], [data-ip-choice], [data-shared-plan]']);
    } else {
      const compared = !!available('report');
      if (kind === 'scene') {
        if (compared) steps.push(['Compare paths', 'Open the rehearsal note. Did the two choices lead to different results? Check what a player might miss by skipping. Copying a note only prepares a draft.', '[data-ip-report] summary']);
        steps.push(['Step inside the shot', 'Watch once, then take control early. Walk toward an object and choose an ending. Try the other path. Back to idea returns to this exact frame.', '[data-ip-try]']);
      } else if (kind === 'drawing') {
        steps.push(['Find the strongest pose', 'Play the action, then drag the slider back until you can tell what the character is about to do. Later you can hold that drawing longer in Cel Studio.', '[data-ip-scrub]']);
      } else if (kind === 'landscape') {
        steps.push(['Go from camera to control', 'Let the second shot finish. Where do you want to go first? Try again and skip to the controls early. You can take a walk or race here.', '[data-ip-try]']);
      } else {
        steps.push(['Play your first move', 'Try one move without reading ahead. What tells you that it worked? Return to the idea to compare another game. Closing the player ends this run.', '[data-ip-try]']);
      }
      const movie = available('movie');
      if (movie) {
        const clip = [
          ['Trim the video', 'Move the preview slider and choose Start here. Move it again and choose End here. Both frames count. Keep at least three frames. Full clip undoes the trim.', '[data-ip-movie-first]'],
          ['Render a silent movie', 'Render video makes the selected frames in this browser. Download the finished movie for someone to watch. A movie leaves player choices out.', '[data-ip-movie-make]']
        ];
        if (available('movie-file')) clip.unshift(['Keep this cut', 'Download the finished video before you change the trim or switch starters. Your offline HTML copy includes the full action.', '[data-ip-movie-file]']);
        if (available('library')) {
          if (available('open-assembly')) {
            clip.unshift(['Make a rough cut', 'Choose Start a cut to open the whole pinned clip. Use Add shot, give your cut a title and choose Create cut. Log a take keeps the review frame for shot planning.', '[data-ip-open-assembly]']);
          } else if (available('open-link')) {
            clip.unshift(['Find the pinned video', 'Open this exact version in the Library. You can check the file and credit before using it elsewhere.', '[data-ip-open-link]']);
          } else {
            clip.splice(1, 0, ['Continue in Studio', 'Give the shot a title. Pick a frame inside your trim and choose “Use current frame” to mark it for review. Pin to Library keeps the finished file on your Studio host.', '[data-ip-name]']);
          }
        }
        if (movie.open) steps.unshift(...clip);
        else steps.push(...clip);
      }
      if(available('variations'))steps.push(['Try a variation', 'Choose a single change and try Show original. Return to the variation to use it in the editor or your download. Keep any rendered video you want before changing settings.', '[data-ip-variation]']);
      if(available('team'))steps.push(['Try with the team', 'See who can help with this starter. Open the first pass to prepare a question. No messages go out when you open it.', '[data-ip-team]']);
      if(find('[data-starter-try]'))steps.push(['Test a suggestion', 'Try one change from the crew. Show original switches back on the same frame. You can choose another suggestion without saving.', '[data-starter-try]']);
      else if(find('[data-starter-ask]'))steps.push(['Get an opinion', 'Prepare a crew question to see the settings and the three jobs in Canvas. Ask for separate replies to try the suggestions here.', '[data-starter-ask]']);
      if(find('[data-lead-try]'))steps.push(['Compare one difference', 'Take the lead’s test to the preview. Toggle between the two versions, then end the comparison to keep exploring. Save your choice in the editor.', '[data-lead-try]']);
      else if(find('[data-lead-ask]'))steps.push(['Bring in a lead', 'Ask the lead to choose one difference to test after the specialists finish. Canvas shows which settings would be included.', '[data-lead-ask]']);
      if(find('[data-starter-combine]'))steps.push(['Try together', 'Choose a combination to test two or three suggestions at once. Show original switches them all off. Try individual suggestions to see which one made a difference.', '[data-starter-combine]']);
      steps.push(['Take it offline', 'Download one HTML file and open it in a browser. It keeps this entire starter and its controls. Your pitch, notes and other pieces stay in Studio.', '[data-ip-download]']);
      if(available('godot'))steps.push(['Open the game in Godot', 'Extract the ZIP. In Godot 4, import godot/project.godot and press F5. Compare with index.html. During a comparison, switch versions first to download the one you want.', '[data-ip-godot]']);
      if (firstPass.hasAttribute('data-first-picture')) {
        steps.push(['Make it yours', 'Choose the editor you want before you save the plan. The editor opens with the full setup. Save your first revision there.', '[data-first-picture] [type=submit]']);
      } else if (firstPass.querySelector('[data-ip-pick]')) {
        steps.push(['Carry it into the plan', 'Check the first piece and any shared rule before saving the plan. Open the chosen editor there to make changes.', '[data-ip-trial] a']);
      } else {
        steps.push(['Edit this piece', 'Open the editor for this piece. Save a version with the piece to resume it directly later.', '[data-piece-go]']);
      }
    }
    current.steps = steps;
    const screen = [kind, !!available('report'), !!available('movie')?.open, !!available('movie-file'),
      !!available('movie'), !!available('open-link'), !!available('team'), !!firstPass.querySelector('[data-ip-pick]')].join('/');
    if (screen !== lastFirst) {
      if (kind || lesson === current) {
        lesson = kind ? current : lessons[0];
        step = 0;
        select.value = String(kind ? firstIndex : 0);
      }
      lastFirst = screen;
      if (search.value) matches();
    }
  }

  lessons.forEach(({label}, i) => select.add(new Option(label, String(i))));
  const notes = new Map();
  const search = get('input');
  // Match the creator's words to a specific step, even on an offline host.
  // No question leaves the dialog until the creator explicitly moves a draft.
  const keywords = value => value.toLowerCase().match(/[a-z0-9]{3,}/gu)
    ?.filter(term => !/^(how|can|for|the|when|why|what|which|with|and|does|use|you|are|help|from|this|want|your|should)$/u.test(term)) ?? [];
  const synonyms = {
    music:'sound', audio:'sound', noise:'sound', video:'film', movie:'film', scene:'shot',
    npc:'character', speech:'voice', animate:'performance', design:'plan', camera:'shot',
    landscape:'terrain', level:'world', map:'terrain', test:'playtest', controls:'input',
    distribute:'release', steam:'release', export:'release', marketing:'pitch',
    agent:'agents', team:'crew', change:'switch', provider:'model', gemini:'antigravity',
    login:'sign', subscription:'client', account:'client', setup:'client', gpt:'chatgpt'
  };
  function matches() {
    const results = get('[data-matches]');
    results.replaceChildren();
    const query = search.value.trim();
    if (!query) return;
    const words = [...new Set(keywords(query).flatMap(w => [w, synonyms[w]].filter(Boolean)))];
    const seen = new Set();
    const choices = lessons.flatMap(({label, steps}, i) => steps.map(([title, tip], j) => {
      const score = words.reduce((sum, term) => sum + (title.toLowerCase().includes(term) ? 4 :
        tip.toLowerCase().includes(term) ? 2 : label.toLowerCase().includes(term) ? 1 : 0), 0);
      return {score, title, i, j};
    })).sort((a,b) => b.score - a.score);
    for (const {score,title,i,j} of choices) {
      if (!score || seen.size === 3) break;
      if (seen.has(title)) continue;
      seen.add(title);
      const hit = document.createElement('button');
      hit.textContent = title;
      hit.type = 'button';
      hit.onclick = () => {
        get('.gb-ask').open = false;
        select.value = String(i);
        lesson = lessons[i];
        step = j;
        render();
        select.focus();
      };
      results.append(hit);
    }
    if (!seen.size) results.textContent = 'No close lesson. Try a tool, a task or a creative role.';
    if (composer || (invitation && lesson.crew)) {
      const handoff = document.createElement('button');
      handoff.type = 'button';
      handoff.textContent = 'Use my question as the team draft';
      handoff.onclick = () => {
        if (notes.has(lesson) && notes.get(lesson) !== query) {
          handoff.textContent = 'You already edited the draft below';
          draft.focus();
          return;
        }
        notes.set(lesson, query);
        get('.gb-ask').open = false;
        render();
        draft.focus();
      };
      results.append(handoff);
    }
  }
  search.oninput = matches;
  let step = 0;
  let lesson = lessons[0];
  let target;
  let marked;
  let timeout;
  const floating = () => dock !== 'off';
  function place() {
    launch.dataset.dock = dock;
    panel.dataset.dock = dock;
    get('[data-move]').textContent = dock === 'left' ? 'Move right' : 'Move left';
    get('[data-hide]').textContent = floating() ? 'Hide floating guide' : 'Float guide';
    if (floating()) document.body.append(launch);
    else document.querySelector('.header-inner nav').append(launch);
  }
  function save(position) {
    dock = position;
    try { localStorage.setItem(key, dock); } catch { /* keep this tab's choice */ }
    place();
  }
  function show(element) {
    panel.close();
    for (let node = element; node && node !== main; node = node.parentElement) {
      if (node.tagName === 'DETAILS') node.open = true;
    }
    if (element.tabIndex < 0 && !element.hasAttribute('tabindex')) element.tabIndex = -1;
    element.focus({preventScroll:true});
    element.scrollIntoView({block:'center', inline:'nearest'});
    marked?.classList.remove('gb-point');
    marked = element;
    marked.classList.add('gb-point');
    clearTimeout(timeout);
    timeout = setTimeout(() => marked.classList.remove('gb-point'), 4500);
    avoidControls();
  }
  function render() {
    const [title, tip, selector] = lesson.steps[step];
    get('.gb-part').textContent = 'Step ' + (step + 1) + ' of ' + lesson.steps.length;
    get('h2').textContent = title;
    get('.gb-tip').textContent = tip;
    const front = find('dialog[data-su-film][open], dialog[data-camera-dialog][open]');
    target = selector && [...main.querySelectorAll(selector)].find(node =>
      (!front || front.contains(node)) && !node.closest('dialog:not([open])') &&
      !node.closest('[hidden], [inert]') && !node.disabled && (node.getClientRects().length || node.closest('details:not([open])')));
    const actions = get('.gb-actions');
    actions.replaceChildren();
    if (target) {
      const point = document.createElement('button');
      point.type = 'button';
      point.textContent = 'Show me where';
      point.onclick = () => show(target);
      actions.append(point);
    }
    get('[data-back]').disabled = !step;
    get('[data-next]').textContent = step === lesson.steps.length - 1 ? 'Done' : 'Next step →';
    const brief = invitation && lesson.crew;
    get('.gb-draft').hidden = !(composer || brief) || !lesson.question;
    get('[role=status]').textContent = '';
    if ((composer || brief) && lesson.question) {
      draft.maxLength = (brief ? invitation : composer).maxLength;
      get('.gb-draft button').textContent = brief ? 'Draft for the ' + (brief === 'meeting' ? 'encounter' : 'film') + ' crew' : 'Move draft to Canvas';
      draft.value = notes.get(lesson) ?? lesson.question;
      get('[data-pick]').hidden = !canPick();
      get('[data-transfer]').textContent = brief
        ? 'This sets the crew and fills an empty brief in the editor. You can still change it before preparing the discussion.'
        : canPick()
        ? 'Review recipients and permissions on Canvas. Nothing is sent here.'
        : 'This fills the Canvas note. Team questions need team chat enabled.';
    }
    main.dispatchEvent(new CustomEvent('gamebrain:lesson', {detail: {panel, title, topic: lesson.label, point:show}}));
    get('.gb-lessons').scrollTop = 0;
  }
  draft.oninput = () => notes.set(lesson, draft.value);
  function moveDraft(choose) {
    const status = get('[role=status]');
    if (!draft.value.trim()) { draft.focus(); return; }
    if (invitation && lesson.crew) {
      if (invitation.value || invitation.readOnly || invitation.disabled || invitation.closest('[inert]')) {
        status.textContent = 'The brief is busy or already has words. Your text is unchanged.';
        return;
      }
      if (draft.value.length > invitation.maxLength) {
        status.textContent = 'Shorten the question to ' + invitation.maxLength + ' characters.';
        return;
      }
      if (branch && branch.value !== lesson.crew) {
        if (find('[data-ip-hold]:checked')) {
          status.textContent = 'Your encounter has checked lines. Review those before switching crews.';
          return;
        }
        branch.value = lesson.crew;
        branch.dispatchEvent(new Event('change', {bubbles:true}));
      }
      invitation.value = draft.value;
      invitation.dispatchEvent(new Event('input', {bubbles:true}));
      show(invitation);
      return;
    }
    if (!composer) return;
    if (composer.value || composer.readOnly || composer.disabled || !composer.getClientRects().length || (choose && !canPick())) {
      status.textContent = 'Canvas is busy or already has a draft. Your text is unchanged.';
      return;
    }
    if (draft.value.length > composer.maxLength) {
      status.textContent = 'Shorten the question to ' + composer.maxLength + ' characters.';
      return;
    }
    composer.value = draft.value;
    composer.dispatchEvent(new Event('input', {bubbles:true}));
    show(composer);
    if (choose) address.click();
  }
  get('.gb-draft button').onclick = () => moveDraft(false);
  get('[data-pick]').onclick = () => moveDraft(true);
  select.onchange = () => { lesson = lessons[select.value]; step = 0; render(); };
  get('[data-back]').onclick = () => { if (step) step--; render(); };
  get('[data-next]').onclick = () => {
    if (step === lesson.steps.length - 1) { step = 0; panel.close(); return; }
    step++;
    render();
  };
  get('[data-move]').onclick = () => save(dock === 'left' ? 'right' : 'left');
  get('[data-close]').onclick = () => panel.close();
  get('[data-hide]').onclick = () => {
    panel.close();
    save(floating() ? 'off' : 'right');
    (find('dialog[data-su-film][open] [data-su-guide], dialog[data-camera-dialog][open] [data-camera-guide]') || launch).focus();
  };
  if (find('[data-three-films]')) main.addEventListener('gamebrain:guide', () => {
    find('#screen video')?.pause();
    const untimed = find('#untimed');
    if (untimed && !untimed.checked && find('#decision:not([hidden]) #choice-timer:not([hidden])')) {
      untimed.checked = true;
      untimed.dispatchEvent(new Event('change'));
    }
  });
  let lastPanel;
  let activity;
  if (playable) {
    activity = find('[data-ip-editor] [data-ip-table][open]') ? pages.voice : find('[data-ip-all]') ? pages.crew : pages.cut;
    const track = event => {
      const target = event.target;
      activity = target.closest('[data-ip-booth]') ? pages.voice :
        target.closest('[data-ip-visits], [data-ip-exchange], [data-ip-talk]') ? pages.meeting :
        target.closest('[data-ip-team], [data-ip-crew]') ? pages.crew :
        target.closest('[data-ip-package], [data-ip-prepare], [data-ip-save], [data-ip-save-draft], [data-ip-history]') ? pages.build : pages.cut;
    };
    playable.addEventListener('focusin', track);
    playable.addEventListener('pointerdown', track);
  }
  launch.onclick = () => {
    document.body.append(panel);
    teachFirstPass();
    if (activity && lastPanel !== activity) {
      const i = lessons.findIndex(item => item.label === activity);
      if (i >= 0) {
        lastPanel = activity;
        select.value = String(i);
        if (lesson !== lessons[i]) {lesson = lessons[i];step = 0;}
      }
    }
    const topic = [...lessonStages].find(([where]) => {
      const part = find(where);
      return part && !part.closest('[hidden], details:not([open])');
    })?.[1];
    if (topic) {
      for (const video of main.querySelectorAll('[data-surface] video, [data-artwork] [data-qs-video]'))
        if (!video.paused) video.pause();
      if (lastPanel !== topic) {
        lastPanel = topic;
        const i = lessons.findIndex(item => item.label === topic);
        select.value = String(i);
        lesson = lessons[i];
        step = 0;
      }
    } else if (lessonStages.size && lastPanel) {
      lastPanel = undefined;
      select.value = '0';
      lesson = lessons[0];
      step = 0;
    }
    const tool = find('[data-film-stage] [data-fs-panel]:not([hidden])')?.dataset.fsPanel;
    // Follow a change of workbench once, then let the creator browse freely.
    if (tool && lastPanel !== tool) {
      const voice = tool === 'voices';
      const label = voice ? 'Record dialogue and time the mouth' : 'Direct a scene';
      const i = lessons.findIndex(entry => entry.label === label);
      if (i >= 0) {
        lastPanel = tool;
        select.value = String(i);
        lesson = lessons[i];
        step = voice ? (find('[data-fs-line-settings]:not([hidden])') ? 2 : 0)
          : ({cast: 0, camera: 1, set: 2, look: 3})[tool] ?? 0;
      }
    }
    render();
    panel.showModal();
    main.dispatchEvent(new Event('gamebrain:guide'));
    (get('.gb-walk[open] summary') || select).focus();
  };

  // A modal makes the floating launcher inert. Keep the same lessons
  // available inside the editor, with native focus return on Escape.
  for (const box of main.querySelectorAll('dialog[data-su-film], dialog[data-watch-letters], dialog[data-camera-dialog]')) {
    const titles = box.hasAttribute('data-watch-letters');
    const camera = box.hasAttribute('data-camera-dialog');
    const help = document.createElement('button');
    help.type = 'button';
    help.className = 'quiet';
    help.setAttribute('aria-label', camera ? 'Open camera guide' : titles ? 'Open title guide' : 'Open print guide');
    help.setAttribute('aria-haspopup', 'dialog');
    help.dataset[camera ? 'cameraGuide' : titles ? 'btGuide' : 'suGuide'] = '';
    help.textContent = 'Guide';
    help.onclick = launch.onclick;
    if (camera) box.querySelector('[data-camera-close]').before(help);
    else if (titles) box.querySelector('[data-bt-close]').before(help);
    else box.prepend(help);
  }
  const editorAreas = '[data-breakdown] :is(header, .sb-tools, [role=status], [data-entries], .sb-scope), [data-reg-mentions][open], [data-reg-hint], [data-route-editor] :is(.fl-view, .lw-preview, #step-in, #cue, #instructions, #version, #earlier, #look-match, #location-team, #movie-status, .lw-confirm)';
  const printAreas = '.su-view, [data-su-package][open], [data-artwork] .qs-screen, [data-artwork] .qs-story, [data-qs-window], [data-qs-notice], [data-print-picker], [data-title-picker]';
  // Keep the launcher out of the way of editors, playback and focused controls.
  let frame, resized = false;
  function avoidControls(event) {
    if (event?.type === 'resize') resized = true;
    if (frame || !floating() || panel.open) return;
    frame = requestAnimationFrame(() => {
      frame = undefined;
      // Escape returns keyboard focus here. Reposition on rotation or resize
      // even then, without moving focus or jumping during a click.
      const overGame = [...main.querySelectorAll('iframe')].some(node => {
        const box = launch.getBoundingClientRect(), rect = node.getBoundingClientRect();
        return rect.width && rect.height && rect.left < box.right && rect.right > box.left &&
          rect.top < box.bottom && rect.bottom > box.top;
      });
      const keepPosition = !resized && !overGame && launch.matches(':hover, :focus-visible');
      resized = false;
      if (!floating() || panel.open || keepPosition || launch.matches(':active')) return;
      launch.dataset.dock = dock;
      launch.classList.remove('gb-flip', 'gb-raise', 'gb-high', 'gb-top', 'gb-pitch');
      // A wrapped label can leave only the edge of a field under the button.
      // Reserve the entire composer and open timing tables, including clipped
      // rows about to scroll into view, before sampling smaller controls.
      const reserved = [...main.querySelectorAll('[data-fs-captured], [data-fs-cover], .jt-side, .jt-copy .jt-top, .jt-copy [data-jt-total], .jt-room form, .gmp-side, .bp .bp-reading, .bp [data-pair-status], .gmp .gmp-note, .gmp-plan, .gmp [data-status], .stage-inspector > p, .stage-monitor .stage-note, .stage-monitor [data-next], .stage-monitor .stage-controls, [data-compose], [data-reading][open], .lc-motion, .lc-queue, iframe, .rr-desk label, .rr-desk .rr-issue, .lc-frame-check[open] table, .cm-info, .cm-time, .cm-keys, .cm-image, .cm-strip, .sj [data-trim-note], .sj [data-image-note], .sj [data-listen], .sj [data-saved-note], .mg [data-mg-status], .mg [data-mg-job], [data-workshop] aside, [data-workshop] #notice, [data-prop-return], [data-direct], [data-rooms] [data-message], .fn [data-read], .fn [data-state], .fn [data-correction], .fn [data-result], .fn .fn-watch, .fn #fn-error, .ed-save, .ed [data-pauses][open], .ed [data-channels][open], .ed [data-labels][open], [data-compare-edits][open], [data-edit-decision] form, [data-edit-decision] .decision-excerpt, .ct-stage, .ct-result, .ct-source, .cf-picture, .cf-comment, .cf-inbox, [data-cf-compose] .cf-reader, [data-cf-status], [data-cf-exchange][open], [data-closeup], [data-compare] .rm-proof, [data-compare] [data-note], [data-compare] [data-divider], .qr-story, .qr-source .qr-row, .qr-source .qr-check, .qr-source [data-q-content] p, .qr-source [data-q-diff]>p, .quest-uses li, [data-q-prediction], .lv-direction .lv-row, .pj-piece>div:first-child, .pj-piece details p, .pj-pieces>p, .pj-pieces h2, .pj-name[open], .pj-action>p, .sq-lines, .sq-scenes h2, .sq-gaps, .sq-desk aside, .sq-desk header, [data-views], [data-try-form], #compare-crew, .fs-transport, [data-try-change], .ce-msg, .gbset-list-heading, .gbset-bar, .gbset-meta, #gbset-return, #gbset-format-info, #gbset-guide, .gbset-settings h2, .gmp .gmp-view, .gmp .gmp-note, .gmp [data-status], .gmp [data-edit], .gmp [data-export], .ag-heading, .ag-gesture, .ag-readout, .ag .ac-hint, .ag .ag-table, [data-sky-panel][open]')]
        .map(node => node.getBoundingClientRect());
      for (const part of main.querySelectorAll('[data-flight-plan] :is(canvas, label, [data-flight-note], [data-flight-where], [data-flight-report]), [data-earth-preview] :is(canvas, label, [data-earth-distance], [data-earth-count], [data-earth-status]), [data-three-films] :is(video, #decision, .check, #picture-text), .ms video, .match-voice, .ms-aloud :is(li, .na-play, .na-top, .na-send, [data-na-export], [data-na-missing], [data-na-combine]), [data-handoff][open], [data-film-mark], [data-canvas-lines][open], [data-desk] [data-lesson], [data-desk] .fm-frame, [data-desk] [data-crew][open], [data-lines] .fm-block, [data-continuity][open], [data-fixed-turn][open], [data-story-run], [data-lessons], [data-path-form] .sp-quote, [data-transition-screen], .st-paper, .st [data-scene-notes], [data-route-film], [data-route-review] video, [data-chapter-map] .mp-list, .ms-adapt:has([data-rework]), .mi-offer, [data-impact-review] :is(.mi-quotes,.mi-work,.mi-selections)'))
        reserved.push(part.getBoundingClientRect());
      for (const part of main.querySelectorAll('[data-guide-clear], .idea-room>blockquote, .idea-room>h1, .is-rule, .is-make>.is-actions, [data-fs-dressing][open], .tk [data-take]:target header, .tk .tk-transport, .film-stage .fs-screen, .oc-card, .oc-difference, .oc-cinema, .lc-opening-copy, [data-choice-stage], [data-choice-checks], .lc-first-help'))
        reserved.push(part.getBoundingClientRect());
      for (const part of main.querySelectorAll(editorAreas)) reserved.push(part.getBoundingClientRect());
      if (lessonStages.size) for (const part of main.querySelectorAll(printAreas))
        reserved.push(part.getBoundingClientRect());
      // At phone widths the corner of a wrapped link can fall between
      // sample points. Reserve its entire hit target, including the edge.
      for (const el of main.querySelectorAll('.studio-entry a, .studio-entry button, #idea-note, #idea-brief, [data-ch-progress], [data-ch-state], .sc-desk h1, .sc-parts h2, .sc-desk .sc-brief'))
        reserved.push(el.getBoundingClientRect());
      if (playable) for (const node of playable.querySelectorAll(
        '.ip-exchange, .ip-quote, .ip-notes, [data-ip-reading], [data-ip-session], [data-ip-line-notice], [data-ip-using], [data-ip-stale], [data-ip-story], [data-ip-source], [data-ip-question], [data-ip-prompt], [data-ip-result]'))
        reserved.push(node.getBoundingClientRect());
      const obstructs = () => {
        const box = launch.getBoundingClientRect();
        if (reserved.some(rect => rect.left < box.right && rect.right > box.left &&
          rect.top < box.bottom && rect.bottom > box.top)) return true;
        for (const dx of [6, box.width / 2, box.width - 6]) {
          for (const dy of [6, box.height / 2, box.height - 6]) {
            if (document.elementsFromPoint(box.left + dx, box.top + dy).some(el =>
              !launch.contains(el) && el.closest('a,button,input,select,textarea,summary,video,audio,canvas,iframe,[contenteditable=true],.gb-point,.lc-frame-check table,[data-chapter-cut] aside,[data-timing-label],[data-last-picture],[data-dc-brief],[data-dc-results],[data-dc-totals],[data-dc-restored],[data-dc-error],.pc-scrub,.pc-foot,[data-scene=message],.pl-clock output,.fl-drawing .fl-row,.fl-note,.fl-tip,.fl-view'))) return true;
          }
        }
        return false;
      };
      // A full-width composer can occupy both lower corners. Test both
      // sides again at each height so the team picker stays reachable.
      for (const height of ['', 'gb-raise', 'gb-high', 'gb-top']) {
        if (height) launch.classList.add(height);
        if (!obstructs()) return;
        launch.classList.add('gb-flip');
        if (!obstructs()) return;
        launch.classList.remove('gb-flip');
        if (height) launch.classList.remove(height);
      }
      // A phone can have a full-width playable preview in every lower
      // corner. Try the space beside the pitch button while it is in view.
      const pitch = main.querySelector('.studio-entry .idea-start .action')?.getBoundingClientRect();
      if (pitch?.top >= 12 && pitch.bottom <= innerHeight - 12) {
        launch.style.setProperty('--gb-pitch-y', pitch.top + 'px');
        launch.classList.add('gb-pitch');
        launch.classList.toggle('gb-flip', dock === 'left');
        const box = launch.getBoundingClientRect();
        if (box.left >= pitch.right + 8 && box.bottom <= pitch.bottom + 1 && !obstructs()) return;
        launch.classList.remove('gb-pitch', 'gb-flip');
      }
      // When both pitch actions share a line, the question has a free end margin.
      // Only dock if the whole button fits beside the label and clears the controls.
      const label = main.querySelector('.studio-entry label[for=idea-brief]')?.getBoundingClientRect();
      if (label?.top >= 12 && label.bottom <= innerHeight - 12) {
        launch.classList.add('gb-pitch');
        launch.classList.toggle('gb-flip', dock === 'left');
        const height = launch.getBoundingClientRect().height;
        launch.style.setProperty('--gb-pitch-y', (label.top + (label.height - height) / 2) + 'px');
        const box = launch.getBoundingClientRect();
        if (box.left >= label.right + 8 && box.top >= label.top && box.bottom <= label.bottom && !obstructs()) return;
        launch.classList.remove('gb-pitch', 'gb-flip');
      }
      // If all corners cover controls, the launcher stays in the document
      // after the work. Moving it into the header while scrolling can reflow
      // the whole page between touch-down and click on a small screen.
      // After the first fallback, keep its space when the guide floats again.
      launch.setAttribute('data-rested', '');
      launch.dataset.dock = 'off';
    });
  }
  place();
  avoidControls();
  // Switching a scene from Watch to Play can reveal an iframe without
  // scrolling the page, resizing the viewport or moving keyboard focus.
  const games = new ResizeObserver(avoidControls);
  for (const part of main.querySelectorAll(editorAreas)) games.observe(part);
  if (lessonStages.size) for (const part of main.querySelectorAll(printAreas + ', [data-su-package]'))
    games.observe(part);
  for (const node of main.querySelectorAll('[data-fs-captured], [data-fs-cover], .stage-monitor, [data-story-run], [data-path-form], [data-transition], .ms-aloud .na-desk, .ms-aloud .na-play, .ms-aloud [data-na-missing], .match-voice')) games.observe(node);
  for (const player of main.querySelectorAll('[data-three-films] :is(video, #decision, #picture-text), .ms video, [data-held-frame], [data-chapter-cut] .ms-screening')) games.observe(player);
  for (const node of main.querySelectorAll('iframe, .lc-motion, .lc-queue, .sj [data-trim], .sj [data-study], .mg [data-mg-stage], .mg [data-mg-print], [data-direct], [data-closeup], [data-rooms] [data-message], .fn [data-read], .fn [data-state], .fn [data-correction], .fn [data-result], .fn .fn-watch, .ed-save, .ed [data-pauses], .ed [data-channels], .ed [data-labels], [data-edit-decision], .ct-stage, .ct-result, [data-ct-cards], .cf-desk, .cf-inbox, [data-cf-status], [data-views]')) games.observe(node);
  if (playable) for (const node of playable.querySelectorAll('.ip-exchange, [data-ip-reads], [data-ip-notes], [data-ip-story], [data-ip-source], [data-ip-turn], [data-ip-result]'))
    games.observe(node);
  new MutationObserver(changes => {
    let changed = false;
    for (const change of changes) for (const child of [...change.removedNodes, ...change.addedNodes]) {
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      for (const node of child.matches('iframe') ? [child] : child.querySelectorAll('iframe')) {
        if (main.contains(node)) games.observe(node);
        else games.unobserve(node);
        changed = true;
      }
    }
    if (changed) avoidControls();
  }).observe(main, {subtree:true,childList:true});
  addEventListener('resize', avoidControls);
  addEventListener('scroll', avoidControls, true);
  main.addEventListener('toggle', avoidControls, true);
  document.addEventListener('focusin', avoidControls);
  panel.addEventListener('close', () => {
    if (!panel.open) panel.remove();
    avoidControls();
  });
})();
