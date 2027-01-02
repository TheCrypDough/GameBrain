import {projectCoach,coachForm} from './coach.mjs';
import {privateName,productionHome} from './pieces.mjs';
import { cutaway } from './art.mjs';
import {projectPicture} from './art-page.mjs';

const start={
  film:['Block a film scene','Cast two performers, choose a set and cut between cameras.','Film stage','/film-stage'],
  game:['Make a playable level','Choose a game type, shape the space and play it here.','Level Studio','/levels'],
  content:['Start a new piece','Combine footage, plan a launch clip or draw an animation.','Content Studio','/content']
};
const taskPath=t=>'/missions/'+encodeURIComponent(t.mission)+'#task-'+encodeURIComponent(t.id);
const count=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
const ends=(job)=>job.paused&&job.status!=='Paused'?' · Mission paused':'';

// Return a suggestion, never a command. Opening a project does not spend a
// credit, submit a decision, arrive as a player or resume held work.
function next({project,idea,productionPlan,activity,workingRevision,pinned,listing}){
  const {recent=[],tasks=[],alerts={}}=activity;
  const job=tasks.find(t=>t.attention);
  const total=Object.values(alerts).reduce((n,m)=>n+m,0);
  if(listing?.held)return ['Check the release hold','This release is on moderation hold.','Review moderation','/studio/moderation'];
  if(job)return [job.specialist+' needs a check',job.title+' · '+job.status+ends(job),'Check task',taskPath(job)];
  if(total)return ['Check in with your crew',[alerts.blocker&&count(alerts.blocker,'blocker'),
    alerts['expired-check']&&count(alerts['expired-check'],'expired check'), alerts.due&&count(alerts.due,'check')+' due']
    .filter(Boolean).join(' · '),'Review responsibilities','/responsibilities'];
  if(workingRevision&&!workingRevision.decision)return ['Review '+workingRevision.label,
    (pinned?'Pinned revision':'Latest revision')+' · Decide what to keep or send back for changes.',
    'Review revision','#revision-'+workingRevision.id];
  if(productionPlan&&recent[0]?.desk==='production_plan')return ['Choose where to work',
    'Start with one piece. Open its editor, plan the crew or see what to try first.','See your production','#pieces'];
  if(recent.length)return [recent[0].desk==='shot_match_note'?'Revisit the continuity check':'Continue in '+recent[0].label,'Return to your last save in this tool.','Resume work',recent[0].path];
  const unfinished=tasks.find(t=>t.active||['Paused','Draft','Waiting'].includes(t.status));
  if(unfinished)return [unfinished.specialist,unfinished.title+' · '+unfinished.status+ends(unfinished),'Open task',taskPath(unfinished)];
  if(idea)return ['Explore your idea','Review your pitch and the team picked for it.','Idea and team','/idea'];
  return start[project.media];
}

function work(activity,path,e){
  const {tasks=[],recent=[]}=activity;
  const link=(href,label,note)=>`<li><a href="${path}${e(href)}"><span>${e(label)}</span>
    <small>${e(note)} <span aria-hidden="true">↗</span></small></a></li>`;
  const section=(heading,items,all)=>items.length?`<section><h2>${heading}${all||''}</h2>
    <ul>${items.slice(0,3).join('')}</ul>
    ${items.length>3?`<details><summary>Show ${items.length-3} more</summary><ul>${items.slice(3).join('')}</ul></details>`:''}</section>`:'';
  const activityLink=t=>link(taskPath(t),t.specialist+' · '+t.title,t.status+ends(t));
  const saved=recent.map(item=>link(item.path,item.label,item.saved.slice(0,10)));
  return !tasks.length&&!recent.length?'':`<div class="pj-activity">
    ${section('Return to',saved)}
    ${section('Crew activity',tasks.map(activityLink),`<a href="${path}/missions">All missions →</a>`)}
  </div>`;
}

