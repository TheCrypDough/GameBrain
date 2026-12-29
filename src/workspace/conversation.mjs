import {preciseOptions,timingBox} from './precise-page.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {sourceKey,sourceParts} from './handoff.mjs';
import {approvalWording} from './claims.mjs';
import {firstMaker,jobOptions} from './meeting-route.mjs';
import {main,producer,director} from './meeting-roles.mjs';
import {incoming} from './sequence.mjs';
import {workflows} from './workflows.mjs';
import {StudioError} from '../studio-fields.mjs';

const primary={[main]:'route',[producer]:'scope',[director]:'north'};
const interrupted=new Set(['failed','cancelled','interrupted','needs-evidence']);
const active=new Set(['starting','sending','running']);

// Only whole, connected workflows have a shared room. A question for an
// individual or an independent response remains on its own discussion.
export function roomForMission(db,p,mission){
  return db.prepare(`SELECT w.id FROM creative_discussion d
    JOIN crew_workflow w ON d.project_id=w.project_id AND d.subject='workflow.'||w.id
    JOIN mission_task t ON t.mission_id=d.mission_id AND t.position=2
    WHERE d.project_id=? AND d.mission_id=? AND w.definition->>'$.sequence' IS NOT NULL
    AND t.input->'$.canvasQuestion.routing' IS NOT NULL`).get(p,mission)?.id;
}

export function confirmedOrder(entry,thread,assignments){
  const {plan}=entry;
  const tasks=thread.tasks;
  if(!plan.sequence||tasks.length!==plan.jobs.length+1||
    tasks[0].role!==plan.lead||!plan.jobs.every(([id],i)=>tasks[i+1].role===id))return;
  const rows=assignments&&JSON.parse(assignments)?.delegation;
  if(!Array.isArray(rows)||rows.length!==plan.jobs.length||
    !rows.every((row,i)=>row?.id===plan.jobs[i][0]&&typeof row.assignment==='string'&&row.assignment.length<=240))
    return {jobs:null};
  return {jobs:rows.map(row=>row.assignment)};
}

// A whole-team reply gets public job descriptions. Custom requests, notes,
// source bindings and unselected replies never ride along with the seats.
export function repeatableTeam(plan){
  const base=workflows.get(plan.key);
  return !!(base&&plan.sequence&&plan.jobs.length===base.jobs.length&&
    plan.jobs.every(([role,job],i)=>role===base.jobs[i][0]&&job===base.jobs[i][1]));
}

// A small, read-only snapshot. The meeting uses the validated work
// products, never the mission log, provider transcript or project notes.
export function meetingLog({entry,threads,followups},mission,dispatch,choices=new Map()){
  const row=threads.find(row=>row.mission===mission&&row.connected);
  if(!row)throw new StudioError('Open a connected meeting in this project.',404);
  const {plan}=entry;
  const parts=sourceParts({entry,threads:[row]}).filter(f=>f.mission===mission&&!f.sheet);
  const jobs=jobOptions(plan.meeting?.jobs??[]);
  const speakers=row.tasks.map((task,i)=>{
    const seat=plan.sequence[i-1],id=task.role;
    const fields=parts.filter(f=>f.task===task.id).map(f=>({
      key:sourceKey(f),label:f.label,value:f.value,fixed:!!f.fixed,
      check:!f.fixed&&approvalWording(f.value),opening:f.field===primary[id]
    }));
    const direction=i?row.connected.jobs?.[i-1]:null;
    return {id:task.id,role:id,name:findSpecialist(id).name,state:task.state??'waiting',
      choices:choices.get(task.id)??[],fields,job:direction??(i?plan.jobs[i-1][1]:'Assign one decision to each person.'),
      ...(task.sources&&{sources:task.sources}),
      assigned:!!direction,receives:seat?.read.length?incoming(seat):null};
  });
  const completed=speakers.filter(s=>s.state==='completed').length;
  const stop=speakers.find(s=>interrupted.has(s.state));
  const current=speakers.find(s=>active.has(s.state));
  const isDone=completed===speakers.length;
  const waiting=speakers.find(s=>s.state!=='completed');
  const status=isDone?(plan.meeting?'Meeting complete':'Team complete'):row.state==='draft'?'Waiting for mission approval':
    row.state==='paused'?'Mission paused':stop?stop.name+' needs attention':
    current?current.name+' is working':!dispatch?'Waiting for a worker':waiting.name+' is next';
  const route=plan.meeting&&speakers.find(s=>s.role===main)?.fields.find(f=>f.opening);
  const owner=route&&firstMaker(route.value,jobs);
  return {id:entry.id,mission,followups,previous:plan.discussion,speakers,completed,status,done:isDone,canRun:row.state==='ready'&&!stop&&dispatch,
    recommended:owner?.match?.id,outside:owner&&!owner.match?owner.name:undefined,
    ...(plan.meeting?{target:plan.meeting.target,title:workflows.get(plan.meeting.target).title}:
      {production:true,group:repeatableTeam(plan),title:plan.title}),brief:plan.brief,jobs};
}

