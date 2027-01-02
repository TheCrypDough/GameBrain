import {nextScreening} from './review-copy/cut.mjs';
import {workflows} from './workspace/workflows.mjs';
import {cutFormats} from './content-store.mjs';
import {findSpecialist} from './specialist-roster.mjs';
import {screenTime} from './content-clock.mjs';

const departments=[
  ['Write and plan','board','story script reference notes',[
    ['production','Production plan'],
    ['manuscript','Manuscript'],
    ['story-lab','Story lab'],
    ['content/storyboards','Storyboards'],
    ['content/references','Shot references'],
    ['content/register','Asset register'],
    ['content/takes','Take log'],
    ['content/matches','Match shots'],
    ['content/frame-notes','Frame notes']
  ]],
  ['Direct a shot','coverage','shoot cinematography movement video',[
    ['film-stage','Film stage'],
    ['content/shots','Blender shots'],
    ['content/moves','Camera moves'],
    ['content/flow','Google Flow media'],
    ['content/higgsfield','Higgsfield shots'],
    ['content/motion/perform','Capture a performance']
  ]],
  ['Cast and animate','acting','animation performance actors costumes',[
    ['casting','Casting room'],
    ['characters','Live characters and 3D designs'],
    ['auditions','Test two characters'],
    ['content/motion','Motion capture'],
    ['cels','Cel Studio'],
    ['multiplane','Multiplane Studio'],
    ['content/deformation','Cloth and deformation']
  ]],
  ['Build a world','habitat','place lighting outdoors real city water weather terrain',[
    ['places','Build a place'],
    ['scout','Location scout'],
    ['landscape','Landscape'],
    ['street','Street set'],
    ['content/earth-camera','Google Earth cameras'],
    ['content/terrain','Geographic terrain'],
    ['content/city','City districts'],
    ['splats','Splat camera'],
    ['content/environment','Weather and water']
  ]],
  ['Make assets','model','3d modeling design icons texture art',[
    ['content/frames','Panels and sprites'],
    ['content/materials','Poly Haven materials'],
    ['art-direction/icons','Icon workshop'],
    ['content/models','Blender models'],
    ['content/tripo','Generate a 3D model']
  ]],
  ['Direct sound','soundpost','dialogue audio music voice score sound design recording',[
    ['content/voice/auditions','Voice auditions'],
    ['content/voice','Voice takes'],
    ['content/record-voice','Record voice'],
    ['content/sounds/edit','Sound edit'],
    ['content/sounds','Sound effects'],
    ['content/score','Score Composer'],
    ['content/music','Generate music']
  ]],
  ['Edit and release','cut','edit video montage timeline trailer promote surface tracking cloth patches decal emblem logo fabric',[
    ['content/recordings','Edit recordings'],
    ['content/reframe','Reframe a shot'],
    ['content/details/new?artwork=1','Pin artwork'],
    ['content/details/print','Open print ZIP'],
    ['content/details/titles','Titles and captions','open title ZIP subtitles MP4 SRT VTT text'],
    ['content/covers','Compare covers'],
    ['content/launch-clips','Launch clips']
  ]],
  ['Make it playable','clue','interactive games branch story choice player action',[
    ['content/scenes','Scenes for games'],
    ['content/details','Playable details'],
    ['content/playable-film','Playable film'],
    ['content/project-genie','Project Genie playthroughs']
  ]]
];

function department(path,[title,job,tags,items],e,{canRecord,preview}){
  const plan=workflows.get(job);
  const tools=items.filter(([key])=>(canRecord||key!=='content/record-voice')&&(preview||key!=='content/details/new?artwork=1'));
  return `<details data-cs-group data-topics="${tags}">
    <summary>${title}<span aria-hidden="true">${tools.length+(job==='cut'?1:0)}</span></summary>
    <div class="cs-tools">
      ${job==='cut'?'<a href="#new-cut" data-cs-jump>Bloodshot · Start a cut</a>':''}
      ${tools.map(([key,label,search])=>`<a href="${path}/${key}"${search?' data-search="'+search+'"':''}>${label}</a>`).join('')}
    </div>
    <a class="cs-lead" href="${path}/workspace?job=${job}" data-cs-team>
      <span>${e(findSpecialist(plan.lead).name)} · Plan with the team</span>
      ${e(plan.title)} ↗</a>
  </details>`;
}

export function quickPass(shots,total,e){
  return `<section class="cs-screen" aria-label="Picture pass" data-cs-screen>
    <video muted playsinline preload="metadata" data-cs-film aria-label="Selected source trim" disablepictureinpicture></video>
    <div class="cs-strip">
      <div class="cs-head"><span data-cs-at>Shot 1 / ${shots.length}</span><b data-cs-name>${e(shots[0]?.title??'')}</b></div>
      <div class="cs-transport">
        <button class="quiet" type="button" data-cs-play>Play</button>
        <input type="range" min="0" step="1" value="0" max="${total-1}" data-cs-seek aria-label="Position in cut">
        <output data-cs-time>0:00.0 / ${screenTime(total)}</output>
      </div>
      <div class="cs-takes" role="group" aria-label="Jump to shot">
        ${shots.map(({start_ms,end_ms,asset_id,version_id,title},i)=>`<button type="button"
          data-cs-shot data-start="${start_ms}" data-end="${end_ms}"
          data-media="/studio/library/assets/${e(asset_id)}/versions/${e(version_id)}/preview"
          data-name="${e(title)}" aria-label="Shot ${i+1} · ${e(title)}" aria-pressed="${i===0}">${i+1}</button>`).join('')}
      </div>
      <p data-cs-error role="status"></p>
    </div>
  </section>`;
}

