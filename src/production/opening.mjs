import {createHash,randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {formats,guideFor,limits,mediaFor,separatePieces,suggestOutputs} from './plan.mjs';
import {pieceChoices} from './starters.mjs';
import {storyDuties,threeForms,crossFocus} from './story-meeting.mjs';

const containsBook=rows=>rows.some(row=>row.kind==='book');
const motion=rows=>rows.length===1&&['animation','feature','stopmotion'].includes(rows[0].kind);
const eligible=rows=>rows.length>1||containsBook(rows)||motion(rows);
export function sharedRule(saved){
  const rows=saved?.outputs;
  if(!rows?.length||!eligible(rows)||!rows[0].rule||rows.some(row=>row.rule!==rows[0].rule))return null;
  return {title:(rows.length>1?'Shared rule':motion(rows)?'Animation rule':'Book rule')+' · Production plan v'+saved.version,body:rows[0].rule};
}

// These are suggestions from the same planner as the full editor. A form
// represents one private brief and a particular set of suggested outputs.
function suggestions(idea){
  if(!idea?.body||idea.direction)return;
  const outputs=suggestOutputs(idea.body,'content');
  if(!eligible(outputs))return;
  const stamp=[idea.project_id,idea.brief_id,idea.body,outputs];
  return {outputs,separate:outputs.length>1&&separatePieces(idea.body),seed:createHash('sha256').update(JSON.stringify(stamp)).digest('hex')};
}

export function startTogether(store,owner,{id,seed,rule}){
  const idea=store.studioIdea(owner),draft=suggestions(idea);
  const existing=store.production.latest(owner);
  if(!draft||draft.seed!==seed||(existing&&existing.id!==id))
    throw new StudioError('Reopen the idea and check the suggested formats.',409);
  return store.production.save(owner,{id,parent:null,vision:idea.body,
    outputs:draft.outputs.map(row=>({...row,rule}))});
}

export function firstDiscussion(idea,opening){
  const draft=suggestions(idea);
  if(!draft)return opening;
  if(motion(draft.outputs)){
    const row=draft.outputs[0];
    return {...opening,
      question:`Consider one moment for ${formats[row.kind]}. ${guideFor(row).first} Offer one concrete action and one way to check it. Keep new ideas separate from the creator’s facts.`,
      focus:'Compare two ways to show the same action. Name one risk and a small check for each. Recommend which to try first and explain why.'};
  }
  const labels=draft.outputs.map(r=>formats[r.kind]).join(', ');
  if(draft.separate)return {...opening,
    team:opening.team.map(([id,work])=>[id,id==='creative-director'?'Give one piece a distinctive direction.':
      id==='cinematics-editorial-lead'?'Pick a first shot for the film or a visual test for another piece.':work]),
    question:`These are separate projects in one pitch — ${labels}. Pick the piece closest to your craft. Propose one first step for that piece and how to check it. Keep the stories and decisions independent.`,
    focus:'Compare two starting points for separate projects. Name the piece, a small experiment and a reason to start there. Keep the other work independent.'};
  if(threeForms(draft.outputs))return {...opening,
    team:opening.team.map(([id])=>[id,storyDuties[id]]),
    question:`Consider these possible formats together — ${labels}. Keep one decision consistent. Give one concrete suggestion from your craft and one quick check. Treat new ideas as proposals. Keep the reader, viewer and player in mind.`,
    focus:crossFocus};
  const book=containsBook(draft.outputs);
  return {...opening,
    question:`Consider these possible formats together — ${labels}. From your specialty, choose one moment in the written brief. ${book?'Name what the reader knows when the character commits. ':''}Suggest what to preserve and what could change for a different audience. Give one test in three short sentences. Treat all new story details as proposals.`,
    focus:'Compare two ways to try the same moment across the proposed formats. Name the first piece to make, a small planning task and a visible result for each. Recommend one first experiment without dropping the other formats. Explain which two leads shaped the tradeoff. Never invent disagreement.'};
}

export function ideaProduction(idea,saved){
  if(saved)return {saved,outputs:saved.outputs,separate:saved.outputs.length>1&&separatePieces(saved.vision)};
  const draft=suggestions(idea);
  return draft?{...draft,id:randomUUID()}:null;
}

export function kickoffTitle({outputs,separate}){
  if(separate)return 'Which project comes first?';
  if(motion(outputs))return 'What should move first?';
  if(outputs.length===1)return containsBook(outputs)?'Start your book':'Continue your project';
  return containsBook(outputs)?'Start with one scene':'What connects these pieces?';
}

function advice(rows){
  if(motion(rows))return guideFor(rows[0]).first;
  const game=rows.some(r=>mediaFor(r.kind)==='game');
  const film=rows.some(r=>mediaFor(r.kind)==='film');
  if(containsBook(rows)){
    if(game&&film)return 'Start with a decision. Write what the reader knows, show one clue on camera and let the player act on it.';
    return guideFor(rows.find(r=>r.kind==='book')).first;
  }
  if(game&&film)return 'Try one turning point. Let the camera reveal a clue, then give the player a chance to act on it.';
  return 'Start with the moment that matters most. Test what changes when the audience meets it in each format.';
}

function piece(row,saved,e){
  const label=e(row.name);
  const specifics=[...new Set([row.tool,row.target,row.channel].filter(Boolean))];
  return `<li>
    ${saved?`<a id="choose-${row.id}" href="#make-${row.id}" data-choose-piece>${label}</a>`:`<strong>${label}</strong>`}
    ${specifics.length?`<small>${specifics.map(e).join(' · ')}</small>`:''}</li>`;
}

function crews(rows,base,saved,e){
  return `<details class="is-people"><summary>Who would work on each piece?</summary>
    <p>Suggested crews. You decide which question to send.</p>
    <ol>${rows.map(row=>{
      const {crew,first}=guideFor(row);
      return `<li><strong>${e(row.name)}</strong>
        <p>${e(crew.map(id=>findSpecialist(id).name).join(' → '))}</p>
        <p>${e(row.test||first)}</p>
        ${saved?`<a href="${base}/canvas?studioWork=delivery.${row.id}">Prepare a question for ${e(row.name)}</a>`:''}</li>`;
    }).join('')}</ol></details>`;
}

function startPiece(row,base,saved,latest,e){
  const home=row.project?'/studio/projects/'+row.project:base;
  const plan=base+'/production/'+saved.id+'/'+row.id;
  const book=row.kind==='book',other=row.kind==='other';
  const setup=book||other?null:pieceChoices(saved,row)[0];
  const open=book?home+'/manuscript':other?plan:home+setup.path;
  const label=book?'Open manuscript':other?'Open piece plan':'Open '+setup.label;
  const direction={
    ar:'Try the action on a flat screen first. Check tracking later on your device.',
    vr:'Start on a flat screen. Test reach and comfort later in your headset.',
    mmo:'Try one player’s route here. Test two connected players in Shared world.',
    interactive:'Try Watch, then play in a 3D landscape. Change the weather or the camera, then take control at the cut.',
    stopmotion:'Try the timing with stand-ins. Use Light table for physical frames.'
  }[row.kind]??guideFor(row).first;
  const go=latest?latest.href:open;
  const editor=latest&&{level:'Level Studio',drawing:'Cel Studio',scene:'Film stage',landscape:'Landscape'}[latest.kind];
  return `<section class="is-make" data-piece-view${setup&&!latest?` data-ip-url="${plan}/setup"`:''} id="make-${row.id}" aria-labelledby="choose-${row.id}">
    ${latest?`<h2>${e(latest.title)}</h2>
      <p>${e(latest.label)} · ${e(latest.detail)} · Plan v${latest.planVersion}</p>`:
      `<p>${e(direction)}</p>${setup?`<small>${e(setup.summary)}</small>`:''}`}
    <div class="is-actions">
      <a class="action" data-piece-go href="${e(go)}">${latest?'Resume in '+editor:label}<span aria-hidden="true"> →</span></a>
      ${!other||latest?`<a href="${plan}">View piece plan</a>`:''}
    </div>
    <a class="is-question" href="${base}/canvas?studioWork=delivery.${row.id}">Draft a question for this crew</a>
  </section>`;
}

function passagePicker(saved,base,e){
  return `<details class="is-pass" data-passage="${base}/production/${saved.id}" hidden>
    <summary>Try a passage from your pitch</summary>
    <label>Start from one sentence<select data-sentence><option value="">Choose a sentence</option></select></label>
    <details data-selection><summary>Highlight your own passage</summary>
      <label>Saved pitch<textarea data-vision readonly rows="5">${e(saved.vision)}</textarea></label>
      <button class="quiet" type="button" data-preview>Try highlighted words</button>
    </details>
    <div data-try-pass hidden>
      <blockquote data-excerpt dir="auto"></blockquote>
      <label>Try it in<select data-try-editor></select></label>
      <p data-try-result></p>
      <a class="action" data-try-go target="_blank" rel="noopener">Open editor ↗</a>
      <small>Try these settings in a new draft. Your words and saved versions stay here.</small>
    </div>
    <p role="status"></p>
  </details>`;
}

export function sharedPanel(base,plan,e,discussion,recent=new Map()){
  const {outputs,saved}=plan;
  const book=containsBook(outputs);
  const rule=sharedRule(saved)?.body;
  const bookRow=outputs.find(row=>row.kind==='book');
  const target=bookRow?.project?'/studio/projects/'+bookRow.project:base;
  const first=recent.keys().next().value??outputs[0].id;
  return `<section class="idea-shared" id="shared-plan" data-shared-plan aria-label="Project formats">
    <div class="is-heading"><span>${saved?'Production plan · v'+saved.version:'Suggested formats'}</span>
      <a href="${base}/production${saved?'/edit':''}">${saved?'Edit plan':'Adjust formats'}</a></div>
    <div class="is-brief">
      <ul${saved?` data-piece-picker="${first}" aria-label="Choose a piece"`:''}>${outputs.map(row=>piece(row,saved,e)).join('')}</ul>
      ${rule?`<div class="is-rule"><strong>${outputs.length>1?'Keep in every version':book?'Keep in the book':'Keep in every shot'}</strong>
        <p class="prose" data-shared-rule>${e(rule)}</p></div>`:''}
      ${saved?'':`<p>${e(plan.separate?'Choose a first project. Each piece can have its own story, crew and release.':advice(outputs))}</p>`}
      ${crews(outputs,base,saved,e)}
    </div>
    ${saved?
      `<div class="is-direct">
          ${outputs.map(row=>startPiece(row,base,saved,recent.get(row.id),e)).join('')}
          ${passagePicker(saved,base,e)}
          <div class="is-more">
            ${outputs.length>1?`<a href="${base}/story-lab/moment">Rehearse one scene</a>`:''}
            <a href="#idea-discussion">${discussion}</a>
          </div>
        </div>`:
      `<form data-start-together method="post" action="${base}/production/start">
          <input type="hidden" name="id" value="${plan.id}">
          <input type="hidden" name="seed" value="${plan.seed}">
          <label>${plan.separate?'Any constraints that apply to every project?':outputs.length>1?'What must stay true across versions?':book?'What must stay true in the book?':'What should stay consistent across shots?'} <small>Optional</small>
            <textarea name="rule" rows="2" maxlength="${limits.rule}" placeholder="${plan.separate?'Leave blank to keep the briefs independent':'A detail, a promise or a rule for this world'}"></textarea></label>
          <div class="is-actions"><button class="action">${plan.separate?'Save production plan':outputs.length>1?'Save shared plan':book?'Save book plan':'Save animation plan'}</button>
            ${book?`<a href="${base}/manuscript">Open manuscript</a>`:''}
            <a href="#idea-discussion">${discussion}</a></div>
          <p class="is-hint">Private plan. You choose when to brief the team.</p>
          <p role="status" tabindex="-1" data-start-status></p>
        </form>`}
  </section>`;
}
