import {assignmentLink as playReviewLink,replayPage} from '../rule-lab/review-page.mjs';
import {tuneGame} from '../rule-lab/new-game.mjs';
import {playRules} from '../rule-lab/play-page.mjs';
import {link as ruleLink,rulesPage} from '../rule-lab/page.mjs';
import {exposureLink,exposurePage} from '../exposure/page.mjs';
import {timingPage} from './timing-page.mjs';
import {answerKinds} from './precise.mjs';
import {proposalCard,choiceCard} from './study-edit-page.mjs';
import {preciseOptions,timingBox} from './precise-page.mjs';
import {correctionForm,correctionNote} from './correction-page.mjs';
import {payoffLink} from '../figure/payoff-crew.mjs';
import {teamLink} from '../figure/inside-crew-page.mjs';
import {intercutPanel} from '../levels/intercut-page.mjs';
import {meetingEditor,meetingPanel} from './meeting-page.mjs';
import {conversation} from './conversation.mjs';
import {visitDesk} from '../figure/visit-team-page.mjs';
import {stageDesk} from '../figure/stage-crew-page.mjs';
import {sheetShelf} from './sheet-page.mjs';
import {lineupsContent,lineupEditor,stageBar} from './lineup-page.mjs';
import {choiceFields,lockLimit,canRepeat} from './decisions.mjs';
import {decisionsPanel} from './decisions-page.mjs';
import {sequencePanel} from './sequence-page.mjs';
import {choosePerson,chooseParts,showParts} from './handoff-page.mjs';
import {specialistMessageLimit} from '../specialist-conversations.mjs';
import {specialty} from './crafts/index.mjs';
import {lessonFields} from './teaching.mjs';
import {individualPlan} from './store.mjs';
import {expectedShape,promised} from './deliverable.mjs';
import {targetLine} from '../cels/target.mjs';
import {panorama} from './panorama.mjs';
import {outputHistory,outputContent} from './output-page.mjs';
import {critiqueForm,critiqueShelf} from './critique-page.mjs';
import {discussions} from './replies.mjs';
import {screenCues} from './cue-page.mjs';
import {workflows} from './workflows.mjs';
import {workLinks} from './workflow-tools.mjs';
import {destinations} from './directory.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {roleSkill} from '../role-skills.mjs';
import {trialPanel} from '../encounter/qa-page.mjs';
import {briefLimit} from './suggest.mjs';

const status={complete:'Completed',changes:'Needs changes',continue:'In progress'};
const kinds={game:'Game',film:'Film',content:'Content'};
const pad=v=>String(v).padStart(2,'0');
const heading=({project},base,e)=>`<header class="ws-header">
  <div><a href="${base}">← ${e(project.title)}</a><span> / ${kinds[project.media]} workspace</span></div>
  <nav aria-label="Project workspace">
    <a href="${base}/workspace?meeting=1">Meet the leads</a><a href="${base}/workspace/lineups">Team lineups</a><a href="${base}/workspace/sheets">Sheets</a><a href="${base}/canvas">Canvas</a><a href="${base}/team">Team</a>
    <a href="${base}/missions">Missions</a><a href="${base}/providers">Models</a>
  </nav></header>`;

function savedHistory(view,base,e){
  const {history,before}=view;
  if(!history.items.length)return '';
  return `<section class="ws-history" id="saved-work"><h2>Saved workflows</h2>
    <ol>${history.items.map(i=>`<li><a href="${base}/workspace/${i.id}">
      <span class="ws-counter">${pad(i.version)}</span>
      <span>${e(i.title)}${i.brief?`<small dir="auto">${e(i.brief)}</small>`:''}</span>
      <span class="ws-state">${status[i.state]??'Planned'}</span></a></li>`).join('')}</ol>
    <div class="ws-line">
      ${before?`<a href="${base}/workspace#saved-work">Latest workflows</a>`:''}
      ${history.before?`<a href="${base}/workspace?before=${history.before}#saved-work">Earlier workflows →</a>`:''}
    </div></section>`;
}

function progress({room,look,capabilities},base,e){
  const {revision,watch,play,tasks}=room;
  const pieces=room.recent.slice(0,3).map(r=>`<a href="${base}${e(r.path)}">${e(r.label)}</a>`);
  if(look)pieces.unshift(`<a href="${base}/look/${look.id}">${e(look.look.name)} · Look ${look.version}</a>`);
  if(revision)pieces.unshift(`<a href="${base}#revision-${e(revision.id)}">${e(revision.label)} · Latest revision</a>`);
  if(capabilities.video&&watch)pieces.push(`<a href="${base}/revisions/${e(watch.id)}/preview">Watch ${e(watch.label)}</a>`);
  if(capabilities.web&&play)pieces.push(`<a href="${base}/revisions/${e(play.id)}/play">Play ${e(play.label)}</a>`);
  const next=tasks.slice(0,3).map(t=>`<a href="${base}/missions/${e(t.mission)}#task-${e(t.id)}">${e(t.specialist)} · ${e(t.status)}${t.paused?' · mission paused':''}</a>`);
  if(!pieces.length&&!next.length)return '';
  return `<section class="ws-resume"><h2>Pick up where you left off</h2>
    <div class="ws-line">${pieces.join('')}${next.join('')}</div></section>`;
}

