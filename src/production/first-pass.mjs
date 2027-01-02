import {createHash,randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {formats,suggestOutputs} from './plan.mjs';
import {preparedChoices} from './starters.mjs';
import {tripPanel} from '../landscape/trip-page.mjs';
import {previewLevel} from '../canvas-rehearsal.mjs';
import {levelKind} from '../levels/kinds.mjs';

// Keep book and shared-format starts (including the optional continuity
// rule for animation) on their dedicated production form.
function proposal(idea){
  if(!idea?.body||idea.direction||idea.intro_mission)return;
  const outputs=suggestOutputs(idea.body,'content');
  const [piece]=outputs;
  if(outputs.length!==1||['other','book','animation','feature','stopmotion'].includes(piece.kind))return;
  const current={vision:idea.body,outputs};
  const choices=preparedChoices(current,{...piece,id:'first'});
  const revision=createHash('sha256').update(JSON.stringify([idea.project_id,idea.brief_id,current,choices])).digest('hex');
  return {current,choices,revision};
}

const tips={
  scene:'Check the timing with stand-ins. Change the cast, camera or lighting in Film stage.',
  drawing:'Scrub the poses. Change a drawing or hold it longer in Cel Studio.',
  landscape:'Skip or watch both shots. Follow the first gold marker on foot.',
  scroll:'Try the first jump. Change the gap or the jump height in Level Studio.',
  shooter:'Find the first clear line of sight. Play the course in Level Studio.',
  quest:'Follow the path to a meeting. Try giving a different answer.',
  life:'Pick a routine. Can you reach the next room before time runs out?',
  stealth:'Find cover and watch the patrol. When is it safe to move?',
  voxel:'Find a landmark on the map and try to reach it on foot.'
};

export function firstPictures(store,idea){
  const draft=proposal(idea);
  if(!draft)return;
  const {current,choices,revision}=draft;
  const rows=choices.map(({label,summary,preview})=>{
    let picture=preview;
    if(preview.kind==='scene'){
      const {a,b,plan}=preview;
      const figures=[store.filmStage.standIn('a',a).data];
      if(b)figures.push(store.filmStage.standIn('b',b).data);
      picture={kind:'scene',plan,figures};
    }
    return {label,summary,picture,tip:tips[preview.genre??preview.kind]};
  });
  return {rows,revision,id:randomUUID(),title:formats[current.outputs[0].kind]};
}

function currentDraft(store,p,{id,revision,option}){
  const draft=proposal(store.studioIdea(p)),latest=store.production.latest(p);
  if(!draft||draft.revision!==revision||latest&&latest.id!==id)
    throw new StudioError('Reopen your idea and check the current plan before starting.',409);
  if(!/^[0-9]$/u.test(option)||!draft.choices[option])
    throw new StudioError('Choose one of the suggested editors.');
  return draft;
}

// Regenerate a starter from the current proposal. The frame never accepts
// level data, a named player script, a creator's title, or a saved game.
export function playPicture(p,{store,query,response,check}){
  if(query.size!==2||!query.has('revision')||!query.has('option'))
    throw new StudioError('Choose one preview from this idea.');
  const fields=Object.fromEntries(query);
  const read=()=>{
    check();
    return currentDraft(store,p,fields).choices[fields.option].preview;
  };
  const preview=read();
  if(preview.kind!=='level')throw new StudioError('Select a level to try.');
  return previewLevel(preview.data,levelKind(preview.genre),response,read);
}

export function startPicture(store,p,fields){
  const {id,option}=fields;
  const draft=currentDraft(store,p,fields);
  const saved=store.production.save(p,{id,parent:null,...draft.current});
  const [piece]=saved.outputs;
  // On a repeated form, respect the current destination of a linked piece.
  const target=piece.project??p;
  return '/studio/projects/'+target+preparedChoices(saved,piece)[option].path;
}

export function picturePlayers(pass,e){
  if(!pass)return '';
  const level=pass.rows.some(row=>row.picture.kind==='level');
  const game=level?`<dialog class="ip-game" data-ip-game aria-labelledby="ip-level">
    <div><strong id="ip-level"></strong><button type="button" data-ip-back>Back to idea</button></div>
    <div data-ip-player></div>
  </dialog>`:'';
  return game+(pass.rows.some(row=>row.picture.kind==='landscape')?tripPanel(e,null,'idea'):'');
}

export function picturePanel(base,pass,e){
  if(!pass)return '';
  const {rows,id,revision,title}=pass;
  return `<form class="ip-start" data-first-picture method="post" action="${base}/production/first" aria-label="First pass">
    <input type="hidden" name="id" value="${id}">
    <input type="hidden" name="revision" value="${revision}">
    <div class="ip-monitor" data-guide-clear>
      <div class="ip-picture" data-ip-frame hidden></div>
      <div class="ip-controls" data-ip-controls hidden>
        <button type="button" data-ip-play>Play</button>
        <input type="range" min="0" step="1" value="0" data-ip-scrub aria-label="Preview frame">
        <span data-ip-clock></span>
        <button type="button" data-ip-try hidden></button>
      </div>
      <p data-ip-message role="status"></p>
    </div>
    <div class="ip-next" data-guide-clear>
      <label><span>${e(title)} · Start in</span>
        <select name="option" data-ip-choice>${rows.map((entry,i)=>`<option value="${i}" data-setup="${e(JSON.stringify(entry))}">${e(entry.label)}</option>`).join('')}</select>
      </label>
      <div aria-live="polite">
        <p data-ip-summary>${e(rows[0].summary)}</p>
        <p data-ip-tip>${e(rows[0].tip)}</p>
      </div>
      <button type="submit" class="action">Save plan and open editor →</button>
      <small>Private draft. Previewing here leaves the plan and crew untouched.</small>
    </div>
  </form><script type="module" src="/production/first-picture.js"></script>`;
}
