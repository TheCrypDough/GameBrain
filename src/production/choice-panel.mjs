import {choicePath} from './choice-meeting.mjs';
import {choiceCrew} from './choice-roles.mjs';
import {variantResult} from './choice-exercise.mjs';
import {confirmedService} from '../subscriptions/page.mjs';

export function choiceMenu(view,e){
  const {meeting,selected,comparison:[a,b],genre,alternatives,project}=view;
  const options=alternatives.map(o=>{
    const {names}=choiceCrew(b.kind,genre,o);
    return {id:o.id,title:o.label+' · '+o.to+' → '+o.from,roles:names.join(' · '),
      question:'/studio/projects/'+project.id+'/canvas?studioWork='+meeting.prefix+o.id,
      trial:'/studio/projects/'+project.id+choicePath(meeting.prefix+o.id).split('#')[0]+'&trial=1#compare-saves',
      value:[selected.id,a.id,b.id,o.id].join('.')};
  });
  const pick=options.find(opt=>opt.id===meeting.option?.id)??options[0];
  return `<form rel="noopener" class="pp-try" action="${e(b.href)}" method="get" data-try-form>
    <label>Try one setting from Before
      <select name="trySetting">${options.map(o=>`<option data-trial="${e(o.trial)}" data-roles="${e(o.roles)}" data-question="${e(o.question)}"
        value="${e(o.value)}"${pick===o?' selected':''}>${e(o.title)}</option>`).join('')}</select>
    </label>
    <button class="action">Try in ${b.kind==='scene'?'Film stage':b.kind==='drawing'?'Cel Studio':b.kind==='landscape'?'Landscape':'Level Studio'}</button>
    <a href="${e(pick.trial)}" data-try-preview>Preview just this change →</a>
    <small>Start with Now. Both original saves stay intact.</small>
    <div class="pp-advisers">
      <a data-choice-ask href="${e(pick.question)}">Prepare a crew question →</a>
      <span data-choice-roles>${e(pick.roles)}</span>
      <small>Review the questions in Canvas. The draft uses this setting and both values. No pictures or notes are attached.</small>
    </div>
  </form>`;
}

export function responses(view,e){
  const {meeting,selected,comparison:[a,b],available,project,genre}=view;
  if(!meeting)return '';
  const {option,posted,subject,post,prefix}=meeting;
  if(!option)return '';
  const root='/studio/projects/'+project.id;
  const nav=(tag,label,token)=>`<a href="${e(root+choicePath(tag,token))}">${e(label)}</a>`;
  const links=posted.filter(item=>item.id!==option.id).map(item=>nav(prefix+item.id,item.label)).join('');
  const {asks}=choiceCrew(b.kind,genre,option);
  const votes=new Set();
  function reply(r){
    const result=variantResult(r,asks);
    let action='';
    if(result){
      const {side}=result;
      votes.add(side);
      const token=[selected.id,a.id,b.id,option.id].join('.');
      if(side==='Before'&&available)action=`<a href="${e(b.href+'?trySetting='+token)}">Try ${e(option.from)} in Now →</a>`;
      else if(side==='Now')action=`<a href="${e(b.href)}">Open Now →</a>`;
      else action='<a href="#compare-saves">Compare pictures ↑</a>';
    }
    return `<article class="pp-vote">
      <div class="pp-between"><h3>${e(r.author)}</h3>${confirmedService(r,e)}</div>
      ${result?`<p><strong>Try ${e(result.side)}</strong> · ${e(result.why)}</p>
        <p>${e(result.check)}</p>${action}`:`<p class="prose">${e(r.body)}</p>`}
    </article>`;
  }
  const replies=post?.replies.map(reply).join('');
  const split=votes.has('Now')&&votes.has('Before');
  const discussion=post?`<nav class="pp-links" aria-label="Requests for this setting">
      ${post.older?nav(subject,'← Earlier',post.older):''}
      ${post.mission?`<a href="${root}/missions/${post.mission}">Open mission</a>`:''}
      ${nav(subject,'Refresh replies',post.token)}
      ${post.newer?nav(subject,'Later →',post.newer):''}
    </nav>
    <details><summary>Your message</summary><p class="prose">${e(post.body)}</p></details>
    ${split?'<p>The crew is split. Try the same moment with one change, then reverse the order to check your first impression.</p>':''}
    ${replies||'<p>No replies shared yet.</p>'}`:'';
  return `<section id="compare-crew" class="pp-decision" aria-labelledby="pp-decision-title">
    <h3 id="pp-decision-title">${e(option.label)} · ${post?'Crew review':'Ask the crew'}</h3>
    <p>Before · ${e(option.from)} &nbsp; Now · ${e(option.to)}</p>
    ${discussion}
    ${links?`<nav class="pp-links" aria-label="Other settings discussed">Other discussions ${links}</nav>`:''}
  </section>`;
}