function council({room},base,e){
  const revision=room.revision;
  return `<div class="ws-review">
    <h3>Independent review</h3>
    <p>Two judges review the same revision. The Improvement Council compares their findings and proposes a retest. You decide what to keep.</p>
    ${revision?`<a href="${base}/revisions/${e(revision.id)}/council">Review ${e(revision.label)} →</a>`:
      `<a href="${base}">Add a revision for the councils →</a>`}</div>`;
}

function editor(e){
  return `<section class="ws-editor" data-ws-editor hidden>
    <div class="ws-line ws-between">
      <div><span class="ws-kicker" data-ws-label></span><h2 data-ws-title tabindex="-1"></h2></div>
      <button type="button" data-ws-browse>Change workflow</button>
    </div>
    <div data-ws-alert></div>
    <p class="ws-caption" data-ws-why></p>
    <div class="ws-cut-link" data-ws-footage hidden>
      <div><strong data-ws-latest></strong><p data-ws-prompt></p></div>
      <a class="ws-run" target="_blank" rel="noopener" data-ws-screen></a>
    </div>
    <form method="post" data-ws-plan>
      ${fixedPanel()}
      <section class="ws-connect-start" data-ws-connect-start hidden>
        <label class="ws-select"><input type="checkbox" data-link-crew>
          <strong>Connect specialists in order</strong></label>
        <p data-link-status role="status"></p>
        <details>
          <summary data-link-summary>Review handoffs</summary>
          <p>Everyone gets the brief. The lead sees all assignments. Select the proposal fields each person can use.
            Clear a recipient’s boxes to give them an independent reading. A field can repeat another detail.</p>
          <div data-link-list></div>
          <div class="ws-line"><button type="button" data-link-all>Use all suggestions</button>
            <button type="button" data-link-none>Clear fields</button></div>
        </details>
      </section>
    <div class="ws-route" data-ws-route hidden>
      <div>
        <h3>Plan the steps before and after</h3>
        <p data-ws-sequence-label></p>
        <p class="ws-caption" data-ws-lesson></p>
        <p class="ws-check-brief" data-ws-space role="status" hidden></p>
      </div>
      <div>
        <button type="button" data-ws-prepare>Save and review three steps →</button>
        <p class="ws-caption">Keeps your edits below. Nobody receives the request until you choose to send.</p>
      </div>
    </div>
      <div class="ws-preview">
        <section class="ws-people">
          <div class="ws-line ws-between"><h3>Handoff order</h3><span data-ws-count></span></div>
          <div class="ws-captain">
            <label>Team lead<select data-ws-lead></select></label>
            <a data-ws-lead-link target="_blank" rel="noopener">Meet lead ↗</a>
          </div>
          <ol data-ws-jobs></ol>
          <div class="ws-line">
            <button type="button" data-ws-add>+ Add a person</button>
            <span data-ws-queue></span>
          </div>
        </section>
        <section class="ws-exit">
          <h3>What the team will deliver</h3>
          <div class="ws-cel" data-ws-timing="${e(new Map(workflows.get('cel').jobs).get('cel-animator'))}" hidden>
            <label class="ws-select"><input type="checkbox" data-ws-fixed> Set the drawing count and rate</label>
            <div data-ws-target hidden>
              <div class="ws-cel-numbers">
                <label>Poses<input type="number" data-ws-poses min="2" max="12" required disabled></label>
                <label>FPS<input type="number" data-ws-rate min="1" max="60" required disabled></label>
                <label>Total frames<input type="number" data-ws-frames min="2" max="1440" placeholder="Auto" disabled></label>
                <label>Last hold<input type="number" data-ws-last min="1" max="240" placeholder="Auto" disabled></label>
              </div>
              <p class="ws-caption">Use 2–12 poses. Studio fits the animator’s rhythm to a total if you set one. Count the last hold in that total. Each pose needs 1–240 frames. Keep the standard assignment and Canvas message to use these settings.</p>
            </div>
          </div>
          <label>Goal<textarea rows="3" data-ws-goal required maxlength="240"></textarea></label>
          <label>How to check it<textarea rows="4" data-ws-test required maxlength="240"></textarea></label>
          <details><summary>Preview the Canvas message</summary><p class="ws-pre" dir="auto" data-ws-question></p></details>
          <p class="ws-caption" data-ws-length></p>
          <button class="ws-main" data-ws-save>Save workflow</button>
          <p class="ws-caption">Saving keeps a private copy. Review the recipients, order and models in Canvas before sending.</p>
          <p role="alert" data-ws-failure></p>
        </section>
      </div>
    </form>
    <div class="ws-others" data-ws-other></div>
  </section>`;
}

function fixedPanel(){
  return `<section class="ws-keep" data-ws-keep hidden>
        <div data-keep-hints></div>
        <div class="ws-line" data-keep-selected aria-live="polite"></div>
        <details>
          <summary data-keep-summary>Set exact details before anyone starts</summary>
          <p class="ws-caption">Choose up to eight settings or lines. Everyone on this step receives them. Leave the rest open to proposals. Changing a standard assignment can remove its available fields.</p>
          <div data-keep-roles></div>
        </details>
      </section>`;
}

