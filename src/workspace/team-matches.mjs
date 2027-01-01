import {identifySpecialists} from '../crew-matches.mjs';
import {styleTeams,styleRoles,requestedStyles} from './style-teams.mjs';
import {formatHints,positivePitch} from './screen.mjs';
import {genreTeams,requestedGenres,genreRoles} from './genre-teams.mjs';
import {stepLimit} from './paths.mjs';

// Only match requested outcomes. A team can include an editor, a tester
// or an engineer without becoming a match for every mention of that job.
const goals={
  return:'npc|npcs|conversation|remembers|companion|dialogue|dialog tree|npc behavior|live ai character',
  universe:'worldbuilding|world building|lore|world rules|story bible|fictional world|invent a world',
  adapt:'adapt|adaptation|adapt a book|story into|novel into|book into|book film and game',
  arc:'series|episodes|storyline|narrative arc|story arc|season|foreshadowing',
  npcreply:'quest conversation|npc replies|npc reactions|quest dialogue|direct a reply|keeper replies|quest giver',
  quest:'branching|rpg|role playing game|quests|quest|consequences|player choices',
  speak:'voice|voices|voiceover|voice over|voice acting|dubbing|dub|lip sync|lipsync|cast voices',
  character:'character design|character development|wardrobe|costume|makeup|fashion|outfit|casting',
  designsheet:'model sheet|turnaround|visual development|production design|set dressing|prop design|hero prop|environment art|character silhouette|lookdev artist',
  finishcel:'animation cleanup|cleanup animation|clean up animation|ink and paint|drawn effects|2d effects|animation checker|animation retakes|inbetweens|inbetweening|finish a hand drawn shot',
  framecamera:'camera key|camera keys|camera keyframe|key a camera|camera team|lens and focus|truck and dolly|dolly and focus',
  multiplane:'multiplane|multiplane camera|parallax shot|parallax camera|parallax layers|background painting|painted backgrounds|background painter|layered shot',
  duet:'two performers|two cartoon characters|animated pair|drawn exchange|anime duet|animated exchange',
  cel:'cartoon|cel|anime|animation|hand drawn|hand drawn animation|2d animation',
  feature:'stylized 3d|pixar|3d animation|animated feature|feature animation|3d cartoon|3d performance',
  fabric:'fabric|cloth|cloth physics|drape|cape|rig clothing|flowing dress|flowing scarf|cloth simulation',
  miniature:'stop motion|stopmotion|claymation|miniatures|puppet animation',
  location:'location shoot|exterior scene|outdoor scene|film outdoors|location scouting|outdoor shoot',
  camera:'blender|camera|cinematography|cinematographer|shot list|blocking|dolly|camera move|blender shots',
  take:'cutaway|cutaways|storyboard|storyboarding|generated shot|higgsfield|google flow|video prompt',
  creaturemotion:'creature animator|creature animation|creature locomotion|monster movement|creature gait|creature motion|animal locomotion|quadruped',
  facekey:'change of expression|facial expression|face key|direct a reaction|brow angle|mouth corners',
  posecrew:'pose keys|key a pose|3d pose|pose team|key pose|pose crew|pose editor|pose keyframes',
  acting:'body language|physical acting|acting performance|facial acting|facial animation|movement direction|animation supervision|motion capture|mocap|gameplay animation',
  soundpost:'foley artist|foley|sound supervision|sound editorial|sound post|adr|dialogue cleanup|dialogue editing|room tone|spatial audio|positional audio|audio attenuation',
  sound:'sound|sfx|sound effects|foley|music|score|narration|soundtrack|soundscape|mix audio',
  finish:'rough cut|color grade|colour grade|color grading|composite|compositing|edit video|video editing|film editing|vfx|visual effects',
  play:'playable film|playable movie|interactive film|interactive movie|take control|step into the film|hand control',
  resume:'cutscene|cutscenes|return control|skip the film|skip a movie|skip the cutscene|after a cut',
  first:'first minute|first game|tutorial|onboarding|teach the player|gdd|game design document',
  combat:'fight|boss battle|monsters|enemies|weapons|attacks|weaponry|action combat|combat',
  shooter:'first person shooter|fps game|fp shooter|shooter|target range|first person',
  playhero:'playable drawing|playable cartoon|playable anime|run cycle|animated sprite|player sprite|draw a player',
  scroll:'sidescroller|side scroller|side scrolling|platformer|platform game|jumping game|jump physics',
  stealth:'stealth|metal gear solid|infiltration|sneak|sneaking|avoid guards',
  life:'sims style|life sim|life simulation|household|daily routines|everyday life',
  craft:'craft|crafting|progression|economy|inventory|resource loop|xp|upgrade tree',
  mmo:'mmorpg|mmo|online rpg|massively multiplayer|persistent world|persistent multiplayer|live operations',
  party:'multiplayer|co op|coop|online play|lobby|reconnect|party game',
  spatial:'ar|vr|xr|augmented reality|virtual reality|mixed reality|spatial interaction',
  look:'look development|visual style|color gradients|colour gradients|palette|futurism|styling|concept art|art direction',
  real:'live action|hyperrealistic|hyperrealism|photorealistic|photorealism|realistic lighting|real camera',
  places:'google earth|street view|real city|real location|playable city|indoor scan|recreate a place|recreate a city|photogrammetry|gaussian splats|gaussian splatting|terrain mapping|reconstruction',
  weather:'weather|ocean|water|storm|wind|foliage|waves|water physics|terrain generation',
  flight:'aerial|flyover|drone|fly through|landscape film|landscape shot',
  voxel:'voxel|voxels|voxel world|block world',
  assets:'free assets|free models|textures|asset rights|free textures|poly haven|polyhaven|3d model|import assets',
  sprites:'sprites|sprite sheet|pixel art|tileset|icons|transparent png|2d assets',
  studio:'studio meeting|department heads|pitch ideas|brainstorm|inspiration|dreamer|producer meeting',
  build:'editor automation|gameplay systems|editor manipulation|automate the editor|engine integration',
  fix:'debug|debugging|crash|crashes|bugs|fix a bug|workaround|troubleshoot|error message',
  review:'qa|playtest|playtesting|testing|playability',
  access:'controls|controller|menus|menu|hud|ui|ux|accessibility|accessible',
  trailer:'trailer|trailers|teaser|promo clip|shorts|gameplay highlights',
  ad:'ad|ads|advertisement|commercial|commercials|product video|product launch',
  steam:'steam|steam page|store page|wishlist|wishlists',
  mobile:'mobile|mobile game|phone controls|mobile release',
  launch:'marketing|social media|promotion|campaign|community|launch|market my game|distribution'
};
const norm=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const namedTeams=[...genreTeams,...styleTeams];
export const phrases=[...namedTeams.map(({key,terms})=>[key,terms]),
  ...Object.entries(goals).map(([key,v])=>[key,v.split('|')])];
