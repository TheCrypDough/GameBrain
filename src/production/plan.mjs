// These are starting points for a creator to change. A match never installs
// software, selects a provider, claims compatibility or authorizes a task.
export const pitchOpenings=Object.freeze({
  all:'A book, a film and a game.',book:'A book.',film:'A book and a film.',game:'A book and a game.',own:''
});
export const formats={
  game:'Game',mmo:'Online world',ar:'Augmented reality',vr:'VR or mixed reality',
  film:'Film',series:'Series',interactive:'Playable film',ad:'Ad',trailer:'Trailer',
  short:'Short video',book:'Book',other:'Custom work'
};
export const mediaFor=kind=>['game','mmo','ar','vr'].includes(kind)?'game':
  ['film','series','interactive'].includes(kind)?'film':'content';
export const stages={study:'Look or sound study',first:'First playable or first cut',device:'On the target device',
  outside:'Outside test',candidate:'Release candidate',receipt:'Distribution receipt'};
export const verdicts={revise:'Needs a change',pass:'Met this test',incomplete:'Could not finish'};
export const limits={name:100,tool:120,target:180,channel:180,feeling:220,action:300,feedback:300,rule:300,test:440};
export const maxOutputs=24;
export const visionLimit=4000;
export const keys=Object.keys(limits);
export function firstOutput(kind){
  return {source:null,kind,...Object.fromEntries(keys.map(key=>[key,key==='name'?formats[kind]:'']))};
}

