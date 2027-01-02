// The book only changes checkboxes. The outer dialog owns the unsent draft.
export function canvasCrewBook(picker, book, base, members, choose) {
  const field = book.querySelector('input');
  const status = book.querySelector('[data-book-status]');
  const results = book.querySelector('[data-book-items]');
  const more = book.querySelector('[data-book-more]');
  const byId = new Map(members.map(input => [input.dataset.member,input]));
  const limit = Number(picker.dataset.limit);
  let delay, pending, before;

  function row({title,version,date,people}) {
    const item = document.createElement('details');
    const summary = document.createElement('summary');
    const subtitle = document.createElement('small');
    const roles = people.map(id => byId.get(id));
    summary.textContent = title;
    subtitle.textContent = people.length + (people.length===1?' person':' people') + ' · ' + date + ' · #' + version;
    summary.append(subtitle);
    item.append(summary);
    item.addEventListener('toggle', () => {
      if (!item.open || item.childElementCount>1) return;
      if (!roles.length || roles.some(input=>!input) || new Set(roles).size!==roles.length) {
        item.append('A role has changed. Check this crew in Workspace.');
        return;
      }
      const groups = new Map();
      for (const input of roles) {
        const key = input.closest('section').querySelector('h3').textContent;
        if (!groups.has(key)) groups.set(key,[]);
        groups.get(key).push(input);
      }
      const subset = document.createElement('select');
      subset.setAttribute('aria-label','People to bring in from ' + title);
      const options = [];
      function add(label, entries) {
        subset.add(new Option(label+' · '+entries.length,String(options.length)));
        options.push(entries);
      }
      add('Whole crew',roles);
      const leads = roles.filter(input=>input.dataset.group);
      if (leads.length && leads.length!==roles.length) add('Leads only',leads);
      if (groups.size>1) for (const [key,entries] of groups) add(key,entries);
      subset.hidden = options.length===1;
      const names = document.createElement('p');
      const action = document.createElement('button');
      action.type = 'button';
      action.className = 'action';
      action.dataset.bookPick = '';
      const recipients = () => options[subset.selectedIndex];
      const update = () => {
        const team = recipients();
        names.textContent = (team.length>limit ? 'Narrow to '+limit+' or fewer before sending. ' : '') +
          team.slice(0,6).map(input=>input.parentElement.textContent.trim()).join(', ') +
          (team.length>6?' and '+(team.length-6)+' more.':'');
        action.textContent = 'Replace selection · '+team.length;
      };
      subset.addEventListener('change',update);
      action.addEventListener('click', () => {
        book.close();
        choose(recipients());
      });
      item.append(subset,names,action);
      update();
    });
    return item;
  }

  function stop() {
    clearTimeout(delay);
    pending?.abort();
  }
  async function show(cursor) {
    stop();
    const {signal} = pending = new AbortController();
    more.hidden = true;
    status.textContent = 'Looking up saved crews…';
    try {
      const data = JSON.stringify({kind:'crew-rosters',query:field.value,before:cursor});
      const response = await fetch(base+'/workspace/lineups',{method:'POST',body:new URLSearchParams({data}),
        headers:{accept:'application/json'},signal});
      if (!response.headers.get('content-type')?.includes('application/json'))
        throw new Error('Check your Studio sign-in in a separate tab.');
      const result = await response.json();
      if (signal.aborted || !book.open) return;
      if (!response.ok) throw new Error(result.error||'Check the crew search.');
      const rows = result.items.map(row);
      results.append(...rows);
      before = result.before;
      more.hidden = !before;
      more.textContent = 'Show more';
      status.textContent = results.childElementCount ? '' : field.value.trim()
        ? 'No crew matches. Try a role or department.' : 'No saved crews in this project yet.';
      if (cursor && rows.length) rows[0].firstElementChild.focus();
    } catch(error) {
      if (signal.aborted || !book.open) return;
      status.textContent = error.message || 'Could not load the list.';
      before = cursor;
      more.hidden = false;
      more.textContent = 'Try again';
    }
  }
  function restart(wait) {
    stop();
    results.replaceChildren();
    more.hidden = true;
    status.textContent = '';
    book.querySelector('[data-book-scroll]').scrollTop = 0;
    if (wait) delay = setTimeout(()=>show(null),200);
    else show(null);
  }
  field.addEventListener('input',()=>restart(true));
  more.addEventListener('click',()=>show(before));
  book.querySelector('[data-book-close]').addEventListener('click',()=>book.close());
  book.addEventListener('close',()=>{
    if (book.open) return;
    stop();
    field.value = '';
    results.replaceChildren();
  });
  picker.querySelector('[data-browse-crews]').addEventListener('click',()=>{
    field.value = '';
    book.showModal();
    restart(false);
  });
}