const game=new Set(['game','ar','vr','mmo']);
const film=new Set(['film','feature','animation','stopmotion','series','interactive','short']);

export function matchingTeams(text,teams,{requested,excluded},entries){
  const input=norm(positivePitch(text));
  if(!input)return [];
  const words=' '+input+' ';
  const hit=term=>words.includes(' '+term+' ');
  const format=' '+norm(formatHints(positivePitch(text)))+' ';
  const styleHit=term=>format.includes(' '+term+' ');
  const evidence=new Map();
  function add(key,terms,points){
    const pick=teams.get(key);
    if(!pick||!terms.length||pick.steps.some(k=>entries.get(k).roles.some(id=>excluded.has(id))))return;
    const prior=evidence.get(key);
    if(!prior||prior.points<points)evidence.set(key,{pick,terms,points});
  }
  for(const [key,tags] of phrases){
    if(genreRoles.has(key)&&!requested.has(genreRoles.get(key)))continue;
    if(styleRoles.has(key)&&!requested.has(styleRoles.get(key)))continue;
    if(key==='mobile'&&['ios-release-specialist','android-release-specialist'].some(id=>requested.has(id)))continue;
    if(key==='steam'&&hit('steam')&&!requested.has('steam-release-specialist'))continue;
    const has=styleRoles.has(key)||['cel','feature','miniature','real','sprites','look'].includes(key)?styleHit:hit;
    const terms=tags.filter(t=>t!=='score'||requested.has('score-composer')).filter(has).filter(t=>!tags.some(s=>s!==t&&s.includes(t)&&has(s)));
    if(terms.length)add(key,terms,Math.max(...terms.map(t=>t.split(' ').length))*8+Math.min(6,terms.length*2));
  }
  const drawn=['cartoon','anime','animated','hand drawn','2d','drawn'].find(hit);
  const pair=['pair','duet','two actors','two characters','two performers','2 characters','2 actors','two cartoon characters','two anime characters'].find(hit);
  const hero=['platformer','jumping game','side scroller','playable character','playable hero','run cycle'].find(hit);
  if(drawn&&pair)add('duet',[pair,drawn],48);
  if(drawn&&hero)add('playhero',[hero,drawn],48);
  if(/\b(?:fps|fp)\b/u.test(input)&&!/\b\d+\s*fps\b/u.test(input))add('shooter',['fps'],16);
  if(hit('vr'))add('spatial',['vr'],17);
  if(hit('book')&&hit('film')&&hit('game'))add('adapt',['book','film','game'],54);
  if(!requested.has('blender-camera-and-shots-specialist')&&requested.has('blender-build-specialist')&&
    !['camera','lens','shot list','cinematography'].some(hit)){
    evidence.delete('camera');
    if(['model','3d model','models','free assets','assets'].some(hit))add('assets',['blender'],10);
  }
  if(evidence.has('duet')||evidence.has('playhero')){
    evidence.delete('cel');
    // A style adjective alone should not add a second animation crew.
    for(const key of ['toonacting','animecut']){
      const terms=evidence.get(key)?.terms;
      if(terms?.length===1&&['cartoon','anime'].includes(terms[0]))evidence.delete(key);
    }
  }
  // Do not duplicate a broad suggestion based only on words already
  // covered by the specific team. Keep extra requests like a tile set.
  for(const [key,broader] of [
    ['featurepose','cel'],['claytake','cel'],['toonacting','cel'],['animecut','cel'],['paperjoint','cel'],['titlemove','cel'],
    ['spritegrid','sprites'],['featurepose','feature'],['claytake','miniature'],
    ['platefit','real'],['futurekit','look']
  ]){
    const selected=evidence.get(key);
    const generic=evidence.get(broader);
    if(selected&&generic?.terms.every(t=>selected.terms.some(s=>s.includes(t))))evidence.delete(broader);
  }
  if(evidence.has('playhero'))evidence.delete('scroll');
  if(evidence.has('feature')||evidence.has('miniature'))evidence.delete('cel');
  if(evidence.has('mmo')&&hit('online rpg')&&!hit('quest'))evidence.delete('quest');
  return [...evidence.values()].sort((a,b)=>b.points-a.points||
    words.indexOf(a.terms[0])-words.indexOf(b.terms[0])).slice(0,4);
}

