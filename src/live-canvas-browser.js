import { lockedQuestion } from './bloodshot/word-lock.mjs';
import { firstRehearsal, openingDraft } from './canvas-rehearsal-browser.mjs';
import { pitchCrew } from './pitch-crew-browser.mjs';
import { roleSearch } from './crew-search.mjs';
import { canvasCrewBook } from './canvas-crew-book.mjs';
import { teamModels } from './crew-destinations.mjs';
import { setupLeadReview } from './review-destinations.mjs';
import { suggestionTrial } from './reply-trial-browser.mjs';
import { pictureFrame } from './bloodshot/follow-window.mjs';
import { combineReplies } from './selected-replies-browser.mjs';

const root = document.querySelector('.lc');
const find = selector => root.querySelector(selector);
const posts = find('[data-posts]');
const unread = find('[data-unread]');
const state = find('[data-state]');
const result = find('[data-result]');
const latest = find('[data-latest]');
const working = find('[data-working]');
const compose = find('[data-compose]');
let firstLook;
function rehearsalContext(key){
  firstLook=key;
  find('[data-test-context]').hidden=!key;
}
compose.elements.brief.addEventListener('input',()=>{
  if(firstLook&&!compose.elements.brief.value&&find('.lc-targets').hidden)rehearsalContext();
});
const crewTime = find('[data-crew-time]');
const capture = find('[data-capture-form]');
const feedback = find('[data-player-status]');
const player = find('iframe.web-player');
const video = find('video.review-video');
const mark = find('[data-mark]');
const base = root.dataset.project;
let askAboutTest;
const firstRehearsalChanged=firstRehearsal(root,base,()=>askAboutTest);
const starter=openingDraft(root,compose,message=>notice(result,message));
const replay = find('[data-replay-reply]');
const savedDirections = find('[data-saved-directions]');
const comparison = replay?.dataset.comparison;
const sceneChat = find('[data-scene-chat]');

// A specific revision link opens for play. A tall header can leave the
// controls just below a phone's viewport, beyond the child frame's scroll.
// Keep the toolbar where it fits. Never override an anchor or a restored view.
if (player && location.search === '?revision=' + root.dataset.revision && !location.hash &&
    matchMedia('(max-width: 675px) and (orientation: portrait)').matches &&
    performance.getEntriesByType('navigation')[0]?.type === 'navigate' && !window.scrollY) {
  const rect = player.getBoundingClientRect();
  if (rect.height && rect.bottom > innerHeight) {
    const holder = player.closest('.lc-player').getBoundingClientRect();
    const top = rect.bottom - holder.top <= innerHeight ? holder.top : rect.top;
    if (top > 0) window.scrollTo({ top: Math.floor(top), behavior: 'instant' });
  }
}

if (comparison || sceneChat) {
  const channels = find('.lc-channels');
  const thread = channels.closest('.lc-thread');
  const jump = find('.lc-toolbar .lc-jump');
  let chatBottom = true;
  const show = channel => {
    if (thread.dataset.channel === 'chat') chatBottom = atEnd();
    thread.dataset.channel = channel;
    jump.textContent = channel === 'chat' ? 'Project chat ↓' : sceneChat ? 'Scene discussion ↓' : 'Team review ↓';
    for (const button of channels.querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(button.dataset.channel === channel));
    }
    if (channel === 'chat' && chatBottom) scrollToEnd();
  };
  channels.hidden = false;
  show(sceneChat ? 'chat' : 'review');
  for (const button of channels.querySelectorAll('button')) {
    button.addEventListener('click', () => show(button.dataset.channel));
  }
  // Return to this exact review in place. Leave other versions in a separate
  // tab so neither a running game nor a draft is discarded.
  if (sceneChat) {
    const picker = find('[data-choose-scene]');
    const choose = value => {
      if (picker) picker.value = value;
      for (const panel of sceneChat.querySelectorAll('article')) panel.hidden = value !== panel.dataset.sceneThread;
      sceneChat.scrollTop = 0;
    };
    picker?.addEventListener('change', () => choose(picker.value));
    for (const button of root.querySelectorAll('[data-read-scene]')) {
      button.hidden = false;
      button.addEventListener('click', () => {
        choose(button.dataset.readScene);
        show('review');
        channels.querySelector('[data-channel=review]').focus({ preventScroll: true });
        thread.scrollIntoView({ block: 'nearest' });
      });
    }
  } else posts.addEventListener('click', event => {
    const link = event.target.closest('a[data-discussion]');
    if (!link || link.dataset.discussion !== replay.dataset.replayReply ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    show('review');
    channels.querySelector('[data-channel=review]').focus();
  });
}

function trackReply({ id, directionId, craftId }) {
  // A second observation must not erase wording still being edited for
  // the previous one. Keep its own task, request ID and destination.
  const forms = replay.querySelectorAll('.replay-edit form');
  if (Array.from(forms).some(form => form.elements.brief.value !== form.elements.brief.defaultValue ||
      form.closest('details').open || form.hasAttribute('aria-busy'))) {
    const previous = replay.firstElementChild;
    const label = document.createElement('h3');
    label.textContent = 'Earlier direction';
    previous.prepend(label);
    find('[data-replay-drafts]').prepend(previous);
  }
  replay.replaceChildren();
  savedDirections?.replaceChildren();
  replay.dataset.replayReply = id;
  replay.dataset.directionId = directionId;
  replay.dataset.craftId = craftId;
  if (comparison) {
    const url = new URL(location.href);
    url.searchParams.set('discussion', id);
    history.replaceState(history.state, '', url);
  }
}

function showObservationActions(container) {
  for (const button of container.querySelectorAll('[data-observe]')) {
    button.hidden = button.dataset.revision !== root.dataset.revision;
  }
}
showObservationActions(posts);

function scrollToEnd() {
  posts.scrollTop = posts.scrollHeight;
  unread.hidden = true;
}
function atEnd() {
  return posts.scrollHeight - posts.scrollTop - posts.clientHeight < 30;
}
scrollToEnd();
posts.addEventListener('scroll', () => { if (atEnd()) unread.hidden = true; });
unread.addEventListener('click', scrollToEnd);

// Keep the focused controls and current reading position across a rolling page
// of posts. No feed refresh remounts the player, capture form or composer.
function updatePosts(html, own) {
  const bottom = own || atEnd();
  const top = posts.getBoundingClientRect().top;
  const anchor = Array.from(posts.children).find(el => el.getBoundingClientRect().bottom > top);
  const before = anchor?.getBoundingClientRect().top;
  const template = document.createElement('template');
  template.innerHTML = html;
  showObservationActions(template.content);
  const current = new Map(Array.from(posts.children, li => [li.dataset.post, li]));
  const rows = Array.from(template.content.children, li => {
    const old = current.get(li.dataset.post);
    // Keep the comparison open as new replies or a linked draft arrive.
    for (const item of old?.querySelectorAll('details[data-option][open]') ?? []) {
      const next = li.querySelector(`details[data-option="${item.dataset.option}"]`);
      if (next) next.open = true;
    }
    return old?.outerHTML === li.outerHTML ? old : li;
  });
  for (const item of current.values()) if (!rows.includes(item)) item.remove();
  rows.forEach((item, i) => {
    if (posts.children[i] !== item) posts.insertBefore(item, posts.children[i] ?? null);
  });
  if (bottom) scrollToEnd();
  else {
    if (anchor?.isConnected) posts.scrollTop += anchor.getBoundingClientRect().top - before;
    unread.hidden = atEnd();
  }
}

function showDirections(panel, html) {
  const focused = panel.contains(document.activeElement) && document.activeElement;
  const note = focused && focused.closest('[data-saved-note]')?.dataset.savedNote;
  const open = new Set(Array.from(panel.querySelectorAll('[data-more-edits][open]'),
    details => details.closest('[data-saved-note]').dataset.savedNote));
  const template = document.createElement('template');
  template.innerHTML = html;
  for (const details of template.content.querySelectorAll('[data-more-edits]')) {
    details.open = open.has(details.closest('[data-saved-note]').dataset.savedNote);
  }
  // The first poll can repeat the directions already served in the page.
  // Keep the actual control under a finger or a focused keyboard user.
  if (panel.innerHTML === template.innerHTML) return;
  panel.replaceChildren(template.content);
  if (focused) {
    const item = Array.from(panel.querySelectorAll('[data-saved-note]')).find(row => row.dataset.savedNote === note);
    const action = Array.from(item?.querySelectorAll('a,button,summary') ?? [])
      .find(el => el.tagName === focused.tagName && el.href === focused.href);
    if (action?.closest('[data-more-edits]')) action.closest('[data-more-edits]').open = true;
    (action || item || panel.querySelector('h3'))?.focus({ preventScroll: true });
  }
}

