import {createHash,randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {formats,suggestOutputs} from './plan.mjs';
import {preparedChoices} from './starters.mjs';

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
  landscape:'Choose “Watch, then play” in Landscape to walk into the shot.',
  scroll:'Follow the jumps along the route. Try the controls in Level Studio.',
  shooter:'Find the first clear line of sight. Play the course in Level Studio.',
  quest:'Follow the first path to a meeting. Play through the choices in Level Studio.',
  life:'Find a clear path through the rooms. Try a daily routine in Level Studio.',
  stealth:'Find the first patch of cover. Try the patrol timing in Level Studio.',
  voxel:'Read the island from above. Explore it on foot in Level Studio.'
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

export function startPicture(store,p,{id,revision,option}){
  const draft=proposal(store.studioIdea(p)),latest=store.production.latest(p);
  if(!draft||draft.revision!==revision||latest&&latest.id!==id)
    throw new StudioError('Reopen your idea and check the current plan before starting.',409);
  if(!/^[0-9]$/u.test(option)||!draft.choices[option])
    throw new StudioError('Choose one of the suggested editors.');
  const saved=store.production.save(p,{id,parent:null,...draft.current});
  const [piece]=saved.outputs;
  // On a repeated form, respect the current destination of a linked piece.
  const target=piece.project??p;
  return '/studio/projects/'+target+preparedChoices(saved,piece)[option].path;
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
