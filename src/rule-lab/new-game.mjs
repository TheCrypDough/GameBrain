import {challengeSetup} from './pitch.mjs';
import {openingStarts} from '../workspace/opening-crew.mjs';
import {fromPiece} from '../production/starters.mjs';
import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {workflows} from '../workspace/workflows.mjs';
import {genreTeams} from '../workspace/genre-teams.mjs';
import {studies} from './checks.mjs';
import {challenges,challenge,fieldsFor} from './starter.mjs';
import {controls} from './play-page.mjs';

export async function newGame(project,{request,response,query,store,check,formData,redirect,page,render}){
  const p=project.id,key=query.get('genre');
  const planned=query.has('piece'),idea=query.get('idea')==='1';
  if(query.size!==1+Number(planned||idea)||!Object.hasOwn(challenges,key))throw new StudioError('Choose a game from Level Studio.');
  check();
  response.setHeader('Cache-Control','private, no-store');
  function setup(){
    if(planned)return fromPiece(store,p,query.get('piece'),'rules',key);
    if(!idea)return challenge(key);
    const pitch=store.studioIdea(p)?.body;
    if(!openingStarts(pitch,project.media).some(row=>row.key===key))
      throw new StudioError('Choose a suggested game from your idea.');
    return {...challengeSetup(key,pitch),back:{link:'/studio/projects/'+p+'/idea'}};
  }
  if(request.method==='POST'){
    const data=await formData(request,8192,['request','fields'],planned?['production']:[]);
    let fields;
    try{fields=JSON.parse(data.fields);}catch{throw new StudioError('Check each game setting.');}
    check();
    const {back}=setup();
    const piece=data.production??null;
    if(piece!==null&&piece!==back?.piece)throw new StudioError('Reopen your production plan.');
    const {id}=store.production.work.keepRules(p,piece,data.request,token=>
      store.workflows.rules.start(p,{request:data.request,key,fields},token));
    return redirect(response,'/studio/projects/'+p+'/workspace/'+id+'/play-rules');
  }
  if(request.method!=='GET')throw new StudioError('Open the game editor.',405);
  response.setHeader('Content-Security-Policy',response.getHeader('Content-Security-Policy')+"; script-src 'self'");
  const {game,back}=setup();
  return page(response,render({project,tune:{key,game,back,piece:query.get('piece')?.split('~')[0],request:randomUUID()}}));
}

function field({name,label,min,max,length,hint},value,e){
  const control=min===undefined?`type="text" maxlength="${length}" spellcheck="false"`:
    `type="number" min="${min}" max="${max}" step="1" inputmode="numeric" required`;
  return `<label${length>2?' class="rp-wide"':''}>${label}
    <input disabled name="${name}" ${control} value="${e(String(value))}" autocomplete="off">
    ${hint?`<small>${e(hint.replace('Click a free tile to block it, or enter','Enter'))}</small>`:''}</label>`;
}

export function tuneGame({key,game,back,piece,request},base,e){
  const team=genreTeams.find(row=>row.key===key);
  const {jobs,lead}=workflows.get(key);
  const crew=[lead,...jobs.map(([id])=>id)].map(id=>findSpecialist(id).name);
  return `<article class="rp-page rp-tune" data-rp-tune="${key}">
    <nav>
      ${back?`<a href="${e(back.link)}">← ${back.version?'Plan '+back.version:'My idea'}</a>`:`<a href="${base}/levels">← Level Studio</a>`}
      <details><summary>Change game</summary>
        ${Object.entries(challenges).filter(([id])=>id!==key).map(([id,label])=>
          `<a href="${base}/workspace/challenge?genre=${id}${piece?'&amp;piece='+e(piece):''}">${e(label)}</a>`).join('')}
        <small>Switching starts a new game. Save first to keep this one.</small>
      </details>
    </nav>
    <div class="rp-match">
      <div>
        <a class="rp-jump" href="#rules">Tune rules ↓</a>
        <div id="trial" tabindex="-1"></div>
        <template>${controls(game,e)}</template>
        <noscript>Turn on JavaScript to play and tune this game.</noscript>
      </div>
      <section id="rules" tabindex="-1" class="rp-deliver">
        <h2>Try a change</h2>
        <p>${e(studies[key].help)}</p>
        <form data-rp-adjust autocomplete="off">
          <div class="rp-settings">${fieldsFor(key).map(f=>field(f,game.settings[f.name],e)).join('')}</div>
          <button type="submit" disabled>Apply &amp; replay</button>
          <button disabled type="reset">Reset rules</button>
        </form>
        <p data-rp-feedback role="status"></p>
        <details><summary>See the team brief</summary>
          <p>${e(crew.join(' · '))}</p>
          <strong>${e(team.ask)}</strong>
          <div data-rp-facts></div>
          ${key==='racing'?'<p>Crossings are a sample check. Your actual moves stay in the player.</p>':''}
        </details>
        <form method="post" data-rp-save>
          <input type="hidden" name="request" value="${request}">
          <input type="hidden" name="fields">
          ${back?.piece?`<label class="rp-attach"><input type="checkbox" checked name="production" value="${e(back.piece)}">Keep this save with the piece</label>`:''}
          <button type="submit" disabled>Save private game →</button>
        </form>
        <p>Keep the rules and an unsent team brief. Play again, review a move with the crew or download a copy.</p>
      </section>
    </div>
    <script type="module" src="/rule-lab/tune.mjs"></script>
  </article>`;
}