function ideaExcerpt(view,base,e){
  const longIdea=view.idea&&view.idea.length>briefLimit;
  return view.idea?`<div class="ws-idea">
    <a href="${base}/idea">← Idea and team</a>
    ${longIdea?`<label>Private idea · highlight up to ${briefLimit} characters to use in the request
      <textarea readonly rows="5" data-ws-source dir="auto">${e(view.idea)}</textarea></label>
      <button data-ws-excerpt>Use highlighted text</button><span role="status" data-ws-help></span>`:
      '<p>Your saved idea is in the request below. Edit it before sharing. The original stays unchanged.</p>'}
  </div>`:'';
}

function soloBrief(view,base,e){
  const {solo,previous,capabilities,copy}=view;
  const idea=view.idea&&view.idea.length<=briefLimit?view.idea:'';
  const assigned=view.picked&&previous.plan.meeting?.jobs?.find(([role])=>role===solo)?.[1];
  const request=copy||view.picked?previous.plan.brief:idea;
  const includeJob=assigned&&assigned.length+request.length+1<=briefLimit;
  const source=individualPlan(solo,view.coaching?.brief??view.stepBrief??view.lineup?.brief??(includeJob?request+'\n'+assigned:request));
  const {title,jobs,test,brief,goal}=source;
  const lesson=individualPlan(solo,brief,true);
  const teaching=!view.lineup&&!!(view.coaching&&!view.coaching.work||copy&&previous.plan.teach);
  const need=copy&&!view.lineup?(previous.plan.need?.type==='edit'?null:previous.plan.need):view.assignedOptions??(view.stepResponse?{type:view.stepResponse}:view.coaching?.need);
  const notes=plan=>[plan.goal,plan.test,title+' · '+plan.jobs[0][1]].join('\n');
  const skill=roleSkill(solo);
  const guide={goal,job:title+' · '+jobs[0][1],check:skill.check,
    related:skill.relatedChecks&&{scope:skill.relatedChecks.scope}};
  const choices=(rows,check)=>`<ol>${rows.map(([,label,,guide],i)=>`<li><span class="ws-counter">${pad(i+1)}</span>
    <div><strong>${e(label)}</strong><p>${e(guide)}</p></div></li>`).join('')}</ol>
    <h3>Check the result</h3><p>${e(check)}</p>`;
  return `${ideaExcerpt(view,base,e)}<section class="ws-open ws-solo">
    <div class="ws-brief">
      <a href="${base}/${previous?'workspace/'+previous.id:'team/'+e(solo)}">← ${previous?copy?'Original assignment':'Previous workflow':'Profile'}</a>
      <p class="ws-kicker">Individual assignment</p>
      <h1>${e(title)}</h1>
      ${assigned&&!includeJob?`<p data-mt-task>Planned job · ${e(assigned)}</p>
        <p class="ws-caption">Your question is long. To include the job, shorten the request and add the part you want to share.</p>`:''}
      <p data-ws-summary-work${teaching||need?' hidden':''}>${e(jobs[0][1])}</p>
      <p data-ws-summary-teach${teaching?'':' hidden'}>${e(lesson.jobs[0][1])}</p>
      <p data-ws-summary-focused hidden></p>
      ${chooseParts(view,base,e)}
      <form method="post" data-ws-solo="${e(solo)}" data-ws-parent="${previous?.id??''}" data-ws-max="${specialistMessageLimit}">
        ${view.assignedOptions?`<p class="ws-caption">This crew compares the same alternatives. Restaff a copy to change them.</p>
          <select hidden data-ws-purpose aria-label="Response" data-person="${e(title)}"><option value="compare" selected>Compare two options</option></select>
          ${timingBox(need,false,e,true)}`:view.stepResponse?`<p class="ws-caption" data-ln-response>${e(answerKinds[view.stepResponse].label)} · Set in your lineup</p>
          <select hidden data-ws-purpose aria-label="Response" data-person="${e(title)}"><option value="${e(view.stepResponse)}" selected>${e(answerKinds[view.stepResponse].label)}</option></select>
          ${timingBox(need,false,e)}`:view.lineup?'':`<label class="ws-purpose">How can I help?
          <select data-ws-purpose data-person="${e(title)}" data-teaching="${e(notes(lesson))}">
            <option value="work"${teaching||need?'':' selected'}>Make a proposal</option>
            <option value="teach"${teaching?' selected':''}>Teach me</option>
            ${preciseOptions(need)}
          </select></label>${timingBox(need,false,e)}`}
        ${view.lineup?'':`<details data-ws-starters hidden>
          <summary>Starting points from your specialist</summary>
          <p class="ws-caption">Add a starting point to your brief and change it to suit your project.</p>
          ${specialty(solo).slice(0,3).map(([,label,,prompt])=>`<button type="button" data-ws-starter class="ws-starter">
            <strong>${e(label)}</strong><span dir="auto">${e(prompt)}</span>
            <b>Add</b></button>`).join('')}
          <small data-ws-short hidden>Shorten your brief to make room for the dimmed requests.</small>
        </details>`}
        <label for="ws-brief">What would you like back?</label>
        <textarea id="ws-brief" readonly required rows="4" maxlength="${briefLimit}" dir="auto" placeholder="Name the result, the context and one thing to keep fixed.">${e(brief)}</textarea>
        <div data-ws-choices="${e(JSON.stringify({settings:choiceFields(source),limit:lockLimit,confirmed:view.confirmed,guide}))}">${fixedPanel()}</div>
        <p class="ws-caption" data-ws-leave hidden>Fixed proposal details stay out of lessons and focused questions. Switch back to Make a proposal to use them.</p>
        <div class="ws-buttons">
          <button class="ws-main" value="draft" disabled>${capabilities.chat?'Save and preview in Canvas':'Save and draft a note'} →</button>
          <button value="save" disabled>Save only</button>
        </div>
        <details class="ws-summary"><summary>Preview message · <span data-ws-size></span></summary>
          <p class="ws-pre" data-ws-preview dir="auto"></p></details>
        <p role="alert"></p>
      </form>
      <p class="ws-caption">Saving is private. Nothing goes to a model until you send from Canvas.${capabilities.chat?'':' Team chat is off.'}</p>
    </div>
    <div class="ws-list"><h2>What to expect</h2>
      <div data-ws-lesson-work${teaching||need?' hidden':''}>${choices(specialty(solo),test)}</div>
      <div data-ws-lesson-teach${teaching?'':' hidden'}>${choices(lessonFields.slice(0,3),lesson.test)}</div>
      ${view.lineup&&!view.assignedOptions&&!view.stepResponse?'':Object.entries(answerKinds).filter(([,kind])=>!kind.editorOnly).map(([kind,rule])=>`<div data-ws-lesson-${kind} hidden>${choices(rule.fields.slice(kind==='compare'?2:0,kind==='compare'?5:3),rule.test)}</div>`).join('')}
      <a href="${base}/workspace?person=${e(solo)}">See team workflows with this person →</a>
    </div>
  </section>`;
}

