import {ask} from '../joins/crew-page.mjs';
import {confirmedService} from '../subscriptions/page.mjs';
import {quickPass} from '../content-shelf-page.mjs';
import {purposes,orderText} from './recut-options.mjs';
import {recutPath} from './recut-store.mjs';

function crew(path,model,e){
  const {post,subject,historical}=model;
  const back=(token,title)=>token?`<a href="${e(path+recutPath(subject,token))}">${title}</a>`:'';
  const rows=post?.replies??[];
  const groups=new Map();
  for(const [i,reply] of rows.entries()){
    const id=reply.pick?.key??i;
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id).push(reply);
  }
  return `<div class="jt-room"><section class="jt-team" id="sequence-team">
    <h2>Editing team · ${e(purposes[model.aim])}</h2>
    ${historical?'':ask(path,model,e)}
    ${post?`<div class="jt-try">
      ${post.mission?`<a target="_blank" rel="noopener" href="${path}/missions/${post.mission}">Review mission ↗</a>
      ${back(post.token,'Check for replies')}`:''}
      ${back(post.older,'Previous discussion')}${back(post.newer,'Next discussion')}
      <a href="${path}/canvas">Team chat</a>
    </div>
    <details class="jt-text"><summary>${post.mission?'Question for the crew':'My direction'}</summary>${e(post.body)}</details>
    ${post.mission&&!rows.length?'<p>No shared replies yet.</p>':''}`:''}
    ${[...groups.values()].map(group=>{
      const {pick}=group[0];
      return `<div class="jt-choice">
        ${pick?`<div class="jt-top"><h3>${e(pick.name)}</h3>
          <button class="quiet" type="button" data-rc-try="${pick.key}">${pick.key==='keep'?'See original':'Try this order'}</button></div>`:''}
        ${group.map(r=>`<article data-rc-response>
          <strong>${e(r.author)}</strong>${confirmedService(r,e)}
          ${r.pick?`<p dir="auto">${e(r.pick.reason)}</p><details><summary>What to check</summary><p>${e(r.pick.check)}</p></details>`:
            `<p class="jt-text" dir="auto">${e(r.body)}</p>`}
        </article>`).join('')}
      </div>`;
    }).join('')}
  </section></div>`;
}

export function recutPageBody(path,id,model,e){
  const {clips,focus,aim,tracks,title,subject,menu,post,access}=model;
  const base=path+'/content/cuts/'+id,here=base+'/recut';
  if(model.historical)return `<article class="cs-home">
    <a class="back" href="${here}">← Current cut</a>
    <h1>Earlier shot order</h1><p>${e(model.warning)}</p>${crew(path,model,e)}</article>`;
  const time=clips.reduce((n,row)=>n+row.end_ms-row.start_ms,0);
  const extras=[tracks.voice?'voice':'',tracks.captions?'captions':'',tracks.cues?'sound cues':''].filter(Boolean);
  const original=menu[0],options=menu.slice(1);
  const setup={auto:access?.auto,question:model.draft.question,subject};
  return `<article class="cs-home rc-desk" inert data-rc-desk data-config="${e(JSON.stringify(setup))}">
    <header>
      <div><a class="back" href="${path}/content?cut=${id}#current-cut">← Content Studio</a><h1>Try another order</h1></div>
      <nav aria-label="Sequence"><a href="${base}#timeline">Source cut</a><a href="${base}/joins">Shape the cuts</a>
        <a class="quiet" href="#sequence-team">Editing team${post?.replies.length?' · '+post.replies.length:''} ↓</a></nav>
    </header>
    <div class="cs-focus">
      <div data-rc-view>
        <div class="rc-switch" role="group" aria-label="Order to watch">
          <button class="quiet" type="button" aria-pressed="true" data-rc-a>A · Original</button>
          <button class="quiet" type="button" aria-pressed="false" data-rc-b disabled>B · Alternate</button>
        </div>
        ${quickPass(clips,time,e)}
        <p class="cs-caption">Silent picture pass · Numbers follow the original shots. Compare at the same time or follow one shot.</p>
        <label class="rc-follow"><input type="checkbox" data-rc-follow> Stay on the same shot when switching</label>
        <p class="rc-credit" role="status" data-rc-credit></p>
      </div>
      <section class="cs-trial">
        <div><p class="cs-kicker">Edit · ${model.rate} fps</p><h2>${e(title)}</h2></div>
        <form class="rc-setup" method="get" action="${here}" data-rc-setup>
          <input type="hidden" name="from" value="${subject}">
          <label>Intent<select name="aim" data-rc-aim disabled>${Object.entries(purposes).map(([key,name])=>
            `<option value="${key}"${key===aim?' selected':''}>${name}</option>`).join('')}</select></label>
          <label>Key shot<select name="shot" data-rc-shot disabled>${clips.map((c,i)=>
            `<option value="${i+1}"${i===focus?' selected':''}>${i+1} · ${e(c.title)} · ${((c.end_ms-c.start_ms)/1000).toFixed(2)} s</option>`).join('')}</select></label>
          <button class="quiet" data-rc-remake hidden>Update options</button>
          <p data-rc-hold${aim==='control'?'':' hidden'}>Shot ${clips.length} stays last. Check the first input in the game.</p>
        </form>
        <div class="rc-orders" data-rc-orders>
          <p class="cs-kicker">A · ${orderText(original.order)}</p>
          ${options.map(item=>`<button class="quiet" type="button" data-rc-option="${item.key}" data-order="${item.order.join(',')}" aria-pressed="false">
            <span>${e(item.name)}</span><b>${orderText(item.order)}</b></button>`).join('')||
            '<p>No different picture order with this shot. Try another shot or intent.</p>'}
        </div>
        <form class="rc-save" action="${here}" data-rc-save method="post" hidden>
          <input type="hidden" name="request" value="${model.request}">
          <input type="hidden" name="subject" value="${subject}">
          <input type="hidden" name="discussion" value="${e(post?.token??'')}">
          <input type="hidden" name="choice">
          <label>Alternate title<input required maxlength="100" name="title" data-rc-title></label>
          ${extras.length?`<label>Extra tracks · ${extras.join(', ')}<select name="tracks">
            <option value="omit">Clip sound only</option>
            <option value="keep">Keep extras at their original times</option>
          </select></label><p>Check sync after moving a picture. Each shot keeps its own sound.</p>`:
            '<input type="hidden" name="tracks" value="omit"><p>Each shot keeps its own sound.</p>'}
          <button class="action" data-rc-create>Save B as a new cut</button>
          <p data-rc-status role="status"></p>
        </form>
      </section>
    </div>
    ${crew(path,model,e)}
  </article><script type="module" src="/assembly/recut.mjs"></script>`;
}
