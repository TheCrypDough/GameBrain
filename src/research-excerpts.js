// A link from the Studio team goes directly to the study, leaving its
// opening tab and any unsent planning brief untouched.
if (location.hash === '#research') {
  const study = document.getElementById('research');
  if (study && !study.open) {
    study.open = true;
    study.scrollIntoView();
  }
}

// Only the local draft changes. A suggested exercise is not evidence of a run.
for (const add of document.querySelectorAll('[data-control-question]')) {
  const panel = add.closest('[data-control-reference]');
  const trial = panel.querySelector('[data-control-trial]').textContent;
  const notice = panel.querySelector('[data-control-status]');
  const question = add.form.elements.namedItem('problem');
  add.onclick = () => {
    if (question.value.includes(trial)) {
      notice.textContent = 'The question already includes this test.';
      return;
    }
    const next = [question.value, 'Proposed test · ' + trial].filter(Boolean).join('\n');
    if (next.length > question.maxLength) {
      notice.textContent = 'Shorten the question to fit the test. Your question is intact.';
      return;
    }
    question.value = next;
    notice.textContent = 'Added to the question. Include what you observed separately.';
  };
}

// Check a fixed publisher feed only when asked. Keep the creator's target and
// source notes intact. Plain text enters a study only after a second choice.
for (const panel of document.querySelectorAll('[data-delivery-guide]')) {
  const focus=panel.querySelector('[name=deliveryCheck]');
  const showChecks=()=>{
    for (const row of panel.querySelectorAll('[data-check-key]')) {
      row.hidden=Boolean(focus.value && row.dataset.checkKey!==focus.value);
    }
  };
  focus.addEventListener('change',showChecks);
  window.addEventListener('pageshow',showChecks);
  showChecks();
}

const invite=document.querySelector('#research select[name=delivery]');
if (invite) {
  const showChoice=()=>{
    for (const panel of invite.form.querySelectorAll('[data-delivery-guide]')) {
      panel.hidden=panel.dataset.deliveryGuide!==invite.value;
      panel.querySelector('[name=deliveryCheck]').disabled=panel.hidden;
    }
  };
  invite.addEventListener('change',showChoice);
  window.addEventListener('pageshow',showChoice);
  showChoice();
}

for (const search of document.querySelectorAll('[data-release-check], [data-read-timing], [data-read-control], [data-read-delivery]')) {
  const reference = search.dataset.readTiming ?? search.dataset.readControl ?? search.dataset.readDelivery;
  const block = search.closest('[data-public-release], [data-timing-reference], [data-guide-page]');
  const notice = block.querySelector('[role=status]');
  const link = block.querySelector('[data-release-link]');
  const add = block.querySelector('[data-add-release], [data-add-timing], [data-add-control], [data-add-delivery]');
  const form = search.form;
  const docs = form.elements.namedItem('docs');
  let citation = '';
  search.onclick = async () => {
    search.disabled = true;
    add.hidden = true;
    if (link) {
      link.hidden = true;
      link.removeAttribute('href');
    }
    citation = '';
    notice.textContent = reference ? 'Reading the publisher’s reference…' : 'Checking the publisher’s release list…';
    try {
      const response = await fetch(reference ?? search.dataset.releaseCheck, { method: 'POST', redirect: 'error',
        body: new URLSearchParams({ scopeId: form.elements.namedItem('scopeId').value }) });
      if (!response.ok) throw new Error();
      const { label, source, published, checked, fact } = await response.json();
      if (reference) {
        if (!fact || !label || !checked || block.querySelector('a').href !== source) throw new Error();
        citation = label + ' · checked ' + checked + '\n' + source + '\n' + fact;
        notice.textContent = fact + ' Checked ' + checked + '.';
        add.hidden = false;
        return;
      }
      const date = 'published ' + published;
      link.href = source;
      link.textContent = label + ' ↗';
      citation = label + ' · ' + date + '\n' + source;
      add.hidden = link.hidden = false;
      notice.textContent = 'Release ' + date + '. Confirm your project version separately.';
    } catch {
      notice.textContent = reference ? 'Couldn’t confirm this reference. Open the page or paste your own source.'
        : 'Couldn’t check this release. Open the release page or paste your own notes.';
    } finally {
      search.disabled = false;
    }
  };
  add.onclick = () => {
    if (!citation) return;
    if (docs.value.includes(citation)) {
      notice.textContent = reference ? 'That note is already included.' : 'That release is already in your notes.';
      return;
    }
    const next = [docs.value, citation].filter(Boolean).join('\n');
    if (next.length > docs.maxLength) {
      notice.textContent = reference ? 'Shorten your notes to fit the reference. Your text is intact.'
        : 'Shorten your existing notes to fit the release. All your text is intact.';
      return;
    }
    docs.value = next;
    notice.textContent = reference ? 'Added to the source notes. Review before sending to your team.'
      : 'Source added. Include details about the issue so the team can check the behavior.';
    docs.focus();
  };
}