let previous, tag, running, timer;
async function refresh(own = false) {
  clearTimeout(timer);
  if (running) {
    if (!own) return;
    await running;
    return refresh(true);
  }
  if (document.hidden && !own) return;
  running = (async () => {
    const src = player?.getAttribute('src');
    const follow = replay?.dataset.replayReply;
    const crew = find('[data-crew-review]');
    const response = await fetch(base + '/canvas/feed', {
      headers: { Accept: 'application/json', ...(tag && { 'If-None-Match': tag }),
        ...(follow && { [comparison ? 'X-Canvas-Comparison' : 'X-Canvas-Recheck']: comparison || replay.dataset.parent, 'X-Canvas-Followup': follow }),
        ...(root.dataset.revision && { 'X-Canvas-Revision': root.dataset.revision }),
        ...(crew && { 'X-Canvas-Crew': crew.dataset.crewReview }),
        ...(crew?.dataset.crewResult && { 'X-Canvas-Result': crew.dataset.crewResult, 'X-Canvas-Test': crew.dataset.crewTest }),
        ...(src && { 'X-Canvas-Screening': src.split('/')[2] }) },
      redirect: 'error', signal: AbortSignal.timeout(12000)
    });
    if (src && src === player.getAttribute('src') && response.headers.has('X-Canvas-Expired')) {
      notice(feedback, 'The private player expired. Restart to open this build again.');
    }
    if (response.status !== 304) {
      if (!response.ok) throw new Error();
      const feed = await response.json();
      const currentReply = follow && follow === replay.dataset.replayReply;
      if (currentReply && savedDirections && feed.directions !== undefined && feed.directions !== previous?.directions) {
        showDirections(savedDirections, feed.directions);
      }
      if (crew?.isConnected && feed.crewDirections !== undefined && feed.crewDirections !== previous?.crewDirections) {
        showDirections(crew.querySelector('[data-crew-directions]'), feed.crewDirections);
      }
      if (currentReply && feed.replay && !replay.querySelector('[data-replay-edit]') && feed.replay !== previous?.replay) {
        const template = document.createElement('template');
        template.innerHTML = feed.replay;
        const panel = template.content.firstElementChild;
        if (panel.dataset.teamReply === follow) {
          const field = panel.querySelector('[data-replay-edit] [name=requestId]');
          if (field) {
            field.value = replay.dataset.directionId;
            const craft = panel.querySelector('[data-replay-craft] [name=requestId], [data-replay-alternative] [name=requestId]');
            if (craft) craft.value = replay.dataset.craftId;
            const status = find('[data-recheck-notice]');
            if (status?.dataset.recheckNotice === follow) {
              status.firstChild.textContent = 'Team reply ready below.';
              status.querySelector('a').textContent = 'Open mission ↗';
            }
          }
          const focused = replay.contains(document.activeElement);
          replay.replaceChildren(panel);
          if (focused) panel.querySelector('a')?.focus({ preventScroll: true });
        }
      }
      if (feed.posts !== previous?.posts) updatePosts(feed.posts, own);
      if (crew?.isConnected && feed.crewUpdate !== undefined && feed.crewUpdate !== previous?.crewUpdate) {
        const update = crew.querySelector('[data-crew-update]');
        const focused = update.contains(document.activeElement);
        const preparing = document.activeElement.closest('[data-prepare-test]')?.elements.option.value;
        const open = update.querySelector('details')?.open;
        const prior = update.firstElementChild?.dataset.reviewMission;
        update.innerHTML = feed.crewUpdate;
        const current = update.firstElementChild?.dataset;
        if (open && prior === current?.reviewMission && update.querySelector('details')) update.querySelector('details').open = true;
        if (focused) (update.querySelector(`[data-try-option="${preparing}"]`) ?? update.querySelector('summary, a') ??
          crew.querySelector('summary, h3'))?.focus({ preventScroll: true });
        const ask = crew.querySelector('[data-share-test]');
        if (current && ask && !ask.hidden) {
          if (ask.contains(document.activeElement)) update.querySelector('a').focus({ preventScroll: true });
          ask.hidden = true;
        }
        const receipt = crew.querySelector('[data-crew-receipt]');
        if (receipt && receipt.dataset.crewReceipt === current?.reviewMission &&
            (current.reviewState !== receipt.dataset.sentState || update.querySelector('strong'))) {
          if (receipt.contains(document.activeElement)) update.querySelector('a').focus({ preventScroll: true });
          notice(receipt, '');
        }
      }
      const empty = find('[data-empty]');
      if (empty && !feed.latest && feed.firstSteps !== previous?.firstSteps && empty.innerHTML !== feed.firstSteps) {
        const focus = empty.contains(document.activeElement) && document.activeElement;
        const brief = empty.querySelector('[data-current-brief][open]');
        const scroll = brief?.querySelector('.lc-excerpt').scrollTop;
        empty.innerHTML = feed.firstSteps;
        starter?.show();
        firstRehearsalChanged?.();
        const next = empty.querySelector('[data-current-brief]');
        if (brief && next?.dataset.currentBrief === brief.dataset.currentBrief) {
          next.open = true;
          next.querySelector('.lc-excerpt').scrollTop = scroll;
        }
        if (focus) {
          const link = [...empty.querySelectorAll('a')].find(item => item.href === focus.href);
          const button = focus.dataset.format ? [...empty.querySelectorAll('[data-format]')].find(item => item.dataset.format === focus.dataset.format) :
            focus.matches('[data-use-example]') ? empty.querySelector('[data-use-example]') : focus.matches('[data-write]') && empty.querySelector('[data-write]');
          (button || link || (focus.matches('summary') && next?.querySelector('summary')) || empty).focus({ preventScroll: true });
        }
      }
      if (feed.queue !== previous?.queue) find('[data-queue]').innerHTML = feed.queue;
      updateReceipt();
      const guide = find('[data-release-step]');
      if (feed.releaseStep !== previous?.releaseStep && feed.releaseStep !== guide.innerHTML) {
        const expanded = guide.firstElementChild?.open;
        const focused = guide.contains(document.activeElement);
        guide.innerHTML = feed.releaseStep;
        if (expanded && guide.firstElementChild) guide.firstElementChild.open = true;
        if (focused) guide.querySelector('summary')?.focus({ preventScroll: true });
      }
      if (working && feed.versionKey !== working.firstElementChild?.dataset.versionKey) {
        working.innerHTML = feed.working;
        const status = find('[data-working-status]');
        if (status.dataset.saved && status.dataset.saved !== feed.versionKey) status.textContent = '';
      }
      const versions = find('select[name="revision"]');
      if (feed.latest && versions && versions.options[0].value !== feed.latest.id) {
        const choice = versions.value;
        versions.options[0].text = versions.options[0].text.replace(/^Latest · /u, '');
        const { id, label } = feed.latest;
        versions.prepend(new Option(`Latest · ${label} · ${id.slice(0, 7)}`, id));
        versions.value = choice;
      }
      if (latest) latest.hidden = !feed.latest || feed.latest.id === root.dataset.revision;
      if (latest && !latest.hidden) {
        latest.href = base + '/canvas?revision=' + encodeURIComponent(feed.latest.id);
        latest.textContent = 'Open latest · ' + feed.latest.label;
        const first = find('[data-first]');
        if (first) {
          const transferFocus = empty.contains(document.activeElement)||find('[data-first-desk]')?.contains(document.activeElement);
          firstRehearsalChanged?.(true);
          find('[data-empty]').hidden = true;
          starter?.show();
          first.hidden = false;
          first.href = latest.href;
          first.textContent = 'Open ' + feed.latest.label;
          if (transferFocus) first.focus({ preventScroll: true });
        }
      }
      previous = feed;
      tag = response.headers.get('ETag');
    }
    if (own) scrollToEnd();
    state.textContent = 'Live';
  })().catch(() => { state.textContent = 'Updates paused · Check connection or sign in'; });
  await running;
  running = undefined;
  if (!document.hidden) timer = setTimeout(refresh, 4000);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearTimeout(timer);
  else refresh();
});
window.addEventListener('online', () => refresh());
refresh();

// Match this tab’s last question. A background reply must not replace
// feedback about a newer draft, a permission change or another project.
function updateReceipt() {
  const id = result.dataset.question;
  if (!id) return;
  const row = [...find('[data-queue]').children].find(item => item.dataset.receiptId === id);
  const link = result.querySelector('a');
  if (!row || !link || row.dataset.missionState === 'draft') return;
  if (row.dataset.queued === 'true' && result.dataset.sentState === 'ready') return;
  const complete = row.dataset.finished === 'true';
  const progress = row.querySelector('span').textContent;
  const text = complete && result.dataset.recommendation === 'true'
    ? 'Crew suggestion ready in the conversation.' : progress;
  if (result.firstChild.textContent !== text) result.firstChild.textContent = text;
  if (link.textContent !== 'Open mission ↗') link.textContent = 'Open mission ↗';
  if (complete) delete result.dataset.question;
}

function notice(node, text, path, label) {
  delete node.dataset.question;
  delete node.dataset.recommendation;
  delete node.dataset.recheckNotice;
  delete node.dataset.crewReceipt;
  delete node.dataset.sentState;
  node.textContent = text;
  if (path) {
    const link = document.createElement('a');
    link.href = base + path;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = label;
    node.append(' ', link);
  }
}