function composer(view,base,e){
  const {previous}=view;
  const presets=[['design','Design a game'],['board','Direct a film'],['fiction','Write a book'],['narrative','Make a playable movie']];
  const longIdea=view.idea&&view.idea.length>briefLimit;
  const initial=view.coaching?.brief??view.stepBrief??view.lineup?.brief??(previous&&(!view.key||previous.plan.meeting?.target===view.key)?previous.plan.brief:longIdea?'':view.idea??'');
  const excerpt=ideaExcerpt(view,base,e);
  const parent=previous?`<div class="ws-source" data-ws-parent="${previous.id}">
    <a href="${base}/workspace/${previous.id}">From ${pad(previous.version)} · ${e(previous.plan.title)}</a>
    ${previous.latest?`<details><summary>Previous creator note · stays private</summary><p dir="auto" class="ws-pre">${e(previous.latest.result)}</p></details>`:''}
    <a href="${base}/workspace">Start separately</a>
  </div>`:'';
  return `${parent}${chooseParts(view,base,e)}${excerpt}<section class="ws-open">
    <div class="ws-brief">
      <h1>${view.stage?'Prepare this step':'What do you want to make?'}</h1>
      <form method="post" data-ws-request>
        <label for="ws-intent" class="sr-only">What should your team do?</label>
        <textarea id="ws-intent" rows="3" data-ws-idea="${view.idea&&!longIdea?'yes':'no'}" maxlength="${briefLimit}" dir="auto"
          placeholder="Describe a scene, a mechanic or a whole production. Name any people or tools you want.">${e(initial)}</textarea>
        <div class="ws-buttons">
          <button class="ws-main" data-ws-suggest>${view.stage?'Reload this crew':'Find my crew'} <span aria-hidden="true">→</span></button>
          ${view.stage?'':'<button type="button" data-ln-open>Plan several teams</button>'}
          <button type="button" data-ws-browse${view.stage?' hidden':''}>All ${workflows.size} workflows</button>
        </div>
      </form>
      <p data-ws-status role="status">Suggestions use the local roster. Nothing goes to a model here.</p>
      <div class="ws-starts"${view.stage?' hidden':''}>${presets.map(([k,title])=>`<button data-ws-key="${k}">${title}</button>`).join('')}</div>
    </div>
    ${panorama()}
  </section>
  ${view.stage?'':`<dialog class="ln-overlay" data-ln-dialog aria-labelledby="ln-heading">
    <header class="ws-line ws-between"><strong>Team lineup</strong><button type="button" data-ln-close>Back</button></header>
    ${lineupEditor({kind:view.project.media==='content'?'short':view.project.media},base,e)}
  </dialog>`}
  ${view.recent?`<div class="ln-active"><strong>Latest lineup</strong>
    <a href="${base}/workspace/lineups?open=${view.recent.id}">${e(view.recent.title)} · ${view.recent.count} steps →</a></div>`:''}
  <noscript>Use JavaScript to edit a workflow. The project tools, team directory and saved work are available below.</noscript>
  ${editor(e)}
  <dialog class="ws-picker" data-ws-dialog aria-labelledby="ws-dialog-title">
    <header class="ws-line ws-between"><h2 id="ws-dialog-title">Choose a workflow</h2><button data-ws-close>Close</button></header>
    <div class="ws-line" data-ws-with="${e(view.member??'')}"${view.member?'':' hidden'}><span data-ws-who>${view.member?'With '+e(findSpecialist(view.member).name):''}</span>
      <button data-ws-clear-person>Show everyone</button></div>
    <div class="ws-controls"><label>Search by job or specialist<input type="search" data-ws-filter autofocus autocomplete="off" placeholder="NPCs, anime, Blender, Steam…"></label>
      <label>Area<select data-ws-group><option value="">All areas</option></select></label></div>
    <p class="ws-caption" role="status" data-ws-results></p><div class="ws-matches" data-ws-match></div>
    <div class="ws-floor" data-ws-council>${council(view,base,e)}</div>
  </dialog>`;
}

