import { backupStudio, restoreStudioBackup, verifyStudioBackup } from '../src/studio-recovery.mjs';

const [action, ...args] = process.argv.slice(2);
const actions = {
  backup: { run: backupStudio, count: 2, result: 'Saved backup' },
  verify: { run: verifyStudioBackup, count: 1, result: 'Verified backup' },
  restore: { run: restoreStudioBackup, count: 2, result: 'Restored Studio with mission dispatch held' }
};
const operation = Object.hasOwn(actions, action) && actions[action];
if (!operation || args.length !== operation.count || args.some(path => !path.trim())) {
  console.error('Use npm run recovery:studio -- backup <studio-state> <new-backup>, verify <backup>, or restore <backup> <new-studio-state>.');
  process.exitCode = 1;
} else {
  try {
    const manifest = await operation.run(...args);
    console.log(`${operation.result}. Schema ${manifest.schema}, ${manifest.files.length} files, snapshot from ${manifest.capturedAt}.`);
  } catch (error) {
    console.error(`GameBrain recovery: ${error.message}`);
    process.exitCode = 1;
  }
}