// Only the committed selection goes with a message. Escape and Cancel
// discard dialog edits, and a successful send returns to a plain post.
function teamComposer(picker) {
  const address = find('[data-address]');
  const targets = find('.lc-targets');
  const send = find('[data-send]');
  const standalone = compose.elements.standalone;
  const text = compose.elements.brief;
  const originalLength = text.maxLength;
  const path = find('[data-observation-path]');
  const choice = path?.querySelector('select');
  choice?.addEventListener('change', () => { text.maxLength = choice.value ? 900 : originalLength; });
  const search = picker.querySelector('input[type="search"]');
  const roster = picker.querySelector('.lc-roster');
  const members = [...roster.querySelectorAll('[data-member]')];
  const yourTeam = picker.querySelector('[data-view="team"]');
  const allRoles = picker.querySelector('[data-view="all"]');
  const presets = picker.querySelector('.lc-presets');
  let onlyTeam = false;
  const compare = picker.querySelector('[data-compare]');
  const apply = picker.querySelector('[data-apply]');
  const checked = () => members.filter(input => input.checked);
  const name = input => input.parentElement.textContent.trim();
  let selected = [], reply, plan = false;
  let scope = { scopeId: picker.dataset.scope, mode: picker.dataset.mode, compare: !compare.parentElement.hidden };
  let offered;
  const saved = find('[data-saved-check]');
  const resume = find('[data-resume-check]');
  const picked = find('[data-picked-lines]');
  const excerpts = {
    limit: Number(picker.dataset.length),
    prepare(mix, id, question, close) {
      if (text.value || text.disabled || text.readOnly || !targets.hidden || compose.getAttribute('aria-busy') === 'true')
        return 'Finish or clear the current question and recipients first. Nothing changed.';
      if (compose.elements.positionMs?.value) return 'Clear the marked time before using a selected line.';
      const member = members.find(input => input.dataset.member === id);
      if (!member || previous && !previous.chat) return 'Check team permissions and reopen Canvas.';
      if (question.length > Math.min(Number(picker.dataset.length),originalLength)) return 'Shorten your direction on Canvas.';
      close();
      commit([member], false, {mix, author: mix.trial ? 'one suggestion' : 'selected replies'});
      text.value = question;
      text.dispatchEvent(new Event('input', {bubbles:true}));
      notice(result, mix.trial ? 'Check the quoted line and edit your notes before sending. Change team lets you pick other readers.' :
        'Review the lines and edit your question. Change team lets you pick other readers.');
      text.focus();
    }
  };
  const showCombination = combineReplies(root, excerpts);

  const arrange = picker.querySelector('[data-arrange]');
  const order = picker.querySelector('.lc-order');
  const lead = order.querySelector('[data-lead]');
  const split = order.querySelector('[data-watch-play]');
  const cues = order.querySelector('[data-handoff-cues]');
  const filmCue = cues.querySelector('[data-film-cue]');
  const playCue = cues.querySelector('[data-play-cue]');
  split.addEventListener('change', () => { cues.hidden = !split.checked; });
  const list = order.querySelector('[data-order]');
  const maximum = Number(picker.dataset.crewLimit);
  let sequence = [];
  const chain = picker.dataset.savedOrder ? JSON.parse(picker.dataset.savedOrder) : null;
  const canArrange = choices => chain
    ? choices.length === chain.people.length && chain.people.every(id=>choices.some(box=>box.dataset.member===id))
    : choices.length >= 2 && choices.length <= maximum;
  let handoff;
  let suggesting = false;
  const models = teamModels(root, () => {
    if (handoff) handoff.label = [...lead.options].find(option => option.value === handoff.id).textContent;
    commit(selected, plan, reply, handoff, suggesting);
    notice(result, 'Models updated. Review your recipients before sending.');
    text.focus();
  });
  let recommendation,confirmedDraft;
  const triggers = find('[data-lead-cues]');
  const useCues = triggers.querySelector('[data-use-cues]');
  const film = triggers.querySelector('[data-lead-film]');
  const play = triggers.querySelector('[data-lead-play]');
  function showTriggers() {
    triggers.querySelector('[data-triggers]').hidden = !useCues.checked;
    triggers.querySelector('summary').textContent = useCues.checked ? 'Film and play · Edit cues' : 'Set separate film and play cues';
  }
  useCues.addEventListener('change', showTriggers);
  function setTriggers() {
    // Preserve local edits across picker changes on the same conversation.
    // A new suggestion, a comparison or an ordered handoff owns its own timing.
    const peers = reply?.crewSuggestion && !handoff && !plan && selected.length > 1 && selected.every(input => input.dataset.group);
    triggers.hidden = !peers;
    if (peers && triggers.dataset.source === reply.id) return;
    triggers.dataset.source = peers ? reply.id : '';
    triggers.open = false;
    useCues.checked = Boolean(peers && reply.split);
    film.value = play.value = '';
    showTriggers();
  }

  function showRoster() {
    picker.classList.remove('is-ordering');
    order.hidden = true;
    count();
  }
  function showOrder() {
    list.replaceChildren(...sequence.map((input,index) => {
      const item = document.createElement('li');
      const number = document.createElement('span');
      number.textContent = index + 1;
      const role = document.createElement('span');
      const heading = document.createElement('strong');
      heading.textContent = name(input);
      const craft = document.createElement('small');
      craft.textContent = input.closest('section').querySelector('h3').textContent;
      role.append(heading,craft);
      item.append(number, role);
      if (chain) {
        craft.textContent = chain.reads[index] ? 'Receives ' + chain.reads[index] : 'Starts from your brief and the lead assignment';
        return item;
      }
      for (const step of [-1,1]) {
        const move = document.createElement('button');
        move.type = 'button';
        move.textContent = step < 0 ? '↑' : '↓';
        move.setAttribute('aria-label', 'Move ' + name(input) + (step < 0 ? ' earlier' : ' later'));
        const next = index + step;
        move.disabled = next < 0 || next >= sequence.length;
        move.addEventListener('click', () => {
          [sequence[next],sequence[index]] = [input,sequence[next]];
          showOrder();
          const row = list.children[next];
          const same = row.querySelectorAll('button')[step < 0 ? 0 : 1];
          (same.disabled ? row.querySelector('button:enabled') : same).focus();
          find('[data-count]').textContent = 'Moved to ' + (next+1) + ' of ' + sequence.length;
        });
        item.append(move);
      }
      return item;
    }));
  }
  function organize(preferred) {
    const choices = checked();
    if (!canArrange(choices)) return;
    if (chain) {
      preferred = chain.lead;
      sequence = chain.people.map(id=>choices.find(box=>box.dataset.member===id));
      lead.disabled = true;
      split.checked = compare.checked = false;
      cues.hidden = true;
    }
    sequence = sequence.filter(role => role.checked);
    sequence.push(...choices.filter(role => !sequence.includes(role)));
    for (const option of lead.options) option.disabled = choices.some(input => input.dataset.member === option.value);
    const section = choices[0].closest('section');
    const department = choices.every(input => input.closest('section') === section) &&
      section.querySelector('[data-group=lead]')?.dataset.member;
    const available = [...lead.options].filter(option => !option.disabled);
    lead.value = [preferred,department,'project-lead',available[0].value].find(id => available.some(option => option.value === id));
    showOrder();
    order.hidden = false;
    picker.classList.add('is-ordering');
    count();
    order.scrollTop = 0;
    (chain ? order : lead).focus();
  }
  arrange.addEventListener('click', () => organize(lead.value));
  order.querySelector('[data-roster]').addEventListener('click', () => { showRoster(); search.focus(); });
  roster.addEventListener('change', event => {
    const input = event.target;
    sequence = sequence.filter(role => role !== input);
    if (input.checked) sequence.push(input);
    if (onlyTeam && !input.checked) {
      const next = members.slice(members.indexOf(input)+1).find(role=>role.checked) || sequence.at(-1);
      filter(Boolean(next));
      (next || allRoles).focus();
    }
  });

  function commit(roles, teamPlan = false, parent, coordinator, requestCrew = false) {
    suggesting = requestCrew;
    handoff = coordinator;
    selected = roles;
    plan = teamPlan;
    reply = parent;
    setTriggers();
    const observing = Boolean(reply?.checkInTask);
    const active = observing || roles.length > 0;
    if (resume) resume.hidden = Boolean(reply?.mix) || reply?.checkInTask === saved.dataset.savedCheck;
    if (mark) mark.hidden = Boolean(reply?.mix);
    const caption = compose.querySelector('[for="lc-text"]');
    caption.dataset.base ??= caption.textContent;
    caption.textContent = reply?.mix?.trial ? 'Your observations and next question' : reply?.mix ? 'Direction for the selected replies' : caption.dataset.base;
    picked.hidden = !reply?.mix;
    if (!reply?.mix) picked.open = false;
    picked.querySelector('summary').textContent = reply?.mix?.trial ? 'Review the selected line' : reply?.mix ? 'Review ' + reply.mix.quotes.length + ' selected lines' : '';
    picked.querySelector('p').textContent = reply?.mix?.quotes.map(({author,line})=>author+' · '+line).join('\n\n') ?? '';
    targets.hidden = !active;
    if(firstLook&&!active&&!text.value)rehearsalContext();
    models.render([...(handoff ? [handoff.id] : []), ...roles.map(input => input.dataset.member),
      ...(plan ? ['main-studio-agent'] : [])]);
    if (standalone) standalone.hidden = active;
    address.textContent = active ? 'Change team' : 'Ask the team';
    address.hidden = observing;
    if (path) path.hidden = !observing;
    const list = find('[data-recipients]');
    list.open = false;
    list.hidden = !handoff && roles.length <= 2;
    if (observing) {
      find('[data-selected]').textContent = 'Observation for ' + reply.lead + ' and Main Studio Agent';
      send.textContent = reply.mode === 'yolo' ? 'Save and ask · Scoped YOLO' : 'Save and draft follow-up';
      text.maxLength = choice?.value ? 900 : originalLength;
      return;
    }
    const names = handoff ? [handoff.label,...roles.map(name)].join(' → ') : roles.map(name).join(', ');
    list.querySelector('summary').textContent = handoff ? 'Handoff order' : 'Recipients';
    list.querySelector('p').textContent = names;
    if (handoff?.split) {
      list.querySelector('p').textContent += '\nFilm · ' + (handoff.filmCue || filmCue.placeholder) +
        '\nPlay · ' + (handoff.playCue || playCue.placeholder);
    }
    const leads = members.filter(input => input.dataset.group);
    const leadership = leads.filter(input => input.dataset.group === 'studio');
    const matches = group => group.length === roles.length && group.every(input => roles.includes(input));
    const who = matches(leads) ? 'All leads' : matches(leadership) ? 'Studio leaders' :
      roles.length > 2 ? roles.length + ' team members' : names;
    const prefix = reply ? 'Reply to ' + reply.author : '';
    const to = handoff ? handoff.label + ' leads ' + roles.length + ' people' :
      reply && roles.length === 1 && roles[0].dataset.member === reply.role ? '' : 'To ' + who;
    find('[data-selected]').textContent = [prefix, to, handoff?.split && 'Film and play', plan && 'Compare replies'].filter(Boolean).join(' · ');
    const total = roles.length + Number(Boolean(handoff));
    send.textContent = !active ? 'Post to chat' : scope.mode === 'yolo'
      ? 'Ask ' + total + ' · Scoped YOLO' : (handoff ? 'Draft handoff · ' : 'Draft question · ') + total;
    if (suggesting) {
      find('[data-selected]').textContent = 'Project Lead · Suggest a crew';
      send.textContent = scope.mode === 'yolo' ? 'Ask lead · Scoped YOLO' : 'Draft request';
    }
    text.maxLength = active ? Math.min(originalLength, Number(picker.dataset.length)) : originalLength;
  }
  function count() {
    const n = checked().length;
    yourTeam.textContent = 'Your team · ' + n;
    yourTeam.disabled = !n;
    if (reply?.mix || n < 2) compare.checked = false;
    compare.disabled = Boolean(reply?.mix) || n < 2 || Boolean(chain && !order.hidden);
    const limit = Number(picker.dataset.limit) - Number(compare.checked);
    apply.disabled = n > limit || Boolean(reply?.mix && !n);
    arrange.hidden = Boolean(reply?.mix) || !canArrange(checked());
    if (chain) {
      arrange.textContent = 'Use saved connections →';
      compare.parentElement.hidden = !order.hidden || !offered.compare;
    }
    find('[data-count]').textContent = n > limit ? 'Choose up to ' + limit : n + (order.hidden ? ' selected' : ' + lead');
    apply.textContent = !order.hidden ? 'Use handoff' : n ? 'Use team' : 'Post only';
  }
  function filter(team) {
    onlyTeam = team;
    allRoles.setAttribute('aria-pressed',String(!team));
    yourTeam.setAttribute('aria-pressed',String(team));
    presets.hidden = Boolean(search.value.trim());
    if (team && presets !== roster.lastElementChild) roster.append(presets);
    if (!team && presets !== roster.firstElementChild) roster.prepend(presets);
    const matches = roleSearch(search.value);
    let count = 0;
    const council = roster.querySelector('[data-council]');
    council.hidden = !search.value.trim() || !matches(council.textContent);
    for (const group of roster.querySelectorAll('section:not([data-council])')) {
      const department = group.querySelector('h3').textContent;
      for (const label of group.querySelectorAll('label')) {
        label.hidden = team ? !label.querySelector('input').checked : !matches(department + ' ' + label.dataset.terms);
        if (!label.hidden) count++;
      }
      group.hidden = !group.querySelector('label:not([hidden])');
    }
    find('[data-no-match]').hidden = Boolean(roster.querySelector('section:not([hidden])'));
    allRoles.textContent = (search.value.trim() ? 'Matches · ' + (count + Number(!council.hidden)) : 'All roles · ' + members.length);
    roster.scrollTop = 0;
  }
  root.classList.add('lc-chat-enabled');
  address.hidden = false;
  if (saved) commit([], false, { checkInTask: saved.dataset.savedCheck, lead: saved.dataset.lead, ...scope });
  resume?.addEventListener('click', () => {
    const current = previous ? previous.chat : scope;
    if (!current) return notice(result, 'Enable local specialist planning to resume this check-in.',
      '/missions?agents=1#scope', 'Review permissions ↗');
    commit([], false, { checkInTask: saved.dataset.savedCheck, lead: saved.dataset.lead, ...current });
    notice(result, current.mode === 'yolo' ? 'Scoped YOLO will start both replies when you send.' : 'You can review the draft before agents start.');
    text.focus();
  });
  function openPicker(crew, source, confirm) {
    confirmedDraft=confirm;
    recommendation = source && { sourceId:source.sourceId, sourceGoal:source.sourceGoal, split:crew.split };
    // A remote permission change never upgrades a draft on its own. Only
    // accept the mode shown when the creator explicitly confirms the picker.
    offered = previous ? previous.chat : scope;
    if (!offered) return notice(result, 'Team chat is unavailable. Check Plan for Local specialist conversations.',
      '/missions?agents=1#scope', 'Review permissions ↗');
    find('[data-team-mode]').textContent = (scope.scopeId !== offered.scopeId ? 'Permissions changed. ' : '') + 'Plan only · ' +
      (offered.mode === 'yolo' ? 'Scoped YOLO starts replies when you send.' : 'Approve the mission before replies start.');
    sequence = crew ? crew.people.map(id => members.find(input => input.dataset.member === id)) : [...selected];
    if (sequence.some(input => !input)) return notice(result, 'Check who is on this team before asking again.');
    for (const input of members) input.checked = sequence.includes(input);
    lead.selectedIndex = -1;
    split.checked = Boolean(crew ? crew.split : handoff?.split);
    cues.hidden = !split.checked;
    // Reusing the people never pins a previous scene's cues to a new version.
    filmCue.value = crew ? '' : handoff?.filmCue ?? '';
    playCue.value = crew ? '' : handoff?.playCue ?? '';
    picker.querySelector('[data-suggest-crew]').hidden = Boolean(reply?.mix);
    compare.parentElement.hidden = Boolean(reply?.mix) || !offered.compare;
    compare.checked = !crew && offered.compare && plan;
    search.value = '';
    search.autofocus = !sequence.length;
    yourTeam.autofocus = Boolean(sequence.length);
    filter(Boolean(sequence.length));
    showRoster();
    picker.showModal();
    if (!crew?.parallel && (crew || handoff)) organize(crew?.lead ?? handoff?.id);
  }
  address.addEventListener('click', () => openPicker());
  picker.querySelector('[data-suggest-crew]').addEventListener('click', () => {
    if(confirmedDraft&&!confirmedDraft())return picker.close();
    scope = offered;
    commit([members.find(input => input.dataset.member === 'project-lead')], false, undefined, undefined, true);
    picker.close();
    notice(result, 'Describe what you want to make. Only the Project Lead will reply. You can edit the crew before asking anyone else.');
    text.focus();
  });
  for (const button of [yourTeam, allRoles]) button.addEventListener('click', () => {
    search.value = '';
    filter(button === yourTeam);
  });
  search.addEventListener('input', () => filter(false));
  picker.addEventListener('change', count);
  canvasCrewBook(picker,find('.lc-crew-book'),base,members,roles => {
    for (const input of members) input.checked = roles.includes(input);
    sequence = [...roles];
    lead.selectedIndex = -1;
    search.value = '';
    filter(true);
    count();
    yourTeam.focus();
  });
  picker.addEventListener('click', event => {
    const preset = event.target.dataset.preset;
    if (!preset) return;
    for (const input of members) input.checked = input.dataset.group === preset || (preset === 'all' && Boolean(input.dataset.group));
    sequence = checked();
    lead.selectedIndex = -1;
    search.value = '';
    filter(false);
    count();
  });
  find('[data-cancel]').addEventListener('click', () => picker.close());
  apply.addEventListener('click', () => {
    if(confirmedDraft&&!confirmedDraft())return picker.close();
    const roles = order.hidden ? checked() : sequence.slice();
    if (scope.scopeId !== offered.scopeId) notice(result, '');
    scope = offered;
    const parent = recommendation ? { id:recommendation.sourceId, role:'project-lead', author:'Project Lead',
      crewSuggestion:true, split:recommendation.split } : reply;
    commit(roles, compare.checked, roles.length && !parent?.checkInTask ? parent : undefined,
      order.hidden ? undefined : { id:lead.value, label:lead.selectedOptions[0].textContent, split:split.checked,
        filmCue:filmCue.value.trim(), playCue:playCue.value.trim() });
    if (recommendation && roles.length) {
      if (!text.value && recommendation.sourceGoal.length <= text.maxLength) text.value = recommendation.sourceGoal;
      notice(result, 'Review your brief and recipients before sending. The crew will also get the Project Lead’s suggestion.');
    }
    picker.close();
    text.focus();
  });
  find('[data-clear-team]').addEventListener('click', () => { commit([]); text.focus(); });
  function openCombination(data){
    if (compose.getAttribute('aria-busy') === 'true') return;
    if (!targets.hidden || text.value || compose.elements.positionMs?.value) {
      notice(result, 'Finish or clear the current draft, recipients and marked time before combining replies.');
      text.focus();
      return;
    }
    showCombination(JSON.parse(data));
  }
  const inbox=find('[data-inbox-combine]');
  if(inbox){
    inbox.addEventListener('click',()=>openCombination(inbox.dataset.inboxCombine));
    inbox.focus();
    openCombination(inbox.dataset.inboxCombine);
  }
  posts.addEventListener('click', event => {
    const combine = event.target.closest('[data-combine]');
    if (combine) return openCombination(combine.dataset.combine);
    if (firstLook && event.target.closest('[data-observe],[data-recommendation],[data-reply]')) {
      notice(result,'Finish your rehearsal question or clear the text before starting a different reply.');
      return;
    }
    if (reply?.mix && event.target.closest('[data-reuse-crew],[data-observe],[data-recommendation],[data-reply]')) {
      notice(result, 'Finish your combined question or clear the selected lines first.');
      return;
    }
    const buttonForCrew = event.target.closest('[data-recommendation]');
    if (buttonForCrew && compose.getAttribute('aria-busy') !== 'true') {
      return openPicker(JSON.parse(buttonForCrew.dataset.recommendation), buttonForCrew.closest('[data-source-id]').dataset);
    }
    const reuse = event.target.closest('[data-reuse-crew]');
    if (reuse && compose.getAttribute('aria-busy') !== 'true') return openPicker(JSON.parse(reuse.dataset.reuseCrew));
    const observe = event.target.closest('[data-observe]');
    if (observe && !observe.hidden && compose.getAttribute('aria-busy') !== 'true') {
      commit([], false, { checkInTask: observe.dataset.observe, lead: observe.dataset.lead,
        scopeId: observe.dataset.scope, mode: observe.dataset.mode });
      notice(result, mark && !compose.elements.positionMs.value
        ? 'Use Mark time to attach the moment you noticed, or describe the whole version.'
        : 'Describe what you tried and what happened. This saves a private note with the follow-up.');
      text.focus();
      return;
    }
    const button = event.target.closest('[data-reply]');
    if (!button || compose.getAttribute('aria-busy') === 'true') return;
    const role = members.find(input => input.dataset.member === button.dataset.role);
    if (!role) return;
    commit([role], false, { id: button.dataset.reply, role: role.dataset.member, author: button.closest('li').querySelector('strong').textContent });
    text.focus();
  });
  return {
    prepareTrial: excerpts.prepare,
    clear() { commit([]); },
    forReview(people,coordinator,split=false,confirm) {
      if(selected.length||reply||plan) return false;
      openPicker(coordinator?{people,lead:coordinator,split}:{people,parallel:true},null,confirm);
      return picker.open;
    },
    reviewModels: models.review,
    focusReview: models.focusReview,
    include(fields) {
      if (reply?.checkInTask) {
        fields.set('checkInTask', reply.checkInTask);
        fields.set('scopeId', reply.scopeId);
        if (choice?.value) {
          fields.set('route', choice.value);
          fields.set('manifest', choice.dataset.manifest);
        }
        return;
      }
      if (!selected.length) return;
      models.include(fields);
      fields.set('askTeam', 'yes');
      fields.set('scopeId', scope.scopeId);
      if (suggesting) fields.set('suggestCrew','yes');
      if (handoff) fields.set('handoffLead', handoff.id);
      if (handoff?.split) {
        fields.set('watchPlay','yes');
        fields.set('filmCue',handoff.filmCue);
        fields.set('playCue',handoff.playCue);
      } else if (!triggers.hidden && useCues.checked) {
        fields.set('watchPlay','yes');
        fields.set('filmCue',film.value.trim());
        fields.set('playCue',play.value.trim());
      }
      for (const input of selected) fields.set('role-' + input.dataset.member, 'yes');
      if (reply?.mix) {
        for (const name of ['revisionId','source','clipId','positionMs']) fields.delete(name);
        fields.set('selectedLines', JSON.stringify(reply.mix.keys));
      } else if (reply) fields.set('replyTo', reply.id);
      if (plan) fields.set('teamPlan', 'yes');
    }
  };
}
let picker = find('.lc-picker');
let team = picker && teamComposer(picker);
// Resolve exact labels against this Canvas roster, excluding provider badges.
// Nothing from a guide is sent or committed by opening the picker.
const fieldButton = find('[data-field-guide]');
fieldButton.hidden = false;
let fieldGuide;
fieldButton.onclick = async () => {
  if (fieldGuide) return fieldGuide.showModal();
  if (fieldButton.getAttribute('aria-busy')) return;
  fieldButton.setAttribute('aria-busy', 'true');
  try {
    const {createFieldGuide} = await import('./field-guide-browser.mjs');
    const box = compose.elements.brief;
    fieldGuide = createFieldGuide(root, {
      limit: team ? Math.min(box.maxLength, Number(picker.dataset.length)) : box.maxLength,
      withTeam: Boolean(team),
      prepare(names, question, close) {
        if (box.value || box.disabled || box.readOnly || compose.getAttribute('aria-busy') === 'true' ||
            !find('.lc-targets').hidden)
          return 'Finish the current Canvas draft or clear its recipients first. Nothing changed.';
        const roster = new Map([...root.querySelectorAll('.lc-roster [data-member]')].map(input =>
          [input.nextSibling?.nodeValue?.trim(), input.dataset.member]));
        const people = names.map(name => roster.get(name));
        if (team && people.some(id => !id))
          return 'A suggested specialist is unavailable in this roster. Choose the team directly on Canvas.';
        if (team && previous && !previous.chat)
          return 'Team chat changed. Check project permissions before choosing a crew.';
        if (question.length > box.maxLength) return 'Shorten this question to ' + box.maxLength + ' characters.';
        close();
        if (find('.lc-thread').dataset.channel === 'review') find('[data-channel=chat]').click();
        box.value = question;
        box.dispatchEvent(new Event('input', {bubbles:true}));
        box.focus();
        if (team) team.forReview(people);
      }
    });
    fieldGuide.showModal();
  } catch {
    notice(result, 'Could not open the field guide. Try again when Studio is connected.');
  } finally {
    fieldButton.removeAttribute('aria-busy');
  }
};
function openGuideLink() {
  if (location.hash === '#field-guide' && !document.querySelector('dialog[open]')) fieldButton.click();
}
window.addEventListener('hashchange', openGuideLink);
openGuideLink();
const reviewDraft=find('[data-move-crew], [data-reference-crew]');
if(reviewDraft){
  reviewDraft.hidden=false;
  const intent=find('[data-script-intent]');
  const writing=()=>intent?.value==='rewrite';
  if(intent){
    const toggle=()=>{
      find('[data-reading-text]').hidden=writing();
      find('[data-rewrite-text]').hidden=!writing();
    };
    intent.addEventListener('change',toggle);
    toggle();
  }
  const prepare=separate=>{
    const text=compose.elements.brief;
    const {question,moveCrew,referenceCrew}=reviewDraft.dataset;
    const custom=find('[data-use-piece]')?.checked;
    const box=find(writing()?'[data-rewrite-prompt]':'[data-piece-text]');
    let draft=custom?box.value.trim():question;
    const keep=find('[data-opening-terms]');
    if(keep?.value.trim()){
      const source=keep.dataset.source;
      const locked=custom&&draft===box.defaultValue&&lockedQuestion({source},draft,keep.value);
      if(!locked){
        find('[data-share-piece]').open=true;
        find('[data-piece-info]').textContent=!custom?'Check “Use this text” to include the first words or clear the protected phrases.':
          draft!==box.defaultValue?'Use the original request to protect words or clear the phrases to write your own.':
          'Choose up to three different words or phrases from the opening. Separate them with commas.';
        keep.focus();
        return;
      }
      draft=locked;
    }
    if(custom&&(!draft||draft.length>text.maxLength)){
      find('[data-share-piece]').open=true;
      find('[data-piece-info]').textContent='Keep this draft between 1 and '+text.maxLength+' characters. It has '+draft.length+'.';
      box.focus();
      return;
    }
    if(text.value||text.disabled||text.readOnly||draft.length>text.maxLength||compose.getAttribute('aria-busy')==='true'||
      team&&!team.forReview((moveCrew||referenceCrew).split(','),separate?undefined:reviewDraft.dataset.reviewLead)){
      notice(result,'Finish your current draft or clear its recipients first. Nothing changed.');
      text.focus();return;
    }
    text.value=draft;
    text.setSelectionRange(0,0);
    text.scrollTop=0;
    text.dispatchEvent(new Event('input',{bubbles:true}));
    if(!team)text.focus();
  };
  reviewDraft.onclick=()=>prepare(false);
  // These links prepare the same editable draft and require the same Send
  // action as the button. No submission, even in scoped YOLO mode.
  if(/^(?:workflow|redraft)\./u.test(compose.elements.studioWork?.value)&&
     (location.hash==='#handoff'||location.hash==='#independent')){
    const separate=location.hash==='#independent';
    history.replaceState(history.state,'',location.pathname+location.search+'#lc-chat');
    prepare(separate);
  }
}
let replayTrial;
let advice,review;
function bindAdvice(){
  advice=find('.lc-advice');
  review=find('[data-review-advice]');
  if(!advice)return;
  const offerTrial = suggestionTrial(root, {prepare:team.prepareTrial, video, player, notice,
    replay:(...args)=>replayTrial(...args)});
  // Snapshot the original shared handoff and permission mode at open. The
  // player, its mark and the owner's unsent message have their own state.
  posts.addEventListener('click', event => {
    const button = event.target.closest('[data-check-advice]');
    if (!button || review.getAttribute('aria-busy') === 'true') return;
    const row = button.closest('li');
    find('[data-advice-author]').textContent = row.querySelector('strong').textContent;
    if (review.getAttribute('action') !== button.dataset.checkAdvice) {
      review.reset();
      const passages = JSON.parse(button.dataset.passages);
      const quote = find('[data-advice-quote]');
      quote.replaceChildren(...passages.map((text, index) => {
        const part = document.createElement('p');
        part.textContent = (index + 1) + '. ' + text;
        return part;
      }));
      if (row.querySelector('.prose').textContent.length > Number(picker.dataset.length)) quote.append('… (excerpt)');
      for (const control of [review.elements.designChoice, review.elements.testChoice]) {
        control.replaceChildren(...passages.map((text, i) => new Option((i + 1) + '. ' + text, String(i + 1))));
      }
      review.elements.testChoice.selectedIndex = Math.min(1, passages.length - 1);
    }
    offerTrial?.(button, row.querySelector('strong').textContent);
    review.action = button.dataset.checkAdvice;
    review.elements.scopeId.value = button.dataset.scope;
    find('[data-review-send]').textContent = button.dataset.mode === 'yolo' ? 'Check · Scoped YOLO' : 'Draft check';
    notice(review.querySelector('[role="status"]'), '');
    advice.showModal();
  });
  find('[data-dismiss]').addEventListener('click', () => advice.close());
  advice.addEventListener('cancel', event => {
    if (review.getAttribute('aria-busy') === 'true') event.preventDefault();
  });
}

