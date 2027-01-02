import {positivePitch,formatHints,interactivePicture,raceWords} from '../workspace/screen.mjs';

// These are starting points for a creator to change. A match never installs
// software, selects a provider, claims compatibility or authorizes a task.
export const pitchOpenings=Object.freeze({
  all:'A book, a film and a game.',book:'A book.',film:'A book and a film.',game:'A book and a game.',own:''
});
export const formats={
  game:'Game',mmo:'Online world',ar:'Augmented reality',vr:'VR or mixed reality',
  film:'Film',animation:'Drawn animation',feature:'3D animation',stopmotion:'Stop motion',
  series:'Series',interactive:'Playable film',ad:'Ad',trailer:'Trailer',
  short:'Short video',book:'Book',other:'Custom work'
};
export const mediaFor=kind=>['game','mmo','ar','vr'].includes(kind)?'game':
  [...pictureKinds,'series','interactive'].includes(kind)?'film':'content';
export const playKinds=Object.freeze(['game','ar','vr','mmo','interactive']);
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
function tools(text,prose=false){
  const entries=Object.entries(engineNames).flatMap(([key,re])=>{
    if(prose&&key==='brutal'&&!/\bBRUTAL\b|\b(?:in|using|use) [Bb]rutal\b|\b[Bb]rutal [Ee]ngine\b/u.test(text))return [];
    if(prose&&key==='construct'&&!/\b(?:in|using|use) construct\b|\bconstruct (?:2|3|engine)\b/iu.test(text))return [];
    const found=re.exec(text);
    if(!found)return [];
    const suffix=/^\s*(?:(?:v(?:ersion)?|r)\s*)?\d+(?:\.\d+){0,3}(?:[abfp]\d+)?(?:-stable)?\b/i.exec(text.slice(found.index+found[0].length));
    return [{key,name:(found[0]+(suffix?.[0]||'')).replace(/\s+/gu,' '),index:found.index}];
  });
  return entries.sort((a,b)=>a.index-b.index);
}
const unique=list=>[...new Set(list.filter(Boolean))];

// Specify a medium only for a requested picture. A cartoon platformer
// is a game. A platformer plus a cartoon short calls for two crews.
// A creator can group unrelated work without adapting one story into
// another. Do not infer that from a story about a separated character or
// from the phrases “independent film” and “standalone version” alone.
export function separatePieces(brief){
  const words=positivePitch(brief);
  return /\b(?:unrelated|separate) (?:[\w-]+ ){0,2}(?:books?|novels?|films?|movies?|shorts?|games?|platformers?|RPGs?|series|pieces?|projects?|productions?|stories|works?|versions?|adventures?)\b/iu.test(words)||
    /\bindependent (?:projects|stories|productions|pieces|works)\b|\b(?:keep|make) (?:these|them|the stories|the projects) (?:completely )?(?:separate|independent)\b|\b(?:are|remain|stay) unrelated\b/iu.test(words);
}

export const pictureKinds=['film','animation','feature','stopmotion'];
const animationTypes=[
  ['stopmotion',/\b(?:stop[- ]?motion|claymation|puppet animation)\b/iu],
  ['feature',/\b(?:3[ -]?d (?:character |stylized |cartoon |feature |computer )?(?:animat\w*|cartoon|anime|short|film)|cg(?:i)? animat\w*|animated feature|feature animation|pixar[- ](?:style|like))\b/iu],
  ['animation',/\b(?:anime|cartoon|hand[- ]drawn|2[ -]?d animat\w*|cel animation|frame[- ]by[- ]frame animation)\b/iu]
];
const filmWords=/\b(?:movies?|films?|documentar(?:y|ies)|live[- ]action (?:shorts?|scenes?|videos?)|music videos?|short animation|animated (?:shorts?|scenes?|sequences?|features?))\b/iu;
const gameWords=/\b(?:games?|visual novels?|multiplayer|platformers?|side[- ]?scrollers?|RPGs?|shooters?|simulators?|rogue[- ]?(?:like|lite)s?|puzzlers?|kart[- ]racers?|turn[- ]based tactics|real[- ]?time strategy|RTS|FPS)\b/iu;
const commercial=/\b(?:trailers?|ads?|adverts?|teasers?|commercials?|advertisements?|promos?|series|episodes?|short videos?|social videos?)\b/iu;
function picture(text){
  if(commercial.test(text))return;
  if(/\b(?:books?|novels?) (?:about|of|on|with)\b/iu.test(text))return;
  const style=animationTypes.find(([,re])=>re.test(text));
  const explicit=filmWords.test(text)||/\b(?:anime|cartoon|animated) (?:short|scene)\b/iu.test(text);
  const detail=gameWords.test(text)||/\b(?:assets?|models?|sprites?|avatars?|characters?|textures?|costumes?|shaders?|logos?|icons?|MMO\w*)\b/iu.test(text);
  if(style&&(explicit||!detail||!gameWords.test(text)&&/\b(?:cartoon|anime|animation) (?:about|with|where|featuring)\b/iu.test(text)))return style;
  if(filmWords.test(text))return ['film',filmWords];
}