function directory({project,capabilities},base,e){
  const list=destinations(project.media,capabilities.library,capabilities.bloodshot,capabilities.record);
  const groups=Map.groupBy(list,t=>t.group);
  return `<section class="ws-desks" id="project-tools">
    <div class="ws-line ws-between"><h2>Project tools</h2>
      <label><span class="sr-only">Find a project tool</span><input type="search" data-ws-tools placeholder="Search ${list.length} tools" autocomplete="off"></label></div>
    <div class="ws-folds">${[...groups].map(([group,tools])=>`<details><summary>${e(group)} <span>${tools.length}</span></summary>
      ${tools.map(item=>`<a href="${base}${item.path&&!item.path.startsWith('#')?'/':''}${e(item.path)}" data-ws-terms="${e(item.terms)}">${e(item.name)}</a>`).join('')}
    </details>`).join('')}</div><p role="status" data-ws-tool-count></p>
  </section>`;
}

function records(details,base,e){
  const {entry,decisions,revisions}=details;
  const last=entry.latest;
  return `<section class="ws-record" id="creator-decision"><h2>Your decision</h2>
    <p>Save what worked or what needs to change. This note stays private. It cannot approve a mission or release.</p>
    ${last?`<blockquote><strong>${status[last.state]}</strong><p dir="auto" class="ws-pre">${e(last.result)}</p>
      ${last.revision?`<a href="${base}/revisions/${e(last.revision)}/council">Review ${e(last.label)} with the councils →</a>`:''}</blockquote>`:''}
    <form method="post" data-ws-decision="${last?.id??''}">
      <label>Progress<select name="state"><option value="continue">In progress</option><option value="changes">Needs changes</option><option value="complete">Completed</option></select></label>
      <label>Result or next step<textarea name="result" rows="3" required maxlength="1200" dir="auto"></textarea></label>
      ${revisions.length?`<label>Link a recent revision (optional)<select name="revisionId"><option value="">No revision</option>
        ${revisions.map(r=>`<option value="${r.id}">${e(r.label)}</option>`).join('')}</select></label>`:''}
      <button data-ws-decide>Save decision</button><p role="alert"></p>
    </form>
    ${decisions.length>1?`<details><summary>Recent decisions (${decisions.length})</summary>
      ${decisions.map(d=>`<p><strong>${status[d.state]}</strong> · ${e(d.created_at.slice(0,16).replace('T',' '))} UTC</p>
        <p class="ws-pre" dir="auto">${e(d.result)}</p>
        ${d.revision?`<a href="${base}/revisions/${d.revision}/council">Review ${e(d.label)}</a>`:''}`).join('')}</details>`:''}
  </section>`;
}

