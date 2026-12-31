import {workflows} from '../workspace/workflows.mjs';
import {suggestConnections,suggestedPasses} from '../workspace/connections/suggest.mjs';
import {crewReport} from '../bloodshot/crew-report.mjs';
import {matchJobs} from '../bloodshot/camera-checks.mjs';
import {cameraGoals,cameraConcerns,cameraOptions} from './camera-inspection.mjs';

export function matchPlan(){
  const template=workflows.get('platefit');
  const {key,lead}=template;
  const goal='Choose one local comparison to help the creator check a room camera against a private still. Use the supplied measurements only.';
  const test='Compare at the same position, then return to the original view. Check the independent point and clearance before using a camera.';
  const jobs=template.jobs.map(([role])=>[role,matchJobs[role][1]]);
  return {key,lead,goal,test,jobs,passes:suggestedPasses(suggestConnections(template))};
}

export function matchReport(details){
  return crewReport(details,matchPlan(),get=>({
    view:{
      detail:get('photoreal-integration-supervisor','plate'),
      zoom:get('blender-camera-and-shots-specialist','camera'),
      light:get('lighting-artist','light'),
      mode:get('compositor','stack'),
      color:get('colorist','balance')
    }
  }));
}

const field=(name,label,options)=>`<label>${label}<select data-camera-${name}>${options.map(x=>'<option>'+x+'</option>').join('')}</select></label>`;

export function inspectionTools(){
  const {detail,zoom,mode,light,color}=cameraOptions;
  return `<details data-camera-tools class="rm-camera-tools">
    <summary>Inspect a detail</summary>
    <div class="rm-inspection">
      ${field('detail','Landmark',detail)}
      ${field('zoom','Zoom',zoom)}
      ${field('mode','Compare',mode)}
      ${field('light','Brightness',light)}
      ${field('color','View',color)}
    </div>
    <div class="rm-row">
      <label class="rm-inline"><input type="checkbox" data-camera-guides checked> Show marks</label>
      <button type="button" data-camera-correct>Correct pair</button>
      <button type="button" data-camera-full>Full comparison</button>
    </div>
  </details>`;
}

export function cameraTeamPanel(){
  const data=encodeURIComponent(JSON.stringify(matchPlan()));
  return `<details class="rm-camera-team" data-camera-team data-plan="${data}">
    <summary>Ask the camera crew</summary>
    <p>The Technical Art Lead brings in a supervisor, camera specialist, lighting artist, compositor and colorist. Together they suggest one way to compare these frames.</p>
    <div class="rm-row">
      ${field('purpose','What are you trying to do?',cameraGoals)}
      ${field('concern','What makes it hard to see?',cameraConcerns)}
    </div>
    <strong>What the crew receives</strong>
    <blockquote data-camera-brief></blockquote>
    <p>Only this summary and the team instructions go to Workspace. The assignment leaves out the picture and point coordinates. Saving starts no agents.</p>
    <div class="rm-row">
      <button type="button" class="rm-main" data-camera-ask>Save assignment</button>
      <a target="_blank" rel="noopener" data-camera-assignment hidden>Open assignment ↗</a>
      <button type="button" data-camera-replies hidden>Check for advice</button>
    </div>
    <p role="status" data-camera-feedback></p>
    <div data-camera-decision hidden>
      <strong>Try their comparison</strong>
      <p data-camera-choice></p>
      <div class="rm-row">
        <button type="button" class="rm-main" data-camera-theirs>Try their view</button>
      </div>
      <div data-camera-advice></div>
    </div>
  </details>`;
}
