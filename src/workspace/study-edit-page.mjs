import {editReading} from './edit-reading.mjs';

function groupChoices(card,url,base,e){
  const link=(receipt,caption,attr,primary=false)=>
    `<a class="${primary?'ws-main':'ws-run'}" href="${url}&amp;answer=${receipt}" ${attr}>${caption} →</a>`;
  const replies=card.people.filter(p=>p.pick||p.correction);
  const groups=new Map();
  for(const who of card.people){
    const key=who.receipt?who.pick:who;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(who);
  }
  const shared=card.all??(card.pairs.length===1&&card.pairs[0].mix);
  const focus=card.people.some(p=>p.focus);
  return `<div data-edit-team>
    <div class="ws-edit-title">
      <span class="ws-kicker">${replies.length} of ${card.people.length} replies</span>
      ${shared?link(shared,card.all?'Try all changes together':'Try both changes together',card.all?'data-try-all':'data-try-mix',true):''}
    </div>
    <ol>${Array.from(groups.values(),group=>{
      const [person]=group;
      const pick=person.pick?e(person.pick):person.correction?'Correction requested':'Awaiting proposal';
      const people=group.map(g=>`<span><strong>${e(g.author)}</strong>${focus?`<small>${e(g.focus??'Any available change')}</small>`:''}</span>`).join('');
      return `<li>
        <div class="ws-edit-names">${people}</div>
        <div class="ws-edit-change">${pick}</div>
        <div class="ws-edit-try">${person.correction?`<a href="${base}/workspace/${person.correction}">Open correction →</a>`:
          group.filter(g=>g.receipt).map(g=>link(g.receipt,group.length===1?'Try this edit':'Read '+e(g.author)+'’s take','data-try-edit')).join('')}</div>
        ${person.unavailable?'<p>These settings could not be checked. Open the original controls.</p>':''}
        ${group.map(g=>editReading(g.reading,e)).join('')}
      </li>`;
    }).join('')}</ol>
    ${!replies.length?`<p>Review the recipients and the goal in Canvas. Each person replies independently.</p>
      <a class="ws-main" href="${base}/canvas?studioWork=workflow.${card.id}#independent">Prepare assignments →</a>`:''}
    ${card.pairs.length?`<h3>Compare two changes</h3>`:''}
    ${card.pairs.map(({left,right,compare,mix,reason},i)=>`<details ${i===0?'open':''}>
      <summary>${e(left)} / ${e(right)}</summary>
      <div class="ws-edit-actions">
        ${link(compare,'Compare A and B','data-try-pair')}
        ${!mix?`<span>${e(reason)}</span>`:card.pairs.length===1?'':link(mix,'Try together','data-try-mix')}
      </div>
    </details>`).join('')}
  </div>`;
}

// A proposal can be opened at any point in its life. Only a current
// typed recommendation provides a link that applies a patch.
export function choiceCard(card,base,e){
  if(!card)return '';
  const {editor,source,workflow,kind,id,side,people}=card;
  const proposal=kind==='proposal';
  const link=base+'/workspace/'+(proposal?id:'lineups?desk='+id);
  return `<section class="ws-next" data-kept-choice>
    <strong>You kept ${side} · ${proposal?'Specialist '+(people.length>1?'proposals':'proposal'):'Crew recommendation'}</strong>
    ${people.map(person=>`<p><a href="${base}/team/${e(person.role)}">${e(person.name)}</a>
      ${proposal?'proposed '+e(person.change):'recommended your version '+side}.</p>`).join('')}
    <a class="ws-run" href="${base}/workspace/${workflow}/${editor}?history=1">Compare the saved versions →</a>
    <p>Private record at the time of your choice. Later replies stay with the
      <a href="${link}">${proposal?'edit request':'crew discussion'}</a>.</p>
    <a href="${base}/workspace/${source}">Starting assignment</a>
  </section>`;
}

export function proposalCard(card,base,e){
  if(!card)return '';
  const url=base+'/workspace/'+card.source+'/'+card.editor+'?proposal='+card.id;
  return `<section class="ws-next" data-proposal-card>
    <strong>${card.people?'Independent proposals':'Editor proposal'}</strong>
    <p dir="auto">${e(card.start)}</p>
    ${card.privateShot?'<p>Studio will reopen your saved drawings with these controls. The team gets timing directions only.</p>':''}
    ${card.people?groupChoices(card,url,base,e):card.correction?`<p>This answer was questioned. <a href="${base}/workspace/${card.correction}">Open correction →</a></p>`:
      card.receipt?`<p><strong>${e(card.pick)}</strong></p>
        <a class="ws-run" href="${url}&amp;answer=${card.receipt}" data-try-edit>Try this edit beside the original →</a>`:
      card.pick?`<p>${e(card.pick)} · The original is unchanged. Read the reason in Crew replies.</p>`:
      '<p>Review the assignment below and start a mission when ready. Return here for the proposed edit.</p>'}
    ${card.unavailable?'<p>These settings could not be checked. Open the original controls.</p>':''}
    ${editReading(card.reading,e)}
    <p><a href="${url}">Open original controls</a></p>
    <details><summary>Edits the specialist can propose</summary>
      ${card.menu.map(text=>`<p>${e(text)}</p>`).join('')}
    </details>
  </section>`;
}

export function editorRequest(){
  return `<div class="rl-edit" data-edit>
    <button data-ed="open" type="button">Ask for an edit</button>
    <div data-ed="setup" class="rl-ask" hidden>
      <h3>Plan an edit</h3>
      <label>Specialist<select data-ed="role"></select></label>
      <details>
        <summary>Invite up to three more people</summary>
        <label>Another specialist<select data-ed="invite"></select></label>
        <button type="button" data-ed="add" disabled>Add to request</button>
        <ul data-ed="people"></ul>
      </details>
      <small data-ed="cast" role="status"></small>
      <details data-ed="references" hidden>
        <summary>Use a crew reply or sheet</summary>
        <p>Choose up to six fields from this assignment or earlier steps. Everyone you invite sees the selected wording and credit.</p>
        <label>Source step<select data-ed="from"></select></label>
        <button type="button" data-ed="load">Show available fields</button>
        <small data-ed="progress" role="status"></small>
        <div data-ed="fields"></div>
      </details>
      <div data-ed="shared" class="rl-excerpts" hidden></div>
      <label>Your goal<textarea rows="3" dir="auto" data-ed="goal"></textarea></label>
      <div data-ed="view-art" hidden>
        <label class="rl-check" data-ed="link"><input type="checkbox" data-ed="keep-art">Reopen these saved drawings when I compare edits</label>
        <small data-ed="private"></small>
      </div>
      <div data-ed="drawing" hidden>
        <p class="rl-note">These are directions for private drawings. Only the goals, timings and text you choose go to the team.</p>
        <label class="rl-check"><input type="checkbox" data-ed="counts">Add the line below to everyone’s goal</label>
        <p data-ed="line"></p>
        <small data-ed="size" role="status"></small>
      </div>
      <label>Required outcome<select data-ed="require"></select></label>
      <div data-ed="focuses" hidden></div>
      <p class="rl-note">Each person gets your goal, this summary and these choices.</p>
      <p data-ed="now"></p>
      <ol data-ed="menu"></ol>
      <small data-ed="holds"></small>
      <small>All controls are saved privately, including any words or moves. Photos stay on your device.</small>
      <button type="button" data-ed="save" class="rl-save">Prepare assignment →</button>
      <small>You review the assignment before starting the mission.</small>
      <button type="button" data-ed="cancel">Back to editing</button>
    </div>
    <p data-ed="status" role="status"></p>
  </div>`;
}