// Only split a list when the next phrase names another deliverable.
// Device pairs, version numbers and "life with a cartoon character"
// must stay with the work they describe.
function startsPiece(tail){
  const title=tail.replace(/^\s*(?:(?:and|plus|then)\s+){0,2}(?:(?:make|create|cut|produce|build|animate|plan|include|add)\s+)?/iu,'')
    .replace(/^(?:(?:an?|the|my|our|its|their|that|this)\s+)?/iu,'')
    .replace(/^(?:(?:\d+[- ]second|interactive|feature|full|standalone|separate|independent|playable|vertical|short|social|TV|stylized|futuristic|photorealistic|realistic|companion|launch|promo|official|theatrical)\s+){1,3}/iu,'');
  if(/^(?:(?:3[ -]?d|2[ -]?d|anime|cartoon|stop[- ]?motion) )?(?:animated |cartoon |anime )?(?:characters?|sprites?|icons?|assets?|textures?|avatars?|heroes?|costumes?|objects?|backgrounds?|cutscenes?)\b/iu.test(title))return false;
  if(/^(?:(?:illustrated|picture|graphic|children['’]s|comic|chapter|middle[- ]grade|young adult|sci[- ]fi|fantasy|companion|interactive|printed|print|digital)\s+){1,3}(?:books?|novels?)\b/iu.test(title))return true;
  if(/^(?:books?|novels?|visual novels?|films?|movies?|shorts?|games?|AR|VR|XR|augmented reality|virtual reality|ads?|trailers?|teasers?|series|MMO(?:RPG)?|commercials?|platformers?|video games?|animation|music video)\b/iu.test(title))return true;
  if(/^(?:iOS|Android|PC|desktop|mobile|browser|console|web)\s+(?:game|platformer|RPG|shooter)\b/iu.test(title))return true;
  if(/^(?:live[- ]action|animated) (?:scene|feature|film|short)\b/iu.test(title))return true;
  return /^(?:2[ -]?d|3[ -]?d|hand[- ]drawn|anime|cartoon|stop[- ]?motion|claymation)\b(?=\s+(?:animat\w*|cartoon|anime|short|scene|film|movie|feature|and|plus|with|for|about|at|in|set|on|where)\b|[.,;!?]|$)/iu.test(title);
}

// A physical book in a shot is a prop. A companion book is a piece.
const bookProp=/\b(?:finds?|reads?|holds?|carries|carrying|opens?|steals?|with)\s+(?:(?:an?|the) )?(?:(?!companion )\w+ ){0,2}(?:books?|novels?)(?= (?:on|in|under|beside|by|inside|at|lying|sitting|open)\b)/iu;

function portions(vision){
  const parts=[];
  for(const phrase of vision.split(/[.!?](?=\s|$)|[;\n]/u)){
    let from=0;
    for(const match of phrase.matchAll(/,|\b(?:and|plus|with|then)\b|[+&]/giu)){
      const start=match.index+match[0].length;
      const tail=phrase.slice(start);
      if(!startsPiece(tail))continue;
      if(/^with$/iu.test(match[0])&&bookProp.exec(phrase.slice(match.index))?.index===0)continue;
      parts.push(phrase.slice(from,match.index));
      from=start;
    }
    parts.push(phrase.slice(from));
  }
  // “An animated film. Make it anime.” refines the film already in
  // the pitch. Keep an independently requested short or series separate.
  const grouped=[];
  let film=-1;
  for(const part of parts){
    if(film>=0&&/^\s*(?:make|draw|animate|render) (?:it|the film|the movie) (?:in |as )?(?:an? )?(?:anime|cartoon|hand[- ]drawn|3d animat\w*|stop[- ]?motion)\b/iu.test(part)&&
      !commercial.test(part)&&!gameWords.test(part)&&!/\b(?:short|another|separate)\b/iu.test(part)){
      grouped[film]+='. '+part.trim();
      continue;
    }
    if(/\b(?:animated (?:film|movie)|film|movie)\b/iu.test(part)&&!commercial.test(part)&&!gameWords.test(part))film=grouped.length;
    else if(gameWords.test(part)||commercial.test(part))film=-1;
    grouped.push(part);
  }
  return grouped;
}
function kinds(text){
  text=formatHints(text);
  // Keep the subject of an adaptation out of the format list. The next
  // requested piece has already been separated by portions().
  text=text.replace(new RegExp(bookProp,'giu'),' ');
  if(!/\b(?:visual|game|movie|film|video|teaser|trailer|ad|series|advert)\b.*\b(?:books?|novels?)\b/iu.test(text))
    text=text.replace(/\b(books?|novels?)\s+(?:about|where|featuring|based on)\b.*$/iu,'$1');
  const found=[];
  const scan=(kind,re)=>{const index=text.search(re);if(index>=0)found.push({index,kind});return index>=0};
  // “A game about a lost book” and “a novel mechanic” aren't requests for a manuscript.
  if(!/\b(?:game|film|movie|trailer|ad|visual)\b.*\b(?:books?|novels?)\b/i.test(text))
    scan('book',/\b(?:books?|novels?)\b(?=\s*(?:$|[,;:.!?+&]|\b(?:about|called|titled|in|on|with|for|and|plus|series|set|where|that)\b))/i);
  const interactive=scan('interactive',interactivePicture);
  // A "playable animated short film" is one piece. Keep a separate
  // standalone film in the same request, and preserve its word position.
  if(interactive)text=text.replace(interactivePicture,match=>' '.repeat(match.length));
  const online=scan('mmo',/\b(?:MMO(?:RPG|FPS)?s?|massively multiplayer|persistent (?:online |shared )?worlds?|online (?:worlds?|RPGs?|multiplayer)|multiplayer online)\b/i);
  const ar=scan('ar',/\b(?:AR|augmented reality|WebAR|ARKit|ARCore)\b/i);
  const vr=scan('vr',/\b(?:VR|virtual reality|XR|mixed reality|WebXR)\b/i);
  scan('series',/\b(?:series|episodes?|season)\b/i);
  scan('ad',/\b(?:ads?|adverts?|commercials?|advertisements?|promo spots?)\b/i);
  scan('trailer',/\b(?:trailers?|teasers?)\b/i);
  scan('short',/\b(?:short videos?|social videos?|shorts|reels?)\b/i);
  const embedded=/\b(?:trailer|ad|advert|teaser|commercial) (?:of|for) (?:a |the )?/iu.test(text);
  if(!embedded&&(!interactive||/\b(?:standalone|feature|short|linear) (?:movies?|films?)\b/iu.test(text))){
    const requested=picture(text);
    if(requested)scan(...requested);
  }
  const subject=found.some(f=>pictureKinds.includes(f.kind))&&/\bfor (?:an? |the )?(?:\w+ )?(?:game|platformer|shooter|rpg)\b/iu.test(text);
  if(!online&&!embedded&&!subject&&(!(ar||vr)||/\b(?:and|plus|with) (?:an? )?(?:AR|VR|XR|game|platformer)\b/iu.test(text)))
    scan('game',gameWords);
  return found.sort((a,b)=>a.index-b.index).map(f=>f.kind);
}
// A multi-piece pitch may mix settings for different works. Ambiguous
// clauses and duplicate formats require direction on the individual piece.
export function setupDirection({vision,outputs},row){
  const title=row.name===formats[row.kind]?'':row.name;
  const direction=[row.action,row.feeling,row.rule,row.feedback].filter(Boolean).join('. ');
  const local=[direction,title].filter(Boolean).join('. ');
  // A continuity rule alone should not erase the action or medium from
  // this piece's own pitch. Explicit direction still replaces that pitch.
  if(row.action||row.feeling||row.feedback||outputs.filter(o=>o.kind===row.kind).length!==1)return local;
  const brief=positivePitch(vision);
  const parts=portions(brief).map(text=>({text,found:kinds(text)}));
  if(outputs.length===1&&parts.every(({found})=>found.every(k=>k===row.kind)))return [local,brief].filter(Boolean).join('. ');
  return [local,...parts.filter(({found})=>found.length===1&&found[0]===row.kind).map(r=>r.text)].filter(Boolean).join('. ');
}

export function suggestOutputs(vision,media){
  // Split coordinated formats only when a new format starts the phrase.
  // “iOS and Android” stays intact, as do “Game in Godot 4.8” and tool names.
  const pieces=portions(positivePitch(vision)),groups=new Map(),technical=[];
  for(const piece of pieces){
    const requested=kinds(piece);
    for(const kind of requested)groups.set(kind,((groups.get(kind)||'')+' '+piece).trim());
    // A separate instruction can belong to one playable piece. Without a
    // named engine the devices could equally belong to a video or a book.
    if(!requested.length&&/^\s*(?:launch|ship|build|publish|deploy|export|release|target|use|using|develop|support)\b/iu.test(piece)&&
        tools(piece,true).length===1)technical.push(piece);
  }
  const games=[...groups.keys()].filter(key=>playKinds.includes(key));
  if(games.length===1&&technical.length){
    const key=games[0];
    groups.set(key,[groups.get(key),...technical].join('. '));
  }
  // A driving instruction can belong to an existing film or book.
  if(!groups.size&&raceWords.test(positivePitch(vision)))groups.set('game',vision);
  if(!groups.size)groups.set(media==='game'?'game':media==='film'?'film':'other',vision);
  const rows=[];
  for(const [kind,portion] of groups){
    const text=groups.size===1?positivePitch(vision):portion;
    const row=firstOutput(kind);
    const engines=playKinds.includes(kind)?tools(text,true):[];
    if(engines.length===1)row.tool=engines[0].name;
    else if(mediaFor(kind)!=='game')row.tool=text.match(/\b(?:Blender|DaVinci Resolve|Premiere Pro|Final Cut Pro|After Effects)(?: \d+(?:\.\d+)*)?\b/i)?.[0]||'';
    const devicesHere=unique(devices.map(([re])=>text.match(re)?.[0]));
    const channels=unique(text.match(/\b(?:Steam(?!\s+(?:Deck|effects?|cloud|rising|engine|from|rises|vents|pours|hiss)\b)|Epic Games Store|Google Play|App Store|GameBrain|itch\.io|YouTube|Instagram|TikTok|TV|cinemas?|broadcast)\b/gi)||[]);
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
    film:'First cut',animation:'First drawings',feature:'First performance',stopmotion:'First pose sequence',ad:'One offer',trailer:'First look',short:'Opening hook',interactive:'First decision',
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
  animation:{
    crew:['animation-layout-artist','cel-animator','compositor'],
    roles:['storyboard-artist','2d-artist','color-gradients-specialist','editor','film-delivery-specialist'],
    first:'Choose one action. Draw the anticipation, contact and recovery. Play the held poses at the intended speed.',
    checks:['Is the action clear as a silhouette?','Count the frames to contact. Does the sound land there?','Compare the saved drawing, final frame and the exported cut.']
  },
  feature:{
    crew:['character-modeler','rigging-specialist','animator','blender-camera-and-shots-specialist'],
    roles:['film-director','lighting-artist','compositor','rendering-and-shader-specialist','editor','film-delivery-specialist'],
    first:'Block one gesture, place the camera and try the motion on the rig before lighting the shot.',
    checks:['Do feet and props stay planted through contact?','Can you read the expression at the final framing?','Check motion, cloth and shadows on a short render at delivery speed.']
  },
  stopmotion:{
    crew:['styling-specialist','blender-build-specialist','animator','blender-camera-and-shots-specialist'],
    roles:['animation-layout-artist','lighting-artist','editor','film-delivery-specialist'],
    first:'Lock the camera and light. Mark the starting pose and shoot one short move with a deliberate hold.',
    checks:['Does a stationary edge stay still?','Play the images in order and check the pace of every hold.','Check the final cut for accidental flicker, slipping feet and visible support rigs.']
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
  const trackEngine=mediaFor(row.kind)==='game'||(row.kind==='interactive'&&engines.length===1);
  const engine=trackEngine&&row.tool.trim()?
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
