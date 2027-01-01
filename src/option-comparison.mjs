import {e,layout} from './studio-pages.mjs';
import {readOptions} from './option-rehearsal.mjs';
import {openings,openingSetup,openingView,rehearsalGames,optionGenre,gameSetup,playTests} from './option-setups.mjs';
import {levelKind} from './levels/kinds.mjs';
import {stageTime,views,sizes,moves,heights,focusModes,lensCue} from './figure/stage.mjs';

const map=(obj,fn)=>Object.fromEntries(Object.keys(obj).map(key=>[key,fn(key)]));
const select=(choices,initial)=>Object.entries(choices).map(([value,title])=>
  `<option value="${value}"${value===initial?' selected':''}>${e(title)}</option>`).join('');

function setup(store,source){
  const {a,b,labels,plan}=openingSetup(source);
  const figures=[store.filmStage.standIn('a',a).data];
  if(b)figures.push(store.filmStage.standIn('b',b).data);
  const film=map(openings,key=>{
    const s=openingView(plan.shots[0],key);
    return {shot:s,description:[views[s.view],sizes[s.size],moves[s.move],heights[s.height],lensCue(s),focusModes[s.focus]].join(' · '),
      tip:openings[key][1]};
  });
  const games=map(rehearsalGames,genre=>{
    const kind=levelKind(genre),[,first,second,,,question]=playTests[genre];
    const choices={cues:'From the proposal',first,second};
    const starts=map(choices,choice=>{
      const {labels,data}=gameSetup(source,genre,choice);
      return {labels,settings:map(kind.options,k=>[kind.options[k][0],data[k]])};
    });
    return {choices,starts,question,tip:kind.tryIt};
  });
  return {lines:JSON.stringify(source.keys),figures,plan,clock:stageTime(plan),labels,film,games,genre:optionGenre(source)};
}

const number=i=>`<span aria-hidden="true" class="oc-number">0${i+1}</span>`;
function card(source,i){
  const {title,tradeoff}=source.option;
  const [goal,...tasks]=source.lines;
  return `<section class="oc-card" aria-label="Option ${i+1}">
    <h2>${number(i)} <bdi>${e(title)}</bdi></h2>
    <div data-oc-film>
      <label>Opening shot<select data-oc-opening>${select(map(openings,key=>openings[key][0]),'cues')}</select></label>
      <p data-oc-optics></p>
      <p class="oc-tip" data-oc-watch></p>
      <a href="#oc-picture" class="oc-return">View both shots ↑</a>
      <a class="action" data-oc-edit-film target="_blank" rel="noopener noreferrer">Open in Film stage ↗</a>
    </div>
    <div data-oc-game hidden>
      <label>Genre<select data-oc-genre>${select(rehearsalGames,optionGenre(source))}</select></label>
      <label>Playtest<select data-oc-test></select></label>
      <p data-oc-settings></p>
      <p class="oc-tip" data-oc-question></p>
      <a href="#oc-level" class="oc-return">Back to play ↑</a>
      <a class="action" data-oc-edit-game target="_blank" rel="noopener noreferrer">Open in Level Studio ↗</a>
    </div>
    <details><summary>Read proposal ${i+1}</summary>
      <p dir="auto">${e(goal)}</p>
      <p dir="auto">Tradeoff · ${e(tradeoff)}</p>
      <ol>${tasks.map(text=>`<li dir="auto">${e(text)}</li>`).join('')}</ol>
    </details>
  </section>`;
}
export function compareRehearsals(store,project,query){
  const sources=readOptions(store.missions,project.id,query);
  const {mission,task,aim,guard,base}=sources[0].option;
  const info=sources.map(source=>setup(store,source));
  return layout('Compare in motion',`<section class="oc" data-oc="${e(JSON.stringify(info))}" data-path="${e(base)}">
    <header>
      <div><a class="back" href="${e(base+'/missions/'+mission+'#task-'+task)}">← Team review</a>
        <h1>Compare in motion</h1></div>
      <div class="oc-switch" role="group" aria-label="Preview">
        <button type="button" data-oc-mode="film" aria-pressed="true">Film</button>
        <button type="button" data-oc-mode="game" aria-pressed="false">Game</button>
      </div>
    </header>
    ${aim?`<p class="oc-aim" dir="auto">${e(aim)}</p>`:''}
    ${guard?`<p class="oc-guard" dir="auto">Constraint · ${e(guard)}</p>`:''}
    <div id="oc-picture" tabindex="-1" class="oc-cinema" data-oc-film>
      <div class="oc-frames">${sources.map(({option},i)=>`<figure>
        <div><canvas aria-label="Option ${i+1} · camera preview"></canvas></div>
        <figcaption>${number(i)} <bdi>${e(option.title)}</bdi> <span data-oc-shot></span></figcaption>
      </figure>`).join('')}</div>
      <div class="oc-transport" inert>
        <button type="button" data-oc-play>Play both</button>
        <button type="button" data-oc-prev aria-label="Previous frame">−1</button>
        <button type="button" data-oc-next aria-label="Next frame">+1</button>
        <input aria-label="Shared frame" data-oc-frame type="range" min="1" value="1" step="1">
        <span data-oc-time></span>
      </div>
      <p role="status" data-oc-loading>Setting up the two cameras…</p>
    </div>
    <div id="oc-level" tabindex="-1" data-oc-game hidden class="oc-player">
      <div class="oc-switch" role="group" aria-label="Playable preview">
        <button type="button" data-oc-try="0" aria-pressed="false">Play 1</button>
        <button type="button" data-oc-try="1" aria-pressed="false">Play 2</button>
      </div>
      <p data-oc-instructions>Pick a level to play. Switching starts a fresh run.</p>
      <div data-oc-screen></div>
    </div>
    <p role="status" class="oc-difference" data-oc-diff></p>
    <div class="oc-cards">${sources.map(card).join('')}</div>
    <p class="oc-footer">Only recognized cues set the starting controls. These private tests use stand-ins and starter levels. Edits here last for this visit. Open an editor to keep a draft.</p>
  </section><script type="module" src="/option-comparison-browser.mjs"></script>`,'studio');
}