bindAdvice();

const focusDialog=find('[data-focus-review]');
const focusForm=find('[data-focus-form]');
const leadReview=focusDialog&&focusForm&&setupLeadReview({focusDialog,focusForm,base,posts});

let invite;
const more=find('[data-more-planning]');
const expand=find('[data-expand-plan]');
function offerLeads(chat,enabled){
  if(!more||!expand)return;
  const note=find('[data-meeting-hint]');
  more.hidden=enabled;
  note.hidden=!enabled;
  if(enabled){
    note.textContent=(chat.mode==='yolo'?'Scoped YOLO · Run studio leads or Run roundtable on a posted brief.':'Use Ask studio leads or Convene roundtable on a posted brief.')+
      ' Review the recipients again for any unsent question.';
  }else{
    expand.dataset.prior=chat.scopeId;
    expand.dataset.mode=chat.mode;
    expand.querySelector('[data-extra-mode]').textContent=chat.mode==='yolo'?
      'Scoped YOLO · Reviews can start when you request them.':'Mission approval · You approve each review before it starts.';
  }
}
if(more&&expand){
  const allow=expand.querySelector('[data-add-extra]');
  const status=expand.querySelector('[data-extra-status]'),close=expand.querySelector('[data-close-extra]');
  if(expand.dataset.prior)offerLeads({scopeId:expand.dataset.prior,mode:expand.dataset.mode},false);
  more.onclick=()=>{status.textContent='';expand.showModal();};
  close.onclick=()=>expand.close();
  expand.addEventListener('cancel',event=>{if(allow.disabled)event.preventDefault();});
  allow.onclick=async()=>{
    if(allow.disabled)return;
    allow.disabled=close.disabled=true;
    status.textContent='Checking planning permissions…';
    const mode=expand.dataset.mode;
    try{
      const response=await fetch(base+'/canvas/planning',{
        method:'POST',headers:{Accept:'application/json'},redirect:'error',
        body:new URLSearchParams({permission:'leads',mode,previous:expand.dataset.prior}),
        signal:AbortSignal.timeout(15000)
      });
      const reply=await response.json();
      if(!response.ok){
        status.textContent=reply.error||'Review the current permissions in Missions.';
        return;
      }
      await refresh(true);
      if(!previous?.chat?.leads||previous.chat.scopeId!==reply.scopeId||previous.chat.mode!==mode){
        status.textContent='Reopen Canvas to check the current permissions. Your unsent question is still here.';
        return;
      }
      expand.close();
      offerLeads(previous.chat,true);
      find('[data-address]').focus({preventScroll:true});
    }catch{
      status.textContent='Could not confirm setup. Keep your draft and check permissions in Missions.';
    }finally{allow.disabled=close.disabled=false;}
  };
}

