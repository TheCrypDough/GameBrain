import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {roleSkill} from '../role-skills.mjs';
import {directory,toolAvailable} from './directory.mjs';
import {creatorRoutes,makeGoalFinder} from './creator-routes.mjs';
import {positivePitch} from './screen.mjs';
import {workflows} from './workflows.mjs';
import {walkthroughs} from './walkthroughs.mjs';

// Ship only public vocabulary. Project IDs and enabled tools are supplied
// by an authenticated, project-scoped HTML response and stay off this URL.
const data=directory();
data.starts=creatorRoutes(workflows);
data.walkthroughs=walkthroughs;
data.checks=data.people.map(([id])=>roleSkill(id).check);
data.jobs=Array.from(workflows.values(),job=>[job.key,job.title,job.group,job.terms,[job.lead,...job.jobs.map(j=>j[0])],job.test]);
const source=await readFile(new URL('./jump.js',import.meta.url),'utf8');
const walk=await readFile(new URL('./walk-project.js',import.meta.url),'utf8');
const guideTeam=await readFile(new URL('./guide-team.js',import.meta.url),'utf8');
const study=await readFile(new URL('./study-beside.js',import.meta.url),'utf8');
export const jumpScript=Buffer.from('('+source+')('+JSON.stringify(data)+',('+guideTeam+'),('+study+'),('+makeGoalFinder+'),('+positivePitch+'),('+toolAvailable+'),('+walk+'));');
const integrity='sha256-'+createHash('sha256').update(jumpScript).digest('base64');
const pages=new WeakMap();
const mark='<nav aria-label="Main navigation">';

export function scopeJump(response,project,libraryFiles,bloodshot=false){
  const library=Boolean(libraryFiles);
  pages.set(response,{project,library,record:!!libraryFiles?.retainRecording,bloodshot:library&&bloodshot});
}

export function withJump(response,body,guideHash){
  const context=pages.get(response);
  if(!context||!body.includes(mark))return body;
  const {library}=context;
  const {id,media}=context.project();
  const policy=response.getHeader('Content-Security-Policy');
  const local=policy.match(/(?:^|;)\s*connect-src\s+([^;]+)/u)?.[1]?.split(/\s+/u).includes("'self'");
  const link=`<a class="gb-jump" href="/studio/projects/${id}/workspace" data-jump-read="${local?'yes':'no'}" data-jump-media="${media}" data-jump-library="${library?'yes':'no'}" data-jump-record="${context.record?'yes':'no'}" data-jump-bloodshot="${context.bloodshot?'yes':'no'}" aria-label="Find a tool, workflow or person">
    <svg width="17" height="17" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="8" cy="8" r="5.5"/><path d="m12 12 5 5"/></svg>
    Find in project <kbd>Ctrl K</kbd></a>`;
  // Existing shell pages either allow local scripts or pin individual
  // digests. Add only this exact script on a pinned page. Other policies
  // get a plain workspace link.
  const scripts=policy.match(/(?:^|;)\s*script-src\s+([^;]+)/u)?.[1]?.split(/\s+/u)??[];
  const guide="'"+guideHash+"'";
  let script='';
  if(scripts.includes(guide)||scripts.includes("'self'")){
    if(scripts.includes(guide)){
      response.setHeader('Content-Security-Policy',policy.replace(guide,guide+" '"+integrity+"'"));
    }
    script=`<script defer src="/studio/jump.js" integrity="${integrity}"></script>`;
  }
  return body.replace(mark,link+mark)+script;
}
