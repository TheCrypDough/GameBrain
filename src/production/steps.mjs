import {stages,mediaFor,verdicts} from './plan.mjs';
import {levelDoor} from '../workspace/opening-crew.mjs';

// Open a private editor with the project that actually owns the work.
// Only select a genre from a shared pitch when it fits a single game.
export function editorFor(row,media,vision){
  switch(row.kind){
    case 'book':return ['/manuscript','Manuscript'];
    case 'series':return ['/manuscript/screenplays','Screenplays'];
    case 'film':return ['/film-stage','Film stage'];
    case 'animation':return ['/cels','Cel Studio'];
    case 'feature':return ['/actors','Performance Studio'];
    case 'stopmotion':return ['/content/frames/animate','Light table'];
    case 'interactive':return media==='film'?['/content/playable-film','Playable film']:['/story-lab','Story lab'];
    case 'mmo':return media==='game'?['/harbor','Shared world']:['/content/terrain','Build terrain'];
    case 'vr':case 'ar':return ['/landscape','Landscape'];
    case 'game':return levelDoor([row.name,row.action,vision].join('. '))??['/levels','Level Studio'];
    case 'ad':case 'trailer':case 'short':return ['/content/recordings','Edit recordings'];
    default:return ['/content','Content Studio'];
  }
}

const names={
  book:['Story outline','First chapter','Page proof','Reader feedback','Final manuscript','Distribution receipt'],
  interactive:['Stage a choice','First playable scene','Playback and controls','Audience playtest','Release candidate','Distribution receipt'],
  series:['Pilot outline','First episode','Screen test','Audience screening','Episode masters','Distribution receipt'],
  animation:['Motion study','First cut','Screen test','Audience screening','Final render','Distribution receipt'],
  feature:['Rig and camera test','First cut','Screen test','Audience screening','Final render','Distribution receipt'],
  stopmotion:['Pose test','First cut','Screen test','Audience screening','Final render','Distribution receipt'],
  film:['Look or sound study','First cut','Screen test','Audience screening','Final master','Distribution receipt'],
  game:['Mechanic test','First playable','Device test','Player feedback','Release candidate','Distribution receipt'],
  mmo:['Shared world test','First shared session','Device and network','Player feedback','Release candidate','Distribution receipt'],
  ar:['Tracking study','First interaction','Device test','Field test','Release candidate','Distribution receipt'],
  vr:['Reach study','First interaction','Headset test','Comfort test','Release candidate','Distribution receipt'],
  ad:['Hook test','First cut','Format check','Audience feedback','Final creative','Distribution receipt'],
  trailer:['Hook test','First cut','Format check','Audience feedback','Final trailer','Distribution receipt'],
  short:['Hook test','First cut','Format check','Audience feedback','Final video','Distribution receipt'],
  other:['Study','First version','Target setting','Outside test','Final version','Distribution receipt']
};
export const stagesFor=kind=>Object.fromEntries(Object.keys(stages).map((key,i)=>[key,names[kind][i]]));

// One current result per milestone, newest first. A pass is local to its
// milestone. It never clears a different concern, approves or lists a build.
export function suggestStep(row){
  const seen=row.trials??[];
  const issue=seen.find(t=>t.result!=='pass');
  const todo=Object.keys(stages).find(key=>!seen.some(t=>t.stage===key));
  const stage=issue?.stage??todo??'receipt';
  const label=stagesFor(row.kind)[stage],complete=!issue&&!todo;
  const action=issue?.result==='incomplete'?'Resume':issue?'Revisit':complete?'Review':'Try';
  return {stage,complete,action,label,href:'#step-'+stage};
}

const audience={
  book:'Ask a reader to tell you what the character wanted and what the choice cost. Which page made that clear?',
  film:'Screen the cut without an introduction. Ask which moment changed the audience’s mind.',
  animation:'Play the action without sound. Ask someone to point out the instant the character changes direction.',
  feature:'Ask what the character decided. Replay just the posture and expression that gave it away.',
  stopmotion:'Ask when the character felt alive and when the movement broke the illusion. Note the frame.',
  series:'After the pilot, ask what viewers expect next. Separate intended questions from confusion.',
  interactive:'Let one person choose and another wait. Ask each what changed when control returned.',
  game:'Watch a new player start, make a mistake and recover. Record the first place they needed help.',
  mmo:'Watch two players join, trade or compete and reconnect. Ask each what the other player changed.',
  ar:'On a supported device, watch a newcomer place the object, lose tracking and recover safely.',
  vr:'Invite a seated test. Ask about reach and comfort and stop at the first sign of discomfort.',
  ad:'Show it once. Ask what was offered, who it was for and what the viewer would do next.',
  trailer:'Ask what the viewer expects to do or see. Check that the finished work can deliver it.',
  short:'Show the opening without its caption. Ask what made someone keep watching or move on.',
  other:'Watch someone use the piece in its intended setting. Ask what they expected and what surprised them.'
};