const setup = find('[data-setup-plan]');
if (setup) {
  const link=find('[data-setup-chat]'),confirm=setup.querySelector('[data-allow-plan]');
  const cancel=setup.querySelector('[data-leave-plan]'),status=setup.querySelector('[data-plan-status]');
  const modes=setup.querySelector('fieldset');
  const leadership=setup.querySelector('[data-plan-leads]');
  const mode=()=>modes.querySelector(':checked').value;
  const setBusy=busy=>{leadership.disabled=modes.disabled=cancel.disabled=confirm.disabled=busy;};
  // The link remains a normal route to advanced setup without JavaScript.
  const start=document.createElement('button');
  start.type='button';start.textContent='Set up team chat';start.dataset.setupChat='';
  start.setAttribute('aria-haspopup','dialog');
  link.replaceWith(start);
  let current;
  const showSettings=chat=>{
    current=chat;
    modes.hidden=Boolean(chat);
    leadership.checked=false;
    setup.querySelector('[data-lead-option]').hidden=Boolean(chat);
    setup.querySelector('[data-plan-purpose]').hidden=Boolean(chat);
    setup.querySelector('[data-plan-limit]').hidden=Boolean(chat);
    status.textContent=chat?'Team chat is already set up for this project. No settings were changed here.':'';
    if(chat){
      confirm.textContent=chat.mode==='mission'?'Use existing mission approval':'Use existing Scoped YOLO';
      status.textContent+=chat.mode==='mission'?' You approve each mission.':' Planning can start when you send.';
    }else{
      modes.querySelector('[value=mission]').checked=true;
      modes.onchange();
    }
  };
  let afterPlanning;
  invite=callback=>{
    afterPlanning=callback;
    showSettings(previous?.chat);
    setup.showModal();
  };
  start.onclick=()=>invite();
  cancel.onclick=()=>{afterPlanning=null;setup.close();};
  setup.addEventListener('cancel',event=>{
    if(confirm.disabled)event.preventDefault();
    else afterPlanning=null;
  });
  modes.onchange=()=>{
    confirm.textContent=mode()==='mission'?'Enable planning with approval':'Enable Scoped YOLO for planning';
  };
  confirm.onclick=async()=>{
    if(confirm.disabled)return;
    const requested=current?.mode??mode();
    setBusy(true);
    status.textContent='Preparing team chat…';
    let chat=current;
    try{
      if(!chat){
        // Never serialize the composer into the permission request.
        const response=await fetch(base+'/canvas/planning',{
          method:'POST',headers:{Accept:'application/json'},redirect:'error',
          body:new URLSearchParams({permission:leadership.checked?'leads':'plan',mode:requested}),signal:AbortSignal.timeout(15000)
        });
        chat=await response.json();
        if(!response.ok){
          await refresh(true);
          if(previous?.chat)showSettings(previous.chat);
          else status.textContent=chat.error||'Check this project’s planning permissions.';
          return;
        }
      }
      await refresh(true);
      if(previous?.chat?.scopeId!==chat.scopeId||previous.chat.mode!==requested){
        if(previous?.chat)showSettings(previous.chat);
        else status.textContent='Check the current permissions in Missions before continuing. Your draft is still here.';
        return;
      }
    }catch{
      status.textContent='Could not confirm setup. Keep this draft and check permissions in Missions.';
      return;
    }finally{setBusy(false);}
    const tools=find('[data-canvas-team]');
    tools.replaceWith(tools.content);
    picker=find('.lc-picker');
    picker.dataset.scope=chat.scopeId;
    picker.dataset.mode=chat.mode;
    team=teamComposer(picker);
    bindAdvice();
    fieldGuide?.dispatchEvent(new CustomEvent('canvas-team',{detail:{limit:Number(picker.dataset.length)}}));
    setup.close();setup.remove();start.remove();
    const address=find('[data-address]');
    address.focus({preventScroll:true});
    const next=afterPlanning;
    afterPlanning=null;
    offerLeads(previous.chat,!!previous.chat.leads);
    if(next)next();else if(!previous.chat.leads)address.click();
  };
}

