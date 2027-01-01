import {sourceLinks} from './stage-board-page.mjs';
import {invitation,privateCredits} from './inside-crew-page.mjs';
import {displayClock,reactions,sides} from './inside-rules.mjs';
import {stageTime} from './stage.mjs';

function branchEditor(settings,clock,e,side){
  const choice=settings[side];
  const shots=selected=>clock.shots.map(({index},i)=>`<option value="${index}"${selected===index?' selected':''}>Shot ${i+1}</option>`).join('');
  const mark=side==='left'?'Left':'Right';
  return `<fieldset class="ip-branch" data-ip-side="${side}"><legend>${mark} mark</legend>
    <div class="ip-twin">
      <label>Action<input data-field="label" required maxlength="60" value="${e(choice.label)}"></label>
      <label>Reaction<select data-field="gesture">${Object.entries(reactions).map(([key,label])=>
        `<option value="${key}"${choice.gesture===key?' selected':''}>${label}</option>`).join('')}</select></label>
    </div>
    <div class="ip-twin">
      <label>Cut to<select data-field="first"><option value="-1">End here</option>${shots(choice.first)}</select></label>
      <label>Play through<select data-field="last"><option value="-1">End here</option>${shots(choice.last)}</select></label>
    </div>
    <label>Consequence<textarea data-field="reply" maxlength="200" rows="2" required>${e(choice.reply)}</textarea></label>
  </fieldset>`;
}

const paces=`<option value="measured">Measured</option><option value="steady" selected>Steady</option>
  <option value="urgent">Urgent</option>`;

function conversationPanel(pair,base,open){
  if(!pair)return '<p>To let the player talk to a character, add a second performer on Film stage and save a new scene.</p>';
  return `<details class="ip-team" data-ip-visits${open?' open':''}>
    <summary>Talk to a character <span data-ip-cast></span></summary>
    <p>Give the other performer a line to remember. The player can return after a promise to hear what changed.</p>
    <p><a href="${base}/workspace?job=characters" data-ip-write target="_blank" rel="noopener">Write with the character crew ↗</a></p>
    <div class="ip-files">
      <button type="button" data-ip-load-lines>Check for characters</button>
      <span data-ip-found role="status"></span>
    </div>
    <div class="ip-read" data-ip-pick hidden>
      <label>Recent conversations<select data-ip-candidate></select></label>
      <details data-ip-inspect>
        <summary>Read the four lines</summary>
        <dl>
          <dt>First meeting</dt><dd data-ip-greeting dir="auto"></dd>
          <dt>You</dt><dd data-ip-choice dir="auto"></dd>
          <dt>If pressed</dt><dd data-ip-fallback dir="auto"></dd>
          <dt>Return visit</dt><dd data-ip-return dir="auto"></dd>
        </dl>
        <a data-ip-work target="_blank" rel="noopener">Open saved conversation ↗</a>
      </details>
      <div class="ip-files">
        <button type="button" data-ip-use-words>Try these lines</button>
        <button type="button" data-ip-restore-words hidden>Undo replacement</button>
      </div>
    </div>
    <p data-ip-credited hidden><a data-ip-original target="_blank" rel="noopener"></a> <span data-ip-credit-state></span></p>
    <label class="ip-consent"><input type="checkbox" data-edit="speak">Include this conversation</label>
    <div class="ip-words" data-ip-words hidden>
      <button data-ip-example type="button">Try an example</button>
      <label>Character name<input maxlength="80" autocomplete="off" data-dialogue="name"></label>
      <label>First meeting<textarea rows="2" maxlength="420" data-dialogue="greeting"></textarea></label>
      <label>Player’s promise<textarea rows="2" maxlength="300" data-dialogue="choice"></textarea></label>
      <label>If pressed for more<textarea rows="2" maxlength="420" data-dialogue="fallback"></textarea></label>
      <label>On returning<textarea rows="2" maxlength="420" data-dialogue="return"></textarea></label>
      <label>After the return<select data-dialogue="gate">
        <option value="none">Keep both paths open</option>
        <option value="left">Unlock the left path</option>
        <option value="right">Unlock the right path</option>
      </select></label>
      <p>Talk, make the promise, step away and talk again. Try the other ending without talking. Restart clears the memory.</p>
      <details class="ip-record" data-ip-booth>
        <summary>Cast recordings <span data-ip-spoken></span></summary>
        <details class="ip-table" data-ip-table>
          <summary>Make a local table read</summary>
          <p>Record all four lines in one mission. No voice service account needed.</p>
          <p data-ip-available></p>
          <a data-ip-table-access target="_blank" rel="noopener" href="${base}/missions?agents=1#scope" hidden>Set project permissions ↗</a>
          <div data-ip-casting hidden>
            <label><span data-ip-character>Character</span><select data-ip-partner></select></label>
            <label>Character pace<select data-ip-partner-pace>${paces}</select></label>
            <label>Your character<select data-ip-player></select></label>
            <label>Your pace<select data-ip-player-pace>${paces}</select></label>
            <details>
              <summary>Review all four lines</summary>
              <dl data-ip-rehearsal></dl>
            </details>
            <button type="button" class="ip-main" data-ip-record>Prepare table read</button>
          </div>
          <div class="ip-files">
            <a data-ip-mission target="_blank" rel="noopener" hidden>Open mission ↗</a>
            <button type="button" data-ip-table-refresh>Check for takes</button>
          </div>
          <p role="status" data-ip-session></p>
          <label data-ip-library-reads hidden>Table reads for this scene<select data-ip-recent-reads></select></label>
          <div data-ip-reads></div>
        </details>
        <p>Each line can play a different voice. Leave a line as text to keep it silent.</p>
        <label>Line to perform<select data-ip-part>
          <option value="greeting">First meeting</option>
          <option value="choice">Player’s promise</option>
          <option value="fallback">If pressed</option>
          <option value="return">On returning</option>
        </select></label>
        <div class="ip-quote"><strong data-ip-who dir="auto"></strong><p data-ip-excerpt dir="auto"></p></div>
        <p data-ip-using></p>
        <button type="button" data-ip-clear-voice hidden>Remove recording</button>
        <label>Pinned recording<select data-ip-sample><option value="">Choose a recording</option></select></label>
        <div class="ip-files">
          <button type="button" data-ip-hear disabled>Listen</button>
          <button type="button" data-ip-assign disabled>Use this take</button>
        </div>
        <p role="status" data-ip-listening></p>
        <p>Pin a WAV or MP3 of up to 24 seconds in the <a href="/studio/library?kind=audio" target="_blank" rel="noopener">Library ↗</a>. Listen for other sounds in the file. Studio performers move their lips. Imported models keep their own motion.</p>
        <button type="button" data-ip-rescan>Refresh recordings</button>
      </details>
      <p data-ip-stale hidden></p>
    </div>
  </details>`;
}

