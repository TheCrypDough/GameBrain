import { runGodotSmoke } from '../godot-smoke.mjs';
import { withStagedRuntime } from '../player-desktop.mjs';
import { rehearsal } from './rehearsal.mjs';
import { importSummary, measureImport } from './import-result.mjs';

// An approved Test runs the bundled rehearsal on an isolated copy. Do not
// open the creator's engine workspace, run project scripts or stage audio.
export async function runImportCheck(job, { store, libraryFiles, scratchRoot, executable }) {
  const { syncReview, performanceCheck } = job.input;
  const { cardId, take } = syncReview.source;
  const authorize = () => store.missions.syncReviews.verifyJob(job);
  const projectId = authorize();
  const files = await rehearsal({ projectId, cardId, fields: { take, mark:String(performanceCheck.frame) },
    store, libraryFiles, authorize, measure:true });
  const data = JSON.parse(files['performance.json']);
  return withStagedRuntime(scratchRoot, files, async directory => {
    authorize();
    const result = await runGodotSmoke({ directory, executable, entry:'measure.gd' }).catch(() => {
      throw new Error('The local Godot check failed. Confirm Godot 4.8 can run the saved performance.');
    });
    const measured = measureImport(result, data);
    authorize();
    return { status:'completed', answer:importSummary(measured.summary), data:{ measured } };
  });
}
