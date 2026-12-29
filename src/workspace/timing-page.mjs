import {specialistTeams,studioLeadership,findSpecialist} from '../specialist-roster.mjs';
import {StudioError} from '../studio-fields.mjs';
import {draftStamp} from './critique-store.mjs';
import {readFrame} from './precise.mjs';

export function timingRef(mission,task){
  const item=task.contribution;
  if(item?.shape!=='frameRequest'||!item.fields.frame.startsWith('Frame '))return;
  return [mission,task.id,draftStamp(task)].join('.');
}

export function openTiming(book,p,workflow,ref){
  const [turn,author]=ref.split('.');
  const {entry,threads}=book.details(p,workflow,turn);
  const task=threads.find(t=>t.mission===turn)?.tasks.find(t=>t.id===author);
  if(!task||ref!==timingRef(turn,task))
    throw new StudioError('Open the exact specialist reply with a proposed frame.',404);
  const {fields}=task.contribution;
  const {frames,fps}=readFrame(fields.frame);
  const proposed=Number(fields.frame.split(' ')[1]);
  if(entry.plan.need?.frames!==frames||entry.plan.need.fps!==fps||entry.plan.jobs[0][0]!==task.role)
    throw new StudioError('Reopen the question to check the original timing.',409);
  return {workflow,turn,author,brief:entry.plan.brief,version:entry.version,latest:entry.latest?.id,closed:entry.latest?.state==='complete',
    person:task.specialist,role:task.role,settings:{frames,fps,proposed},fields};
}

function recipients(first,e){
  const featured=new Set([first,'editor','animator','sound-effects-designer','controls-designer','gameplay-systems-engineer','test-engineer']);
  const options=people=>people.map(person=>`<option value="@${e(person.id)}">${e(person.name)}</option>`).join('');
  const group=(title,members)=>`<optgroup label="${e(title)}">${options(members)}</optgroup>`;
  return group('For this cue',[...featured].map(findSpecialist))+
    group('Studio leads',studioLeadership.filter(role=>!featured.has(role.id)))+
    specialistTeams.map(team=>group(team.name,[team.lead,...team.specialists].filter(role=>!featured.has(role.id)))).join('');
}