function detail(view,base,e){
  const {details,project,capabilities}=view;
  const {entry,children}=details;
  const {plan,id,latest,version}=entry;
  const {lead,key,jobs,brief,title,goal,test}=plan;
  const round=key==='edit-round',single=key==='solo'||round;
  const url=base+'/workspace?from='+id;
  return `<div class="ws-top">
    <a href="${base}/workspace">← Workspace</a>
    ${view.replay?`<a href="${base}/encounters/${view.replay.take}/runs/${view.replay.run}?tick=${view.replay.tick}">Review run ${view.replay.number} · tick ${view.replay.tick} →</a>`:''}
    ${view.handoffOrigin?`<a data-ho-parent href="${base}/workspace/lineups?${view.handoffOrigin.state==='held'?'handoff='+view.handoffOrigin.id:'room='+view.handoffOrigin.lineup}">← Return to this handoff · Step ${view.handoffOrigin.position}</a>`:''}
    ${view.checkOrigin?`<a data-fc-parent href="${base}/workspace/lineups?checks=${view.checkOrigin.lineup}&amp;result=${view.checkOrigin.id}">← My check</a>`:''}
    ${view.crewOrigin?`<a data-cw-parent href="${base}/workspace/lineups?crew=${view.crewOrigin.id}">← Crew · ${e(view.crewOrigin.title)}</a>`:''}
    ${plan.discussion?`<a data-room-parent href="${base}/workspace/${plan.discussion.workflow}?room=${plan.discussion.turn}">← Earlier conversation</a>`:
      entry.parent?`<a href="${base}/workspace/${entry.parent}">Previous step</a>`:''}
    <span class="ws-kicker">Workflow ${pad(version)} · ${status[latest?.state]??'Planned'}</span>
    <h1>${e(title)}</h1>
    ${view.replay?`<div class="ws-next"><strong>Game clock · tick ${view.replay.tick}</strong>
      <p>${e(view.replay.proof)}</p>
      <p class="ws-caption">The game ran these trials. Treat team replies as suggestions. Check a timing change in the replay before editing the encounter.</p>
      <a href="${base}/encounters/${view.replay.take}/runs/${view.replay.run}?tick=${view.replay.tick}#guard-trial">Try another tick →</a></div>`:''}
    ${correctionNote(entry,base,capabilities.chat,e,details.comparison)}
    ${payoffLink(details,base)}
    ${teamLink(details,base)}
    ${intercutPanel(base,view.intercut,e,!entry.revised&&details.correctable?.space>0)}
    ${meetingPanel(details,base,e)}
    ${visitDesk(view.visitTeam,base,id,e)}
    ${stageDesk(view.stageDesk,base,id,e)}
    ${proposalCard(view.editorProposal,base,e)}
    ${choiceCard(view.selectedStudy,base,e)}
    ${trialPanel(view.replay,base,e)}
    ${view.replay?`<details><summary>Full team brief</summary><p class="ws-pre" dir="auto">${e(brief)}</p></details>`:
      brief?`<p class="ws-pre" dir="auto">${e(brief)}</p>`:''}
    ${plan.need?`<div class="ws-next" data-question-state><strong>${answerKinds[plan.need.type].heading} · ${latest?.state==='complete'?'Closed by you':'Open'}</strong>
      <p>${e(plan.jobs[0][1])}</p>
      <p class="ws-caption">A reply is a proposal. <a href="#creator-decision">Record your decision</a> and mark it completed to close this question.</p></div>`:''}
    ${plan.teach?'<p class="ws-caption">Save a copy before trying the lesson. Change one thing at a time. To undo the experiment, use your original settings or reopen the copy.</p>':''}
    ${plan.directions?`<div data-shared-decisions>
      <h3>Decisions for this request</h3>
      <p class="ws-caption">Every recipient sees these choices. Your reasons stay private.</p>
      ${plan.directions.map(d=>`<p class="ws-pre" dir="auto"><a target="_blank" rel="noopener" href="${base}/decisions?saved=${d.id}#decision-${d.id}">${d.outcome==='accepted'?'Creator accepted':'Creator rejected'} · ${e(d.title)} ↗</a> — ${e(d.direction)}</p>`).join('')}
      ${entry.revised?`<p role="alert">A decision changed. <a href="${base}/workspace/${plan.discussion.workflow}?room=${plan.discussion.turn}">Choose current decisions in the conversation →</a></p>`:''}
    </div>`:''}
    ${showParts(plan,base,e,id,entry.revised)}
    ${plan.castGuide?`<div class="ws-next" data-cast-story>
      <strong>Author guidance · ${e(plan.castGuide.topic)} · ${e(plan.castGuide.medium==='all'?'Shared':plan.castGuide.medium==='game'?'Game':'Film')} · v${plan.castGuide.version}</strong>
      <p class="ws-pre" dir="auto">${e(plan.castGuide.guidance)}</p>
      <a href="/studio/projects/${plan.castGuide.from}/manuscript/continuity?ref=${plan.castGuide.id}">Original reference ↗</a>
      ${entry.revised?`<p role="alert">The note or production has changed. This earlier assignment is closed to new requests.
        <a href="${base}/actors/${plan.castTake}/audition${entry.auditionPiece?'?piece='+entry.auditionPiece:''}">Direct a new audition</a></p>`:''}
    </div>`:''}
    ${view.shortcut?`<div class="ws-cut-link" data-ws-footage>
      <div>${view.shortcut.title?`<strong>Recent cut · ${e(view.shortcut.title)}</strong>`:''}<p>${e(view.shortcut.hint)}</p></div>
      <a class="ws-run" href="${base}${e(view.shortcut.path)}" data-ws-screen>${e(view.shortcut.label)} →</a>
    </div>`:''}
    ${playReviewLink(base,id,view.hasPlayReplay)}
    ${ruleLink(base,id,view.ruleCard)}
    ${exposureLink(base,id,view.exposureCard)}
    ${plan.locks?`<p class="ws-caption"><a href="#creator-fields">${plan.locks.length} fixed by you</a> · Shared with every recipient</p>`:''}
    ${plan.timing?`<p>${e(targetLine(plan.timing))}</p>`:''}
    <div class="ws-line">
      ${entry.revised?'':`<a class="ws-main" data-ws-canvas href="${base}/canvas?studioWork=workflow.${id}#${single?'independent':'handoff'}">${!capabilities.chat?'Draft a direction note':plan.teach?'Prepare lesson':round?'Prepare independent assignments':single?'Prepare assignment':plan.sequence?'Prepare connected handoff':'Prepare ordered handoff'} →</a>
      ${single&&capabilities.chat?'':capabilities.chat?`<a class="ws-run" data-ws-parallel href="${base}/canvas?studioWork=workflow.${id}#independent">Ask separately</a>`:
        `<a class="ws-run" href="${base}/missions?agents=1#scope">Set up crew permissions</a>`}
      `}
      ${workLinks(view,base,e)}
      ${!plan.meeting?.all&&canRepeat(plan)?`<a href="${url}&amp;keep=1" data-ws-repeat>Edit a copy with fixed choices${plan.sequence?' and no connections':''}</a>`:''}
      ${view.editorProposal?'':plan.meeting?.all?`<a href="${base}/workspace?meeting=${id}">Edit the meeting question</a>`:
        `<a href="${url}">${plan.need?.type==='compare'?'Edit a copy of these options':plan.need?.type==='review'?'Edit a copy of this case':plan.locks?plan.sequence?'Edit without connections or fixed fields':'Edit without fixed fields':plan.sequence?'Edit a copy without connections':'Edit a copy'}</a>`}
      ${!entry.revised&&details.correctable?.space?'<a href="#correct-brief">Correct an assumption</a>':''}
      ${plan.need?.type==='compare'?`<a href="${base}/workspace/lineups?panel=${id}" data-ws-panel>Ask a crew the same question →</a>`:''}
      ${details.threads.length?`<a href="#team-work">Crew replies (${details.threads.reduce((n,t)=>n+t.tasks.filter(r=>r.state==='completed').length,0)})</a>`:''}
      ${view.reviews?.length?'<a href="#draft-reviews">Draft reviews</a>':''}
      ${!plan.meeting?`<a href="${base}/workspace?meeting=${id}">Discuss with department heads</a>`:''}
      <a href="#creator-decision">Record a result</a>
    </div>
    <p class="ws-caption">${plan.sequence&&capabilities.chat?'For a connected handoff, keep the saved message, lead and order in Canvas. Ask separately skips these connections.':single&&capabilities.chat?'Canvas prepares this assignment for one person. Review the message and model before sending.':capabilities.chat?'In order, a lead guides the group through the full brief. Separately, each contributor gets the shared facts and their own assignment if the message is unchanged. Review before sending in Canvas.':
      'Team chat is off. Enable Plan for Local specialist conversations and check Models before asking the team. You can still write a note in Canvas.'}</p>
  </div>
  <div class="ws-preview">
    <div class="ws-list">
      ${decisionsPanel(details,e)}
      ${!single?sequencePanel(entry,e):''}
      <h2>${plan.teach?'Personal lesson':round?'Independent assignments':plan.need?'Specialist question':single?'Individual assignment':'Team handoff'}</h2>
      <p>${e(goal)}</p>
      ${lead?`<p>Led by <a href="${base}/team/${lead}">${e(findSpecialist(lead).name)}</a></p>`:''}
      <ol>${jobs.map(([role,ask],i)=>{
        const skill=roleSkill(role);
        return `<li><span class="ws-counter">${pad(i+1)}</span><div>
          <a href="${base}/team/${e(role)}">${e(findSpecialist(role).name)} ↗</a>
          <p class="ws-pre" dir="auto">${e(ask)}</p>
          <p class="ws-delivery" data-ws-return>${e(promised(plan.locks?.find(f=>f.role===role)?.shape??plan.sequence?.[i].shape??expectedShape(key,role,ask)))}</p>
          <details><summary>${e(skill.title)}</summary><p>${e(skill.check)}</p></details>
          ${!entry.revised&&!single&&capabilities.chat?`<a data-ws-one href="${base}/canvas?studioWork=workflow.${id}.J${i+1}#independent"
            aria-label="Ask just this person · ${e(findSpecialist(role).name)}">Ask just this person →</a>`:''}
        </div></li>`;
      }).join('')}</ol>
      <h3>Check the result</h3><p>${e(test)}</p>
      ${correctionForm(details,e)}
      ${discussions(details,base,e)}
      <div class="ws-line"><button type="button" data-sc-source="">Screen test</button>
        <span class="ws-caption">Try your words as subtitles, game hints or titles.</span></div>
      ${critiqueForm(details,base,view.council,e)}
      ${critiqueShelf(view.reviews,base,e)}
    </div>
    <div>
      ${view.takes?.length?`<section class="ws-next"><h2>Recent performances</h2>
        ${view.takes.map(row=>`<p><a href="${base}/actors/${row.id}">${e(row.name)} · v${row.version}</a></p>`).join('')}</section>`:''}
      ${view.levels?.length?`<section class="ws-next"><h2>Recent levels</h2>
        ${view.levels.map(row=>`<p><a href="${base}/levels/${row.id}">${e(row.title)} · v${row.version}</a></p>`).join('')}</section>`:''}
      ${view.encounters?.length?`<section class="ws-next"><h2>Recent encounters</h2>
        ${view.encounters.map(row=>`<p><a href="${base}/encounters/${row.id}">${e(row.title)} · v${row.version}</a></p>`).join('')}</section>`:''}
      ${view.systems?.length?`<section class="ws-next"><h2>Recent systems</h2>
        ${view.systems.map(row=>`<p><a href="${base}/systems/${row.id}">${e(row.title)} · v${row.version}</a>
          ${row.reached?' · Goal reached':''}</p>`).join('')}</section>`:''}
      ${outputHistory(view,base,e)}
      ${records(details,base,e)}
      <section class="ws-next">
        <h2>Next step</h2>
        <p>Link a team or a specialist. You can choose which draft fields to share before saving. Your decision stays private.</p>
        <a class="ws-run" href="${url}&amp;job=spark#next">Choose a follow-up →</a>
        ${choosePerson(base,id,e)}
        ${children.length?`<h3>Recent follow-ups</h3>${children.map(c=>`<p><a href="${base}/workspace/${c.id}">${pad(c.version)} · ${e(c.title)}</a></p>`).join('')}`:''}
      </section>
      ${council(view,base,e)}
    </div>
  </div>`;
}

