import {dressingPanel,cutawayPanel} from './stage-props-panel.mjs';
import {canvasDirection} from './canvas-direction.mjs';
import {front} from './inside-markup.mjs';
import {reactions} from './inside-rules.mjs';
import {keepWithPiece} from '../production/work-page.mjs';
import {finishPanel} from './stage-finish-page.mjs';
import {actingPanel,actingInvitation} from './stage-rehearsal-page.mjs';
import {attention} from './stage-focus.mjs';
import {cuePanel} from './stage-cue-panel.mjs';
import {voicePanel,dialogueStrip} from './stage-voice-panel.mjs';
import {piecePanel,avatarPanel} from './stage-model-panel.mjs';
import {stageProfile,stageStyles,surfaceModes,intervals} from './stage-style.mjs';
import {formats,sets,plateModes,lights,marks,finishes,views,sizes,moves,heights,lenses,focusModes} from './stage.mjs';
import {boardStrip,playerPass} from './stage-board-page.mjs';
import {stageAssignment} from './stage-crew-page.mjs';
import {bodies,suits,faces,moves as motions} from './recipe.mjs';

import {sitePanel} from './stage-site-panel.mjs';

function gamePanel(game,base,e){
  if(!game)return '';
  const {id,title,version,revisions,events,event}=game;
  return `<section data-fs-game="${e(id)}" data-version="${version}" class="fs-game" hidden aria-label="Place the film in your game">
    <strong>Back to <a href="${base}/levels/${e(id)}">${e(title)} · v${version}</a></strong>
    <p>${revisions.length?'Choose a private version to continue. Your earlier cuts stay intact.':'Create a private game from this saved level, then review where the film plays.'}</p>
    ${revisions.length?`<label>Start from<select data-fs-version>${revisions.map(row=>
      `<option value="${e(row.id)}">${row.original?'Original game':row.count+(row.count===1?' scene':' scenes')} · ${e(row.label)} · ${e(row.id.slice(0,7))}</option>`).join('')}</select></label>`:''}
    <label>${event?'Suggested moment · check the location':'When should the film play?'}
      <select data-fs-moment required>
        <option value="">Choose a game event</option>
        ${events.map(([key,label,note])=>`<option value="${e(key)}" data-hint="${e(note||'')}"${event===key?' selected':''}>${e(label)}</option>`).join('')}
      </select>
    </label>
    <p data-fs-when aria-live="polite"></p>
    <button type="button" data-fs-use-film class="ac-main">${revisions.length?'Review in game cinematics →':'Build private game and review →'}</button>
    <p data-fs-problem role="alert"></p>
  </section>`;
}

function blenderPanel(config,action,e){
  if(!config)return '';
  const {media,native}=config;
  return `<details data-fs-blender>
    <summary>Edit in Blender</summary>
    <form method="post" action="${action}?export=blender">
      <p>Continue this saved performance with editable camera cuts, actors, motion and lighting. Studio keeps the original. Grading, weather and depth of field will look different.</p>
      ${media.length?`<label class="fs-blender-media"><input type="checkbox" name="include" value="yes" required>
        <span>Include the ${e(new Intl.ListFormat('en').format(media))}. I have permission to use this material.</span></label>`:''}
      <div class="ac-save">
        ${native?'<button name="format" value="blend" class="ac-main">Download .blend ↓</button>':''}
        <button name="format" value="kit">Blender kit ↓</button>
      </div>
      <p>${native?'Open the .blend file and press Space to play. ':''}The kit includes source models and instructions for building the same scene on another computer.</p>
    </form>
    <p>In your own Studio .blend, keep the cuts and picture size. In Scripting, open <b>Return cameras to GameBrain.py</b> and press Run Script. Only run the text from a file you trust.</p>
    <label class="fs-camera-file">Preview the Cameras.json beside your .blend
      <input type="file" accept=".json,application/json" data-fs-load-cameras>
    </label>
    <span data-fs-camera-status role="status"></span>
    <p>Compare movement, lens and focus on this device. Your actors, set, dialogue and cuts stay here.</p>
  </details>`;
}

