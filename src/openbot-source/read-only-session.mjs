import { realpath } from 'node:fs/promises';

export async function startReadOnlySession(client, workspace, threadSettings = {}) {
  await client.request('initialize', { clientInfo: { name: 'gamebrain', title: 'GameBrain', version: '0.1.0' } });
  client.notify('initialized');
  const started = await client.request('thread/start', {
    ...threadSettings, cwd: workspace, ephemeral: true, sandbox: 'read-only', approvalPolicy: 'never'
  });
  const reported = typeof started?.cwd === 'string' ? await realpath(started.cwd).catch(() => null) : null;
  if (reported !== workspace || started.thread?.ephemeral !== true || started.approvalPolicy !== 'never'
    || started.sandbox?.type !== 'readOnly' || started.sandbox.networkAccess !== false) {
    throw new Error('Codex did not confirm the selected workspace and read-only readiness settings.');
  }
  return started;
}