// A mixed proposal is still an ordinary lineup. Keep production work
// before distribution, preserve the internal order of each chosen team
// and name every requested target exactly once.
export function combinedPlan(selected,targets,entries,brief,individual=[],current){
  const delivery=new Set(['steam','trailer','launch','review']);
  const first=selected.filter(row=>!delivery.has(row.key));
  const last=selected.filter(row=>delivery.has(row.key));
  const all=new Set([...selected.flatMap(t=>t.steps)]);
  const remaining=targets.filter(k=>!all.has(k));
  const priority=[...new Set([
    ...individual,
    ...first.flatMap(t=>t.steps),
    ...remaining.filter(k=>!k.endsWith('-release-specialist')),
    ...last.flatMap(t=>t.steps),
    ...remaining.filter(k=>k.endsWith('-release-specialist'))
  ])];
  if(!priority.length||priority.length>stepLimit||priority.some(k=>!entries.has(k)))return null;
  // An editor shared by two crews waits for both prerequisites, even
  // when the request mentioned editing before camera work.
  const waiting=new Map(priority.map(key=>[key,new Set()]));
  for(const team of selected){
    team.steps.forEach((key,i)=>{
      if(i)waiting.get(key).add(team.steps[i-1]);
    });
  }
  const steps=[];
  while(waiting.size){
    const next=priority.find(key=>waiting.get(key)?.size===0);
    if(!next)return {conflict:'These teams need the same steps in opposite orders. Keep one team and add the other tasks by hand.'};
    steps.push(next);
    waiting.delete(next);
    for(const needs of waiting.values())needs.delete(next);
  }
  const choices=[...first,...last];
  const primary=choices[0];
  const kinds=new Set(first.map(t=>t.kind));
  const interactive=kinds.has('interactive');
  const gameKind=first.find(row=>game.has(row.kind))?.kind;
  const filmKind=first.find(row=>film.has(row.kind))?.kind;
  const cross=gameKind&&filmKind;
  let kind=kinds.has('adaptation')?'adaptation':cross?'filmgame':
    interactive?'interactive':gameKind??filmKind??primary?.kind??(targets.length?'game':current);
  if(kind==='ar'&&/\b(?:vr|virtual reality)\b/iu.test(positivePitch(brief)))kind='vr';
  const extra=choices.length-1;
  const title=primary?primary.title+(extra>0?' + '+extra+' more':''):(individual.length?'Ask ':'Check ')+entries.get(steps[0]).name;
  const people=new Set(steps.flatMap(k=>entries.get(k).roles));
  const count=steps.reduce((n,k)=>n+entries.get(k).roles.length,0);
  const summary=steps.length+(steps.length===1?' step':' steps')+' · '+people.size+(people.size===1?' person':' people')+
    ' · '+count+(count===1?' assignment':' assignments');
  return {title:title.slice(0,100),kind,steps,summary,
    ask:primary?.ask??(individual.length?'What should each person deliver, and who needs it next?':'Which build and target should the specialist check?'),
    check:choices.length?choices.map(t=>t.check).join(' '):steps.map(k=>entries.get(k).check).join(' ')};
}
export function matchPeople(brief,catalog){
  const result=identifySpecialists(brief,catalog.briefTerms);
  const requested=new Set([...requestedStyles(brief,requestedGenres(brief,result.matches)),...result.namedLeads]);
  const excluded=new Set(result.omitted);
  return {requested,excluded,reviews:result.reviews};
}

