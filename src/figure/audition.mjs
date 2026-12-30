import {mediaForAudition} from '../manuscript/casting-guidance.mjs';
import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {workflows} from '../workspace/workflows.mjs';
import {suggestConnections,suggestedPasses} from '../workspace/connections/suggest.mjs';
import {briefLimit} from '../workspace/suggest.mjs';
import {performancePreview} from '../production/cast-page.mjs';
import {looks} from '../cast/look.mjs';
import {moves,faces,suits,lights} from './recipe.mjs';

const directions={
  reaction:['Silent close-up','Show the exact moment the character stops believing the other person.'],
  distance:['Wide shot','Make a change of heart legible in silhouette at the back of a wide shot.'],
  game:['Playable character','Keep the character readable at game distance, even in motion.'],
  return:['Playable film','Make the last pose invite a first move. Check that the player can skip the shot.'],
  drawn:['Animation','Push anticipation and follow-through. Find one clear pose to draw.'],
  continuity:['Match an earlier scene','Keep the character recognizable while changing the emotional stakes.'],
  own:['My own direction','']
};

export function auditionSource(actor){
  const d=actor.data;
  const choices={
    gesture:['character-development-specialist','gesture',moves[d.motion][0]],
    expression:['casting-director','expression',looks.expression[d.look.expression][0]],
    outfit:['fashion-and-costume-designer','outfit',suits[d.suit]],
    light:['makeup-designer','lamp',lights[d.light]]
  };
  const [gesture,expression,outfit,light]=Object.values(choices).map(row=>row[2]);
  const baseline=`Saved take · ${gesture} · ${faces[d.face]} · ${expression} · ${d.tempo}% speed. ${outfit} · fabric ${d.fabric} · trim ${d.trim}. ${looks.makeup[d.look.makeup][0]} · ${light}.`;
  const limit=Math.min(180,briefLimit-baseline.length-Math.max(...Object.values(directions).map(d=>d[1].length))-2);
  return {choices,baseline,limit};
}

export function planAudition(store,p,actor,fields,piece=null){
  const {request,direction,note,baseline}=fields;
  const source=auditionSource(actor);
  if(baseline!==source.baseline||!Object.hasOwn(directions,direction)||typeof note!=='string')
    throw new StudioError('Open the saved performance and choose a direction.');
  const line=note.replace(/\r\n?/gu,'\n').trim();
  if(line.length>source.limit||!line&&direction==='own')throw new StudioError('Write a short direction for the character team.');
  const fixed=[];
  for(const [name,choice] of Object.entries(source.choices)){
    if(!Object.hasOwn(fields,name))continue;
    if(fields[name]!=='keep')throw new StudioError('Check the choices this team should keep.');
    fixed.push(choice);
  }
  const brief=[directions[direction][1],line,baseline].filter(Boolean).join('\n');
  const passes=suggestedPasses(suggestConnections(workflows.get('wardrobe')));
  const from=fields.storyProject??p;
  const story=fields.storyPick?{piece:from===p?null:piece,from,pick:fields.storyPick,direction}:null;
  return store.workflows.planAudition(p,request,brief,actor.id,passes,fixed,story,piece);
}

export async function auditionRoute(p,id,tools){
  const {store,request,response,formData,check,project,page,render,redirect,query,reply}=tools;
  const actor=store.actors.open(p,id);
  const piece=query.get('piece'),from=query.get('guides');
  if(query.size!==Number(piece!==null)+Number(from!==null)||from!==null&&(request.method!=='GET'||!piece))
    throw new StudioError('Open the saved take or the current casting page.');
  const cast=store.production.cast;
  if(request.method==='GET'){
    if(from!==null)return reply(response,cast.storyChoices(p,piece,from));
    const guideOptions={piece,sources:cast.storySources(p,piece),notes:cast.storyChoices(p,piece,p)};
    response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'; connect-src 'self'");
    return page(response,render({project,view:{audition:actor,guideOptions}}));
  }
  if(request.method!=='POST')throw new StudioError('Open the audition for a saved take.',405);
  if(piece!==null)cast.storySources(p,piece);
  const fields=await formData(request,4608,['request','direction','note','baseline'],
    [...Object.keys(auditionSource(actor).choices),'storyProject','storyPick']);
  check();
  const entry=planAudition(store,p,actor,fields,piece);
  return redirect(response,'/studio/projects/'+p+'/workspace/'+entry.id);
}

