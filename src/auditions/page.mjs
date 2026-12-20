import {starter,roles,runChecks} from './rules.mjs';
import {platform} from './platform.mjs';
import {auditionPack,compareReadings} from './probe.mjs';

const jobs={first:'Signal operator',second:'Conductor'};
const verb={first:'Light the lamp',second:'Ring for departure'};
const option=(value,label,current,e)=>`<option value="${e(value)}"${value===current?' selected':''}>${e(label)}</option>`;

export function stage(pair,e){
  return `<div class="aa-left">
    <section class="aa-theatre" aria-label="Tram rehearsal">
      <div class="aa-row aa-stage-head">
        <span data-location>Platform · 6 m</span>
        <button class="quiet" type="button" data-reset disabled>Reset</button>
        <button class="quiet" type="button" data-aa-sound aria-pressed="false" disabled>Sound off</button>
      </div>
      ${platform()}
      <label class="aa-track"><span>Your position</span><input type="range" value="6" min="0" max="12" step="1" disabled data-walk></label>
      <div class="aa-row aa-walk">
        <button class="quiet" data-go="first" disabled>At 2 m</button>
        <button class="quiet" data-go="middle" disabled>Middle</button>
        <button class="quiet" data-go="second" disabled>At 10 m</button>
        <button class="quiet" data-go="hall" disabled>Leave</button>
      </div>
      <div class="aa-line" role="status">
        <div class="aa-row"><strong data-speaker>Last call</strong><span data-signal-state>Red light</span></div>
        <p data-dialogue>Get a green light before the conductor rings the bell.</p>
        <small data-aa-result>Only complete lines change the set.</small>
      </div>
      <div class="aa-parts">
        ${roles.map((r,i)=>`<div>
          <span>${jobs[r]} · ${i?10:2} m</span>
          <h2>${e(pair[r].name)}</h2>
          <small data-heard="${r}"></small>
          <button data-greet="${r}" class="quiet" disabled>Greet ${e(pair[r].name)}</button>
          <button class="action" data-ask-signal="${r}" disabled>${verb[r]}</button>
        </div>`).join('')}
      </div>
      <div class="aa-row aa-interrupt">
        <button class="quiet" data-interrupt disabled>Interrupt</button>
        <button class="quiet" data-audio-loss disabled>Lose audio</button>
      </div>
      <details class="aa-extra">
        <summary>Test who remembers you</summary>
        <p>Give one actor a call sign. Then ask the other actor who you are. An unknown question uses the written fallback.</p>
        <label>Speak to<select data-to>${roles.map(r=>option(r,pair[r].name,'first',e)).join('')}<option value="nearest">Closest actor</option></select></label>
        <label>Call sign<input data-call maxlength="24" value="Driftwood"></label>
        <div class="aa-row">
          <button class="quiet" data-try="remember" disabled>Introduce yourself</button>
          <button class="quiet" data-try="recall" disabled>Who am I?</button>
          <button class="quiet" data-try="unknown" disabled>Ask an unknown</button>
        </div>
      </details>
    </section>
    <div class="aa-row aa-stats">
      ${Object.entries({completed:'Finished',interruptions:'Stopped',late:'Late events',fallbacks:'Fallbacks',actions:'Actions',firstMs:'Playback start'}).map(([k,v])=>
        `<div><b data-count="${k}">${k==='firstMs'?'—':'0'}</b><span>${v}</span></div>`).join('')}
    </div>
    <p class="aa-help">This run stays in the tab. Playback start measures the latest recording’s time to its play event. Captions or cue tones have no audio measurement.</p>
  </div>`;
}

