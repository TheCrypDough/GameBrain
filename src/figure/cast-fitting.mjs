import {bodies,suits,weaves,draped,faces,lights} from './recipe.mjs';
import {stageProfile,stageStyles} from './stage-style.mjs';

// A fitting works with the actor's existing rig. Preserve identity, all authored
// keys, cycle length, action and travel choice across every direction.
const directions={
  cartoon:['compact','rally','graphic','nod',125,'Check the reach of the hands in silhouette. Use a broad swing to lead the step.'],
  anime:['line','scarf','graphic','steady',107,'Watch the scarf trail a turn while the head holds the eye line.','silk',36],
  feature:['story','mantle','amber','listen',103,'Let the eyes lead, then watch the mantle settle after the shoulders.','twill',16],
  realism:['study','tailor','atelier','listen',92,'Check the weight transfer and foot contact. This is a stylized stand-in for a measured actor.'],
  cinema:['study','mariner','amber','scan',86,'Turn to profile and look for a second movement in the hem after the body stops.','wool',-12],
  gouache:['story','trail','amber','listen',90,'Turn to profile. Check how the bedroll, pack and pockets describe the traveler.'],
  ink:['line','mariner','graphic','steady',111,'Check the negative space between the hands and the dark coat at the widest pose.','twill',19],
  clay:['compact','knit','atelier','nod',78,'Step through the feet and head. Favor a small weight shift between strong poses.'],
  pixel:['compact','orbit','graphic','steady',120,'Zoom out to game size. Can you read the direction of movement from just the feet?'],
  lowpoly:['story','solar','frost','scan',110,'Turn the figure a quarter turn. Watch how the shoulder and waist overlap.'],
  cutout:['line','mantle','graphic','nod',96,'Turn to the side. Look for a clean gap between the silhouette and the cloth.','wool',28],
  comic:['story','wing','graphic','steady',122,'Pause at the strongest gesture. Look for a pose that would fill a single panel.'],
  neon:['line','pulse','frost','scan',104,'Check whether the bright trim leads the eye back to the face in blue light.']
};

export const fittingOutfit=key=>Object.hasOwn(directions,key)?directions[key][1]:undefined;

export const optionsForFit={shape:'Build',clothes:'Outfit',colors:'Colors',acting:'Gesture',light:'Preview light'};

export function castFitting(data,key,project){
  if(key==='project'&&!project||key!=='project'&&!Object.hasOwn(stageStyles,key))return;
  const source=key==='project'?project.primary:key;
  const palette=key==='project'?project.palette:stageProfile(key).palette;
  const [body,suit,light,face,power,note,weave,breeze]=directions[source]??[];
  const look={colors:{fabric:palette[2],trim:palette[3],pants:palette[0]}};
  const explain={colors:'Jacket, accent and trousers'};
  if(body){
    const force=!['greet','still'].includes(data.motion);
    Object.assign(look,{shape:{body},clothes:draped(suit)?{suit,weave,breeze}:{suit},
      acting:force?{face,power}:{face},light:{light}});
    Object.assign(explain,{shape:bodies[body][0],
      clothes:suits[suit]+(weave?' · '+weaves[weave]+' · wind '+breeze+'%':''),
      acting:faces[face]+(force?' · '+power+'% intensity':''),light:lights[light]});
  }
  return {look,explain,note:note??'Try the three project colors on the existing costume. Check contrast against the set.'};
}

export function fitPanel(project,base,e){
  return `<div id="ac-style" data-ac-panel hidden>
    <h2>Style fitting</h2>
    <label>Art direction<select data-ac-direction>
      ${project?`<option value="project">Project look · v${project.version}</option>`:''}
      ${Object.entries(stageStyles).map(([key,label])=>`<option value="${key}">${e(label)}</option>`).join('')}
    </select></label>
    <div class="ac-links">
      <button type="button" data-ac-all-styles aria-haspopup="dialog">See all looks</button>
      <button type="button" data-ac-compare-fit aria-pressed="false">Compare on actor</button>
      <span data-ac-fit-side hidden>Trial on left</span>
    </div>
    <label class="ac-toggle"><input type="checkbox" checked data-ac-treatment>Preview film finish</label>
    <div class="ac-samples">${Object.entries(optionsForFit).map(([key,label])=>
      `<label class="ac-toggle"><input type="checkbox" data-ac-part="${key}" checked>
        <span><b>${label}</b><span data-ac-how="${key}"></span></span>
        ${key==='colors'?`<svg viewBox="0 0 75 24" width="75" height="24" aria-hidden="true">${[0,1,2].map(i=>`<rect data-swatch x="${i*25+1}" y="1" width="22" height="22" rx="5"/>`).join('')}</svg>`:''}
      </label>`).join('')}</div>
    <div class="ac-links">
      <button type="button" class="ac-main" data-ac-dress>Use in draft</button>
      <button type="button" data-ac-undress hidden>Undo fitting</button>
    </div>
    <span class="ac-hint" data-ac-fitting role="status"></span>
    <div class="ac-screening">
      <div class="ac-links">
        <button type="button" data-ac-screen-test>Film this fitting →</button>
        <button type="button" data-ac-play-test>Play this fitting →</button>
      </div>
      <p class="ac-hint" data-ac-screen-note></p>
    </div>
    <p class="ac-note" data-ac-watch></p>
    <p class="ac-hint">Keeps the face, action, timing and pose keys. Build and gesture can change stride. Film finish previews the treatment and pose rate. It stays out of the GLB. The rig stays stylized.</p>
    <div class="ac-links"><a href="${base}/look" target="_blank" rel="noopener">Design a look ↗</a>
      <a href="${base}/workspace?job=wardrobe">Wardrobe team →</a></div>
  </div>`;
}