function controlRoom(){
  const direction=(key,label)=>`<fieldset>
    <legend>${label}</legend>
    <label>Action<input dir="auto" name="${key}-label" maxlength="60" required></label>
    <label>Result<textarea dir="auto" name="${key}-reply" maxlength="200" rows="2" required></textarea></label>
    <label>Reaction<select name="${key}-gesture">
      ${Object.entries(reactions).map(([key,name])=>`<option value="${key}">${name}</option>`).join('')}
    </select></label>
    <label>Cut to<select name="${key}-shot"></select></label>
  </fieldset>`;
  return `<template data-fs-trial>
    <dialog class="ip fs-choice" aria-labelledby="fs-choice-title">
      <header><h2 id="fs-choice-title">Try a choice</h2>
        <button type="button" data-return>Back to edit</button>
      </header>
      <div class="fs-choice-room">
        <div class="fs-choice-play">
          ${front()}
          <p class="fs-when" data-when></p>
        </div>
        <form autocomplete="off">
          <details open>
            <summary>Direct the choice</summary>
            <label>Question<input dir="auto" name="question" maxlength="100" required></label>
            <div class="fs-switch">
              <label>Who moves?<select name="slot"><option value="a">Actor A</option><option value="b">Actor B</option></select></label>
              <label>After frame<input type="number" name="frame" min="1" step="1" required></label>
            </div>
            <div class="ip-files"><button type="button" data-use-frame>Use playhead</button>
              <button type="button" data-end-shot>End of shot</button></div>
            <div class="fs-switch">${direction('left','Left')}\n${direction('right','Right')}</div>
          </details>
          <p data-alert role="status"></p>
          <p class="fs-when" data-scope></p>
          <div class="ip-files">
            <button type="submit" class="ip-main" data-save-choice>Save rehearsal</button>
            <button type="button" data-reset-choice>Reset choice</button>
          </div>
        </form>
      </div>
    </dialog>
  </template>`;
}