export function offerLineup({el,element,entries,teams,targets,use,catalog,kind}){
  const panel=el('match'),list=el('candidates'),choice=el('choose'),brief=el('brief');
  const people=el('match-count'),order=el('match-order');
  const names=new Map(catalog.people.map(p=>[p.id,p]));
  let draft,last;
  function show(){
    const picks=[],systems=[],solo=[];
    for(const item of list.querySelectorAll('input[data-goal]:checked'))picks.push(teams.get(item.dataset.goal));
    const included=new Set(picks.flatMap(p=>p.steps));
    for(const item of list.querySelectorAll('input[data-target]')){
      const inTeam=included.has(item.value);
      if(inTeam&&!item.disabled){
        item.dataset.was=String(item.checked);
        item.checked=true;
      }else if(!inTeam&&item.disabled)item.checked=item.dataset.was==='true';
      item.disabled=inTeam;
      item.parentElement.querySelector('small').textContent=inTeam?'Included in a chosen team':entries.get(item.value).lead;
      if(item.checked)systems.push(item.value);
    }
    const coverage=new Set([...included,...systems].flatMap(k=>entries.get(k).roles));
    const named=list.querySelectorAll('input[data-personal]');
    for(const item of named){
      const id=item.dataset.personal;
      const assigned=included.has(item.value);
      item.disabled=assigned;
      if(!item.dataset.choice)item.checked=assigned||!coverage.has(id)&&named.length<=stepLimit;
      else item.checked=assigned||item.dataset.choice==='yes';
      const relationship=assigned?'Already a separate assignment':coverage.has(id)?'Also on a chosen team':names.get(id).team;
      item.parentElement.querySelector('small').textContent=relationship+' · '+names.get(id).purpose;
      if(!assigned&&item.checked)solo.push(item.value);
    }
    if(named.length){
      const group=named[0].closest('details');
      group.querySelector('summary').textContent='Named specialists · '+named.length+(solo.length?' · '+solo.length+' separate':'');
    }
    draft=combinedPlan(picks,systems,entries,brief.value,solo,kind.value);
    const conflict=draft?.conflict;
    if(conflict)draft=null;
    choice.disabled=!draft;
    people.textContent=conflict?conflict:draft?draft.summary:
      picks.length+systems.length+solo.length?'Choose fewer assignments to stay within '+stepLimit+' steps.':'Choose an outcome, target or person.';
    order.replaceChildren();
    choice.textContent=draft?'Use '+draft.steps.length+(draft.steps.length===1?' step':' steps'):'Choose an order';
    if(!draft)return;
    for(const id of draft.steps){
      const row=entries.get(id);
      const li=element('li',row.name);
      if(row.roles.length>1)li.append(element('span',row.lead,'ws-caption'));
      order.append(li);
    }
  }
  function option(box,key,title,why,active){
    const label=element('label'),input=element('input');
    input.type='checkbox';input.value=key;input.checked=active;
    const words=element('span',title);
    words.append(element('small',why));
    label.append(input,words);
    box.append(label);
    return input;
  }
  list.onchange=e=>{
    if(e.target.hasAttribute('data-personal'))e.target.dataset.choice=e.target.checked?'yes':'no';
    show();
  };
  choice.onclick=()=>{
    show();
    if(!draft)return;
    panel.open=false;
    use(draft);
  };
  return ()=>{
    if(last===brief.value)return;
    last=brief.value;
    const mentions=matchPeople(last,catalog);
    el('council').hidden=!mentions.reviews.length;
    const hints=targets(mentions);
    const {requested}=mentions;
    const rows=matchingTeams(last,teams,mentions,entries);
    const individuals=[...requested].filter(id=>entries.has('@'+id)&&!hints.includes(id));
    list.replaceChildren();
    panel.hidden=!last.trim()||!rows.length&&!hints.length&&!individuals.length;
    if(panel.hidden){panel.open=false;draft=null;return;}
    el('match-title').textContent=rows.length?'Team match · '+rows[0].pick.title:hints.length?'Check your targets':'Specialists for this request';
    for(const [i,{pick,terms}] of rows.entries()){
      const why=terms.filter(term=>!terms.some(s=>s!==term&&s.includes(term))).slice(0,3).join(' · ');
      option(list,pick.key,pick.title,why+' · '+pick.summary,i===0).dataset.goal=pick.key;
    }
    if(hints.length){
      list.append(element('strong','Engine and platform checks'));
      for(const key of hints){
        const row=entries.get(key);
        option(list,key,row.name,row.lead,true).dataset.target='';
      }
    }
    if(individuals.length){
      const separate=element('details');
      separate.open=!rows.length&&!hints.length;
      separate.append(element('summary'),element('p','People outside the team get their own step. You can add a separate assignment for someone already on a team.','ws-caption'));
      for(const id of individuals)
        option(separate,'@'+id,names.get(id).name,'',false).dataset.personal=id;
      list.append(separate);
    }
    show();
  };
}