function featured(path,{active:cut,shots,screening},{library,preview,cameraFit},e){
  const editor=path+'/content/cuts/'+cut.id;
  const ready=library&&shots.length;
  const target=editor+'/bloodshot';
  const controls=ready&&preview;
  return `<div class="cs-focus" id="current-cut">
    <section class="cs-trial">
      <div>
        <p class="cs-kicker">Selected cut</p>
        <h2>${e(cut.title)}</h2>
        <p>${e(cutFormats[cut.format])} · ${cut.total} ${cut.total===1?'shot':'shots'} · ${screenTime(cut.duration)}</p>
      </div>
      <div class="cs-actions">
        <a class="action" href="${editor}">${cut.total?'Open cut':'Add a shot'} →</a>
        ${ready?`<a class="quiet" data-cs-edit href="${target}">Edit in Bloodshot</a>`:''}
        ${ready&&cut.total>=2?`<a class="quiet" data-cs-recut href="${editor}/recut">Try another order</a>`:''}
      </div>
      ${controls?`<div class="cs-options" data-cs-options>
        <p class="cs-kicker">At this moment</p>
        <a href="${target}#sound" data-cs-job="sound">Balance the sound</a>
        <a href="${target}#color" data-cs-job="color">Compare light and color</a>
        ${cameraFit&&cut.duration>=100?`<a href="${target}#room" data-cs-job="room">Match camera in a room</a>`:''}
        <a href="${target}#titles" data-cs-job="titles">Title this moment</a>
        <a href="${target}#play" data-cs-job="play">Make a playable choice</a>
      </div>`:''}
      ${nextScreening(path,editor,screening,e)}
      <a class="cs-link" href="${path}/workspace?job=cut">Plan with the editing team ↗</a>
    </section>
    ${ready?`<div>${quickPass(shots,cut.duration,e)}
      <p class="cs-caption">Silent picture pass · Source trims before effects, captions and framing.</p></div>`:
      `<div class="cs-path"><h3>${!cut.total?'Give the cut a first shot':cut.missing?'Reconnect the original footage':'Open the Studio host'}</h3>
        <p>${!cut.total?'Pin footage in the Library, then open the cut to choose a shot.':cut.missing?
        'Pin each missing version in the Library or replace the shot in the cut.':'Video preview and Bloodshot need the project Library.'}</p>
        <a href="/studio/library">Browse Library →</a></div>`}
  </div>`;
}

export function studioShelf(path,project,shelf,access,create,e){
  const {cuts,active}=shelf;
  return `<article class="cs-home" data-cs-home data-timeline="${shelf.stamp??''}">
    <header>
      <div><a class="back" href="${path}">← ${e(project.title)}</a><h1>Content Studio</h1></div>
      <nav aria-label="Content Studio">
        <a href="#departments">Find a tool</a>
        <a href="${path}/content/footage">Footage</a>
        <a href="${path}/canvas">Team chat</a>
        ${access.assembly?`<a class="action" href="${path}/content/assembly">Assemble clips</a>`:''}
        ${cuts.length?'<a class="quiet" href="#new-cut">New cut</a>':''}
      </nav>
    </header>
    ${active?featured(path,shelf,access,e):''}
    <div class="cs-work">
      <section class="cs-cuts" id="project-cuts"><h2>Project cuts</h2>
        ${cuts.length?`<ul>${cuts.map(c=>`<li>
          <a href="${path}/content?cut=${c.id}#current-cut"${c.id===active.id?' aria-current="true"':''}>
            <strong>${e(c.title)}</strong>
            <span>${e(cutFormats[c.format])} · ${c.missing?'Pin footage':c.total?screenTime(c.duration):'Empty cut'}</span>
          </a>
          <a class="cs-link" href="${path}/content/cuts/${c.id}" aria-label="Open cut · ${e(c.title)}">Open →</a>
        </li>`).join('')}</ul>`:
        `<p>Start with a storyboard or bring your own footage. After you add a shot, you can play the sequence here.</p>
         <div class="cs-actions"><a class="quiet" href="${path}/content/storyboards">Storyboard a scene</a>
         <a href="/studio/library">Browse Library →</a></div>`}
      </section>
      <section id="new-cut"><h2>${access.assembly?'Start an empty cut':'Create a cut'}</h2>
        ${access.assembly?`<a class="cs-link" href="${path}/content/assembly">Already have footage? Assemble clips →</a>`:''}
        ${create}</section>
    </div>
    <section id="departments" class="cs-directory">
      <div class="cs-query">
        <div><h2>Tools and teams</h2><p>Choose a department to work on your own or plan with its lead.</p></div>
        <label hidden data-cs-search>Find a tool or team<input type="search" placeholder="Try Blender, voice or terrain" autocomplete="off" data-cs-filter></label>
      </div>
      <p data-cs-match role="status"></p>
      <div class="cs-list">${departments.map(d=>department(path,d,e,access)).join('')}</div>
    </section>
  </article><script type="module" src="/content-shelf.mjs"></script>`;
}
