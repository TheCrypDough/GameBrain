import {workflowCatalog} from './suggest.mjs';
import {workflows} from './workflows.mjs';
import {shotIntent,positivePitch,formatHints,rates} from './screen.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {StudioError} from '../studio-fields.mjs';
import {openDirectory} from './entrance-client.mjs';

// All listing data comes from the installed public method catalog. Only
// the server can choose a route. No redirect target is accepted as input.
export function pitchDestination(key){
  if(key===undefined)return '/idea';
  const solo=key.startsWith('@');
  const id=solo?key.slice(1):key;
  if(!(solo?findSpecialist(id):workflows.has(id)))throw new StudioError('Choose a person or workflow from the Studio directory.');
  return '/workspace?idea=1&'+(solo?'solo':'job')+'='+encodeURIComponent(id);
}

export function rankDirectory({people,workflows,styleRoutes=[]},text,solo,group,usePitch,positive){
  const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const clean=usePitch?formatHints(positive(text)):text;
  const ignore=new Set('a an the of on for with without your make give me please thing it this we my you and to all game games making use build want create is have from in story like i can as that who how help film some first do style'.split(' '));
  const phrase=norm(clean);
  const preferred=solo?'':shotIntent(phrase);
  const query=[...new Set(phrase.split(' ').filter(k=>k&&(!usePitch||!ignore.has(k))))];
  // Common descriptions can differ from a job title. Reference styles
  // point to a discipline while keeping the creator's own words intact.
  const priorities=[
    [/\b(?:(?:cartoon|anime|drawn|animated|2d) (?:pair|partners|exchange|duet|handoff)|(?:two|2) (?:animated|cartoon|anime|drawn) (?:actors|characters|performers)|(?:two|2) (?:actors|characters|performers) in (?:a |an )?(?:cartoon|anime|hand drawn|2d animation))\b/u,'duet','cel-animator',63],
    [/\b2d platformer\b/u,'scroll','sidescroller-specialist',57],
    [/\b(?:playable (?:cartoon|anime|drawing|sprite)|(?:player|animated) sprites?|(?:cartoon|anime) platformer|run cycle)\b/u,'sprites','cel-animator',62],
    [/\b(?:metal gear solid|tactical espionage)\b/u,'stealth','stealth-action-specialist'],
    [/\b(?:cutscenes?|cinematics?)\b/u,'intercut','cutaway-and-sequence-planner'],
    [/\b(?:online (?:rpg|role playing)|mmo ?rpg)\b/u,'online','mmorpg-specialist',98],
    [/\b(?:rpg|role playing game)s?\b(?! maker)/u,'quest','rpg-specialist'],
    [/^(?:npc|npcs)$/u,'characters','npc-behavior-engineer'],
    [/\b(?:qa|quality assurance)\b/u,'debug','qa-playtest-lead']
  ];
  const styles=new Map();
  const padded=' '+phrase+' ';
  for(const [job,person,terms] of styleRoutes){
    const id=solo?person:job;
    if(terms.includes(phrase))styles.set(id,80);
    else if(terms.some(term=>padded.includes(' '+term+' ')))styles.set(id,26);
  }
  const names=new Map(people.map(person=>[person.id,person.name]));
  const result=[];
  for(const item of solo?people:workflows){
    const team=solo?item.team:item.group;
    const id=solo?item.id:item.key;
    if(usePitch&&query.length&&['reframe','clue','capturemove','printmark'].includes(id)&&!preferred)continue;
    if(usePitch&&id==='rpg-maker-specialist'&&!/\brpg maker\b/u.test(phrase)&&query.length)continue;
    if(group&&team!==group)continue;
    const headline=norm(solo?item.name:item.title);
    const tags=norm(solo?item.aliases:item.terms);
    const focus=norm(solo?[item.title,item.fields,item.team].join(' '):
      [item.group,...item.ids.map(id=>names.get(id))].join(' '));
    const body=norm(solo?item.purpose:item.goal);
    const scoreWord=(value,word)=>{
      const line=' '+value+' ';
      if(line.includes(' '+word+' '))return 2;
      if(line.includes(' '+word))return 1;
      return word.length>=4&&word.endsWith('s')&&line.includes(' '+word.slice(0,-1)+' ')?1:0;
    };
    let hits=0,points=0;
    for(const word of query){
      const value=scoreWord(headline,word)*12+scoreWord(tags,word)*8+
        scoreWord(focus,word)*4+scoreWord(body,word);
      if(value){hits++;points+=value;}
    }
    if(phrase&&headline===phrase)points+=120;
    if(phrase&&headline.includes(phrase))points+=26;
    if(usePitch&&headline&&(' '+phrase+' ').includes(' '+headline+' '))points+=48;
    const direct=priorities.find(([pattern,job,person])=>id===(solo?person:job)&&pattern.test(phrase));
    if(preferred===id)points+=usePitch?112:68;
    if(direct)points+=direct[3]??30;
    points+=styles.get(id)??0;
    if(!query.length||direct||preferred===id&&usePitch||styles.has(id)||(usePitch?hits>0:hits===query.length))result.push({item,points,hits});
  }
  return result.sort((a,b)=>b.points-a.points||b.hits-a.hits).map(r=>r.item);
}

// Serve one integrity-pinned classic script on the signed-in home page.
// The catalog and search functions are identical across projects. Neither
// pitch text nor any project work is used to create this resource.
export function entranceScript(){
  const {people,workflows,styleRoutes}=workflowCatalog();
  const listing={people,styleRoutes,workflows:workflows.map(({roles,...item})=>item)};
  // Supply the same frame-rate and subject parser to the offline home picker.
  return Buffer.from(`(()=>{const rates=${rates};\n${shotIntent.toString()}\n${formatHints.toString()}\n(${openDirectory.toString()})(${JSON.stringify(listing)},${rankDirectory.toString()},${positivePitch.toString()});\n})();\n`);
}

export function pitchPicker(){
  return `<input type="hidden" name="startWith" data-pick-value autocomplete="off" disabled>
    <div class="pitch-companion" data-pick-current hidden>
      <button type="button" class="quiet" data-pick-edit></button>
      <button type="button" class="quiet" data-pick-remove>Remove</button>
    </div>`;
}

export function entranceDirectory(hash){
  return `<dialog aria-labelledby="pick-title" class="pk" data-pick>
    <div class="pk-head"><h2 id="pick-title">Find your crew</h2>
      <button type="button" class="quiet" data-pick-close>Close</button></div>
    <section class="pk-layout">
      <div class="pk-options">
        <div class="pk-switch" role="group" aria-label="Search in">
          <button type="button" data-pick-group>Workflows</button>
          <button type="button" data-pick-solo>People</button>
        </div>
        <div class="pk-filter">
          <input aria-label="Search the studio directory" type="search" data-pick-find autocomplete="off" maxlength="90" placeholder="Search by skill, goal or engine">
          <select aria-label="Department or discipline" data-pick-area></select>
        </div>
        <div class="pk-match"><span role="status" data-pick-count></span><button class="quiet" type="button" data-pick-pitch>Use my pitch</button></div>
        <div data-pick-list></div>
      </div>
      <div class="pk-detail" data-pick-detail>
        <div data-pick-card></div>
        <div class="pk-choice">
          <button class="action" type="button" data-pick-add>Choose for my pitch</button>
          <p>Only you see this selection. Review the request before sending it to a model.</p>
        </div>
      </div>
    </section>
  </dialog>
  <script defer src="/workspace/entrance.js" integrity="${hash}"></script>`;
}
