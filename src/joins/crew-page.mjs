import {aims} from './menu.mjs';
import {rehearsalPath} from './review.mjs';
import {confirmedService} from '../subscriptions/page.mjs';
import {findSpecialist} from '../specialist-roster.mjs';

function trims(pick){
  const end=pick.end?'End '+pick.end+'f earlier':'Keep original end';
  const start=pick.start?'Start '+pick.start+'f later':'Keep original start';
  return end+' · '+start;
}
function effect(pick,item){
  const [end,start]=item.pair;
  const difference=pick.end+pick.start-end-start;
  if(!difference)return 'Same length as your rehearsal';
  const count=Math.abs(difference),ms=Math.round(count*1000/item.rate);
  return count+' frame'+(count===1?'':'s')+(difference>0?' shorter':' longer')+' than your rehearsal · about '+ms+' ms';
}

export function priorList(path,history,e){
  return !history?.length?'':`<details class="jt-prior"><summary>Saved rehearsals · ${history.length}</summary>
    <ol>${history.map(r=>`<li><a href="${e(path+rehearsalPath(r.id))}">#${r.number} · ${r.position+1} → ${r.position+2} · ${e(aims[r.aim])}</a></li>`).join('')}</ol>
  </details>`;
}

export function invite(model,e){
  const item=model.review?.item;
  return `<details class="jt-invite" data-jt-invite>
    <summary>Save a rehearsal for the team</summary>
    <p>Save your whole edit so you can return before making a new cut. Pick one transition for the crew to study.</p>
    <label>Focus for <span data-jt-focus></span>
      <select data-jt-aim>${Object.entries(aims).map(([key,label])=>`<option value="${key}"${key===item?.aim?' selected':''}>${e(label)}</option>`).join('')}</select>
    </label>
    <div class="jt-keep">${['Keep my ending','Keep my start'].map((label,i)=>
      `<label><input type="checkbox" data-jt-lock${item?.lock[i]?' checked':''}> ${label}</label>`).join('')}</div>
    <label>What caught your eye or ear? <small>Optional</small>
      <input maxlength="380" value="${e(item?.note??'')}" data-jt-note placeholder="I lose the hand as it reaches for the door.">
    </label>
    <p>Stays in Studio. Choose who to ask and what to share after saving.</p>
    <button class="quiet" type="button" data-jt-rehearse>Save rehearsal</button>
    <p data-jt-issue role="alert"></p>
  </details>`;
}

function ask(project,{draft,access},e){
  const link=project+'/canvas?studioWork='+draft.subject;
  return `<details class="jt-ask" data-jt-ask>
    <summary>Ask the editing team</summary>
    <p>${e(draft.disclosure)}</p>
    <a href="${e(link)}" target="_blank" rel="noopener">Review questions and models in Canvas ↗</a>
    ${access?`<form data-jt-ask-form method="post" action="${project}/canvas">
      <input type="hidden" name="scopeId" value="${access.scope}">
      <input type="hidden" name="askTeam" value="yes">
      <input type="hidden" name="studioWork" value="${draft.subject}">
      <input type="hidden" name="id" value="${access.request}">
      <fieldset><legend>Who should weigh in?</legend>
      ${draft.crew.map(role=>`<label><input type="checkbox" name="role-${role}" value="yes" checked data-jt-seat>
        <span><b>${e(findSpecialist(role).name)}</b><small>${e(draft.parts.asks[role].split(' · ')[1])}</small></span></label>`).join('')}
      </fieldset>
      ${draft.direction?`<label><input type="checkbox" data-jt-share> Include my saved observation</label>`:''}
      <details><summary>Review the brief</summary><p class="jt-text" data-jt-brief>${e(draft.question)}</p></details>
      <button class="action" data-jt-send>${access.auto?'Start mission · YOLO':'Draft mission'}</button>
      <p data-jt-sent role="status"></p>
    </form>`:`<p>To run a mission here, connect your team and allow specialist conversations in the project’s Plan scope.</p>`}
  </details>`;
}

export function panel(p,model,e){
  const project='/studio/projects/'+p;
  const {review:{item,post},historical}=model;
  const {index,number,note,aim,lock,pair,rate,first}=item;
  const nav=(key,label)=>key?`<a href="${e(rehearsalPath(item.id,key))}">${label}</a>`:'';
  const mission=post?.mission?`<a target="_blank" rel="noopener" href="${project}/missions/${post.mission}">Review mission ↗</a>`:'';
  const step=post?.mission?`<a href="${e(rehearsalPath(item.id,post.token))}" data-jt-reload>Check for replies</a>`:'';
  const replies=post?.replies??[];
  const groups=new Map();
  replies.forEach((person,index)=>{
    const key=person.pick?.key??index;
    if(!groups.has(key))groups.set(key,{pick:person.pick,index,people:[]});
    groups.get(key).people.push(person);
  });
  const total=[...groups.values()].filter(g=>g.pick).length;
  function option({pick,index,people}){
    const same=pick&&pick.end===pair[0]&&pick.start===pair[1];
    return `<div class="jt-choice">
      ${pick?`<div class="jt-top"><h3>${same?'Keep the rehearsal':e(trims(pick))}</h3>
        ${historical?'':`<button type="button" class="quiet" data-jt-try="${index}">${same?'Play this choice':'Try this timing'}</button>`}</div>`:''}
      ${pick&&!same?`<p>${e(effect(pick,item))}</p>`:''}
      ${people.map(r=>`<article data-jt-response>
        <strong>${e(r.author)}</strong>${confirmedService(r,e)}
        ${pick?`${r.pick.reason?`<p dir="auto"><small>Hypothesis</small> · ${e(r.pick.reason)}</p>`:''}
          <details><summary>What to check</summary><p>${e(r.pick.check)}</p></details>`:
          `<p class="jt-text" dir="auto">${e(r.body)}</p>`}
      </article>`).join('')}
    </div>`;
  }
  return `<section class="jt-team" id="editorial-team">
    <h2>Rehearsal ${number} · Clips ${index+1} → ${index+2}</h2>
    <strong>${e(aims[aim])}</strong>
    <p>First incoming frame · F${first} at ${rate} fps</p>
    <p>${e(trims({end:pair[0],start:pair[1]}))}${lock[0]?' · Ending held':''}${lock[1]?' · Start held':''}</p>
    ${note?`<blockquote dir="auto">${e(note)}</blockquote>`:''}
    ${historical?`<p>${e(model.warning)}</p>`:ask(project,model,e)}
    <div class="jt-try">${mission}${step}${nav(post?.older,'Previous discussion')}${nav(post?.newer,'Next discussion')}</div>
    ${post?`<details class="jt-text"><summary>${post.mission?'Question for the crew':'My direction'}</summary>${e(post.body)}</details>`:''}
    ${total?`<p>${total===1?'One timing choice':total+' timing choices'} from ${replies.length} ${replies.length===1?'reply':'replies'}.
      No picture or sound was shared. ${historical?'':'Play a choice against the rehearsal. Undo brings back your version.'}</p>`:
      post?.mission&&!replies.length?'<p>No shared replies yet.</p>':''}
    ${[...groups.values()].map(option).join('')}
    ${historical?`<a href="${project}/canvas">Project conversation</a>`:'<p data-jt-result role="status"></p>'}
  </section>`;
}
