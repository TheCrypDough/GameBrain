import {crewReport} from './crew-report.mjs';
import {workflows} from '../workspace/workflows.mjs';
import {practiceJobs,alternatives} from './print-checks.mjs';
import {suggestConnections,suggestedPasses} from '../workspace/connections/suggest.mjs';

// Use the existing onboarding team, including its approved handoffs. The
// only editor data the creator can add is a preview of aggregate counts.
export function drillPlan(){
  const template=workflows.get('teach');
  const {key,lead}=template;
  const goal='Plan a first attempt with a moving print. Only solid active ink or an enabled button answers. Waiting or passing takes the other path.';
  const test='Check silently. Inactive taps and empty pixels do nothing. Pause, scrub to an active frame, then Tab to the action and press Enter. Compare with waiting.';
  const jobs=template.jobs.map(([role])=>[role,practiceJobs[role][1]]);
  return {key,lead,goal,test,jobs,passes:suggestedPasses(suggestConnections(template))};
}

export function drillReport(details){
  return crewReport(details,drillPlan(),get=>({
    timing:alternatives.indexOf(get('playability-specialist','replay'))
  }));
}

export function drillPanel(){
  const plan=drillPlan();
  const encoded=encodeURIComponent(JSON.stringify(plan));
  return `<details data-su-drill data-plan="${encoded}">
    <summary>Check playability <span data-su-rounds></span></summary>
    <p data-su-reach></p>
    <div class="su-tools">
      <button type="button" class="quiet" data-su-smallest>Inspect smallest target</button>
      <button type="button" class="quiet" data-su-practice>Rehearse</button>
    </div>
    <h3>What happened here</h3>
    <p data-su-observe></p>
    <p data-su-coach></p>
    <button type="button" class="quiet" data-su-fresh>Clear attempts</button>
    <h3>Ask the playtest team</h3>
    <p>The QA lead works with an onboarding designer, playability specialist, player researcher and accessibility tester. Save this brief to review in Workspace.</p>
    <blockquote data-su-report-text></blockquote>
    <small>Only these counts and the team instructions go to your Studio host. Your footage, script and tap locations stay here. Saving starts no agents.</small>
    <div class="su-tools">
      <button type="button" class="action" data-su-ask-qa>Save QA assignment</button>
      <a target="_blank" rel="noopener" data-su-open-qa hidden>Open assignment ↗</a>
      <button type="button" class="quiet" data-su-replies hidden>Check for advice</button>
    </div>
    <p data-su-previous hidden>The open assignment and its advice use the earlier counts. Save updated counts to prepare another test.</p>
    <p role="status" data-su-qa-status></p>
    <div data-su-guidance hidden>
      <h3>What the player actually does</h3>
      <p>Only solid ink on an active frame or the enabled action button can answer. A miss leaves the movie alone. Wait or choose Let it pass for the other path. To test silently, mute and pause, scrub to an active frame, then Tab to the action and press Enter.</p>
      <p>Compare the team’s suggestions with these controls. The team has the counts alone.</p>
    </div>
    <div data-su-comparison hidden>
      <p data-su-timing-plan></p>
      <button type="button" class="action" data-su-compare>Try crew timing</button>
    </div>
    <div data-su-advice></div>
  </details>`;
}