// Lookups use a separate request. Only text the creator adds to the
// ordinary source notes is submitted as part of the research mission.
for (const panel of document.querySelectorAll('[data-tracker]')) {
  const find = key => panel.querySelector('[data-' + key + ']');
  const source = find('issue-source');
  const form = source.form;
  const repoNote = find('issue-repo');
  const keywords = find('keywords');
  const issue = find('number');
  const results = find('issue-results');
  const matches = results.querySelector('select');
  const content = find('issue-discussion');
  const posts = find('issue-post');
  const excerpt = find('issue-text');
  const link = find('issue-link');
  const status = panel.querySelector('[role=status]');
  const buttons = [find('issue-search'),find('issue-read')];
  let request = 0;
  let current;
  const reset = (keepList = false) => {
    request++;
    current = undefined;
    content.hidden = true;
    link.removeAttribute('href');
    excerpt.value = '';
    if (!keepList) {
      results.hidden = true;
      matches.replaceChildren();
    }
    status.textContent = '';
    for (const button of buttons) button.disabled = false;
  };
  const selectSource = () => {
    reset();
    issue.value = '';
    const note = source.selectedOptions[0].dataset.note;
    repoNote.hidden = !note;
    repoNote.querySelector('p').textContent = note ?? '';
  };
  function include(field, note) {
    const target = form.elements.namedItem(field);
    if (!note || target.value.includes(note)) {
      status.textContent = 'This note is already included.';
      return;
    }
    const next = [target.value,note].filter(Boolean).join('\n');
    if (next.length > target.maxLength) {
      status.textContent = 'Shorten the text by ' + (next.length - target.maxLength) + ' characters. The existing notes are intact.';
      return;
    }
    target.value = next;
    status.textContent = 'Added to the source notes. Review before submitting.';
    target.focus();
  }
  const cut = find('issue-cut');
  const version = form.elements.namedItem('version');
  const target = form.elements.namedItem('target');
  function compareTarget() {
    const setup = [version.value.trim(),target.value.trim()].filter(Boolean).join(' · ');
    find('issue-target').textContent = (setup ? 'Compare with your target · ' + setup + '. ' : 'Check the reported version and platform. ') +
      'A closed report alone cannot confirm a fix.';
  }
  for (const field of [version,target]) field.addEventListener('input', compareTarget);
  function showPost() {
    const post = current.posts[posts.selectedIndex];
    link.href = post.source;
    excerpt.value = post.text;
    cut.hidden = post.text.length <= 450;
    compareTarget();
    status.textContent = 'Preview includes up to 2,400 characters per post from the report and first 12 replies.';
  }
  async function read(search) {
    reset(!search);
    if (search) issue.value = '';
    const value = (search ? keywords : issue).value.trim();
    if (search ? !value : !/^[1-9]\d{0,8}$/u.test(value)) {
      status.textContent = search ? 'Enter public search keywords.' : 'Enter an issue number or choose a matching report.';
      return;
    }
    const turn = request;
    status.textContent = search ? 'Finding public reports…' : 'Reading the public discussion…';
    for (const button of buttons) button.disabled = true;
    try {
      const response = await fetch(panel.dataset.tracker + (search ? '/issues' : '/discussion'), {
        method:'POST', redirect:'error', body:new URLSearchParams({ scopeId:form.elements.namedItem('scopeId').value,
          tracker:source.value, [search ? 'keywords' : 'number']:value })
      });
      if (turn !== request) return;
      if (!response.ok) {
        status.textContent = response.status === 429 ? 'GitHub paused public requests. Try later or paste a source.'
          : response.status === 409 ? 'Reopen the specialist and choose the current source.'
          : response.status === 400 ? 'Use plain keywords or an issue number. Leave out links and operators.'
          : 'No discussion available. Check GitHub or paste your own excerpt.';
        return;
      }
      const data = await response.json();
      if (turn !== request) return;
      if (search) {
        for (const item of data.issues) matches.add(new Option('#' + item.number + ' · ' + item.state + ' · ' + item.title, String(item.number)));
        results.hidden = !matches.length;
        issue.value = matches.value;
        status.textContent = matches.length ? (data.partial ? 'Showing a selection of matching issues. ' : '') +
          'Choose a report and read its discussion.' : 'No public issue found. Try a different term.';
      } else {
        current = data;
        find('issue-title').textContent = '#' + data.number + ' · ' + data.title + ' · ' + data.state + ' · updated ' + data.updated;
        posts.replaceChildren(...data.posts.map((post,i)=>new Option((i+1) + ' · ' + post.label + ' · ' + post.date,String(i))));
        content.hidden = false;
        showPost();
      }
    } catch {
      if (request === turn) status.textContent = 'Could not read GitHub. Check the source or enter an excerpt manually.';
    } finally {
      if (request === turn) for (const button of buttons) button.disabled = false;
    }
  }
  source.onchange = selectSource;
  selectSource();
  matches.onchange = () => { reset(true); issue.value = matches.value; };
  issue.oninput = () => { reset(true); matches.value = issue.value.trim(); };
  keywords.oninput = () => { reset(); issue.value = ''; };
  buttons[0].onclick = () => read(true);
  buttons[1].onclick = () => read(false);
  for (const field of [issue,keywords]) field.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    if (!event.repeat && !buttons[0].disabled) void read(field === keywords);
  });
  posts.onchange = showPost;
  cut.onclick = () => {
    excerpt.value = excerpt.value.slice(0,450).replace(/[\uD800-\uDBFF]$/u,'').trimEnd() + '…';
    cut.hidden = true;
    excerpt.focus();
    status.textContent = 'Check the shortened passage. Switch posts to see the original text again.';
  };
  excerpt.oninput = () => { cut.hidden = excerpt.value.length <= 450; };
  repoNote.querySelector('button').onclick = () => include('repository',source.selectedOptions[0].dataset.note);
  find('issue-add').onclick = () => {
    const post = current?.posts[posts.selectedIndex];
    if (!post || !excerpt.value.trim()) {
      status.textContent = 'Select a post and keep the part you want the team to read.';
      return;
    }
    const start = excerpt.selectionStart;
    const end = excerpt.selectionEnd;
    const text = (end > start ? excerpt.value.slice(start,end) : excerpt.value).trim();
    if (!text) {
      status.textContent = 'Select a passage with some text.';
      return;
    }
    include('forum',post.source + '\n' + post.label + ' · updated ' + post.date + ' · ' + current.state + '\n' + text);
  };
}