function proposalHistory(base,{items,before},e){
  return `<section class="ws">
    <a href="${base}/workspace">← Workspace</a>
    <h1>Team replies</h1>
    <p>These are proposals. Check them against your current work before you make a change.</p>
    ${items.length?items.map(run=>`<article class="ws-entry">
      <h2><a href="${base}/workspace/${run.id}">${e(run.name)} · v${run.version} →</a></h2>
      <p>${run.revision?'Revision · ':''}${e(run.created)}</p>
      ${run.proposals.length?run.proposals.map(reply=>`<details>
        <summary>${e(reply.name)}</summary>
        ${reply.steps.map(([label,value])=>`<strong>${e(label)}</strong><p dir="auto">${e(value)}</p>`).join('')}
        <a href="${base}/missions/${run.mission}#task-${reply.task}">Original reply →</a>
      </details>`).join(''):'<p>Open the assignment to check this run.</p>'}
    </article>`).join(''):'<p>Choose a specialist or crew and send an assignment to see replies here.</p>'}
    ${before?`<a href="${base}/workspace?proposals=1&amp;before=${before}">Earlier replies →</a>`:''}
  </section>`;
}

function lessonHistory(base,{items,before},e){
  return `<section class="ws">
    <a href="${base}/workspace">← Workspace</a>
    <h1>My lessons</h1>
    <p>Here are your latest lesson replies. Open Guide in an editor to try a step beside your work.</p>
    ${items.length?items.map(item=>`<article class="ws-entry">
      <h2><a href="${base}/workspace/${item.id}">${e(item.name)} · ${item.version} →</a></h2>
      <p dir="auto">${e(item.brief)}</p>
      ${item.steps?`<ol>${item.steps.map(([label,value])=>`<li><strong>${e(label)}</strong><p dir="auto">${e(value)}</p></li>`).join('')}</ol>`:'<p>No lesson reply yet. Open the assignment to check its status.</p>'}
    </article>`).join(''):'<p>Ask one specialist a question and choose Teach me.</p>'}
    ${before?`<a href="${base}/workspace?lessons=1&amp;before=${before}">Earlier lessons →</a>`:''}
  </section>`;
}