export function projectEntrance(data,e){
  const {project,media,path,idea,productionOrigin,conversation,activity={},dispatch=true,
    play,watch,listing,release,creator,history,restore}=data;
  const pieces=productionHome(data,e);
  const picture=projectPicture(path,data.homeArt,e);
  const heading=data.workingTitle?.value||project.title.replace(/^(Untitled (?:idea|project)) · [a-f0-9]{8}$/u,'$1');
  const [title,explanation,action,href]=next({...data,activity});
  const recent=activity.recent?.[0];
  const starting={'/levels':'level_take','/film-stage':'performance_scene','/content':'content_cut'};
  const prompt=href===recent?.path&&(!activity.prompt?.media||data.homeArt?.connected)?activity.prompt:null;
  const plan=projectCoach(prompt?.coach??(href===recent?.path?(activity.coach??recent.desk):starting[href]));
  // Only extend the current save. A hold, review or task keeps the full spotlight.
  function tryNext(){
    if(!recent||recent.path!==href)return;
    if(recent.follow){
      const needsPlayback=recent.follow[0].includes('#watch-')||recent.follow[0].endsWith('#log');
      if(!needsPlayback||data.homeArt?.connected)return recent.follow;
    }
    if(recent.desk==='cover_trial')return [href+'/feedback','Review viewer notes'];
    if(recent.desk==='splat_walk')return [href+'/edit','Try another camera move'];
    if(!data.homeArt?.connected)return;
    if(recent.desk==='level_take')return ['/titles?level='+href.slice('/levels/'.length),'Design a start screen'];
    if(recent.desk==='opening_title')return [href+'#motion=fade-4','Try a four-second reveal'];
  }
  const follow=prompt?.follow??tryNext();
  const home=`/studio/floor?room=${encodeURIComponent(project.id)}`;
  const url=relative=>relative.startsWith('#')||relative.startsWith('/studio/')?relative:path+relative;
  const link=(to,label)=>`<a href="${e(url(to))}">${e(label)}</a>`;
  const opener=(r,target,verb)=>r?link('/revisions/'+encodeURIComponent(r.id)+'/'+target,verb+' · '+r.label):'';
  const groups={
    Create:[['/film-stage','Film stage'],['/levels','Level Studio'],['/content','Content Studio'],...(data.homeArt?.connected?[['/titles','Title Studio']]:[]),['/cels','Cel Studio'],['/multiplane','Multiplane Studio'],
      ['/actors','Performance Studio'],['/encounters','Encounter Studio'],['/systems','Systems lab']],
    Writing:[['/manuscript','Manuscript'],['/manuscript/outlines','Outlines'],['/manuscript/screenplays','Screenplays'],
      ['/manuscript/continuity','Continuity'],['/manuscript/find','Find in this story'],['/story-lab','Story lab']],
    Shots:[['/content/storyboards','Storyboards'],['/content/register','Asset register'],['/content/references','Shot references'],
      ['/content/takes','Take log'],['/content/matches','Match shots'],['/decisions','Project decisions']],
    Direction:[['/branching-film','Branching film'],['/scout','Location scout'],['/splats','Splat camera'],['/landscape','Landscape'],['/look','Look Studio'],
      ['/street','Street set'],...(project.media==='game'?[['/harbor','Shared world']]:[])],
    Production:[['/production','Production plan'],['/workspace/lineups','Team lineups'],['/workspace/lineups?crews=1','Saved crews'],['/responsibilities','Crew responsibilities'],
      ['/missions','Missions'],['/workbench','Workbench']],
    Audience:[['/finish','Finish & share'],['/marketing','Marketing'],[creator,'Creator profile'],['#audience-feedback','Audience feedback']]
  };
  return `<section class="pj-home" data-media="${e(project.media)}" aria-labelledby="pj-name">
    <div class="pj-bread"><a href="/studio">← Studio</a><a href="${home}">Studio floor</a>
      ${productionOrigin?link('/studio/projects/'+productionOrigin.owner+'#pieces','Production home'):''}
      ${activity.inbox?.total?`<a class="pj-inbox" href="${path}/inbox">Crew inbox${activity.inbox.active?` <b>${activity.inbox.active}</b>`:''}</a>`:''}
      ${dispatch?'':'<span>Mission dispatch held</span>'}</div>
    <div class="pj-lead${picture?' pj-illustrated':''}">
      <div class="pj-head"><p>${e(pieces.heading)} · ${e(project.creator)}</p><h1 id="pj-name">${e(heading)}</h1>
        <div class="pj-personal">${privateName(data,e)}
          ${data.homeArt&&!picture?link('/project-art',data.homeArt.version?'Change project art':'Set project art'):''}</div></div>
      ${picture||`<div class="pj-art" aria-hidden="true">${cutaway({media:project.media,number:1+(parseInt(project.id.slice(0,2),16)||0)%6})}</div>`}
      <div class="pj-action">
        <span>${prompt?'Producer · ':''}Up next</span><h2>${e(prompt?.title??title)}</h2>
        <p>${e(prompt?.note??(recent&&plan?plan.hint:explanation))}${follow?` ${link(...follow)}`:''}</p>
        <div class="pj-row"><a class="action" href="${e(url(prompt?.path??href))}">${e(prompt?.action??action)} <span aria-hidden="true">→</span></a>
          ${prompt?link(href,action):''}
          <a class="quiet" href="${path}/workspace">Open workspace</a>
          <a class="quiet" href="${path}/canvas">Open live Canvas</a></div>
        ${plan?coachForm(path,plan,e):''}
      </div>
    </div>
    ${pieces.html}
    <nav class="pj-jump" aria-label="Project shortcuts">
      ${link('/team','Team')}${conversation.team?link('#project-team',conversation.team.title):''}
      ${conversation.guestReview?.link??''}
      ${idea&&href!=='/idea'?link('/idea','Idea and team'):''}
      ${productionOrigin?link('/studio/projects/'+productionOrigin.owner+'/production/'+productionOrigin.plan+'/'+productionOrigin.output,'Original production · v'+productionOrigin.version):''}
      ${activity.lastCrew?link('/workspace/lineups?crew='+activity.lastCrew,'Latest crew'):''}
      ${link('#project-assets','Project assets')}
      ${href==='/levels'?'':link('/levels','Level Studio')}
      ${href==='/film-stage'?'':link('/film-stage','Film stage')}
      ${link('/workspace?meeting=1','Meet the leads')}${link('/art-direction','Art Direction')}${link('/workspace/lineups','Plan a team')}${link('/tools','Project tools')}
    </nav>
    ${(data.workingRevision||history||listing||play&&activity.play||watch&&activity.watch)?`<div class="pj-release">
      ${link('/finish','Finish & share')}
      ${play?opener(activity.play,'play','Play'):''}${watch?opener(activity.watch,'preview','Watch'):''}
      ${history?link('/release-history','Release history'):''}
      ${listing?`${listing.held?'<a href="/studio/moderation">Current release on moderation hold</a>'
        :`<a href="${e(release)}">View public release ↗</a>`}
        <form method="post" action="${path}/withdraw"><input type="hidden" name="releaseId" value="${e(listing.release_id)}">
        <input type="hidden" name="expectedRestoreId" value="${e(restore)}">
        <button class="quiet">Withdraw listing</button></form>`:''}
    </div>`:''}
    ${work(activity,path,e)}
    <details class="pj-index"><summary>All project tools</summary>
      <div>${Object.entries(groups).map(([name,items])=>`<section><h2>${name}</h2>${items.map(args=>link(...args)).join('')}</section>`).join('')}</div>
    </details>
  </section>`;
}