export function front(){
  return `<div class="ip-front">
    <div class="ip-meta"><span data-ip-state aria-live="polite">Preparing the stage…</span><span data-ip-clock></span></div>
    <div class="ip-screen"><canvas data-ip-stage tabindex="0" aria-label="Interactive film and movement controls"></canvas></div>
    <div class="ip-bar">
      <button class="ip-main" data-ip-play disabled>Play</button>
      <button data-ip-skip disabled>Take control</button>
      <button data-ip-back hidden>Try other path</button>
      <button data-ip-restart disabled>Restart</button>
      <button data-ip-mute hidden>Mute</button>
    </div>
    <div class="ip-caption" data-ip-story hidden role="status" aria-atomic="true">
      <strong data-ip-beat></strong><span data-ip-caption dir="auto"></span><span data-ip-clue dir="auto"></span>
    </div>
    <section class="ip-turn" data-ip-turn hidden>
      <section class="ip-exchange" data-ip-exchange hidden aria-label="Conversation">
        <div aria-live="polite"><strong data-ip-speaker dir="auto"></strong><p data-ip-line dir="auto"></p><span data-ip-memory></span></div>
        <button data-ip-promise class="ip-main" dir="auto"></button>
        <div class="ip-files">
          <button data-ip-repeat hidden>Hear again</button>
          <button data-ip-ask>Press for more</button>
          <button data-ip-retract>Change my mind</button>
          <button data-ip-away>Step away</button>
        </div>
      </section>
      <div data-ip-routes>
        <h2 data-ip-question></h2>
        <button data-ip-talk hidden></button>
        <div class="ip-actions"><button data-ip-left></button><button data-ip-right></button></div>
        <p data-ip-prompt role="status"></p>
        <button class="ip-main" data-ip-choose disabled>Confirm</button>
      </div>
    </section>
    <section class="ip-result" data-ip-result hidden aria-live="polite">
      <h2 data-ip-answer></h2><p data-ip-outcome></p>
    </section>
    <p class="ip-error" data-ip-problem role="alert"></p>
  </div>`;
}

