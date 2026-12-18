import { buildTeam } from './team-builder.mjs';
import { teamModels } from './crew-destinations.mjs';

const byId=id=>document.getElementById(id);
const search=byId('team-search');
const form=byId('team-compose');
const brief=byId('team-question');
const split=byId('team-split');
const cues=byId('team-cues');
let send=byId('team-send');
const check=byId('team-check');
const permission=byId('team-setup');
const status=byId('team-alert');

async function currentTeam() {
  const res=await fetch(search.action,{redirect:'error',cache:'no-store'});
  if(!res.ok) throw new Error();
  const doc=new DOMParser().parseFromString(await res.text(),'text/html');
  if(doc.getElementById('team-compose')?.getAttribute('action')!==form.getAttribute('action')) throw new Error();
  return doc;
}

// A direct link with a search term has a filtered, script-free response.
// Load the rest of this project's names once for cross-department picking.
async function directory() {
  const slice=byId('team-groups');
  if(slice.dataset.filtered!=='true') return slice;
  const doc=await currentTeam();
  const full=doc.getElementById('team-groups');
  if(full?.dataset.filtered!=='false') throw new Error();
  slice.replaceWith(full);
  return full;
}

function setup(groups) {
  let busy=false;
  const models=teamModels(document,()=>{
    status.classList.remove('tr-error');
    status.textContent='Models updated. Review the handoff before sending.';
    brief.focus();
  });
  const {paint,count}=buildTeam(groups,{
    canEdit:()=>!busy,
    updated:n=>{
      if(send) send.disabled=busy || n<2;
      const members=[...byId('team-people').querySelectorAll('input')].map(input=>input.name.slice(5));
      models.render([byId('team-lead').value,...members]);
    }
  });
  const example=byId('team-example-add');
  const keepDraft=()=>{example.hidden=Boolean(brief.value);};
  brief.addEventListener('input',keepDraft);
  window.addEventListener('pageshow',keepDraft);
  keepDraft();
  example.onclick=()=>{
    if (busy || brief.value) return;
    brief.value=byId('team-sample').textContent;
    keepDraft();
    brief.focus();
  };

  split.onchange=()=>{cues.hidden=cues.disabled=!split.checked;};
  split.onchange();

  // Read the current project policy, never resubmit during a refresh.
  // A switch from draft to automatic work needs a separate, named action.
  check.onclick=async()=>{
    if(busy) return;
    busy=true;
    check.disabled=true;
    try {
      const doc=await currentTeam();
      const scope=doc.querySelector('#team-compose [name=scopeId]').value;
      const controls=doc.getElementById('team-permission');
      if(!scope || !controls.querySelector('#team-send')) {
        status.textContent='Planning needs a local text model and permission to consult specialists.';
        return;
      }
      form.elements.namedItem('scopeId').value=scope;
      byId('team-permission').replaceWith(controls);
      send=byId('team-send');
      permission.hidden=true;
      busy=false;
      paint('Settings refreshed. Review the action above. Nothing has been sent.');
    } catch {
      status.textContent='Could not check permissions. Sign in to this project and try again.';
    } finally {
      check.disabled=busy=false;
      status.scrollIntoView({block:'nearest'});
    }
  };

  form.onsubmit=async event=>{
    event.preventDefault();
    if (!send || busy || count()<2 || models.focusReview()) return;
    if(!brief.value.trim() || (split.checked && [...cues.querySelectorAll('input')].some(i=>!i.value.trim()))) {
      status.classList.add('tr-error');
      status.textContent='Write a brief and complete both cues if selected.';
      status.scrollIntoView({block:'nearest'});
      return;
    }
    const body=new URLSearchParams(new FormData(form));
    models.include(body);
    busy=true;
    form.inert=true;
    status.textContent='Sending the brief…';
    try {
      const res=await fetch(form.action,{method:'POST',body,redirect:'error',headers:{Accept:'application/json'}});
      const data=await res.json();
      if(!res.ok || !/^[a-f0-9-]{36}$/.test(data.id)) {
        status.textContent=data.error || 'Could not confirm the handoff. Check Missions before trying again.';
        if(data.teamModels) models.review(data.teamModels);
        else if(res.status===409) permission.hidden=false;
      } else {
        location.assign(new URL('missions/'+data.id,form.action));
        return;
      }
    } catch {
      status.textContent='Could not confirm the handoff. Check Missions before trying again.';
    }
    busy=false;
    form.inert=false;
    status.classList.add('tr-error');
    if(models.focusReview()) return;
    send.focus();
    status.scrollIntoView({block:'nearest'});
  };
}

directory().then(setup).catch(()=>{
  byId('team-count').textContent='Open a specialist by name or reload to build a crew.';
});