export function timingPage(view,base,e){
  const {workflow,turn,author,settings,fields,version,person,role,latest,closed}=view;
  const {proposed,frames,fps}=settings;
  const back=base+'/workspace/'+workflow;
  const jump=(where,label)=>`<button type="button" data-qt-${where}>${label}</button>`;
  const frameBox=(key,caption,value)=>`<label>${caption}<input type="number" inputmode="numeric" min="0" max="${frames-1}" step="1" value="${value}" required data-qt-${key}></label>`;
  return `<div class="ws"><section class="qt" data-qt="${e(JSON.stringify(settings))}">
    <a href="${back}#team-work">← ${e(person)} · Workflow ${version}</a>
    <div class="qt-heading"><h1>Rehearse the cue</h1>
      <span>0–${frames-1} · ${fps} fps</span>
    </div>
    <div class="qt-stage">
      <section>
        <div class="qt-source">
          <div><b>${e(person)} · Frame ${proposed}</b>
            <p dir="auto">${e(fields.action)}</p>
            <details><summary>Why this frame?</summary><p dir="auto"><b>Question</b> ${e(view.brief)}</p>
              <p dir="auto">${e(fields.cue)}</p>
              <p dir="auto">${e(fields.check)}</p>
              <a href="${base}/missions/${turn}#task-${author}">Original reply →</a>
            </details>
          </div>
        </div>
        <div class="qt-monitor">
          <div data-qt-footage hidden><video playsinline muted preload="auto" data-qt-movie aria-label="Muted reference"></video></div>
          <header><span>Frame <output data-qt-now>${proposed}</output></span><small data-qt-time></small></header>
          <canvas data-qt-strip aria-hidden="true"></canvas>
          <input data-qt-scrub aria-label="Current frame" type="range" min="0" max="${frames-1}" value="${proposed}" step="1">
          <p data-qt-phase></p>
        </div>
        <div class="qt-line">
          ${jump('prev','−1')+jump('play','Play around cue')+jump('next','+1')}
          <label>Speed<select data-qt-speed><option value="0.25">¼×</option><option value="0.5" selected>½×</option><option value="1">1×</option></select></label>
        </div>
        <details class="qt-load">
          <summary>Compare with a video on this device</summary>
          <label>Local reference<input data-qt-file type="file" accept="video/mp4,video/webm,video/quicktime"></label>
          <p class="ws-caption">Muted. The video stays on this device. Use a clip with the same start and frame rate. Browser seeking is approximate.</p>
          <span role="status" data-qt-media></span>
          <button data-qt-remove type="button" hidden>Remove clip</button>
        </details>
      </section>
      <section class="qt-edit">
        <label>What are you testing?<select data-qt-mode>
          <option value="film">Film or animation cue</option>
          <option value="input">Transfer to player control</option>
        </select></label>
        <div class="qt-change">
          ${frameBox('cue','Test cue',proposed)}
          ${jump('mark','Set here')+jump('reset','Reset')}
        </div>
        <div data-qt-controls hidden>
          <div class="qt-change">
            ${frameBox('tap','Press on',Math.max(0,proposed-1))}
            ${frameBox('buffer','Buffer (frames)',Math.min(2,frames-1))}
            ${jump('press','Tap now')}
          </div>
          <label class="qt-skip"><input type="checkbox" data-qt-skip> Skip already used this press</label>
          <p class="ws-caption">One simulated press. The buffer holds an early input until control starts. Set 0 to require a fresh press. Try the same input against both cues.</p>
        </div>
        <p data-qt-error role="alert" hidden></p>
        <div data-qt-valid>
          <div class="qt-result">
            <h2 data-qt-gap></h2>
            <div><button data-qt-a type="button">A</button><p data-qt-first></p></div>
            <div><button data-qt-b type="button">B</button><p data-qt-second></p></div>
          </div>
          <p class="ws-caption" data-qt-guide></p>
          <div>
            <button type="button" data-qt-download>Download timing kit</button>
            <p class="ws-caption" data-qt-contents>Markers for Blender, CSV and WebVTT. Includes timings only.</p>
            <p role="alert" data-qt-failed></p>
          </div>
          <details class="qt-review">
            <summary>Brief another specialist</summary>
            <form method="post" action="${base}/workspace" data-qt-brief>
              <label>Review with<select name="recipient" data-qt-person>${recipients(role,e)}</select></label>
              <input name="purpose" type="hidden" value="review">
              <label>Fixed case<textarea name="reference" data-qt-reference rows="5" readonly></textarea></label>
              <label>Question<textarea name="question" maxlength="420" rows="6" dir="auto" required data-qt-question></textarea></label>
              <p class="ws-caption" data-qt-stale hidden>The fixed case follows the controls. Your edits stay here until you reset the question.</p>
              <p class="ws-caption">Only this case and question carry over. Check both before saving the assignment.</p>
              <div class="qt-line">${jump('fresh','Reset question')}<button class="ws-main">Preview request →</button></div>
            </form>
          </details>
          <details>
            <summary>Record my result</summary>
            <form data-qt-record="${latest??''}">
              <p data-qt-facts></p>
              <label>My observation<textarea rows="3" dir="auto" maxlength="800" required data-qt-note></textarea></label>
              <label>Question status<select data-qt-decision>
                <option value="continue"${closed?'':' selected'}>In progress</option>
                <option value="changes">Needs changes</option>
                <option value="complete"${closed?' selected':''}>Completed</option>
              </select></label>
              <p class="ws-caption">Saves these timings and your observation in the workflow. Your film, game and original proposal stay unchanged.</p>
              <button type="submit" data-qt-save>Save private result</button>
              <p role="status" data-qt-saved hidden>Recorded. <a href="${back}#creator-decision">View your result →</a></p>
              <p role="alert" data-qt-problem></p>
            </form>
          </details>
        </div>
      </section>
    </div>
  </section><script type="module" src="/workspace/timing-client.mjs"></script></div>`;
}
