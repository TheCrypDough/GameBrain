import { randomUUID } from 'node:crypto';
import { findSpecialist } from './specialist-roster.mjs';
import { reviewTests } from './skill-peer-tests.mjs';
import { roleSkill } from './role-skills.mjs';
import { opinionFocusLimit, opinionLines } from './skill-opinion.mjs';

export function skillExercises(skill, e) {
  return reviewChoices({ tests: reviewTests(skill.roleId, skill.peerId) }, e, true);
}

function reviewChoices(source, e, standalone = false, methods = '') {
  if (!source.tests) return '';
  const title = standalone ? 'Three checks you can try' : `See all ${source.tests.length} checks`;
  const intro = standalone
    ? 'Use these on your own or ask for a second opinion on a completed reply. Opening this list sends nothing.'
    : 'Studio supplies these checks. If the reviewer sees different concerns in the brief and reply, each gets its own test.';
  return `<details class="review-options"><summary>${title}</summary>
    <p>${intro}</p>
    <ol>${source.tests.map(t => `<li><strong>${e(t.question)}</strong> ${e(t.attempt)}</li>`).join('')}</ol>${methods}
  </details>`;
}

function reviewMethod(method, e) {
  if (!method) return '';
  return `<ol>${method.steps.map(step => `<li>${e(step)}</li>`).join('')}</ol>
    <p>${e(method.limit)}</p>`;
}

function reviewedExchange(base, source, e) {
  const author = findSpecialist(source.author);
  return `<h3>${source.anonymous?'Anonymous summary':'Original question'}</h3><p class="prose">${e(source.question)}</p>
    <h3>Proposed by ${e(author.name)}</h3><p class="prose">${e(source.answer)}</p>
    <p><a href="${base}/missions/${e(source.missionId)}">Original mission</a></p>
    <h3>What to check</h3><p>${e(source.check)}</p><p>${e(source.handoff)}</p>${reviewMethod(source.originalSafety, e)}`;
}

export function opinionContext(base, message, e) {
  if (!message.opinion) return '';
  const source = JSON.parse(message.opinion);
  let lines = '';
  let assessed = '';
  let split = '';
  if (message.opinion_evidence) {
    const { requirement, claim, fit, fromBrief, fromReply } = JSON.parse(message.opinion_evidence);
    if (fit === 'no') assessed = 'Only the question and review focus were compared with the available checks. The proposed reply stayed out of the model.';
    if (fit === 'yes') assessed = 'Studio wrote the checks. The reviewer selected the passages and considered each check.';
    if (fit === 'yes' && fromBrief !== fromReply &&
        [fromBrief, fromReply].every(id => source.tests?.some(t => t.theme === id))) {
      split = '<p class="opinion-split"><b>Two different checks.</b> One came from the reply and one from your brief. Choose the test that fits your situation. You can skip either.</p>';
    }
    const q = opinionLines(source.question, 'Q');
    const a = opinionLines(source.answer, 'A');
    if (Object.values(q).includes(requirement) && Object.values(a).includes(claim)) {
      const mentions = new Set(message.answer?.match(/\b[QA]\d+\b/gu));
      const passages = (group, label, quote) => {
        const keys = Object.keys(group).filter(id => mentions.has(id) && group[id] === quote);
        return `<p><b>${label}${keys.length ? ' · ' + keys.join(', ') : ''}</b> · ${e(quote)}</p>`;
      };
      const extra = Object.entries({ ...q, ...a })
        .filter(([id, text]) => mentions.has(id) && text !== (id.startsWith('Q') ? requirement : claim))
        .map(([id, text]) => `<p><b>${id.startsWith('Q') ? 'Question' : 'Reply'} · ${id}</b> · ${e(text)}</p>`);
      lines = `<div class="opinion-lines">${passages(q, source.anonymous?'From the anonymous summary':'From your question', requirement)}
        ${passages(a, 'Line under review', claim)}${extra.join('')}</div>`;
    }
  }
  return `${split}${lines}${assessed ? `<p class="muted">${e(assessed)}</p>` : ''}
    ${reviewChoices(source, e)}
    <details class="review"><summary>Second opinion on ${e(findSpecialist(source.author).name)}’s reply</summary>
    ${reviewedExchange(base, source, e)}</details>`;
}