function captionPermission(story,e){
  if(!story)return '';
  if(!story.current)return '<p>These story captions belong to an earlier review. Start with a current approval to include them in a new build.</p>';
  const {cues:s}=story;
  const lines=[['Opening',s.opening],['Spoken line',s.line],['Clue',s.clue],['After skipping',s.reminder],
    ['When the clue returns',s.echo],[s.left,s.leftLater],[s.right,s.rightLater]];
  return `<fieldset class="ip-captions">
    <legend>Story captions</legend>
    <details><summary>Review the lines and both payoffs</summary>
      <dl>${lines.map(([title,value])=>`<dt dir="auto">${e(title)}</dt><dd dir="auto">${e(value)}</dd>`).join('')}</dl>
    </details>
    <label class="ip-consent"><input type="checkbox" name="includeCaptions" autocomplete="off">
      <span>Include these captions in the playable HTML and Godot project. Anyone with a copy can read both endings.</span>
    </label>
    <p data-ip-caption-notice role="status"></p>
  </fieldset>`;
}

function packagePanel(base,url,scene,pack,story,e){
  if(!pack)return '';
  const {previous,media,recent}=pack;
  const build=previous&&base+'/revisions/'+e(previous.id)+'/play';
  return `<details class="ip-package" data-ip-package${previous?' open':''}>
    <summary>Playable builds${recent.length?' · '+recent.length:''}</summary>
    ${previous?`<section class="ip-saved"><strong>${e(previous.label)}</strong>
      <div class="ip-files"><a href="${build}/export?format=html" data-ip-download download>Download offline HTML ↓</a>
      <a href="${url}/${scene}/inside?godot=${e(previous.id)}" data-ip-godot download>Godot project ↓</a>
      <a href="${base}/canvas?revision=${e(previous.id)}">Play on Canvas →</a></div>
      <a href="${base}/branching-film?source=${e(previous.id)}" data-ip-connect>Connect to another scene →</a>
      <p>These links open the saved copy. Build again to include edits.</p>
      ${previous.decision?'<p>This HTML and Godot project include story captions. Check the box again to keep captions in your next revision.</p>':''}
      <p>Godot 4 includes the 3D set, actions and selected media. Lighting and effects will look different. Unzip and import godot/project.godot.</p>
      ${privateCredits(base,previous.crew,e)}</section>`:''}
    <form data-ip-build method="post">
      <label>Private revision name<input name="label" required maxlength="80" placeholder="First playable cut" autocomplete="off"></label>
      <p>The single HTML file includes both outcomes, the cast and all shot settings. Anyone with a copy can extract the contents.</p>
      ${media.length?`<label class="ip-consent"><input type="checkbox" name="include" required>
        <span>Include the ${e(new Intl.ListFormat('en').format(media))}. I have permission to use this material.</span></label>`:''}
      <label class="ip-consent" data-ip-line-permission hidden>
        <input type="checkbox" name="includeLines" disabled>
        <span data-ip-agree-lines></span>
      </label>
      <p data-ip-line-notice hidden></p>
      ${captionPermission(story,e)}
      <button class="ip-main">Build private revision</button>
      <p role="status" data-ip-progress></p>
    </form>
    ${recent.length?`<details><summary>Open earlier directions</summary><ul>
      ${recent.map(({id,label})=>`<li><a href="${url}/${scene}/inside?revision=${e(id)}">${e(label)}</a></li>`).join('')}
    </ul></details>`:''}
  </details>`;
}