function choosePair({take,base,root,options,next},e){
  const current=take?.settings||{title:starter.title,first:'sample',second:'sample',radius:'5',
    question:'Which color must the platform lamp show?',expected:'green'};
  const choose=(name,choices,fallback)=>{
    const selected=current[name]||fallback;
    return `<select name="${name}" data-original="${e(selected)}" required>
      ${choices.some(([v])=>v===selected)?'':'<option selected disabled value="">Choose again</option>'}
      ${choices.map(([value,label])=>option(value,label,selected,e)).join('')}
    </select>`;
  };
  const available=options.voices.map(v=>[v.version_id,v.title+' · '+v.label]);
  const recordings=(who,line,label)=>{
    const name=who+line,selected=current[name]||'';
    return `<label>${label} recording<select name="${name}">
      ${option('','Caption and cue tone',selected,e)}
      ${available.map(([v,l])=>option(v,l,selected,e)).join('')}
    </select></label>`;
  };
  return `<form action="${base}" method="post" class="aa-card" data-setup>
    <input type="hidden" name="id" value="${next}"><input type="hidden" name="parent" value="${take?.id||''}">
    <h2>${take?'Another take':'Cast the scene'}</h2>
    <p>Try the stage before saving. Changes apply when you save. No model is needed.</p>
    <label>Title<input name="title" maxlength="82" required value="${e(current.title)}"></label>
    <label>Hearing distance in metres<input type="number" name="radius" required min="1" max="8" value="${e(current.radius)}"></label>
    <details data-cast-fields${take?' open':''}><summary>Actors and recordings</summary>
      <p>Choose two <a href="${root}/characters">project characters</a> or the original actors. Pin short WAV or MP3 takes up to 12 MiB each in the <a href="/studio/library">Library</a>. Choose a separate take for each line.</p>
      ${roles.map(r=>`<fieldset><legend>${jobs[r]}</legend>
        <label>Actor${choose(r,[['sample',starter[r].name+' · Example'],...options.cards.map(c=>[c.id+'.'+c.version,c.name+' · v'+c.version])],'sample')}</label>
        <p data-lines="${r}"></p>
        ${recordings(r,'Greeting','Greeting') }
        ${recordings(r,'Fallback','Fallback')}
      </fieldset>`).join('')}
    </details>
    <details data-word-test><summary>Known fact for the local reading</summary>
      <p>Ask the operator a question. Choose a few words from their known facts to listen for. Leave both blank for an open question.</p>
      <label>Question<input name="question" maxlength="260" value="${e(current.question)}"></label>
      <label>Expected words<input name="expected" maxlength="60" value="${e(current.expected)}"></label>
    </details>
    <p class="aa-help" data-save-info>Saving keeps this pair private. It does not start the local reading.</p>
    <button class="action" data-save-pair disabled>Save pair</button>
  </form>`;
}

function readPanel({take,root,base,next,live},e){
  const pack=auditionPack(take),delta=compareReadings(take);
  const comparison=delta?`<div data-compare-lines>
    <p>Compared with the previous reading, ${delta.changes} of 7 replies changed. Total reply time went from ${delta.before} ms to ${delta.after} ms.</p>
    ${delta.sameModel?'':'<p>The model or its configuration changed. Compare the performances separately.</p>'}
    ${delta.check.length?`<p>Check the meaning of these lines · ${delta.check.join(', ')}. Look for a missing fact, an unexpected name or a fallback.</p>`:''}
    </div>`:'';
  const rows=take.readings.map((test,i)=>{
    const facts=test.rows.map((r,n)=>{
      const entry=pack[n],label={found:'Words present',absent:'Words absent',review:'Read for meaning',fallback:'Written fallback'}[r.signal];
      return `<article><b>${entry.label} · ${e(take.pair[entry.to].name)}</b>
        <p>${e(entry.message)}</p>
        ${i===0&&delta?.prior[n]?`<details><summary>Previous reply</summary><blockquote>${e(delta.prior[n])}</blockquote></details>`:''}
        <blockquote>${e(r.reply)}</blockquote>
        <small>${r.source==='live'?'Local reply':'Fallback'} · ${r.ms} ms · ${label}</small></article>`;
    });
    return `<details id="reading-${test.id}" class="aa-reading"${i===0?' open':''}><summary>Reading ${take.readings.length-i} · ${test.rows.filter(r=>r.source==='live').length} local replies</summary>
      <p>${e(test.provider)} · ${e(test.model)} · ${e(test.digest.slice(0,12))}</p>
      ${i===0?comparison:''}
      <p>Listen for the operator’s fact, a call sign kept private and a change in the signal. Matching words can occur in a denial. Only you can judge the performance.</p>
      <a href="${root}/canvas?studioWork=reading.${test.id}">Ask the team about timing and fallback counts</a>
      ${facts.join('')}
    </details>`;
  }).join('');
  return `<div class="aa-card"><h2>Local reading</h2>
    <p>Seven text replies test knowledge and continuity. These voices have no control over the tram.</p>
    <details><summary>Review seven prompts</summary>
      <ol>${pack.map(row=>`<li>${e(take.pair[row.to].name)} · ${e(row.message)}${row.lit?' (lamp now lit)':''}</li>`).join('')}</ol>
    </details>
    ${!take.current?'<p>Save the latest pair to read these parts again.</p>':!live?
      '<p>Local dialogue is off. The stage and scripted checks work without it.</p>':
      `<form data-live-reading action="${base}/${take.id}/read" method="post">
        <p>The configured local model receives the selected cards, current stage condition and each actor’s dialogue. The replies are saved privately with this pair. No audio is sent.</p>
        <input type="hidden" name="id" value="${next}">
        <label class="aa-confirm"><input type="checkbox" required name="consent" value="local"> Use these cards and save this reading</label>
        <button class="action">Run seven local lines</button><p role="status"></p></form>`}
    ${rows}</div>`;
}