const initialPicker=picker??find('[data-canvas-team]')?.content.querySelector('.lc-picker');
if(initialPicker&&!initialPicker.dataset.savedOrder&&find('[data-empty]')&&
   !compose.querySelector('[name=referenceSet],[name=studioWork],[name=recordingEdit],[name=cameraMove]')){
  const box=compose.elements.brief;
  const report=message=>notice(result,message);
  const available=()=>{
    if(box.value||box.disabled||box.readOnly||compose.getAttribute('aria-busy')==='true'||!find('.lc-targets').hidden){
      report('Finish the current Canvas draft or clear its recipients first. Nothing changed.');
      return false;
    }
    if(team&&previous&&!previous.chat){
      report('Team chat changed. Check project permissions before choosing a crew.');
      return false;
    }
    return true;
  };
  askAboutTest=pitchCrew(root,{base,cap:Math.min(box.maxLength,Number(initialPicker.dataset.length)),available,notice:report,
    begin(crew,request,current,rehearsal){
      const launch=()=>{
        if(!current())return report('The brief changed. Choose a crew for the latest one.');
        if(!available())return;
        const roles=crew.members.map(member=>member.id);
        const people=roles.length?roles:[crew.leadId];
        if(find('.lc-thread').dataset.channel==='review')find('[data-channel=chat]').click();
        const copy=()=>{
          if(!current()){
            report('The brief changed. Choose a crew for the latest one.');
            return false;
          }
          if(!available())return false;
          box.value=request;
          rehearsalContext(rehearsal);
          box.dispatchEvent(new Event('input',{bubbles:true}));
          return true;
        };
        if(!team.forReview(people,roles.length>1?crew.leadId:undefined,['takeover','play'].includes(crew.key),rehearsal?copy:undefined))
          return report('Choose the crew directly on Canvas. Your message has not changed.');
        if(!rehearsal)copy();
      };
      if(!current())return report('The brief changed. Choose a crew for the latest one.');
      if(!available())return;
      if(team)launch();else invite(launch);
    }
  });
}

