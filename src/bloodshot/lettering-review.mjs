import {workflows} from '../workspace/workflows.mjs';
import {suggestConnections,suggestedPasses} from '../workspace/connections/suggest.mjs';
import {letterJobs} from './lettering-jobs.mjs';
import {positions,purposes} from './lettering-study.mjs';
import {crewReport} from './crew-report.mjs';

export function titlePlan(){
  const template=workflows.get('titlemove');
  const {key,lead}=template;
  const goal='Suggest a readable title treatment for this line with the supplied measurements. Preserve wording, timing and the area the creator wants clear.';
  const test='Compare the same frames at phone size with sound off. Check the first settled frame and the reading interval. Keep the original unless the creator chooses the change.';
  const jobs=template.jobs.map(([role])=>[role,letterJobs[role][1]]);
  return {key,lead,goal,test,jobs,passes:suggestedPasses(suggestConnections(template))};
}

export function titleReport(details){
  return crewReport(details,titlePlan(),get=>({
    look:{
      pace:get('motion-graphics-designer','window'),
      place:get('ui-ux-designer','flow'),
      style:get('color-direction-specialist','palette'),
      motion:get('compositor','stack')
    },
    master:get('film-delivery-specialist','master')
  }));
}

export function titleTeamPanel(){
  const data=encodeURIComponent(JSON.stringify(titlePlan()));
  return `<details class="bt-team" data-bt-team data-plan="${data}">
    <summary>Ask the title team</summary>
    <p>Five specialists compare timing, position, contrast, movement and delivery under the Cinematics and Editorial Lead.</p>
    <div class="bt-pair">
      <label>Purpose<select data-bt-purpose>${purposes.map(p=>'<option>'+p+'</option>').join('')}</select></label>
      <label>Keep clear<select data-bt-reserve><option value="">Any area</option>${Object.entries(positions).map(([k,v])=>'<option value="'+k+'">'+v+' third</option>').join('')}</select></label>
    </div>
    <strong>What the team receives</strong>
    <blockquote data-bt-brief></blockquote>
    <small>Save this brief and the team instructions to Workspace. Your words and footage stay here. Saving starts no agents.</small>
    <div class="bt-row">
      <button type="button" class="action" data-bt-ask>Save assignment</button>
      <a target="_blank" rel="noopener" data-bt-assignment hidden>Open assignment ↗</a>
      <button type="button" class="quiet" data-bt-replies hidden>Check for advice</button>
    </div>
    <p role="status" data-bt-feedback></p>
    <div data-bt-decision hidden>
      <strong>Try it on this line</strong>
      <p data-bt-comparison></p>
      <div class="bt-row">
        <button type="button" class="quiet" data-bt-mine>Replay mine</button>
        <button type="button" class="quiet" data-bt-theirs>Replay theirs</button>
        <button type="button" class="action" data-bt-accept>Keep their look</button>
      </div>
      <p data-bt-delivery></p>
      <div data-bt-advice></div>
    </div>
  </details>`;
}