function guideMenu({sources,notes},base,e){
  if(!notes.length&&sources.length===1)
    return `<p><a target="_blank" rel="noopener" href="${base}/manuscript/continuity">Set up story guidance ↗</a></p>`;
  return `<details data-audition-guide data-notes="${e(JSON.stringify(notes))}">
    <summary>Use one story note <span data-guide-choice>· Optional</span></summary>
    ${sources.length>1?`<label>Look in<select name="storyProject">
      ${sources.map(row=>`<option value="${row.id}">${e(row.label)}</option>`).join('')}</select></label>`:''}
    <label>Character or moment<select name="storyPick"><option value="">No story note</option></select></label>
    <p data-guide-preview class="ws-pre" dir="auto" role="status"></p>
    <p>This guidance stays with the assignment. The chapter text and private notes stay in Manuscript.</p>
    <a data-guide-link target="_blank" rel="noopener" href="${base}/manuscript/continuity">Open Manuscript ↗</a>
  </details>`;
}

export function auditionPage(project,take,e,guideOptions){
  const query=guideOptions.piece?'?piece='+guideOptions.piece:'';
  const {choices,baseline,limit}=auditionSource(take);
  const base='/studio/projects/'+project.id;
  const actor=base+'/actors/'+take.id;
  return `<div class="pp pp-cast" data-audition>
    <nav class="pp-links" aria-label="Audition"><a href="${actor}">← Performance Studio</a><a href="${base}/workspace">Workspace</a></nav>
    <div class="pp-between pp-heading"><h1>Direct an audition</h1><a class="pp-cast-jump" href="#cast-actions">Give direction ↓</a>
      <span class="pp-tag">Private · Saved take v${take.version}</span></div>
    <div class="pp-cast-main">
      ${performancePreview({source:project,performance:take},null,e,query)}
      <form class="pp-audition" id="cast-actions" action="${actor}/audition${query}" method="post">
        <input type="hidden" name="request" value="${randomUUID()}">
        <input type="hidden" name="baseline" value="${e(baseline)}">
        <label>What should the audience see?
          <select name="direction">${Object.entries(directions).map(([id,[title,prompt]])=>
            `<option value="${id}" data-direction="${e(prompt)}" data-accepts="${mediaForAudition(id).join(' ')}">${title}</option>`).join('')}</select>
        </label>
        <p data-direction-share>${directions.reaction[1]}</p>
        <label>What does the character want?<textarea name="note" rows="2" maxlength="${limit}"
          placeholder="She needs the guard to leave. She can’t let him see her hurry."></textarea></label>
        ${guideMenu(guideOptions,base,e)}
        <fieldset><legend>Keep these choices</legend>
          ${Object.entries(choices).map(([key,[,,value]])=>`<label><input type="checkbox" name="${key}" value="keep"> ${e(value)}</label>`).join('')}
        </fieldset>
        <p><strong>The team sees your direction and these settings</strong><br>${e(baseline)}</p>
        <details><summary>How the four specialists work together</summary>
          <p>Character Development proposes a gesture. Casting directs expression and pace. Costume follows the movement. Makeup checks the face against the wardrobe.</p>
          <p>Only you choose which settings to try. The saved take stays intact. The invitation leaves out the actor’s title, pictures, recordings and project notes.</p>
        </details>
        <button class="action">Prepare the audition →</button>
        <p>Review roles, handoffs and models before you send.</p>
      </form>
    </div>
  </div><script type="module" src="/production/cast.js"></script>`;
}