export function insideContent({base,url,record,source,settings,pack,working,story,fromRevision,drafts=[],team,castChoices=[],speaker,lines,tableId},e){
  const {id,cast,plan}=record;
  const clock=stageTime(plan);
  const draft=working&&{id:working.id,number:working.number,note:working.note,department:working.department,parked:working.parked};
  const captions=pack&&story?.current?{source:working?'rehearsal.'+working.id:fromRevision,decision:story.key}:undefined;
  const spec={source:url,base,draft,fromRevision,cues:story?.cues,captions,figures:cast.map(r=>r.data),plan,settings,team,castChoices,speaker,lines,tableId};
  return `<section class="ip ip-studio" data-ip-editor data-ip="${e(JSON.stringify(spec))}">
    <header class="ip-top">
      <div><a href="${url}/${id}">← Film stage · Scene ${record.number}</a>
        <h1>Make it playable</h1>${sourceLinks(base,source)}</div>
      <div class="ip-files">
        <button data-ip-save-draft>Save rehearsal</button>
        <button data-ip-crew>Direct with crew</button>
        ${pack?'<button class="ip-main" data-ip-prepare aria-label="Build and download">Build<span class="ip-wide"> and download</span></button>':''}
      </div>
    </header>
    <div class="ip-drafts">
      <span data-ip-kept role="status">${working?`Rehearsal v${working.number}${working.incomplete?' · In progress':''} · Private`:'Save unfinished work privately in Studio.'}</span>
      <details data-ip-history>
        <summary>History (<span data-ip-total>${drafts.length}</span>)</summary>
        <p>Each save keeps the choices, conversation, matching recordings, credits and unsent crew note. Unfinished words are welcome. Review sharing and media permissions again when you reopen.</p>
        <ol data-ip-versions>${drafts.map(d=>`<li><a href="${url}/${id}/inside?rehearsal=${d.id}" target="_blank" rel="noopener">
          v${d.number}${d.fromNumber?' from v'+d.fromNumber:''} · <bdi>${e(d.name||'Untitled')}</bdi> · After frame ${d.frame+1}${d.incomplete?' · In progress':''} ↗</a></li>`).join('')}</ol>
      </details>
    </div>
    ${story?`<div class="ip-story-link" data-ip-source>
      <a href="${base}/story-lab/${story.id}" target="_blank" rel="noopener">Story Lab · v${story.version} ↗</a>
      ${story.current?'':'<strong>Earlier decision. Review the current take before sharing.</strong>'}
      <span>Builds include the title, actions and results. You decide whether to include story captions.</span>
    </div>`:''}
    <div class="ip-desk">
      <div class="ip-monitor">
        ${front()}
        <section class="ip-reel"><p>Hand over after a shot</p>
          <div class="ip-strip" data-ip-strip></div>
        </section>
        <div class="ip-files ip-transfer">
          <button data-ip-open>Open choices</button>
          <input type="file" accept=".json,application/json" data-ip-file hidden>
          <button data-ip-save>Save choices ↓</button>
        </div>
        <details class="ip-teach"><summary>How to direct a handoff</summary>
          <p>Stop on the last frame the audience needs to understand the choice. Try picking both sides without watching the opening. Can you tell what changes?</p>
          <p>The film mix pauses while you move. A conversation can play its own recordings. With two actors you can add a conversation. Tap the character’s name or press E to talk. When you confirm, your actor reacts and the film cuts to the shots you picked. Those shots keep their original blocking and sound. Movement stays inside the choice.</p>
          <p>Use the arrows or WASD to move and Space to confirm. You can also tap a destination, then confirm. Escape pauses. Stay inside the lit acting area. Imported scenery has no collision mesh.</p>
        </details>
      </div>
      <div class="ip-fields">
        <aside data-ip-notes class="ip-notes" aria-label="Direction checks" hidden></aside>
        ${invitation(base,team,e,cast.length===2)}
        ${packagePanel(base,url,id,pack,story,e)}
        <label>Title<input data-edit="name" required maxlength="80" value="${e(settings.name)}"></label>
        <fieldset><legend>Hand over control</legend>
          <label>Playable actor<select data-edit="slot">
            ${cast.map(({data},i)=>`<option value="${i?'b':'a'}">${i?'B':'A'} · ${e(data.name)}</option>`).join('')}
          </select></label>
          <label>Stop at the end of<select data-ip-shot>${clock.shots.map(({end,index})=>
            `<option value="${end-1}">Shot ${index+1} · ${displayClock(end-1)}</option>`).join('')}<option value="-1" disabled>Custom frame</option></select></label>
          <label>Hand over after frame <output data-ip-at></output><input aria-label="Handoff frame" type="range" min="0" max="${clock.frames-1}" data-edit="at" value="${settings.at}"></label>
          <label>Ask the player<input data-edit="question" maxlength="100" required value="${e(settings.question)}"></label>
        </fieldset>
        ${conversationPanel(cast.length===2,base,!!settings.talk)}
        <p>Each mark leads to a reaction, then a shot or a run of shots. Choose End here to finish on the reaction.</p>
        <p data-ip-animated hidden>Imported actors use their own motion when they move. To choose a reaction, use a Studio performer or a character pinned with all six moves.</p>
        <p data-ip-moves hidden>This character walks to either mark. Choose Captured gesture, Guard or Jump as the response. Follow the reaction with a shot or end there.</p>
        ${sides.map(side=>branchEditor(settings,clock,e,side)).join('')}
        <p>Save choices keeps the words and direction in a small JSON file. Save a rehearsal to keep matching recordings in Studio. Use it again with a saved scene. Your original movie stays unchanged.</p>
        <p role="status" data-ip-info></p>
      </div>
    </div>
  </section><script type="module" src="/figure/inside-editor.mjs"></script>`;
}
