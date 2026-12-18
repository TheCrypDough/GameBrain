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

const textItems = new Set(['userMessage', 'agentMessage', 'reasoning']);

// Shared by the local bridge and ChatGPT. Bind the notifications before the
// child starts and accept one text-only turn on the verified thread.
export function textTurn() {
  let consume=()=>{};
  let rejectTurn=()=>{};
  return {
    callbacks: { onNotification: event=>consume(event), onFailure: error=>rejectTurn(error) },
    async read(client,{threadId,prompt,turnTimeout,deliverable,effort}) {
      let timer,turnId;
      let answer='';
      try {
        const completed = new Promise((resolve, reject) => {
          rejectTurn = reject;
          timer = setTimeout(() => reject(new Error('The Codex turn did not finish in time.')), turnTimeout);
          consume = ({ method, params }) => {
            if (method==='account/updated' || method==='model/rerouted') throw new Error('Codex changed account or model.');
            if (!['item/started', 'item/completed', 'turn/started', 'turn/completed'].includes(method)) return;
            const eventId = params?.turnId ?? params?.turn?.id;
            if (params?.threadId !== threadId || typeof eventId !== 'string' || !eventId || (turnId && turnId !== eventId)) {
              throw new Error('Unexpected Codex thread or turn.');
            }
            turnId = eventId;
            if (method.startsWith('item/') && !textItems.has(params?.item?.type)) throw new Error('Unexpected Codex tool activity.');
            if (method === 'item/completed' && params.item.type === 'agentMessage') {
              if (typeof params.item.text !== 'string' || params.item.text.length + answer.length > 12_000) throw new Error('Invalid Codex text handoff.');
              answer += `${answer ? '\n\n' : ''}${params.item.text}`;
            }
            if (method === 'turn/completed') {
              if (params.turn?.status !== 'completed' || !answer.trim()) reject(new Error('Codex returned no completed ' + deliverable + '.'));
              else resolve(answer.trim());
            }
          };
        });
        const begin = client.request('turn/start', { threadId, ...(effort?{effort}:{}), input: [{ type: 'text', text: prompt, text_elements: [] }] });
        const [response, report] = await Promise.all([begin, completed]);
        if (response?.turn?.id!==turnId) throw new Error('Codex did not confirm the requested turn.');
        return report;
      } finally {
        clearTimeout(timer);
        consume=rejectTurn=()=>{};
      }
    }
  };
}