export function stageContent({game,blender,project,back,sites=[],lead,record,plan,source,story,fitting,finishTest,finishHistory=[],actingTest,actingHistory=[],drafts=[],reference=null,match=null,recent=null,plays=null,script=null,start=null,advice=null,guest=null,standby=null,team=null,panel='camera',history,roles,printing,film,look,canPin=false,recordable=false,plates=[],voices=[],models=[],assignments,chosen},e){
  const base='/studio/projects/'+project.id,actor=base+'/actors/'+lead.id,url=lead.id?actor+'/stage':base+'/film-stage';
  const partner=record?.cast[1]??standby;
  const projectStyle=look&&stageProfile('project',look);
  const comparison=finishTest&&{subject:finishTest.subject,frame:finishTest.frame,lesson:finishTest.lesson,
    left:finishTest.left,right:finishTest.right,a:finishTest.a,b:finishTest.b,auto:finishTest.access?.auto};
  const review=team?'/crew/'+team.id:'';
  const voiceCrew=team?.team==='dubbing',scouting=team?.team==='scouting';
  const rehearsal=actingTest&&{subject:actingTest.subject,frame:actingTest.frame,slot:actingTest.slot,auto:actingTest.access?.auto};
  const config={base,url,reference,story,panel,review,rehearsal,startingFrame:advice?.frame,guest:guest?.id,voiceCrew,scouting,cameraSource:blender?.source,id:record?.id??null,lead,partner,plan,printing,film,projectStyle,comparison,sites:sites.map(row=>row.site)};
  const options=index=>Object.entries(index).map(([value,label])=>
    `<option value="${value}">${e(Array.isArray(label)?label[0]:label)}</option>`).join('');
  const slider=(key,label,min,max)=>`<label>${label} <span class="fs-reading" aria-hidden="true" data-fs-read="${key}"></span>
    <input type="range" data-fs-adjust="${key}" min="${min}" max="${max}" step="1"></label>`;
  const select=(type,key,label,index)=>`<label>${label}<select data-fs-${type}="${key}">${options(index)}</select></label>`;
  const performance=side=>`<div class="fs-pair">
    <label>Start delay · frames<input type="number" data-fs-delay="${side}" min="0" max="575" step="1" inputmode="numeric"></label>
    <label>Motion<select data-fs-finish="${side}">${options(finishes)}</select></label>
  </div>`;
  const leadMenu=record&&!team&&!finishTest&&!actingTest;
  const cast=roles.rows.filter(r=>leadMenu||r.id!==lead.id);
  if(leadMenu)for(const row of [lead,back?.recast]){
    const id=row?.id??row?.take;
    if(id&&!cast.some(r=>r.id===id))cast.unshift({id,name:row.data?.name??row.name,version:row.version});
  }
  const performanceOptions=()=>cast.map(t=>`<option value="${t.id}">${e(t.name)} · v${t.version}</option>`).join('');
  const direct=side=>`<div class="fs-pair" data-fs-preview="${side}">
    ${Object.entries({motion:['Action',motions],body:['Build',bodies],face:['Gaze',faces],suit:['Outfit',suits]}).map(([key,[label,list]])=>
      `<label>${label}<select data-fs-performer="${side}" data-fs-trait="${key}">${options(list)}</select></label>`).join('')}
  </div>`;
  if(partner?.version&&!cast.some(r=>r.id===partner.id))cast.unshift({id:partner.id,name:partner.data.name,version:partner.version});
  const title=record?'Scene '+record.number:'Film stage';
  return `<section class="ac film-stage" inert data-film-stage="${e(JSON.stringify(config))}">
    <header class="ac-head">
      <div>
        <div class="ac-links">${lead.id?`<a data-fs-lead-link href="${actor}">← ${e(lead.data.name)} · v${lead.version}</a>`:`<a href="${base}/actors">← Performance Studio</a>`}
          ${record?`<a href="${url}/${record.id}/inside" data-fs-inside>Make it playable →</a>`:''}
          <a href="${base}/branching-film">Branching film</a>
          ${drafts.length?'<a href="#playable-drafts">Rehearsals</a>':''}
          <a href="#saved-scenes">Saved scenes</a><a href="${base}/content">Video studio</a>
          ${team?`<a href="${base}/workspace/${team.id}">Team discussion</a>`:''}</div>
        <h1>${title}</h1>
      </div>
      <div class="ac-save">
        <label class="ac-name"><span class="sr-only">Scene name</span><input data-fs-name dir="auto" placeholder="Name this scene" maxlength="80" value="${e(plan.title??'')}"></label>
        <button data-fs-still>Frame PNG ↓</button><button data-fs-list>Shot list ↓</button>
        <button data-fs-save class="ac-main">${record?'Save as new':team?'Save and compare':guest?'Save and play':'Save scene'}</button>
      </div>
    </header>
    ${guest?`<section class="fs-desk-link" data-fs-guest>
      <div><strong>Meet ${e(guest.words.name)}</strong>
        <p dir="auto">${e(guest.words.greeting)}</p>
        <p>Use two performers. Save to try the conversation in the game. The film and character keep their own versions.</p>
      </div>
      <div class="ac-links">
        <a href="${base}/workspace/${guest.workflow}/output/${guest.id}">Original character</a>
        ${guest.scenes.length?`<details><summary>Use an existing scene</summary>
          ${guest.scenes.map(row=>`<p><a href="${base}/actors/${row.take}/stage/${row.id}/inside?conversation=${guest.id}">${e(row.title||row.lead)} · Scene ${row.number}</a></p>`).join('')}
        </details>`:''}
      </div>
    </section>`:''}
    ${keepWithPiece(back,e)}
    ${story?`<div data-fs-story class="fs-desk-link">
      <div><strong>Story Lab · v${story.version} · <bdi>${e(story.cues.title)}</bdi></strong>
        <p>Choose <strong>Try a choice</strong> to act out both paths with a stand-in. Watch for the clue, then try skipping it. Save from there to keep the story link.</p>
        <button type="button" data-fs-place-actions>Place both actions</button>
      </div>
      <a href="${base}/story-lab/${story.id}">Back to the scene</a>
    </div>`:''}
    ${fitting?`<div class="fs-desk-link" data-fs-fitting>
      <div><strong>${e(fitting.label)} · Take v${lead.version} · Three shots</strong>
        <p>${e(fitting.tip)}</p></div>
      <a href="${actor}">← Performance Studio</a>
    </div>`:''}
    ${start?`<div data-fs-pitch class="fs-desk-link">
      <div><strong>${e(start.labels.join(' · '))}</strong>
        <p>Starting choices from ${start.fromStory?'story version '+start.fromStory:start.back?'the production plan':start.canvas?'your Canvas rehearsal':'your idea'}. Press Play, then try a different performance in Cast.</p></div>
      ${start.fromStory?`<a href="${base}/${e(start.returnTo)}">← Story version ${start.fromStory}</a>`:start.back?'':start.canvas?`<a href="${base}/canvas">← Canvas</a>`:`<div class="ac-links"><a href="${base}/idea">My idea</a>
        <a href="${base}/${e(start.review)}">${e(start.reviewLabel)} →</a></div>`}
    </div>`:''}
    ${team?`<section class="fs-desk-link" data-fs-work>
      <div><strong>${e(team.title)}</strong>
        <p>${scouting?'Select a Landscape version in Set &amp; light and save, or compare on a scene filmed outdoors.':voiceCrew?'Choose a saved scene with dialogue or give this one a voice and save it. You can hear the changes before keeping them.':'Choose a saved scene or save this one to compare the team’s choices. You decide what to keep.'}</p></div>
      ${history.rows.length?`<a class="ac-main" href="${base}/actors/${history.rows[0].take}/stage/${history.rows[0].id}${review}">Compare on latest scene →</a>`:''}
    </section>`:''}
    <div class="ac-status"><span data-fs-status role="status">Preparing the stage…</span><span data-fs-error role="alert"></span></div>
    <div class="ac-desk">
      <section class="ac-preview" aria-label="Scene monitor">
        <div class="fs-screen">
          <canvas data-fs-view width="1280" height="720" aria-label="Stage preview"></canvas>
          <div data-fs-monitor-labels aria-hidden="true" hidden><span>A</span><span>B</span></div>
          <div data-fs-cast-view role="group" aria-label="Voice rehearsal monitor" hidden>
            <button type="button" data-fs-monitor-mode="cut">Cut</button>
            <button type="button" data-fs-monitor-mode="stage">Stage</button>
            <button type="button" data-fs-monitor-mode="faces">Faces</button>
            <button type="button" data-fs-monitor-back aria-label="Previous rehearsal frame">‹</button>
            <span data-fs-monitor-frame></span>
            <button type="button" data-fs-monitor-next aria-label="Next rehearsal frame">›</button>
          </div>
          <p data-fs-missing hidden role="status"></p>
          <p data-fs-off hidden>WebGL 2 is unavailable. Set the shots here and render on a compatible Studio host.</p>
        </div>
        <div class="fs-transport">
          <button data-fs-play>Play</button>
          <button data-fs-back aria-label="Previous frame">−1</button>
          <input type="range" min="1" step="1" max="${record?.frames??1}" value="${(comparison?.frame??0)+1}" data-fs-time aria-label="Frame in scene">
          <button data-fs-next aria-label="Next frame">+1</button>
        </div>
        <div class="ac-under"><output data-fs-clock></output><span data-fs-pose></span>
          ${canPin?'<button type="button" data-fs-capture title="Keep a full-size PNG in this project’s private Library">Pin frame</button>':''}
          <button type="button" data-fs-choice aria-haspopup="dialog">Try a choice</button>
        </div>
        ${canPin?`<div class="fs-captured" data-fs-captured hidden>
          <span role="status" data-fs-kept></span>
          <a data-fs-open-still target="_blank" rel="noopener" hidden>Open in Library ↗</a>
          <a data-fs-make-title target="_blank" rel="noopener" hidden>Design a title ↗</a>
          <a data-fs-try-art target="_blank" rel="noopener" hidden>Try as project art ↗</a>
          <button type="button" data-fs-dismiss aria-label="Dismiss picture links">×</button>
        </div>`:''}
        <section class="fs-cover" data-fs-cover aria-label="Foreground check" hidden>
          <span data-fs-covered></span>
          <button type="button" data-fs-adjust-cover aria-haspopup="dialog">Adjust outline</button>
          <details><summary>Ask the compositing crew</summary>
            <form method="post" action="${base}/workspace" autocomplete="off" target="_blank" rel="noopener">
              <input type="hidden" name="recipient" value="platefit">
              <input type="hidden" name="via" value="film-stage">
              <input type="hidden" name="question">
              <p data-fs-frame-note></p>
              <p>Review and edit the words on Canvas before sending. No images go to the crew.</p>
              <button type="submit">Open team draft ↗</button>
            </form>
          </details>
        </section>
        ${controlRoom()}
        ${dialogueStrip}
        <div class="fs-strip" data-fs-strip role="group" aria-label="Cut to shot"></div>
        ${record&&blender?`<section data-fs-camera-audition class="fs-audition" aria-label="Compare cameras" hidden>
          <div class="ac-save"><strong data-fs-visible-camera></strong><button data-fs-alternate>Compare saved</button></div>
          <p>Jump to a shot above. Pick the cameras to bring into your edit. You can still undo before saving a new scene.</p>
          <div class="ac-save"><button data-fs-test-shot></button><button data-fs-test-all></button></div>
          <div class="ac-save"><button data-fs-accept-cameras class="ac-main"></button><button data-fs-cancel-cameras>Cancel</button></div>
        </section>`:''}
        ${boardStrip(base,reference,!!record,e,match,recent,source)}
        ${playerPass(base,plays,e)}
        <div class="ac-save fs-edit">
          <button data-fs-split>Cut here</button><button type="button" data-fs-cut-check aria-haspopup="dialog" hidden>Check a cut</button>
          <button data-fs-add>+ Shot</button>
          <button data-fs-cast>Cast a partner</button><button data-fs-copy>Duplicate</button><button data-fs-remove>Remove shot</button>
        </div>
        <div class="fs-export" data-fs-export hidden>
          <div class="ac-save">
            <button data-fs-render class="ac-main">Render MP4</button><button data-fs-pin>Pin movie</button>
            <button data-fs-cut class="ac-main">Start rough cut</button>
            <a data-fs-edit>Open rough cut →</a><a data-fs-subtitles hidden>Captions →</a><a data-fs-download download="scene.mp4">MP4 ↓</a>
          </div>
          <p data-fs-message></p>
          ${gamePanel(game,base,e)}
          ${record?blenderPanel(blender,url+'/'+record.id,e):''}
          <video data-fs-video controls playsinline preload="metadata" aria-label="Saved scene"></video>
        </div>
      </section>
      <section data-fs-direct aria-label="Direct the scene">
        ${advice?canvasDirection(advice,e):''}
        <div class="fs-tabs" role="group" aria-label="Stage controls">
          <button data-fs-tab="camera" aria-pressed="true">Camera</button>
          <button data-fs-tab="cast" aria-pressed="false">Cast</button>
          <button data-fs-tab="voices" aria-pressed="false">Voices</button>
          <button data-fs-tab="cues" aria-pressed="false">Sound</button>
          <button data-fs-tab="set" aria-pressed="false">Set &amp; light</button>
          <button data-fs-tab="model" aria-pressed="false" aria-label="3D set piece">3D</button>
          <button data-fs-tab="look" aria-pressed="false">Look</button>
        </div>
        ${finishPanel(base,finishTest,e)}
        ${actingPanel(base,actingTest,e)}
        <fieldset class="fs-controls" data-fs-input>
          <div data-fs-panel="camera">
            <div class="fs-title"><h2 data-fs-title>Shot</h2><div>
              <button data-fs-left aria-label="Move shot earlier">←</button>
              <button data-fs-right aria-label="Move shot later">→</button></div></div>
            <div class="fs-pair">
              ${select('shot','view','Subject',views)}
              ${select('shot','size','Frame',sizes)}
              ${select('shot','move','Movement',moves)}
              ${select('shot','height','Camera height',heights)}
              ${select('shot','lens','Lens',lenses)}
              ${select('shot','focus','Focus',focusModes)}
            </div>
            <div data-fs-optics class="fs-optics">
              <div class="fs-pair">
                <label>As the lens changes
                  <select data-fs-distance>
                    <option value="frame">Keep framing</option>
                    <option value="distance">Keep distance</option>
                  </select>
                </label>
                <label>End lens
                  <select data-fs-end-lens>
                    <option value="">No zoom</option>
                    ${options(lenses)}
                  </select>
                </label>
              </div>
              <p><strong data-fs-lens-now></strong> <span data-fs-lens-tip></span></p>
              <div data-fs-lens-part hidden>
                <p>This shot uses part of the original camera move. Both lens values refer to the full move.</p>
                <button type="button" data-fs-whole-move>Fit full move to this shot</button>
              </div>
              <details>
                <summary>Dial in a lens · 14–200 mm</summary>
                <div class="fs-pair">
                  <label>Start (mm)<input type="number" inputmode="numeric" data-fs-mm min="14" max="200" step="1" required></label>
                  <label>End (mm)<input type="number" inputmode="numeric" data-fs-end-mm min="14" max="200" step="1" placeholder="No zoom"></label>
                </div>
              </details>
            </div>
            <div data-fs-blender-track hidden>
              <strong>Blender camera</strong>
              <p>Position, rotation, lens and focus follow the returned motion. Changing the length retimes it.</p>
              <button data-fs-restore-camera>Use Studio camera</button>
            </div>
            <label>Camera angle <span class="fs-reading" aria-hidden="true" data-fs-value="yaw"></span>
              <input type="range" min="-32" max="32" step="1" data-fs-shot="yaw">
            </label>
            <div class="fs-rack">
              <label>Focus on a performer
                <select data-fs-pull>
                  <option value="">Use camera focus</option>
                  ${options(attention)}
                  <option value="partial" disabled hidden>Part of an earlier move</option>
                </select>
              </label>
              <div data-fs-pull-window hidden>
                <div class="fs-pair">
                  <label>Start · shot frame<input type="number" min="1" step="1" inputmode="numeric" data-fs-pull-from></label>
                  <label>Finish · shot frame<input type="number" min="2" step="1" inputmode="numeric" data-fs-pull-to></label>
                  <button data-fs-pull-mark="0">Start here</button>
                  <button data-fs-pull-mark="1">Finish here</button>
                </div>
              </div>
              <p data-fs-pull-reading hidden></p>
              ${record?'<button data-fs-focus-team hidden>Ask the crew about this frame</button>':''}
            </div>
            <label>Shot length <span class="fs-reading" aria-hidden="true" data-fs-value="frames"></span>
              <input type="range" min="3" max="240" step="1" data-fs-shot="frames">
            </label>
            <div class="fs-timing">
              <button data-fs-less aria-label="Shorten shot one frame">−1</button>
              <button data-fs-span="12">½ s</button><button data-fs-span="24">1 s</button>
              <button data-fs-span="48">2 s</button>
              <button data-fs-plus aria-label="Lengthen shot one frame">+1</button>
            </div>
            <p data-fs-hint></p>
          </div>
          <div data-fs-panel="cast" hidden>
            <p>To cast your own character, pin a GLB with its animations in the <a href="/studio/library?kind=model" target="_blank" rel="noopener">project Library ↗</a>. Each mark can use its own model.</p>
            <h2 data-fs-lead-name>A · ${e(lead.data.name)}</h2>
            ${leadMenu?`<label>A · Performance<select data-fs-lead>${performanceOptions()}</select></label>
              <p>Save as new to keep this cast. Changing a performance replaces a custom model on that mark. A stationary take turns a walking entrance into a hold.</p>`:''}
            ${lead.id?`<p data-fs-lead-detail>${e(motions[lead.data.motion][0])} · Take v${lead.version}</p>`:
              `<p>Preview take · saved with this scene</p>${direct('a')}`}${avatarPanel(models,plan,'a',e)}${performance('a')}
            <h2>Cast a second actor</h2>
            <label>B · Performance
              <select data-fs-partner><option value="">Solo</option><option value="stand-in">Studio partner · preview take</option>
                ${performanceOptions()}
              </select>
            </label>
            <button data-fs-earlier="${roles.before??''}"${roles.before?'':' hidden'}>Load earlier takes</button>
            <div data-fs-b hidden>
              <a data-fs-source></a>${direct('b')}${avatarPanel(models,plan,'b',e)}${performance('b')}
              ${select('plan','marks','Facing',marks)}
              <label>Distance apart <span class="fs-reading" aria-hidden="true" data-fs-value="gap"></span>
                <input data-fs-plan="gap" type="range" min="110" max="300" step="1">
              </label>
              <button data-fs-reverse>Cut to B at this frame</button>
            </div>
            <p>A delayed entrance holds the first pose until its cue. Switching to Solo removes B’s voice and changes B shots to A. Undo brings them back.</p>
            <a href="${base}/actors">Direct another performance →</a>
          </div>
          ${voicePanel(voices,plan,e,recordable?base:null,!!record?.plan.sound,script,record,
            actingInvitation(actingHistory,base,e,actingTest))}
          ${cuePanel(voices,e,!!record)}
          <div data-fs-panel="look" hidden>
            <div class="ac-save"><h2>Color and finish</h2>
              <button type="button" data-fs-browse>Compare looks</button>
            </div>
            <div class="fs-pair fs-scope" role="group" aria-label="Where to apply color">
              <button type="button" data-fs-scene-look aria-pressed="true">Scene default</button>
              <button type="button" data-fs-shot-look aria-pressed="false">This shot</button>
            </div>
            <p data-fs-scope></p>
            <label>Look
              <select data-fs-style>
                <option value="inherit" data-fs-inherit hidden>Follow scene</option>
                <option value="">Original light</option>
                ${projectStyle?`<option value="project">Project look · v${projectStyle.version}</option>`:''}
                <optgroup label="Earlier versions" data-fs-saved-looks hidden></optgroup>
                ${options(stageStyles)}
              </select>
            </label>
            <div data-fs-styled hidden>
              <div class="fs-swatches" data-fs-palette aria-label="Look palette"></div>
              <div class="fs-pair">
                <label>Surface<select data-fs-surface>${options(surfaceModes)}</select></label>
                <label data-fs-timing>Actor timing<select data-fs-rate>${options(intervals)}</select></label>
              </div>
              <label>Color strength <span class="fs-reading" aria-hidden="true" data-fs-strength></span>
                <input data-fs-amount type="range" min="0" max="100" step="1">
              </label>
              <button type="button" aria-pressed="false" data-fs-compare>Compare colors</button>
            </div>
            <p data-fs-instruction></p>
            <button type="button" data-fs-pin-look hidden>Keep this look on this shot</button>
            <button type="button" data-fs-follow-look hidden>Use scene look</button>
            <a href="${base}/look" target="_blank" rel="noopener">Create a custom look ↗</a>
            ${finishHistory.length?`<details data-fs-finish-history><summary>Recent art discussions</summary>
              <ol>${finishHistory.map(item=>`<li><a href="${e(base+item.link)}">${e(item.name)}</a></li>`).join('')}</ol>
            </details>`:''}
          </div>
          ${piecePanel(models,plan,e,base)}
          <div data-fs-panel="set" hidden>
            <h2>Scene settings</h2>
            ${select('plan','format','Screen',formats)}
            ${select('plan','set','Set',sets)}
            ${select('plan','light','Lighting',lights)}
            ${dressingPanel(options,story,e)}
            ${sitePanel(base,sites,e,record?.plan.site)}
            <div class="fs-art">
              <label>Project background
                <select data-fs-image>
                  <option value="">Use the built-in set</option>
                  ${plan.plate&&!plates.some(v=>v.id===plan.plate.version)?`<option value="${plan.plate.version}" disabled>Missing image · pin the original</option>`:''}
                  ${plates.map(v=>`<option value="${v.id}">${e(v.title)} · ${e(v.label)}</option>`).join('')}
                </select>
              </label>
              <div data-fs-art hidden>
                <label>Projection<select data-fs-projection>${options(plateModes)}</select></label>
                <div data-fs-flat>
                  <button type="button" aria-haspopup="dialog" data-fs-foreground>Trace foreground</button>
                  ${slider('zoom','Zoom',100,300)}
                  <div class="fs-pair">${slider('x','Crop left / right',-100,100)}${slider('y','Crop down / up',-100,100)}</div>
                </div>
                <div data-fs-sphere>
                  <div class="fs-pair">${slider('heading','Heading',-180,180)}${slider('tilt','Tilt',-45,45)}</div>
                </div>
                ${slider('shadow','Contact shadow',0,90)}
                <p data-fs-notes></p>
              </div>
              <p data-fs-setup>Pin a still PNG or JPEG up to 4 MiB in the project. Check that you can use it in the finished work.</p>
              <a href="/studio/library?kind=image" target="_blank" rel="noopener">Open the Library ↗</a>
            </div>
            <p data-fs-green>Green screen removes the set and keeps the actors in deep focus for compositing.</p>
          </div>
        </fieldset>
        <div class="ac-save fs-actions"><button data-fs-undo>Undo</button><button data-fs-redo>Redo</button><button data-fs-reset>Reset scene</button></div>
        ${team?'':stageAssignment({base,url,record,assignments,chosen},e)}
        ${drafts.length?`<details id="playable-drafts">
          <summary>${record?'Playable rehearsals for this scene':'Recent playable rehearsals'}</summary>
          <ul>${drafts.slice(0,6).map(d=>`<li><a href="${base}/actors/${d.take}/stage/${d.scene}/inside?rehearsal=${d.id}"><bdi>${e(d.name||'Untitled')}</bdi> · Scene ${d.performance} · v${d.number}${d.incomplete?' · In progress':''}</a></li>`).join('')}</ul>
          <p>Open a rehearsal to see every version for that performance.</p>
        </details>`:''}
        <details id="saved-scenes">
          <summary>${leadMenu?'Saved scenes with '+e(lead.data.name):lead.id?'Saved scenes with this lead':'Saved scenes in this project'}</summary>
          ${lead.id?`<a href="${base}/film-stage#saved-scenes">All project scenes →</a>`:''}
          <ol data-fs-history>${history.rows.map(row=>`<li><a href="${base}/actors/${row.take}/stage/${row.id}${review}">${row.title?e(row.title)+' · ':''}Scene ${row.number} · ${row.shots} shot${row.shots===1?'':'s'} · ${row.printed?'Movie ready':'Saved'}${lead.id?'':' · '+e(row.lead)}</a></li>`).join('')}</ol>
          ${!history.rows.length?'<p>Save a scene to keep its cast, set and camera timing.</p>':''}
          <button data-fs-older="${history.before??''}"${history.before?'':' hidden'}>Earlier scenes</button>
        </details>
      </section>
    </div>
    ${cutawayPanel(options)}
    <dialog class="fs-trace" data-fs-trace aria-labelledby="fs-trace-title">
      <header><h2 id="fs-trace-title">Bring part of the picture forward</h2>
        <button type="button" data-fs-discard-front>Cancel</button></header>
      <p id="fs-trace-tip" data-fs-trace-tip>Outline the object that should cover the cast. Tap its corners and drag points to adjust. Trace up to six shapes on the full image.</p>
      <canvas data-fs-outline tabindex="0" role="application" aria-label="Trace the foreground" aria-describedby="fs-trace-tip fs-trace-keys"></canvas>
      <p data-fs-count-front role="status"></p>
      <div class="fs-edit-shape">
        <button type="button" data-fs-back-point>Remove point</button>
        <button type="button" data-fs-next-path>Add another</button>
        <select data-fs-previous-path aria-label="Edit foreground shape"></select>
        <button type="button" data-fs-clear-path>Clear this shape</button>
      </div>
      <details><summary>Keyboard controls</summary>
        <p id="fs-trace-keys">Use arrows to move the crosshair or the selected point. Hold Shift for small steps. Enter adds a point. Use the bracket keys to select a point, Space to go back to adding points and Delete to remove one.</p>
      </details>
      <footer>
        <button type="button" data-fs-preview-front>See with cast</button>
        <button type="button" class="ac-primary" data-fs-apply-front>Apply foreground</button>
      </footer>
    </dialog>
    <dialog class="fs-wall" aria-labelledby="fs-wall-title" data-fs-wall>
      <header>
        <h2 id="fs-wall-title" data-fs-wall-title>Compare looks</h2>
        <button type="button" data-fs-wall-close autofocus>Cancel</button>
      </header>
      <div class="fs-wall-body">
        <div class="fs-wall-compare">
          <div class="fs-wipe">
            <canvas data-fs-before aria-hidden="true"></canvas>
            <canvas data-fs-after aria-hidden="true"></canvas>
            <i></i>
            <input type="range" min="0" max="100" value="48" data-fs-wipe aria-label="Wipe between the reference and the selected look">
          </div>
          <div class="fs-legend"><span data-fs-before-label></span><b data-fs-after-label aria-live="polite"></b></div>
          <div class="fs-pair">
            <button type="button" data-fs-anchor>Use as reference</button>
            <button type="button" data-fs-start-over>Original reference</button>
          </div>
          <div class="fs-learn" role="group" aria-label="Art direction for this style">
            <button type="button" data-fs-learn-shape>Shape</button>
            <button type="button" data-fs-learn-surface>Materials</button>
            <button type="button" data-fs-learn-motion>Motion</button>
          </div>
          <p data-fs-craft aria-live="polite"></p>
          <button type="button" data-fs-ask-color>Ask the art team</button>
          <p data-fs-ask-why></p>
        </div>
        <section class="fs-wall-list" aria-label="Looks on the current frame">
          <div data-fs-options></div>
          <p data-fs-color-progress role="status"></p>
        </section>
      </div>
      <footer>
        <fieldset data-fs-on-shots><legend>Apply to shots</legend></fieldset>
        <button class="ac-main" type="button" data-fs-apply-color>Use look</button>
      </footer>
    </dialog>
  </section><script type="module" src="/figure/stage-client.mjs"></script>`;
}