function testFor(row,stage,guide){
  const {kind}=row;
  if(stage==='study')return guide.first;
  if(stage==='first')return row.test||guide.checks[0];
  if(stage==='outside')return audience[kind];
  if(stage==='device'){
    if(kind==='book')return 'Open the laid-out pages on the intended screen or in print. Check type, page breaks and chapter links.';
    if(kind==='interactive')return 'Watch one path, skip the next and retry. Check the cue, captions, sound and return to control on the target device.';
    if(kind==='mmo')return 'Interrupt a session on the target device. Compare progress on both clients after reconnecting.';
    if(kind==='ar'||kind==='vr')return guide.checks[1];
    return guide.checks[2];
  }
  if(stage==='candidate'){
    if(kind==='book')return 'Reopen the exact edition. Check the opening and ending, chapter order, credits and permissions against the final manuscript.';
    if(mediaFor(kind)==='game')return 'Install the exact build on a clean device. Check first launch, saves, update and rollback. Review credits and rights.';
    if(kind==='interactive')return 'Reopen the exported version. Play every choice, the timeout and replay. Check captions, credits and rights.';
    if(kind==='other')return 'Have someone reopen the exact deliverable. Verify the handoff, permissions and recovery steps.';
    return 'Review the exact master end to end. Check picture, sound, captions, rights and credits against the delivery requirements.';
  }
  return 'After you distribute the work, check what the audience actually receives. Record the version, destination and a receipt reference without any sign-in details.';
}

export function teamLink(root,n){
  return root+'/canvas?studioWork=improve.'+n.id;
}

export function stepDeck({selected:row,saved,active,project,feedback},guide,e){
  const target='/studio/projects/'+active.id;
  const vision=saved.outputs.filter(o=>o.kind==='game').length===1?saved.vision:'';
  const [editor,name]=editorFor(row,active.media,vision);
  const pick=suggestStep(row);
  const entries=Object.entries(stagesFor(row.kind)).map(([stage,label])=>({
    stage,label,n:row.notes.find(note=>note.stage===stage)
  }));
  return `<section class="pp-steps" data-steps="${pick.stage}" aria-label="Production milestones">
    <div class="pp-tag">${e(row.name)} · v${row.version}</div>
    <div class="pp-between"><h3>${pick.complete?'Review the results':'Choose a milestone'}</h3>
      <div class="pp-links"><a href="/studio/projects/${project.id}/production/${saved.id}/${row.id}/audience">First audience →</a>
        <a href="${target}/marketing">Marketing ↗</a></div></div>
    <nav aria-label="Choose a milestone">${entries.map(({stage,label,n},i)=>`<a href="#step-${stage}" data-step="${stage}" data-state="${n?.result??'new'}">
      <span>${n?.result==='pass'?'✓':n?'↻':'0'+(i+1)}</span>
      <span>${label}<small>${n?verdicts[n.result]:stage===pick.stage?'Suggested':'No test yet'}</small></span></a>`).join('')}</nav>
    ${entries.map(({stage,label,n})=>{
      const retry=n&&n.result!=='pass';
      const deliver=stage==='candidate'||stage==='receipt';
      const goal=stage==='device'?row.target:deliver?row.channel:'';
      return `<section id="step-${stage}" class="pp-step" tabindex="-1" aria-label="${label}">
        <h4>${retry?n.result==='incomplete'?'Resume':'Try again':n?'Review':'Try'} · ${label}</h4>
        ${goal?`<p class="pp-goal">${e(goal)}</p>`:''}
        <p>${e(testFor(row,stage,guide))}</p>
        ${n?`<div class="pp-previous">
          <a href="#test-${n.id}">Last result · ${verdicts[n.result]}</a>
          <p>${e(n.observed)}</p>
          ${n.keep?`<p><b>Keep</b> · ${e(n.keep)}</p>`:''}
          ${n.next?`<p><b>Next</b> · ${e(n.next)}</p>`:''}
        </div>`:''}
        <div class="pp-links">
          <a href="${e(target+editor)}">${e(name)} ↗</a>
          ${n?feedback.has(n.id)?`<a href="#test-${n.id}">See team review</a>`:
            `<a href="${teamLink('/studio/projects/'+project.id,n)}">Ask for improvements</a>`:''}
          <a href="#record" data-log-step="${stage}">${n?'Record another test':'Record a test'}</a>
          <a href="${target}#revisions">Review revisions</a>
        </div>
      </section>`;
    }).join('')}
    <small>Latest result at each milestone for this plan version. A test never approves or publishes a release.</small>
  </section>`;
}