export function opinionLink(base, role, message, e) {
  if (message.opinion) return '<p><a href="#ask-specialist">Ask a separate question</a></p>';
  const reviewer = findSpecialist(roleSkill(role.id).peerId);
  return `<p><a href="${base}/team/${e(reviewer.id)}/opinion?reply=${e(message.id)}">Get a second opinion from ${e(reviewer.name)} →</a></p>`;
}

export function opinionPreview(base, title, role, scope, { offer, page, decisions, settings }, e) {
  const { specialistModel: model, specialistGuides: guides } = settings;
  const skill = roleSkill(role.id);
  const path = `${base}/team/${e(role.id)}`;
  const back = `${base}/team/${e(offer.author)}?page=${page}#message-${e(offer.id)}`;
  const from = findSpecialist(offer.author);
  return `<div class="opinion-title">
    <div class="row"><a href="${back}">← Original reply</a><span class="muted">${e(title)} · Private</span></div>
    <h1>Second opinion</h1>
  </div>
  <div class="opinion-pair">
    <section class="panel">
      <div class="row"><h2>${offer.anonymous?'Anonymous summary':'Original question'}</h2><a href="${base}/missions/${e(offer.missionId)}">Mission</a></div>
      ${offer.answer.length + offer.question.length > 460 ? '<a href="#review-focus">Jump to review focus ↓</a>' : ''}
      ${offer.anonymous?'<p>The original player report stays in your private conversation. Keep names and links out of your review focus.</p>':''}
      <p class="prose">${e(offer.question)}</p>
      <h3>${e(from.name)}</h3>
      <p class="prose">${e(offer.answer)}</p>
    </section>
    <section class="panel">
      <h2>Ask ${e(role.name)}</h2>
      <form id="review-focus" method="post" action="${path}/opinion">
        <input type="hidden" name="id" value="${randomUUID()}">
        <input type="hidden" name="reviewId" value="${e(offer.id)}">
        <input type="hidden" name="reviewStamp" value="${e(offer.stamp)}">
        <label>Review focus<textarea name="message" rows="2" maxlength="${opinionFocusLimit}" required>What should I double-check? How can I test it?</textarea></label>
        ${reviewChoices(offer, e, false, `<h3>${e(from.name)}</h3><p>${e(offer.check)}</p>${reviewMethod(offer.originalSafety, e)}
          <p>${e(offer.handoff)}</p><h3>${e(role.name)}</h3><p>${e(skill.check)}</p>${reviewMethod(skill, e)}`)}
        <details><summary>What goes to the local model</summary>
          <p>First, the model sees only your question, review focus and the three checks. If none fits, the review ends and you can still read all three.</p>
          <p>Next, the reviewer chooses a test for your brief. They consider the proposed reply and handoff in a final, independent pass. Both use the skills, reviewer guides and decisions shown here. Other messages, the original author’s guides and the Canvas brief stay out of the check.</p>
          <p>Reviewer · <a href="${path}#installed-skill">${e(role.name)} · ${e(skill.title)} v${e(skill.pin.version)}</a></p>
          <p>Model · ${e(model?.model ?? 'Studio default')}</p>
          ${guides.length ? `<h3>Reviewer’s guides</h3><ul>${guides.map(g =>
            `<li>${e(g.title)} · ${e(g.label)}</li>`).join('')}</ul>` : '<p>No reviewer guides selected.</p>'}
          ${decisions.length ? `<h3>Current project decisions</h3>${decisions.map(d =>
            `<p class="prose"><strong>${e(d.title)}</strong> · ${e(d.outcome)}\n${e(d.direction)}\n${e(d.rationale)}</p>`).join('')}` : '<p>No project decisions attached.</p>'}
        </details>
        <p class="muted">Up to 3 local passes · You decide</p>
        <div class="row"><button class="action">${scope.mode === 'yolo' ? 'Ask now' : 'Draft for approval'}</button>
          <a class="quiet" href="${back}">Cancel</a></div>
      </form>
    </section>
  </div>`;
}