export function workspaceContent(view,e){
  const {project,details,key,previous,requestId}=view;
  const base='/studio/projects/'+project.id;
  if(view.playReplay)return replayPage(view.playReplay,base,e);
  if(view.tune)return tuneGame(view.tune,base,e);
  if(view.challenge)return playRules(view.challenge,base,e);
  if(view.ruleLab)return rulesPage(view.ruleLab,base,e);
  if(view.exposure)return exposurePage(view.exposure,base,e);
  if(view.timing)return timingPage(view.timing,base,e);
  if(view.conversation)return `<div class="ws">${conversation(view.conversation,base,e)}
    <script type="module" src="/workspace/conversation-client.mjs"></script></div>`;
  if(view.meeting)return `<div class="ws" data-workspace="${base}" data-ws-id="${e(requestId)}">
    ${heading(view,base,e)}${meetingEditor(view.meeting,base,e)}
    <script type="module" src="/workspace/client.mjs"></script></div>`;
  if(view.proposals)return proposalHistory(base,view.proposals,e);
  if(view.lessons)return lessonHistory(base,view.lessons,e);
  return `<div class="ws" data-workspace="${base}" data-ws-id="${requestId}" data-ws-job="${e(key??'')}"
    ${previous&&!key&&!view.solo?`data-ws-copy="${e(JSON.stringify({...previous.plan,keep:view.confirmed}))}"`:''}>
    ${heading(view,base,e)}
    ${view.coaching?.need?'<p class="ws-caption" role="status">Check the case and your question. Saving keeps the case fixed for this review. Nothing has been sent.</p>':view.coaching?`<p class="ws-caption" role="status">Private draft from ${view.coaching.via==='film-stage'?'Film stage':'Guide'} · Edit your request here. Save when ready. No one has received it.</p>`:''}
    ${view.confirmed?`<p class="ws-caption">This copy keeps ${view.confirmed.length} fixed choices. Review the exact wording below. Earlier replies and connections are separate.</p>`:''}
    ${stageBar(view,base,e)}
    ${view.sheets?sheetShelf(view,base,e):view.lineups?lineupsContent(view.lineups,base,e):view.editor||view.output?outputContent(view,base,e):details?detail(view,base,e):view.solo?soloBrief(view,base,e):composer(view,base,e)+
      savedHistory(view,base,e)+progress(view,base,e)+directory(view,base,e)+council(view,base,e)}
    ${details||view.output?.kind==='sheet'?screenCues():''}
    <script type="module" src="/workspace/client.mjs"></script>
  </div>`;
}
