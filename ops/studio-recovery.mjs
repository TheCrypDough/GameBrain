import { backupStudio, restoreStudioBackup, verifyStudioBackup } from '../src/studio-recovery.mjs';
import { rehearseStudioBackup } from './rehearse-studio-backup.mjs';

const [action, ...args] = process.argv.slice(2);
const actions = {
  backup: { run: backupStudio, counts: [2], result: 'Saved backup' },
  verify: { run: verifyStudioBackup, counts: [1], result: 'Verified backup' },
  restore: { run: restoreStudioBackup, counts: [2], result: 'Restored Studio with mission dispatch held' },
  rehearse: { run: rehearseStudioBackup, counts: [4, 5] }
};
const operation = Object.hasOwn(actions, action) && actions[action];
if (!operation || !operation.counts.includes(args.length) || args.some(value => !value.trim())) {
  console.error('Use npm run recovery:studio -- followed by one of these commands:\n' +
    '  backup <studio-state> <new-backup>\n  verify <backup>\n  restore <backup> <new-studio-state>\n' +
    '  rehearse <backup> <scratch-parent> <project-id> <library-version-id> [browser-release-id]');
  process.exitCode = 1;
} else {
  try {
    const evidence = await operation.run(...args);
    console.log(operation.result ? `${operation.result}. Schema ${evidence.schema}, ${evidence.files.length} files, snapshot from ${evidence.capturedAt}.` :
      JSON.stringify(evidence, null, 2));
  } catch (error) {
    console.error(`GameBrain recovery: ${error.message}`);
    process.exitCode = 1;
  }
}
