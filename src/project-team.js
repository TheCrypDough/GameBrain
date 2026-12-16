// Refresh the saved work only. Keep any question the creator is writing in
// its original form with the same recipient, request ID and permissions.
{
  const poll = document.currentScript.dataset.teamPoll;
  const panel = document.getElementById('project-team');
  const result = panel.querySelector('[data-team-result]');
  const questions = panel.querySelector('[data-team-questions]');
  const form = panel.querySelector('[data-team-form]');
  // The old tab owns the draft. Never move it onto another crew or mission.
  function keepDraft(target) {
    const unsent = [...form.querySelectorAll('textarea')].some(field => field.form !== target && field.value);
    target.target = unsent ? '_blank' : '_self';
    target.rel = 'noopener';
  }
  panel.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (link) keepDraft(link);
  });
  panel.addEventListener('submit', event => keepDraft(event.target));

  let last, previousQuestions;
  async function updateTeam() {
    if (!document.hidden) {
      try {
        const response = await fetch(poll, { redirect: 'error', cache: 'no-store' });
        if (!response.ok) return;
        const next = await response.json();
        if (previousQuestions !== next.questions) {
          const expanded = questions.querySelector('details')?.open;
          questions.innerHTML = next.questions;
          if (expanded && questions.querySelector('details')) questions.querySelector('details').open = true;
          previousQuestions = next.questions;
        }
        if (result.hasAttribute('data-pending') && last !== next.result) {
          const history = result.querySelector('[data-history]');
          const expanded = history?.open;
          const focus = document.activeElement;
          const restore = focus === history?.querySelector('summary') ? '[data-history] summary' :
            result.contains(focus) ? '[data-mission]' : null;
          result.innerHTML = next.result;
          if (expanded && result.querySelector('[data-history]')) result.querySelector('[data-history]').open = true;
          if (!form.firstElementChild && next.form) form.innerHTML = next.form;
          if (restore) (result.querySelector(restore) ?? panel).focus({ preventScroll: true });
          last = next.result;
        }
        if (!next.active) return;
      } catch {
        // The refresh link is still available.
        return;
      }
    }
    setTimeout(updateTeam, 2500);
  }
  if (poll) setTimeout(updateTeam, 1200);
}
