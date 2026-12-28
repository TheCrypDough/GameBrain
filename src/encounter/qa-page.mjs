function scenario(tested){
  const {guard,press,early,late,result,hearts}=tested;
  const move=press===null?'No guard':early?'Before warning':late?'At contact':'Tick '+press;
  return `<div class="qa-case"><span>${move} · ${guard}-tick window</span>
    <b>${result} · ${hearts} ${hearts===1?'heart':'hearts'}</b></div>`;
}

export function trialPanel(replay,base,e){
  if(!replay?.trials)return '';
  const {original,items,sweep}=replay.trials;
  function measured(){
    if(!sweep)return '<p class="ws-caption">No guard attempted by this point. Choose a tick after the press to compare the available windows.</p>';
    const {press,trials,help,result,extended}=sweep;
    const conclusion=help?`The shortest available window that protects this press is ${help} ticks.`:
      result==='Hit'?'Even the longest available window misses this press. Test a later press or an earlier signal.':
      result==='Dodged'?'Movement already avoids contact at the saved timing.':'The saved timing already protects this press.';
    return `<section class="qa-sweep" aria-label="All guard windows">
      <div><strong>Same press at tick ${press}</strong>
        <p>${conclusion}</p>
        ${extended?'<p>Recording ended early. The game waits without adding moves.</p>':''}
        ${help?`<a class="ws-run" href="${base}/encounters/${replay.take}?guard=${help}">Try ${help} ticks in play →</a>`:''}
      </div>
      <ul>${trials.map(r=>`<li><span>${r.guard} ticks${r.guard===original?' · saved':''}</span>
        <strong>${r.result}</strong></li>`).join('')}</ul>
    </section>`;
  }
  function field(item,key){
    return e(item.fields[key])+(item.fixed.includes(key)?' · your choice':'');
  }
  function result(item){
    const {trial,other,matched,mission,task,name,missing,distinct}=item;
    return `<article class="qa-result" data-trial-result="${task}">
      <a href="${base}/missions/${mission}#task-${task}">${e(name)} ↗</a>
      <p>${field(item,'press')} · ${field(item,'window')}</p>
      <div class="qa-verdict" data-verified="${matched}">
        Prediction · ${field(item,'prediction')}<br>
        <strong>Game · ${trial.result}</strong> · ${matched?'Matched':'Different result'}
      </div>
      ${missing?'<p>No guard had been pressed by the selected tick. The trial starts with no guard.</p>':''}
      ${scenario(trial)}
      <p>Compare · ${field(item,'check')}</p>
      ${distinct?scenario(other):'<p>Same conditions. This comparison adds no new evidence.</p>'}
      ${trial.extended||other.extended?'<p>Contact finishes after the recording. The engine waits without further moves.</p>':''}
      <p>${field(item,'handoff')}</p>
      ${trial.guard!==original&&trial.guard!==sweep?.help?`<a class="ws-run" href="${base}/encounters/${replay.take}?guard=${trial.guard}">Try ${trial.guard} ticks in play →</a>`:''}
    </article>`;
  }
  return `<section class="qa-trials" aria-label="Crew experiments">
    <h2>Guard experiments</h2>
    ${measured()}
    <p class="ws-caption">${items.length?
      'GameBrain replayed each proposal through contact, preserving the other moves. All press times refer to the saved '+original+'-tick window. A trial can replace the duration. Your saved game is untouched.':
      'The debugging, fixes, testing and evidence specialists each choose a guard trial, predict contact and request a comparison. Start a team mission to see game results here.'}</p>
    ${items.length?`<div class="qa-list">${items.slice(0,4).map(result).join('')}</div>`:''}
    ${items.length>4?`<details><summary>More experiments · ${items.length-4}</summary>
      <div class="qa-list">${items.slice(4).map(result).join('')}</div></details>`:''}
  </section>`;
}