// Extract public thread text on this device. The file input has no name.
// The creator chooses and can edit the excerpt before sending it to a mission.
function threadText(data, reddit) {
  const parts = [];
  const add = text => {
    if (typeof text === 'string' && text.trim() && !['[removed]', '[deleted]'].includes(text.trim())) {
      parts.push(text.trim());
    }
  };
  if (reddit) {
    const queue = Array.isArray(data) ? [...data] : [data];
    for (let i = 0; i < queue.length && parts.length < 80; i++) {
      const item = queue[i];
      if (item?.kind === 'Listing' && Array.isArray(item.data?.children)) {
        for (const child of item.data.children) queue.push(child);
      } else if (item?.kind === 't3') add(item.data?.selftext || item.data?.title);
      else if (item?.kind === 't1') {
        add(item.data?.body);
        if (item.data?.replies) queue.push(item.data.replies);
      }
    }
  } else if (Array.isArray(data?.post_stream?.posts)) {
    for (const post of data.post_stream.posts.slice(0, 80)) {
      // Discourse exports may include cooked HTML. Never insert it into the page.
      add(post?.raw || (typeof post?.cooked === 'string' && post.cooked.replace(/<[^<>]*>/gu, ' ').replace(/\s+/gu, ' ')));
    }
  }
  return parts;
}

for (const input of document.querySelectorAll('[data-thread]')) {
  const target = input.form.elements.namedItem(input.dataset.thread);
  const output = input.closest('details').querySelector('[role=status]');
  const choices = input.closest('details').querySelector('select');
  const use = input.closest('details').querySelector('[data-excerpt]');
  const load = input.closest('details').querySelector('[data-fetch-topic]');
  let items = [];
  let serial = 0;
  async function read(fetchTopic) {
    const turn = ++serial;
    choices.replaceChildren();
    choices.hidden = use.hidden = true;
    output.textContent = 'Reading thread…';
    try {
      let parts;
      if (fetchTopic) {
        load.disabled = true;
        const topic = input.closest('details').querySelector('[data-topic]').value.trim();
        const response = await fetch(load.dataset.fetchTopic, { method: 'POST', body: new URLSearchParams({ topic }), redirect: 'error' });
        if (!response.ok) throw new Error();
        parts = (await response.json()).posts;
      } else {
        const file = input.files[0];
        if (!file || file.size > 1024 * 1024) throw new Error();
        parts = threadText(JSON.parse(await file.text()), input.dataset.thread === 'reddit');
      }
      if (turn !== serial) return;
      if (!parts.length) throw new Error();
      items = parts;
      items.forEach((part, i) => choices.add(new Option((i + 1) + ' · ' + part.slice(0, 80), String(i))));
      choices.hidden = use.hidden = false;
      output.textContent = 'Choose a post. Only the text you add below goes to the team.';
    } catch {
      if (turn === serial) output.textContent = fetchTopic ? 'Check the topic number or paste a public excerpt below.' :
        'Use a matching JSON thread up to 1 MiB or paste an excerpt below.';
    } finally {
      if (fetchTopic) load.disabled = false;
    }
  }
  input.onchange = () => read(false);
  if (load) load.onclick = () => read(true);
  use.onclick = () => {
    const text = items[choices.selectedIndex];
    if (!text) return;
    const next = [target.value, text].filter(Boolean).join('\n');
    if (next.length > target.maxLength && target.value) {
      output.textContent = 'Shorten the current excerpt first. Your text is intact.';
      return;
    }
    target.value = next.slice(0, target.maxLength).replace(/[\uD800-\uDBFF]$/u, '');
    output.textContent = (next.length > target.maxLength ? 'Excerpt shortened. ' : '') + 'Check the text and remove personal details.';
    target.focus();
  };
}