root.addEventListener('submit', async event => {
  const form = event.target;
  const finding = form === capture;
  const brief = form === compose;
  const version = form.matches('[data-working-choice]');
  const proposal = form.matches('[data-proposal]');
  const checking = form === review;
  const trial = form.matches('[data-trial]');
  const reviewCrew = form.matches('[data-crew-form]');
  const saveTest = form.matches('[data-save-test]');
  const change = form.matches('[data-crew-change]');
  const shareTest = form.matches('[data-share-test]');
  const prepareTest = form.matches('[data-prepare-test]');
  const direction = form.matches('[data-replay-edit], [data-replay-craft], [data-replay-alternative]');
  const local = trial || checking || direction || reviewCrew || saveTest || change || shareTest || prepareTest;
  const focused=form===focusForm;
  if (!finding && !brief && !version && !proposal && !local && !focused && !form.matches('[data-leads]')) return;
  event.preventDefault();
  if (form.getAttribute('aria-busy') === 'true') return;
  if(form.matches('[data-leads]')&&leadReview?.intercept(form,event.submitter))return;
  const output = local || focused ? form.querySelector('[role="status"]') : version ? find('[data-working-status]') : finding ? feedback : result;
  const draft = saveTest && find('[data-crew-change] textarea');
  if (draft && (draft.value.trim() || draft.disabled)) {
    notice(output, 'Save or clear your direction for the previous attempt first.');
    draft.closest('details').open = true;
    draft.focus();
    return;
  }
  if (draft) draft.readOnly = true;
  if (finding && find('[data-capture]')?.disabled) {
    notice(output, 'Wait for the requested frame before saving.');
    return;
  }
  const fields = new FormData(form, event.submitter);
  if (focused) {
    if (!leadReview.include(fields)) return;
    find('[data-leave-review]').disabled=true;
  }
  if (brief && team?.focusReview()) return;
  if (brief) team?.include(fields);
  const firstPreview=brief&&event.submitter?.dataset.postPreview;
  if(firstPreview&&(!starter?.canPost(fields)||firstLook))
    return notice(output,'Only a new project brief can start this preview. Check the draft and recipients first.');
  if(brief&&firstLook){
    if(!fields.has('askTeam')){
      if(draft)draft.readOnly=false;
      return notice(output,'Choose the team for this rehearsal or clear the text to start another question.');
    }
    fields.set('firstLook',firstLook);
  }
  const controls = Array.from(form.elements).filter(el => !el.disabled);
  form.setAttribute('aria-busy', 'true');
  controls.forEach(el => { el.disabled = true; });
  notice(output, 'Saving…');
  try {
    const response = await fetch(form.action, {
      method: 'POST', headers: { Accept: 'application/json',
        ...(direction && { 'X-Canvas-Followup': fields.get('fromMission'),
          ...(comparison && { 'X-Canvas-Comparison': comparison, 'X-Canvas-Revision': root.dataset.revision }) }) }, redirect: 'error',
      body: finding ? fields : new URLSearchParams(fields), signal: AbortSignal.timeout(45000)
    });
    const data = await response.json();
    if (!response.ok) {
      if(data.reviewModels)leadReview?.changed();
      notice(output, data.error || 'Could not save this change.');
      if ((reviewCrew || shareTest || trial && ['recheck', 'discuss'].includes(fields.get('intent'))) && response.status === 409) {
        if (running) await running;
        await refresh();
        const scope = previous?.chat;
        if (scope?.scopeId !== fields.get('scopeId')) {
          const choose = form.querySelector('[data-recheck-scope]');
          choose.hidden = !scope?.compare;
          notice(output, 'Planning permissions changed. Your message is still here.', '/missions?agents=1#scope', 'Review permissions ↗');
          if (scope?.compare) {
            // A feed refresh must never switch an unsent draft to automatic mode.
            const ready = scope.mode === 'yolo';
            choose.textContent = ready ? (reviewCrew || comparison ? 'Use Scoped YOLO for this question' : 'Use Scoped YOLO for this follow-up') : 'Use approval before replies';
            choose.onclick = () => {
              form.elements.scopeId.value = scope.scopeId;
              form.querySelector('[type=submit]').textContent = ready ? 'Ask the team · Scoped YOLO'
                : shareTest ? 'Draft result discussion' : reviewCrew ? 'Draft team review' : comparison ? 'Draft team discussion' : 'Draft a team follow-up';
              choose.hidden = true;
              notice(output, ready ? 'Sending will start the team automatically.' : 'Sending will create a draft for your approval.');
            };
          }
        }
      } else if (brief && fields.has('checkInTask') && response.status === 409) {
        await refresh();
        if (previous?.chat?.scopeId !== fields.get('scopeId')) {
          const action = find('[data-saved-check]') ? 'Choose Clear and then Resume check-in.' :
            'Choose Report what I noticed again.';
          notice(output, 'Permissions changed. ' + action + ' Your text is still here.',
            '/missions?agents=1#scope', 'Review permissions ↗');
        }
      } else if (brief && fields.has('askTeam') && response.status === 409) {
        if (data.teamModels) team.reviewModels(data.teamModels);
        if (running) await running;
        await refresh();
        if (previous?.chat?.scopeId !== fields.get('scopeId')) notice(output, previous?.chat
          ? 'Permissions changed. Choose Change team to review the new mode.' : 'Check Plan for Local specialist conversations.',
        '/missions?agents=1#scope', 'Review permissions ↗');
      }
      if (version || checking) refresh();
      return;
    }
    if (brief || finding) {
      form.reset();
      form.elements.id.value = data.nextId;
    }
    if (direction) {
      form.elements.brief.readOnly = true;
      form.querySelector('[type=submit]').hidden = true;
      notice(output, 'Direction saved.', data.url.slice(base.length), 'Continue with this edit ↗');
      output.querySelector('a').focus({ preventScroll: true });
    } else if (change) {
      form.reset();
      form.elements.requestId.value = data.nextId;
      if (running) await running;
      const panel = form.closest('[data-crew-result]').querySelector('[data-crew-directions]');
      showDirections(panel, data.directions);
      notice(output, 'Direction saved in project chat. The original stays intact.');
      if (form.contains(document.activeElement) || document.activeElement === document.body) {
        form.closest('details').open = false;
        panel.querySelector(`[data-saved-note="${data.id}"]`)?.focus();
      }
    } else if (saveTest) {
      const saved = find('[data-test-reports]');
      saved.innerHTML = data.reports;
      history.replaceState(null, '', data.url);
      form.reset();
      form.elements.requestId.value = data.nextId;
      notice(output, 'Saved privately. No message sent.');
      if (form.contains(document.activeElement) || document.activeElement === document.body) saved.querySelector('h3').focus();
      tag = undefined;
    } else if (reviewCrew || shareTest) {
      if (reviewCrew) {
        form.elements.requestId.value = data.nextId;
        form.elements.question.value = '';
      }
      form.querySelector('[data-recheck-scope]').hidden = true;
      const ready = data.mode === 'yolo';
      notice(output, ready ? 'Review queued under Scoped YOLO.' : 'Approve the draft to start the review.',
        '/missions/' + data.id, ready ? 'Open review ↗' : 'Review mission ↗');
      output.dataset.crewReceipt = data.id;
      output.dataset.sentState = ready ? 'ready' : 'draft';
    } else if (trial) {
      form.reset();
      form.elements.requestId.value = data.nextId;
      if (data.observations) {
        const notes = find('[data-check-notes]');
        notes.querySelector('p').textContent = data.observations.slice(data.observations.indexOf('\n') + 1);
        notes.hidden = false;
        const link = find('[data-check-discussion]');
        link.href = base + '/missions/' + data.id;
        link.hidden = false;
        for (const source of root.querySelectorAll('[data-check-observation]')) source.value = data.id;
      }
      if (['recheck', 'discuss'].includes(fields.get('intent'))) {
        trackReply(data);
        const link = find('[data-recheck-latest]');
        if (link) {
          link.href = base + '/missions/' + data.id;
          link.hidden = false;
        }
        form.querySelector('[data-recheck-scope]').hidden = true;
        const ready = data.mode === 'yolo';
        notice(output, ready ? 'Team queued under Scoped YOLO.' :
          (comparison ? 'Discussion' : 'Follow-up') + ' drafted. Review it before the team starts.',
          '/missions/' + data.id, ready ? 'Open mission ↗' : 'Review draft ↗');
        output.dataset.recheckNotice = data.id;
      } else notice(output, fields.get('intent') === 'replay' ? 'Replay drafted. Return here from the completed mission for the result.' :
        'Observations saved. Start the team when ready.', '/missions/' + data.id, 'Review draft ↗');
    } else if (checking) {
      review.reset();
      review.removeAttribute('action');
      review.elements.requestId.value = data.nextId;
      advice.close();
      const ready = data.mode === 'yolo';
      notice(result, ready ? 'Advice check queued under Scoped YOLO.' : 'Advice check drafted.',
        '/missions/' + data.id, ready ? 'Open mission ↗' : 'Review mission ↗');
    } else if (brief) {
      if (mark) clearMark();
      team?.clear();
      if(firstLook)rehearsalContext();
      if (fields.has('checkInTask')) {
        if (find('[data-saved-check]')) find('[data-saved-check]').hidden = true;
        const ready = data.mode === 'yolo';
        notice(output, ready ? 'Observation saved. Team queued.' : 'Observation saved. Approve the follow-up to hear from the team.',
          '/missions/' + data.id, ready ? 'Open follow-up ↗' : 'Review follow-up ↗');
      } else if (fields.has('askTeam')) {
        const ready = data.mode === 'yolo';
        notice(output, ready ? 'Team queued under Scoped YOLO.' : 'Question drafted. Approve it to start replies.',
          '/missions/' + data.id, ready ? 'Open mission ↗' : 'Review mission ↗');
        output.dataset.question = data.id;
        output.dataset.recommendation = String(fields.has('suggestCrew'));
        output.dataset.sentState = ready ? 'ready' : 'draft';
      } else if (fields.get('standalone') === 'yes') notice(output, 'New brief saved.', '/prototype/' + data.id, 'Build prototype ↗');
      else if (data.revise) notice(output, 'Note saved.', '/prototype/' + data.id, 'Revise this game ↗');
      else if (data.recut) notice(output, 'Note saved.', '/content?note=' + data.id, 'Revise this moment ↗');
      else notice(output, 'Posted to the project conversation.');
    } else if (version) {
      output.dataset.saved = data.key;
      notice(output, data.pinned ? 'Working version saved.' : 'Canvas will follow the newest revision.');
      if (running) await running;
    } else if (finding) {
      notice(output, 'Finding saved.', '/workbench/' + data.id, 'Open finding ↗');
    } else if (prepareTest) {
      notice(output, 'Plan ready.', '/canvas?try=' + data.id, 'Try on Canvas ↗');
      if (running) await running;
    } else if (proposal) {
      notice(output, data.existing ? 'This option already has a mission.' : 'Mission drafted for review.', '/missions/' + data.id, 'Open mission ↗');
      if (running) await running;
    } else {
      const ready = data.mode === 'yolo';
      if (focused) leadReview.finish();
      notice(focused ? result : output, ready ? 'Queued under Scoped YOLO.' : 'Mission drafted.', '/missions/' + data.id,
        ready ? 'Open mission ↗' : 'Review mission ↗');
    }
    if (direction && running) await running;
    if(firstPreview){
      await refresh(true);
      const opened=starter.rehearse(data.id,firstPreview);
      if(!opened) notice(output,'Brief saved. Reopen the latest brief to try a rehearsal.');
    }else refresh(brief || checking || trial || saveTest || change || shareTest || prepareTest);
  } catch {
    notice(output, 'Save unconfirmed. Check your connection and project history before retrying.');
  } finally {
    controls.forEach(el => { el.disabled = false; });
    if (draft) draft.readOnly = false;
    form.removeAttribute('aria-busy');
    if (focused) {
      find('[data-leave-review]').disabled=false;
      if(leadReview.waiting())find('[data-submit-review]').disabled=true;
    }
    if (brief && !firstPreview && !team?.focusReview()) compose.elements.brief.focus({ preventScroll: true });
  }
});