const engineNames={
  'unreal':/\b(?:Unreal(?: Engine)?\b|UE(?=\s*\d))/i,
  'unity':/\bUnity\b/i,'godot':/\bGodot\b/i,
  'three-js':/\b(?:Three|3)[ .]?js\b/i,'babylon-js':/\bBabylon[ .]?js\b/i,
  'ren-py':/\bRen[ '’.]?Py\b/i,'cocos-creator':/\bCocos Creator\b/i,
  'rpg-maker':/\bRPG Maker(?: M[ZV])?\b/i,'roblox-studio':/\bRoblox(?: Studio)?\b/i,
  'web-game':/\b(?:Web game|HTML5|WebGL)\b/i,
  ...Object.fromEntries('Bevy Brutal Phaser GameMaker Construct Defold GDevelop PlayCanvas MonoGame UEFN O3DE'.split(' ')
    .map(name=>[name.toLowerCase(),new RegExp('\\b'+name+'\\b','i')]))
};
const devices=[
  [/\b(?:PC|Windows)\b/i,'windows'],[/\b(?:Linux|Omarchy)\b/i,'linux'],[/\b(?:macOS|Mac)\b/i,'macos'],
  [/\b(?:iOS|iPhone|iPad)\b/i,'ios'],[/\bAndroid\b/i,'android'],[/\bSteam Deck\b/i,'steam'],
  [/\b(?:Web|Browser)\b/i,'browser'],[/\bXbox\b/i,'xbox'],[/\bPlayStation(?: \d)?\b/i,'playstation'],
  [/\b(?:Nintendo )?Switch(?: 2)?\b/i,'nintendo-switch'],[/\bconsoles?\b/i,'console'],
  [/\b(?:mobile|phone|tablet|Quest(?: \d)?|Vision Pro|headset|cinemas?|theaters?|TV)\b/i,'']
];
function tools(text){
  const entries=Object.entries(engineNames).flatMap(([key,re])=>{
    const found=re.exec(text);
    if(!found)return [];
    const suffix=/^\s*(?:(?:v(?:ersion)?|r)\s*)?\d+(?:\.\d+){0,3}(?:[abfp]\d+)?(?:-stable)?\b/i.exec(text.slice(found.index+found[0].length));
    return [{key,name:(found[0]+(suffix?.[0]||'')).replace(/\s+/gu,' '),index:found.index}];
  });
  return entries.sort((a,b)=>a.index-b.index);
}
const unique=list=>[...new Set(list.filter(Boolean))];
function kinds(text){
  const found=[];
  const scan=(kind,re)=>{const index=text.search(re);if(index>=0)found.push({index,kind});return index>=0};
  // “A game about a lost book” and “a novel mechanic” aren't requests for a manuscript.
  if(!/\b(?:game|film|movie|trailer|ad|visual)\b.*\b(?:books?|novels?)\b/i.test(text))
    scan('book',/\b(?:books?|novels?)\b(?=\s*(?:$|[,;:.!?+&]|\b(?:about|called|titled|in|on|with|for|and|plus|series|set|where|that)\b))/i);
  const interactive=scan('interactive',/\b(?:interactive|playable|branching) (?:film|cinema|movie|story|video)s?\b/i);
  const online=scan('mmo',/\b(?:MMO(?:RPG|FPS)?s?|massively multiplayer|persistent (?:online |shared )?worlds?|online (?:worlds?|RPGs?|multiplayer)|multiplayer online)\b/i);
  const ar=scan('ar',/\b(?:AR|augmented reality|WebAR|ARKit|ARCore)\b/i);
  const vr=scan('vr',/\b(?:VR|virtual reality|XR|mixed reality|WebXR)\b/i);
  scan('series',/\b(?:series|episodes?|season)\b/i);
  scan('ad',/\b(?:ads?|adverts?|commercials?|advertisements?|promo spots?)\b/i);
  scan('trailer',/\b(?:trailers?|teasers?)\b/i);
  scan('short',/\b(?:short videos?|social videos?|shorts|reels?)\b/i);
  if(!interactive||/\b(?:standalone|feature|short|linear) (?:movies?|films?)\b/i.test(text))
    scan('film',/\b(?:movies?|films?|documentar(?:y|ies))\b/i);
  const embedded=/\b(?:trailer|ad|advert|teaser|commercial) (?:of|for) (?:a |the )?/i.test(text);
  if(!online&&!embedded&&(!(ar||vr)||/\b(?:and|plus|with) (?:an? )?(?:AR|VR|XR|game|platformer)\b/i.test(text)))
    scan('game',/\b(?:games?|visual novels?|multiplayer|platformers?|side[- ]?scrollers?|RPGs?|shooters?|simulators?|roguelikes?|puzzlers?|RTS|FPS)\b/i);
  return found.sort((a,b)=>a.index-b.index).map(f=>f.kind);
}
export function suggestOutputs(vision,media){
  // Split coordinated formats only when a new format starts the phrase.
  // “iOS and Android” stays intact, as do “Game in Godot 4.8” and tool names.
  const pieces=vision.split(/(?:[.!?](?=\s|$)|[;\n]|(?:,|\b(?:and|plus|with)\b|\+)\s*(?:(?:and|plus)\s+)?(?=(?:(?:an?|the|my|our)\s+)?(?:(?:\d+[- ]second|interactive|feature|standalone|playable|vertical|short|social)\s+)?(?:books?|novels?|films?|movies?|shorts?|games?|AR|VR|XR|augmented reality|ads?|trailers?|teasers?|series|MMO(?:RPG)?|commercials?|platformers?)\b))/iu),groups=new Map();
  for(const piece of pieces){
    for(const kind of kinds(piece))groups.set(kind,((groups.get(kind)||'')+' '+piece).trim());
  }
  if(!groups.size)groups.set(media==='game'?'game':media==='film'?'film':'other',vision);
  const rows=[];
  for(const [kind,portion] of groups){
    const text=groups.size===1?vision:portion;
    const row=firstOutput(kind);
    if(mediaFor(kind)==='game'){
      const engines=tools(text);
      if(engines.length===1)row.tool=engines[0].name;
    }else row.tool=text.match(/\b(?:Blender|DaVinci Resolve|Premiere Pro|Final Cut Pro|After Effects)(?: \d+(?:\.\d+)*)?\b/i)?.[0]||'';
    const devicesHere=unique(devices.map(([re])=>text.match(re)?.[0]));
    const channels=unique(text.match(/\b(?:Steam(?! Deck)|Epic Games Store|Google Play|App Store|GameBrain|itch\.io|YouTube|Instagram|TikTok|TV|cinemas?|broadcast)\b/gi)||[]);
    row.target=devicesHere.join(', ').slice(0,limits.target);
    row.channel=channels.join(', ').slice(0,limits.channel);
    rows.push(row);
  }
  return rows;
}

export function caption(row){
  if(row.name!==formats[row.kind])return formats[row.kind];
  return row.target||row.channel||row.tool||({
    mmo:'Shared world test',ar:'Surface placement',vr:'Reach and movement',game:'Core loop',
    film:'First cut',ad:'One offer',trailer:'First look',short:'Opening hook',interactive:'First decision',
    series:'Pilot',book:'First chapter',other:'First study'
  })[row.kind];
}

const direction={
  book:{
    crew:['storyline-specialist','character-development-specialist','narrative-continuity-specialist'],
    roles:['narrative-worlds-lead','worldbuilding-specialist','dialogue-specialist','continuity-editor'],
    first:'Write a chapter around a decision. Mark what the reader knows when the character commits.',
    checks:['Can a reader tell what the character wants and what it could cost?',
      'Trace one detail to its payoff. Check the point of view on both pages.',
      'Compare a passage with the shot and the player’s choices. Which facts should hold in every version?']
  },
  game:{
    crew:['gameplay-designer','playability-specialist'],
    roles:['controls-designer','level-designer','gdd-specialist','performance-qa-specialist'],
    first:'Build one room. Let a new player act, see the result and try again.',
    checks:['Can a player discover the first input without coaching?','Change one rule. Compare a clean first run with a retry.','Test save, restart and controls on the intended device.']
  },
  mmo:{
    crew:['mmorpg-specialist','multiplayer-engineer','online-services-engineer'],
    roles:['worldbuilding-specialist','database-engineer','progression-designer','terrain-generation-specialist','performance-qa-specialist','community-lead'],
    first:'Let two players in one district change the same world. Disconnect one and rejoin.',
    checks:['Confirm the server settles a simultaneous claim exactly once.','Reconnect both players and compare shared state, inventory and progress.','Set a population target. Measure latency, load, recovery and cost before expanding.','Test reporting, moderation and safe defaults with new players.']
  },
  ar:{
    crew:['immersiveness-specialist','platform-integration-specialist','input-and-readability-specialist'],
    roles:['geospatial-mapping-specialist','accessibility-qa-specialist','performance-qa-specialist'],
    first:'Place one object on a surface. Walk around it, then recover after tracking is lost.',
    checks:['Keep a usable alternative when camera access is declined.','Check scale, alignment and drift on a real supported device.','Test seated reach, clear space, interruption and return.']
  },
  vr:{
    crew:['immersiveness-specialist','controls-designer','performance-qa-specialist'],
    roles:['platform-integration-specialist','accessibility-specialist','rendering-and-shader-specialist'],
    first:'Build one room with a reachable interaction, recenter and an easy exit.',
    checks:['Test a seated alternative and controller handoff.','Check frame pacing during the busiest action in a real headset.','Ask about comfort after movement, pause and re-entry.']
  },
  film:{
    crew:['film-director','editor','audio-mixer'],
    roles:['screenwriter','storyboard-artist','casting-director','blender-camera-and-shots-specialist','film-delivery-specialist'],
    first:'Cut one turning point. Let the audience notice what changed without an explanation.',
    checks:['Watch the scene muted, then listen without the picture.','Compare the cut with one earlier reaction. Check continuity and timing.','Play the master end to end with captions, sound and credits on the intended screen.']
  },
  series:{
    crew:['screenwriter','film-director','narrative-continuity-specialist'],
    roles:['character-development-specialist','editor','film-delivery-specialist'],
    first:'Cut the pilot opening and its first unanswered question. Sketch the next two payoffs.',
    checks:['Can a viewer explain whose problem it is?','Trace a prop and a promise into episode two.','Review each master for continuity, accessibility and delivery.']
  },
  interactive:{
    crew:['film-director','playable-film-assembly-specialist','playability-specialist'],
    roles:['editor','gameplay-designer','input-and-readability-specialist','audio-mixer'],
    first:'Stage one decision. Play both outcomes, then watch what happens if nobody acts.',
    checks:['Can a viewer sense the decision before the cue?','Play both paths and the timeout. Listen for abrupt sound changes.','Check replay, captions and keyboard or touch controls on the intended screen.']
  },
  ad:{
    crew:['positioning-strategist','trailer-and-shorts-producer','campaign-analyst'],
    roles:['store-copywriter','editor','audio-mixer','asset-rights-specialist','social-media-specialist'],
    first:'Cut a six-second spot around one demonstrable benefit and one clear invitation.',
    checks:['Can a first-time viewer name the offer with sound off?','Verify the claim and permission for each asset.','Check the cropped end card, captions and next action on a real phone.']
  },
  trailer:{
    crew:['trailer-and-shorts-producer','editor','sound-effects-designer'],
    roles:['launch-producer','positioning-strategist','film-delivery-specialist'],
    first:'Open on the promise. Cut to proof, leave a question and end with the next step.',
    checks:['Check every moment against the actual release.','Try a shorter opening with the same audience.','Verify dates, end cards, rights, captions and playback.']
  },
  short:{
    crew:['trailer-and-shorts-producer','editor','social-media-specialist'],
    roles:['score-composer','campaign-analyst','accessibility-qa-specialist'],
    first:'Open with the payoff in view. Cut one vertical scene to a second viewing.',
    checks:['Watch the opening with sound off.','Test subtitle and face placement behind app controls.','Check the last frame and audio loop on a phone.']
  },
  other:{
    crew:['overall-design-specialist','tool-research-specialist','independent-evidence-reviewer'],
    roles:['inspiration-researcher','accessibility-specialist','platform-integration-specialist'],
    first:'Make one example the audience can experience. Name a visible result and a way to try it again.',
    checks:['Which tools, rights and hardware are essential?','Show the smallest complete experience to a first-time audience.','Reopen the result on the target system without the author present.']
  }
};
export function guideFor(row){
  const base=direction[row.kind],engines=tools(row.tool);
  const engine=mediaFor(row.kind)==='game'&&row.tool.trim()?
    (engines.length===1?engines[0].key:'custom-engine')+'-specialist':null;
  const crew=unique([...base.crew,engine]);
  const release=devices.filter(([pattern,key])=>key&&pattern.test(row.target)).map(([,key])=>key+'-release-specialist');
  if(/\bsteam\b/i.test(row.channel))release.push('steam-release-specialist');
  const roles=unique([...crew,...base.roles,...release,'asset-rights-specialist','publishing-coordinator']);
  const checks=[...base.checks];
  if(engine)checks.push('Use a disposable workspace. Record the exact editor build and plugins, reopen an export and prove rollback.');
  if(release.length)checks.push('Test every target separately, including installation, first launch and updates.');
  return {...base,checks,crew,roles};
}
