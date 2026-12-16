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