const practice = find('[data-practice]');
const practiceStatus = find('[data-practice-status]');
find('[data-move-notes]')?.addEventListener('click', () => {
  const message = find('.lc-recheck [data-trial] [name=message]');
  if (message.disabled) return notice(practiceStatus, 'Wait for the current report to finish sending.');
  const notes = [...practice.querySelectorAll('[data-practice-note]')].filter(note => note.value.trim());
  if (!notes.length) return notice(practiceStatus, 'Write an observation first.');
  const report = [message.value, ...notes.map(note => note.dataset.practiceNote + ' · ' + note.value.trim())]
    .filter(Boolean).join('\n');
  if (report.length > message.maxLength) {
    return notice(practiceStatus, 'Shorten your notes or report by ' + (report.length - message.maxLength) + ' characters. Both drafts are unchanged.');
  }
  message.value = report;
  for (const note of notes) note.value = '';
  notice(practiceStatus, 'Moved into your draft. Review it before sending.');
  message.focus();
  message.setSelectionRange(report.length, report.length);
});
find('[data-practice-player]')?.addEventListener('click', () => {
  player.focus({ preventScroll: true });
  player.scrollIntoView({ block: 'nearest' });
});

function clearMark() {
  compose.elements.positionMs.value = '';
  mark.textContent = 'Mark time';
}
if (video) {
  const sourceNotes = find('[data-screening-notes]');
  if (sourceNotes?.dataset.count) {
    const frames = Number(sourceNotes.dataset.count), fps = Number(sourceNotes.dataset.rate);
    const path = sourceNotes.href;
    const update = () => {
      const ready = video.paused && !video.seeking && video.readyState>=2 && !video.error;
      const frame = Math.max(0, Math.min(frames-1, pictureFrame(video.currentTime, fps)));
      sourceNotes.href = ready ? path+'#frame-'+frame : path;
      sourceNotes.textContent = ready ? 'Frame notes at '+(frame/fps).toFixed(2)+' s ↗' : 'Frame notes ↗';
    };
    for (const event of ['seeking','seeked','play','pause','error','ended','loadeddata','canplay']) video.addEventListener(event, update);
    update();
  }
  const fill = find('[data-question-from-pin]');
  if (fill) {
    const input = fill.form.elements.question, prompt = find('[data-screening-question]').textContent;
    const next = () => (input.value ? input.value+'\n' : '')+prompt;
    const update = () => {fill.disabled = input.value.includes(prompt) || next().length > input.maxLength;};
    fill.hidden = false;
    fill.addEventListener('click', () => {
      input.value = next();
      input.dispatchEvent(new Event('input', {bubbles:true}));
      input.focus();
    });
    input.addEventListener('input', update);
    update();
  }
  if (crewTime) {
    crewTime.hidden = false;
    crewTime.addEventListener('click', () => {
      const field = crewTime.form.elements.positionMs;
      if (field.value) {
        field.value = '';
        crewTime.textContent = 'Use playback time';
      } else {
        const ms = Math.round(video.currentTime * 1000);
        field.value = String(ms);
        crewTime.textContent = 'Remove time · ' + (ms / 1000).toFixed(3) + ' s';
      }
    });
  }
  // Only undo a mute this exercise applied. An already silent player stays
  // silent and any volume or mute changes the creator makes take precedence.
  let temporaryMute = false, stopAt;
  let playback = 0;
  const picture = find('[data-restore-picture]');
  function restorePicture() {
    if (picture && !picture.hidden) {
      if (document.activeElement === picture) video.focus({ preventScroll: true });
      picture.hidden = true;
    }
  }
  picture?.addEventListener('click', restorePicture);
  function restoreMix() {
    stopAt = undefined;
    restorePicture();
    if (temporaryMute) video.muted = false;
    temporaryMute = false;
  }
  video.addEventListener('volumechange', () => { if (!video.muted) temporaryMute = false; });
  video.addEventListener('pause', () => { if (video.paused) restoreMix(); });
  video.addEventListener('ended', restoreMix);
  video.addEventListener('error', restoreMix);
  video.addEventListener('timeupdate', () => {
    if (stopAt !== undefined && !video.seeking && video.currentTime >= stopAt) video.pause();
  });
  async function replayVideo(time, mode, status, end) {
    const attempt = ++playback;
    restoreMix();
    if ((mode === 'mix' || mode === 'listen') && (video.muted || !video.volume)) {
      return notice(status, 'Turn on sound in the video player first.');
    }
    try {
      video.currentTime = time;
      stopAt = end;
      if (mode === 'listen' && picture) picture.hidden = false;
      if (mode === 'muted' && !video.muted) {
        temporaryMute = true;
        video.muted = true;
      }
      if (status === practiceStatus) {
        notice(status, '');
        video.scrollIntoView({ block: 'nearest' });
      }
      await video.play();
    } catch (error) {
      if (attempt !== playback || (error.name === 'AbortError' && video.paused)) return;
      restoreMix();
      notice(status, 'Press play on the video to continue.');
    }
  }
  replayTrial = replayVideo;
  for (const button of root.querySelectorAll('[data-render-cue]')) {
    button.addEventListener('click', () => {
      const time = Number(button.dataset.renderCue) / 1000;
      if (!video.readyState || !(time >= 0 && time < video.duration)) {
        return notice(feedback, 'Check that the video and scheduled cue are available.');
      }
      // The creator's review mark and any unsent note keep their own positions.
      replayVideo(time, 'replay', feedback);
    });
  }
  for (const button of root.querySelectorAll('[data-replay-moment], [data-practice-play]')) {
    button.addEventListener('click', () => {
      const time = Number(video.dataset.seek || 0) / 1000;
      const mode = button.dataset.practicePlay;
      const status = mode ? practiceStatus : feedback;
      if (!video.readyState || time > video.duration + .001) return notice(status, 'Check that the video and marked time are available.');
      replayVideo(Math.max(0, time - 1), mode, status);
    });
  }
  const seek = () => {
    if (!video.dataset.seek) return;
    const time = Number(video.dataset.seek) / 1000;
    if (time > video.duration + .001) notice(feedback, 'This note is beyond the end of the footage.');
    else video.currentTime = time;
  };
  if (video.readyState) seek();
  else video.addEventListener('loadedmetadata', seek, { once: true });
  video.addEventListener('error', () => notice(feedback, 'Could not load the saved video. Check its source on the revision.'));
  mark.addEventListener('click', () => {
    if (compose.elements.positionMs.value) return clearMark();
    if (!video.readyState || video.seeking) return notice(result, 'Wait for the video position to load.');
    video.pause();
    const ms = Math.round(video.currentTime * 1000);
    compose.elements.positionMs.value = ms;
    mark.textContent = 'Clear ' + (ms / 1000).toFixed(3) + ' s';
    compose.elements.brief.focus();
  });
}
if (player) {
  const restarts = root.querySelectorAll('[data-restart], [data-practice-restart]');
  async function restartPlayer(event) {
    const status = event.currentTarget.hasAttribute('data-practice-restart') ? practiceStatus : feedback;
    for (const button of restarts) button.disabled = true;
    try {
      const response = await fetch(base + '/canvas/restart', { method: 'POST', headers: { Accept: 'application/json' },
        body: new URLSearchParams({ revisionId: root.dataset.revision }), redirect: 'error', signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error();
      player.src = (await response.json()).src;
      player.focus();
      notice(status, '');
    } catch {
      notice(status, 'Unable to restart. Check your connection or sign in again.');
    } finally {
      for (const button of restarts) button.disabled = false;
    }
  }
  for (const button of restarts) button.addEventListener('click', restartPlayer);
  const expand = find('[data-expand]');
  expand.hidden = !document.fullscreenEnabled;
  expand.addEventListener('click', () => player.requestFullscreen()
    .catch(() => notice(feedback, 'Full screen is unavailable in this browser.')));
}
window.addEventListener('beforeunload', event => {
  const draft = [...root.querySelectorAll('.lc-recheck textarea, .lc-try textarea')]
    .some(text => !text.readOnly && text.value !== text.defaultValue);
  if (draft || compose.elements.brief.value || capture && (capture.elements.title.value || capture.elements.observed.value ||
      capture.elements.expected.value || capture.elements.image.files.length)) {
    event.preventDefault();
    event.returnValue = true;
  }
});