function notes(view,e){
  const {take,root,base,versions}=view;
  return `<section class="aa-card">
    <h2>What to try</h2>
    <p>Greet one actor. Interrupt the next signal. Switch rooms, return and try losing audio. Can the two actors still send the tram on its way?</p>
    <div class="aa-row">
      ${take.latest===take.id?`<a class="action" href="${base}/${take.id}/edit">Change cast or distance</a>`:`<a href="${base}/${take.latest}">Open latest</a>`}
      <a data-cast-crew href="${root}/canvas?studioWork=audition.${take.id}">Ask the character team</a>
    </div>
    <details><summary>Actors and facts · ${take.pair.radius} m</summary>
    ${roles.map(r=>{
      const actor=take.pair[r];
      return `<article><b>${e(actor.name)} · ${actor.id?'v'+actor.version:'Example'}</b>
        <p>${e(actor.persona)}</p><p>${e(actor.canon)}</p>
        <p>Greeting · ${e(actor.greeting)}</p>
        <p>Fallback · ${e(actor.fallback)}</p>
        ${Object.entries(actor.recordings).map(([key,v])=>`<p>${key} · <a href="/studio/library/assets/${v.asset_id}#version-${v.version_id}">${e(v.title)} · ${e(v.label)}</a></p>`).join('')}
      </article>`;
    }).join('')}</details>
    ${take.current?`<details data-download-pair><summary>Take the scene offline</summary>
      <p>Export the names, greetings, fallbacks and hearing distance below with the tram. It uses cue tones. Recordings, other facts and model replies stay in Studio.</p>
      ${roles.map(r=>`<p><b>${e(take.pair[r].name)}</b><br>${e(take.pair[r].greeting)}<br>${e(take.pair[r].fallback)}</p>`).join('')}
      <form method="post" action="${base}/${take.id}/export">
        <label class="aa-confirm"><input type="checkbox" name="consent" value="captions" required> Include these names and lines in the file</label>
        <button class="quiet">Download playable HTML · ${take.pair.radius} m</button>
      </form>
    </details>`:''}
    <details><summary>Earlier takes · ${versions.length}</summary>${versions.map(v=>`<p><a href="${base}/${v.id}">Take ${v.version} · ${e(v.created.slice(0,10))}</a></p>`).join('')}</details>
  </section>`;
}

export function auditionContent(view,e){
  const {base,take,root,items,project,edit}=view;
  const pair=take?.pair||starter;
  const checks=take?.checks||runChecks(pair);
  const available=edit?Object.fromEntries(view.options.cards.map(c=>[c.id+'.'+c.version,{greeting:c.greeting,fallback:c.fallback}])):{};
  const config={title:pair.title,radius:pair.radius};
  // Never put model instructions, canon, file names or historical URLs into the stage data.
  for(const key of roles){
    const {name,greeting,fallback,recordings}=pair[key];
    const clips=take?.current?Object.fromEntries(Object.entries(recordings).map(([k,v])=>[k,`${base}/${take.id}/versions/${v.version_id}`])):{};
    config[key]={name,greeting,fallback,clips};
  }
  return `<div class="aa" data-auditions data-config="${e(JSON.stringify(config))}" data-actors="${e(JSON.stringify(available))}">
    <nav class="aa-row"><a href="${root}">← ${e(project.title)}</a><a href="${root}/characters">Live characters</a>
      <a href="${root}/story-lab">Story lab</a>${take?`<a href="${base}">New pair</a>`:''}${items.length?'<a href="#pairs">Saved pairs</a>':''}</nav>
    <p class="aa-label">Character test · Private · ${take?'Take '+take.version:'Example'}</p>
    <h1>${e(pair.title)}</h1>
    <p class="aa-intro">Stand within ${pair.radius} metres. Ask the operator for a light, then tell the conductor to ring.</p>
    ${take&&!take.current?'<p data-pair-stale>A later take, card change or missing recording put this rehearsal on hold. Revisit the cast. The saved lines stay here with cue tones.</p>':''}
    <div class="aa-grid">
      ${stage(pair,e)}
      <div>${edit?choosePair(view,e):notes(view,e)}
        <section class="aa-card"><h2>Scripted checks · ${checks.filter(c=>c.passed).length}/${checks.length}</h2>
        <p>These run the stage rules locally. Review acting and timing separately.</p>
        <ul>${checks.map(c=>`<li data-rehearsal-check><b>${c.passed?'Pass':'Check'}</b> · ${c.label}</li>`).join('')}</ul></section>
        ${!edit?readPanel(view,e):''}
      </div>
    </div>
    ${items.length?`<section id="pairs"><h2>Saved pairs</h2><div class="aa-row">
      ${items.map(a=>`<a href="${base}/${a.id}">${e(a.title)} · Take ${a.version}</a>`).join('')}</div></section>`:''}
  </div><script type="module" src="/auditions/client.mjs"></script>`;
}
