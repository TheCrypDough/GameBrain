import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { StudioError, required } from './studio-fields.mjs';
import { specialistMessageLimit } from './specialist-conversations.mjs';
import { findSpecialist, specialistConsultant } from './specialist-roster.mjs';
import { guidedCrewLimit, handoffLeads } from './creative-guide.mjs';

export const clarifyKeys = ['scopeId', 'requestId', 'stamp', 'question'];

// A new brief can reuse an ordinary crew discussion. A continuity ruling,
// an input test and a lesson have their own rules for transferring evidence.
export function finishedCrew(mission) {
  if (!mission.tasks.length || !mission.tasks.every(t => t.run_state === 'completed')) return;
  const first = mission.tasks[0].input && JSON.parse(mission.tasks[0].input);
  const q = first?.canvasQuestion;
  if (!q?.direct || q.delegate !== 'custom' || q.inputReview || q.storySource) return;
  const work = first.specialistWork;
  const reference = work?.canvasSource?.canvasReference;
  const crew = work?.crew;
  if (!Array.isArray(crew) || crew.length < 2 || crew.length > guidedCrewLimit ||
      !handoffLeads.some(lead => lead.id === work.roleId)) return;
  const ids = [work.roleId, ...crew];
  if (new Set(ids).size !== ids.length || q.recipients?.length !== ids.length) return;
  const posts = [];
  for (const [i,id] of ids.entries()) {
    const task = mission.tasks[i];
    const input = task?.input && JSON.parse(task.input);
    const role = findSpecialist(id);
    const part = input?.specialistWork;
    if (!role || role.name !== q.recipients[i] || role.name !== task?.specialist ||
        task.agent_id !== specialistConsultant.id || task.action !== 'plan' ||
        task.run_state !== 'completed' || !task.answer || part?.roleId !== id ||
        !part.creatorHandoff || part.creatorHandoff.practice || part.continuity ||
        part.creatorHandoff.next !== (ids[i+1] ?? null) ||
        !isDeepStrictEqual(part.creatorHandoff.watchPlay ?? null, q.watchPlay ?? null) ||
        !isDeepStrictEqual(part.canvasSource?.canvasReference,reference)) return;
    posts.push({ id:task.id, roleId:id, author:role.name, answer:task.answer });
  }
  const stamp = createHash('sha256').update(JSON.stringify([
    mission.id, mission.goal, q.watchPlay, reference, posts
  ])).digest('hex');
  return { stamp, lead:work.roleId, crew, posts, watchPlay:q.watchPlay };
}

const plain = text => text.normalize('NFKC').replace(/\s+/gu,' ').trim();

export function selectedReply(mission,postId) {
  const team = finishedCrew(mission);
  const post = team?.posts.find(item => item.id === postId);
  if (!post) throw new StudioError('Reopen the finished handoff and select a reply from this crew.',409);
  const stamp = createHash('sha256').update(team.stamp + ':' + postId).digest('hex');
  return {...team,stamp,post};
}

export function clarifyQuestion(mission,postId,fields) {
  const prior = selectedReply(mission,postId);
  if (prior.stamp !== fields.stamp) throw new StudioError('The crew or the selected reply changed. Review it again.',409);
  const question = required(fields.question,'Revised brief',specialistMessageLimit);
  if (plain(question) === plain(mission.goal)) throw new StudioError('Change the brief to explain what the crew should reconsider.');
  return {
    fields:{scopeId:fields.scopeId,...Object.fromEntries(prior.crew.map(id => ['role-'+id,'yes']))},
    source:{kind:'direct',question,postId,handoffLead:prior.lead,watchPlay:prior.watchPlay,
      requestId:fields.requestId,clarification:{missionId:mission.id,stamp:prior.stamp}}
  };
}
