import { realpath, stat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { dispatchTask } from './dispatch-task.mjs';
import { StudioError } from './studio-fields.mjs';

const activeStates = new Set(['queued', 'starting', 'running']);
const finalStates = new Set(['completed', 'failed', 'interrupted', 'cancelled']);

export async function resolveWorkspace(value) {
  try {
    if (typeof value !== 'string' || !isAbsolute(value.trim())) throw new Error();
    const path = await realpath(value.trim());
    if (!(await stat(path)).isDirectory()) throw new Error();
    return path;
  } catch {
    throw new StudioError('Enter the absolute path to an existing workspace directory.');
  }
}

export function createMissionWorker({ missions, runner, reviewNewRevision, advanceLineup, clock = Date.now, interval = 3000 }) {
  let working;
  let timer;
  let prefer = 'poll';
  const delay = 30_000;

  function update(claim, outcome) {
    const at = clock();
    missions.record(claim, { nextAt: at + interval, ...outcome }, at);
  }

  async function send(claim) {
    // Confirm the canonical directory after claiming the task and before dispatching it.
    const current = await resolveWorkspace(claim.workspace).catch(() => null);
    if (current !== claim.workspace) {
      update(claim, { state: 'sending', error: 'The configured workspace is missing or has been redirected.', nextAt: clock() + delay });
      return;
    }
    if (!missions.confirmSend(claim, clock())) {
      update(claim, { state: 'sending' });
      return;
    }
    const input = missions.dispatchInput(claim);
    if (input.blockedReason) {
      update(claim, { state: 'failed', error: input.blockedReason });
      return;
    }
    const receipt = await dispatchTask(input, runner);
    update(claim, { state: 'queued', deliveryId: receipt.deliveryId, requestId: receipt.requestId });
  }

  async function poll(claim) {
    const delivery = await runner.delivery(claim.agent_id, claim.run.delivery_id);
    if (delivery?.id !== claim.run.delivery_id || (!activeStates.has(delivery.status) && !finalStates.has(delivery.status))) {
      throw new Error('The specialist returned an unrecognized delivery status.');
    }
    if (activeStates.has(delivery.status)) {
      const pending = await runner.pending(claim.agent_id).catch(() => null);
      const counts = pending && [pending.prompts, pending.approvals, pending.browserTakeovers];
      const attentionCount = counts?.every(Array.isArray) ? counts.reduce((total, list) => total + list.length, 0) : null;
      update(claim, { state: delivery.status, attentionCount });
      return;
    }
    const answer = typeof delivery.answer === 'string' ? delivery.answer.trim().slice(0, 8000) : '';
    const state = delivery.status === 'completed' && !answer ? 'needs-evidence' : delivery.status;
    update(claim, { state, answer,
      error: state === 'needs-evidence' ? 'The specialist completed the task without a handoff report. Confirm the output before starting replacement work.' : null });
  }

  async function run() {
    const reviewed = await reviewNewRevision?.().catch(error => {
      console.error('GameBrain revision review:', error.message);
      return false;
    });
    const advanced = advanceLineup?.() ?? false;
    const claim = missions.claim(clock(), prefer);
    if (!claim) return advanced || (reviewed ?? false);
    prefer = claim.kind === 'send' ? 'poll' : 'send';
    try {
      if (claim.kind === 'send') await send(claim);
      else await poll(claim);
    } catch {
      update(claim, { state: claim.run.state, nextAt: clock() + delay, attentionCount: claim.run.attention_count,
        error: claim.kind === 'send' ? 'Awaiting a delivery receipt. Check the selected specialist and its runner settings.'
          : 'Specialist status is unavailable. The delivery remains on record.' });
    }
    return true;
  }

  function tick() {
    working ??= run().finally(() => { working = undefined; });
    return working;
  }

  return {
    tick,
    start() {
      timer ??= setInterval(() => void tick().catch(error => console.error('GameBrain mission worker:', error.message)), interval);
      timer.unref();
    },
    async stop() {
      clearInterval(timer);
      timer = undefined;
      await working;
    }
  };
}
