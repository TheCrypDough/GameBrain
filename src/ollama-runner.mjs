import { request } from 'node:http';
import { readGodotTuning, tuningFormat, tuningProposal } from './godot-tuning.mjs';
import { creativeDirector, leadProposal, leadProposalFormat, studioLead } from './lead-review.mjs';
import { createLocalWorker } from './local-worker.mjs';
import { councilRubric, councilSeats, councilSpecialist, judgment, judgmentFormat } from './review-council.mjs';
import { findSpecialist, specialistConsultant } from './specialist-roster.mjs';

const roles = [
  { id: 'gamebrain-ollama-producer', name: 'Local Producer', actions: ['plan'],
    guidance: 'Define a concrete production next step, its scope, and acceptance criteria.' },
  { id: 'gamebrain-ollama-design', name: 'Local Game and Story Designer', actions: ['plan'],
    guidance: 'Develop the gameplay, story, or presentation decision requested in the task. Keep continuity with the supplied brief.' },
  { id: creativeDirector.id, name: creativeDirector.name, actions: ['plan'],
    guidance: 'Set artistic priorities, defend continuity with the owner brief and expose creative tradeoffs.' },
  { id: studioLead.id, name: studioLead.name, actions: ['plan'], coordinates: true,
    guidance: 'Synthesize the lead reports. Return two distinct options, a recommendation numbered 1 or 2, a brief rationale, and each option’s tradeoff, goal and one to three ordered tasks. Use only assignment numbers and the associated actions in your input.' },
  { id: 'gamebrain-ollama-tuning', name: 'Local Godot Tuning Specialist', actions: ['plan'], tuning: true,
    guidance: 'Propose concrete integer values for the declared Godot tuning settings. Preserve every setting outside the requested change and briefly explain the proposal.' },
  { id: 'gamebrain-ollama-marketing', name: 'Local Marketing Specialist', actions: ['prepare-marketing'],
    guidance: 'Write audience-facing draft copy that uses only confirmed capabilities and release details. Keep claims factual.' },
  specialistConsultant,
  councilSpecialist
];
export const ollamaSpecialists = roles.map(({ id, name, actions }) => ({ id, name, actions }));

function localPort(address) {
  const url = URL.parse(address);
  if (url?.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Set GAMEBRAIN_OLLAMA_ORIGIN to a local 127.0.0.1 HTTP origin.');
  }
  return Number(url.port || 80);
}

function ollamaRequest(port, path, fields, timeout) {
  const body = fields && JSON.stringify(fields);
  return new Promise((resolve, reject) => {
    const connection = request({ host: '127.0.0.1', port, path, method: body ? 'POST' : 'GET', agent: false,
      signal: AbortSignal.timeout(timeout), headers: body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}
    }, async response => {
      try {
        if (response.statusCode !== 200) {
          response.destroy();
          throw new Error(`Local Ollama returned HTTP ${response.statusCode}.`);
        }
        const chunks = [];
        let size = 0;
        for await (const chunk of response) {
          size += chunk.length;
          if (size > 1024 * 1024) throw new Error('The local Ollama response was too large.');
          chunks.push(chunk);
        }
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (error) { reject(error); }
    });
    connection.on('error', reject);
    connection.end(body);
  });
}

