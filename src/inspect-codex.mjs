import { realpath } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolveWorkspace } from './mission-worker.mjs';
import { openCodexStdio } from './openbot-source/codex-stdio.mjs';

export async function inspectCodexWorkspace(directory, {
  executable = process.env.GAMEBRAIN_CODEX ?? (process.platform === 'win32' ? 'codex.exe' : 'codex'),
  args = ['app-server', '--listen', 'stdio://', '-c', 'analytics.enabled=false', '-c', 'mcp_servers={}'],
  timeoutMs = 15_000
} = {}) {
  const workspace = await resolveWorkspace(resolve(directory));
  const client = openCodexStdio(executable, args, { cwd: workspace, timeoutMs });

  try {
    await client.request('initialize', { clientInfo: { name: 'gamebrain', title: 'GameBrain', version: '0.1.0' } });
    client.notify('initialized');
    const started = await client.request('thread/start', {
      cwd: workspace, ephemeral: true, sandbox: 'read-only', approvalPolicy: 'never'
    });
    const reportedWorkspace = typeof started?.cwd === 'string' ? await realpath(started.cwd).catch(() => null) : null;
    if (reportedWorkspace !== workspace || started.thread?.ephemeral !== true || started.approvalPolicy !== 'never'
      || started.sandbox?.type !== 'readOnly' || started.sandbox.networkAccess !== false) {
      throw new Error('Codex did not confirm the selected workspace and read-only readiness settings.');
    }
    return {
      provider: 'codex', transport: 'stdio', host: process.platform, workspace,
      thread: 'ephemeral', sandbox: 'read-only', commandNetworkAccess: false, approvalPolicy: 'never'
    };
  } finally {
    await client.stop();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    const directory = process.argv[2];
    if (!directory) throw new Error('Usage: npm run inspect:codex -- <workspace>');
    console.log(JSON.stringify(await inspectCodexWorkspace(directory), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
