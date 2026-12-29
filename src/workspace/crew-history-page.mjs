const labels={held:'On hold',draft:'Drafts',busy:'In progress',ready:'Replies ready',open:'Not started'};
const stateLabel={held:'Check hold',draft:'Review draft',busy:'In progress',ready:'Reply ready',open:'Not started'};

function summary(counts,short=false){
  const order=['ready','busy','draft','held','open'];
  const total=order.reduce((sum,key)=>sum+counts[key],0);
  const keys=order.filter(key=>counts[key]);
  let offset=0;
  return `<div class="ch-counts">
    <svg class="ch-band" aria-hidden="true" viewBox="0 0 ${total} 1" preserveAspectRatio="none">${keys.map(key=>{
      const x=offset;
      offset+=counts[key];
      return `<rect x="${x}" width="${counts[key]}" height="1" data-state="${key}"/>`;
    }).join('')}</svg>
    <p>${short?'':`<strong>${total} ${total===1?'assignment':'assignments'}</strong>`}${keys.map(key=>`<span data-state="${key}"><b>${counts[key]}</b> ${counts[key]===1&&key==='ready'?'Reply ready':counts[key]===1&&key==='draft'?'Draft':labels[key]}</span>`).join('')}</p>
  </div>`;
}

export function crewStatus(crew,status,base){
  const back='?crew='+crew.id;
  const leads=status.leads;
  return `<section class="ch-current" data-ch-progress>
    <div class="ws-line ws-between">
      <h2>Individual assignments</h2><a class="ch-update" href="${back}">Refresh status</a>
    </div>
    ${summary(status.counts)}
    <div class="ws-line">
      <a class="ws-main" data-ch-next href="${base}${status.action.path}">${status.action.label} →</a>
      <a href="?leads=${crew.id}">Lead reviews</a>
    </div>
    ${leads?`<div data-ch-leads><h3>Latest lead review · v${leads.version}</h3>
      ${summary(leads.counts,true)}
      <div class="ws-line"><a href="?room=${leads.id}">Producer room</a><a href="?replies=${leads.id}">Lead replies</a></div>
    </div>`:''}
  </section>`;
}

export function teamStatus(group){
  return summary(group.counts,true);
}
export function assignmentStatus(group,i,base){
  const job=group.positions[i+1];
  if(!job)return '';
  const title=stateLabel[job.state];
  if(!job.mission)return `<small>${title}</small>`;
  const href=job.state==='ready'&&job.workflow?'/workspace/'+job.workflow:'/missions/'+job.mission;
  return `<a class="ch-mission" href="${base}${href}">${title} →</a>`;
}

export function historyContent(first,e){
  return `<section class="sc-desk" data-ch>
    <div class="ws-line ws-between"><a href="?">← Team lineups</a><a class="ws-main" href="?staff=1">Assemble a crew →</a></div>
    <div><p class="ws-kicker">This project</p><h1>Saved crews</h1>
      <p>Open a crew to review assignments, follow its department leads or change the team in a copy.</p>
    </div>
    <form data-ch-find autocomplete="off" method="post">
      <label>Find a crew, department or specialty<input type="search" maxlength="100" data-ch-input dir="auto" placeholder="Try casting, Godot or dialogue"></label>
      <button type="submit">Search</button><button type="button" data-ch-clear hidden>Clear</button>
    </form>
    <p data-ch-state role="status"></p>
    <noscript>${first.items.map(team=>`<p><a href="?crew=${team.id}">${e(team.title)}</a></p>`).join('')}</noscript>
    <ol data-ch-results data-first="${e(JSON.stringify(first))}"></ol>
    <div class="ws-line"><button type="button" data-ch-more hidden>Show earlier crews</button></div>
  </section>`;
}