export function createOllamaRunner({ jobs, model, address = 'http://127.0.0.1:11434', clock = Date.now }) {
  const port = localPort(address);
  if (typeof model !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/u.test(model) || /cloud/i.test(model)) {
    throw new Error('Set GAMEBRAIN_OLLAMA_MODEL to an installed local model name.');
  }

  async function installedDigest() {
    const listed = await ollamaRequest(port, '/api/tags', undefined, 2500);
    const selected = Array.isArray(listed?.models) && listed.models.find(item => item.name === model);
    if (!selected || !/^[a-f0-9]{64}$/u.test(selected.digest) || !Number.isSafeInteger(selected.size) || selected.size <= 0
      || selected.remote_model || selected.remote_host) throw new Error('The configured Ollama model is unavailable as a local model.');
    const metadata = await ollamaRequest(port, '/api/show', { model }, 5000);
    if (metadata.remote_model || metadata.remote_host || metadata.details?.format !== 'gguf'
      || !metadata.capabilities?.includes('completion')) throw new Error('Choose a local GGUF Ollama model with text completion.');
    return selected.digest;
  }

  async function perform(job) {
    const input = job.input;
    const assignment = roles.find(item => item.id === input.agentId && item.actions.includes(job.action));
    if (!assignment || input.model !== model || input.digest !== await installedDigest()) {
      throw new Error('The approved local model or assignment changed. Draft a new mission with the current specialist.');
    }
    const consultation = assignment.id === specialistConsultant.id ? input.consultation : null;
    const council = assignment.id === councilSpecialist.id ? input.council : null;
    const role = assignment.id === specialistConsultant.id ? findSpecialist(consultation?.roleId)
      : assignment.id === councilSpecialist.id ? councilSeats[council?.seat] : assignment;
    if (!role) throw new Error('This conversation has no matching specialist in the Studio roster.');
    const tuning = role.tuning ? await readGodotTuning(job.workspace) : null;
    const review = input.leadReview;
    const judging = council && council.seat !== 'improvement';
    const assignments = role.coordinates ? review?.assignments : council?.assignments;
    if (role.coordinates && !assignments?.length) throw new Error('Start the Main Studio Agent from a lead review on the project Canvas.');
    const format = judging ? judgmentFormat(council.packet) : tuning ? tuningFormat(tuning.fields)
      : assignments ? leadProposalFormat(assignments) : null;
    const consultationContext = consultation && { project: consultation.project, canvasBrief: consultation.brief,
      history: input.context.specialistHistory, question: input.context.instructions };
    const councilContext = council && { evidence: council.packet,
      ...(judging ? { rubric: councilRubric } : { assignments, audienceNotes: council.audienceNotes, judges: input.context.reports }) };
    const system = council
      ? `${role.name} in GameBrain. ${role.guidance} Use only the supplied evidence. You have no playback or tool access. Preserve the creator's final decision. ${judging
        ? 'Return the five ratings as JSON. Use owner-1 to owner-5 only when the owner directly observed that criterion. Use qa-1 to qa-5 only when recorded QA supports that rating. Use unrated when the criterion was not observed or tested. File integrity is insufficient to score any criterion. Keep each observation to one short sentence.'
        : 'Return the two options as JSON with a recommendation numbered 1 or 2, rationale, tradeoffs, goals and one to three ordered tasks per option. Use the numbered assignments and available actions only.'}`
      : consultation
      ? `You are the ${role.name} in GameBrain, on the ${role.team} team. ${role.guidance} Answer the owner’s question in up to 150 words. Use this conversation’s history and the Canvas brief when relevant. Give concrete advice and an observable check. Treat creative suggestions as options. You are a text adviser with no tool access. Describe completed work only if the owner supplied evidence.`
      : `${role.name} in GameBrain. ${role.guidance} Use the approved instructions as your assignment. The brief and peer reports inform the proposal. ${assignments ? 'Return the required JSON and use concise sentences.' : 'Return a concise work product with no more than 120 words.'} Describe actual execution or checks only if documented in the evidence.`;
    const completion = await ollamaRequest(port, '/api/chat', {
      model,
      stream: false,
      keep_alive: 0,
      options: assignments || judging ? { num_ctx: 6144, num_predict: 1100, temperature: 0 }
        : { num_ctx: consultation ? 6144 : 4096, num_predict: 384, temperature: 0.3 },
      ...(format ? { format } : {}),
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: JSON.stringify(councilContext ?? consultationContext ?? (tuning ? { ...input.context, currentTuning: tuning.value }
          : review ? { instructions: input.context.instructions, ...review, reports: input.context.reports } : input.context)) }
      ]
    }, 150_000);
    const answer = completion?.message?.content;
    if (completion?.done !== true || completion.done_reason !== 'stop' || completion.message?.role !== 'assistant'
      || completion.message?.tool_calls?.length || typeof answer !== 'string' || !answer.trim()) {
      throw new Error('The model returned no complete text handoff. Use a shorter task and try a new mission.');
    }
    if (tuning) return tuningProposal(tuning, answer);
    if (judging) return judgment(council.packet, answer);
    if (assignments) return leadProposal(assignments, answer, role.name);
    return { status: 'completed', answer: answer.trim().slice(0, 3600) };
  }

  const worker = createLocalWorker({ jobs, perform, clock });
  return {
    ...worker,
    async ready() { await installedDigest(); return true; },
    async queue(request) {
      const { requestId, agentId, context } = request;
      if (typeof requestId !== 'string' || !/^[a-f0-9]{64}$/u.test(requestId) || !context?.instructions) {
        throw new Error('The local model requires an approved mission task.');
      }
      const existing = jobs.status(requestId, clock());
      const input = existing?.input ?? { agentId, model, digest: await installedDigest(), context,
        leadReview: request.input?.leadReview, consultation: request.input?.consultation, council: request.input?.council };
      return worker.queue({ ...request, input });
    }
  };
}