export function conversation(view,base,e){
  const {id,mission,target,title,brief,production}=view;
  const path=base+'/workspace/'+id,task=base+'/missions/'+mission;
  return `<section class="talk" data-room="${e(JSON.stringify(view))}" data-path="${base}">
    <header class="tk-top">
      <div><a href="${path}">← ${production?'Workflow':'Meeting'} brief</a>
        ${view.previous?`<a data-room-parent href="${base}/workspace/${view.previous.workflow}?room=${view.previous.turn}">Earlier conversation</a>`:''}</div>
      <a href="${task}" data-tk-mission>Review mission ↗</a>
    </header>
    <div class="tk-title">
      <div><p class="ws-kicker">Private · ${view.speakers.length} participants</p><h1>Studio conversation</h1></div>
      <div class="tk-tools">
        <button type="button" class="quiet" data-tk-latest>Latest reply</button>
        <button type="button" class="quiet" data-tk-auto>Pause updates</button>
        <button type="button" class="quiet" data-tk-refresh>Refresh</button>
      </div>
    </div>
    <div class="tk-state">
      <span role="status" data-tk-status>${e(view.status)}</span>
      <progress data-tk-progress max="${view.speakers.length}" value="${view.completed}" aria-label="Conversation progress"></progress>
      <span data-tk-total></span>
    </div>
    <p data-tk-alert hidden role="alert"></p>
    <a class="tk-forward" href="#take-next" data-tk-skip>Reply or review selection ↓</a>
    <form data-mt-carry class="tk-flow" method="post" action="${production?path:base+'/workspace?from='+id+'&amp;job='+target}">
      <input type="hidden" name="turn" value="${mission}">
      <input type="hidden" name="selection" value="[]">
      <div class="tk-chat">
        <header><strong>You</strong><p dir="auto">${e(brief)}</p></header>
        <ol data-tk-speakers aria-label="Speaking order"></ol>
        <section class="tk-follow" data-tk-return hidden aria-label="Follow-ups">
          <h2>Follow-ups</h2>
          <p>These replies belong to their own requests. Select original proposals above to start another.</p>
        </section>
      </div>
      <section class="tk-compose" id="take-next">
        <div class="tk-switch" role="group" aria-label="What next?">
          <button type="button" data-tk-next aria-pressed="true">${production?'Lead review':'Next crew'}</button>
          <button type="button" data-tk-answer aria-pressed="false">Reply</button>
        </div>
        <div data-tk-job>
        ${production?`<p class="ws-kicker">Review together</p><h2>${e(view.speakers[0].name)}</h2>
          <p>Select up to six details for the lead to compare. You can edit the question before saving.</p>`:
          `<p class="ws-kicker">Next step</p><h2>${e(title)}</h2>
          <p>Pick the lines you want to pass on. They stay proposals until you decide.</p>`}
        ${view.jobs.length?`<label>Who gets the request?
          <select data-mt-recipient><option value="">The whole crew</option>${view.jobs.map(j=>
            `<option value="${e(j.id)}" data-task="${e(j.task)}">${e(j.name)}</option>`).join('')}</select>
          </label><p data-mt-job>Select one specialist to see the assignment.</p>`:''}
        <p data-tk-maker hidden></p>
        </div>
        <div data-tk-compose hidden>
          <h2>Ask a follow-up</h2>
          <label>Who should respond?
            <select data-tk-who form="tk-question">
              ${!production||view.group?`<option value="">${production?'Same team':'Same meeting'} · ${view.speakers.length} people</option>`:''}
              ${view.speakers.map(s=>`<option value="${e(s.role)}">${e(s.name)}</option>`).join('')}
            </select>
          </label>
          <label data-tk-how hidden>Response
            <select data-tk-wish form="tk-question"><option value="work">Make a proposal</option><option value="learn">Teach me</option>${preciseOptions()}</select>
          </label>
          ${timingBox(null,true)}
          <label>Your question
            <textarea form="tk-question" rows="4" maxlength="420" data-tk-text dir="auto" required></textarea>
          </label>
          <div class="tk-count"><small data-tk-length></small>
            <button type="button" class="tk-direct" data-tk-quote>Use earlier question</button>
          </div>
          <details data-tk-decisions>
            <summary>Project decisions <span data-tk-included>· optional</span></summary>
            <p>Choose up to three. Everyone answering sees the selected text and outcome. Reasons stay private.</p>
            <div class="tk-options" data-tk-options></div>
            <small data-tk-result aria-live="polite"></small>
            <button type="button" class="tk-direct" data-tk-read>Refresh decisions</button>
            <a href="${base}/decisions" target="_blank" rel="noopener">Project history ↗</a>
          </details>
          ${production?`<p>${view.group?'The same team uses the standard jobs and keeps this speaking order.':'Custom jobs stay in the original workflow. Choose one person for a follow-up.'}</p>`:''}
          <p>Only your question, selected lines, chosen decisions and assignments go into the request.</p>
        </div>
        <div class="tk-picked"><strong role="status">No fields selected</strong><ul data-tk-selection></ul></div>
        ${production?'<button type="button" class="ws-main" data-mt-submit disabled>Draft a lead review →</button>':
          '<button class="ws-main" data-mt-submit disabled>Prepare the next crew →</button>'}
        <button class="ws-main" data-tk-save type="submit" form="tk-question" hidden>Save follow-up for review →</button>
        <p role="alert" data-tk-problem hidden></p>
        <a href="${base}/workspace?meeting=${id}">${production?'Discuss with department heads':'Change the meeting group'}</a>
        <details data-tk-history hidden><summary>Recent follow-ups</summary><ul></ul></details>
      </section>
    </form>
    <form id="tk-question" method="post"></form>
    <noscript><a href="${path}#team-work">Read saved replies in the workflow</a></noscript>
  </section>`;
}
