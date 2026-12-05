import { godotSpecialist } from './godot-runner.mjs';
import { editorSpecialists } from './editor-tests.mjs';
import { ollamaSpecialists } from './ollama-runner.mjs';
import { StudioError } from './studio-fields.mjs';

export function createProductionRunner({ openBot, godot, ollama, unity, unreal }) {
  const local = new Map([
    [godotSpecialist.id, { specialist: godotSpecialist, runner: godot }],
    [editorSpecialists.unity.id, { specialist: editorSpecialists.unity, runner: unity }],
    [editorSpecialists.unreal.id, { specialist: editorSpecialists.unreal, runner: unreal }],
    ...ollamaSpecialists.map(specialist => [specialist.id, { specialist, runner: ollama }])
  ]);

  function runnerFor(agentId, action, input) {
    const entry = local.get(agentId);
    if (!entry) return openBot;
    if (!entry.runner) throw new StudioError(`${entry.specialist.name} is disabled on this host.`);
    if (action && !entry.specialist.actions.includes(action)) {
      throw new StudioError(`${entry.specialist.name} supports ${entry.specialist.actions.join(' and ')} tasks.`);
    }
    if (agentId === godotSpecialist.id && action === 'improve' && !input?.tuning) {
      throw new StudioError('Draft the Godot edit from a completed tuning proposal.');
    }
    return entry.runner;
  }

  return {
    async listAgents() {
      const [remote, localModel, unityReady, unrealReady] = await Promise.all([
        openBot.listAgents().catch(() => []), ollama?.ready().catch(() => false),
        unity?.ready().catch(() => false), unreal?.ready().catch(() => false)
      ]);
      const agents = Array.isArray(remote) ? remote.filter(item => !local.has(item?.id)) : [];
      return [...(godot ? [godotSpecialist] : []), ...(unityReady ? [editorSpecialists.unity] : []),
        ...(unrealReady ? [editorSpecialists.unreal] : []), ...(localModel ? ollamaSpecialists : []), ...agents];
    },
    validateTask(fields) { runnerFor(fields.agentId, fields.action); },
    queue(request) { return runnerFor(request.agentId, request.action, request.input).queue(request); },
    async delivery(agentId, deliveryId) {
      return local.has(agentId) ? runnerFor(agentId).delivery(deliveryId) : openBot.delivery(agentId, deliveryId);
    },
    async pending(agentId) {
      return local.has(agentId) ? { prompts: [], approvals: [], browserTakeovers: [] } : openBot.pending(agentId);
    },
    async stop() { await Promise.all([godot?.stop(), ollama?.stop(), unity?.stop(), unreal?.stop()]); }
  };
}
