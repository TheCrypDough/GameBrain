import {startingTeams} from './starting-teams.mjs';
import {phrases} from './team-matches.mjs';

// A project search can name an outcome before the creator knows a tool.
// Reuse the editable starting teams and their questions. Pick the step
// that addresses the request even when a longer plan begins with design.
const entryPoints={
  return:['characters','characters','npc-behavior-engineer'],
  universe:['bible','lore','worldbuilding-specialist'],
  adapt:['story-lab','adaptation','screenwriter'],
  arc:['manuscript/continuity','narrative','storyline-specialist'],
  quest:['levels','quest','rpg-specialist'],
  speak:['content/voice','dubbing','voice-specialist'],
  character:['casting','portrait','character-development-specialist'],
  cel:['cels','cel','cel-animator'],
  feature:['film-stage','staging','animator'],
  fabric:['content/deformation','drape','fashion-and-costume-designer'],
  miniature:['content/frames/animate','miniature'],
  location:['scout','scouting'],
  camera:['content/shots','camera','blender-camera-and-shots-specialist'],
  take:['content/storyboards','board','storyboard-artist'],
  sound:['content/sounds','sound','sound-effects-designer'],
  finish:['content','cut','editor'],
  play:['content/playable-film','takeover','playable-film-assembly-specialist'],
  resume:['content/playable-film','play','gameplay-designer'],
  first:['levels','design','gameplay-designer'],
  combat:['encounters','combat'],
  shooter:['levels','shooter','first-person-shooter-specialist'],
  playhero:['cels','sprites'],
  scroll:['levels','scroll','sidescroller-specialist'],
  stealth:['levels','stealth','stealth-action-specialist'],
  life:['levels','life','3d-life-simulation-specialist'],
  craft:['systems','systems','mechanics-designer'],
  mmo:['harbor','online','mmorpg-specialist'],
  party:['harbor','online','multiplayer-engineer'],
  places:['places','city','geospatial-mapping-specialist'],
  weather:['content/environment','world','weather-systems-specialist'],
  flight:['landscape','habitat'],
  voxel:['levels','voxel','voxel-specialist'],
  assets:['content/materials','sourcing','free-asset-scout'],
  sprites:['content/frames','pixel'],
  studio:['team','meeting','main-studio-agent'],
  build:['workbench','automate','editor-automation-specialist'],
  fix:['workbench/source-review','debug','debugging-specialist'],
  review:['workbench/browser-qa','proof','playability-specialist'],
  trailer:['content/launch-clips','trailer','trailer-and-shorts-producer'],
  ad:['content/launch-clips','campaign','trailer-and-shorts-producer'],
  steam:['marketing/steam','steam-release-specialist','steam-release-specialist'],
  mobile:['workbench','input','platform-integration-specialist'],
  launch:['marketing/launch','launch','launch-producer']
};

// These tasks go straight to a tool and a single editable workflow. No
// choice contains part of the search text, an account or an asset path.
const tasks={
  audience:['production/audience','launch','growth-strategist','Choose one audience and one moment. Ask what they expect to happen next before making a campaign.'],
  voice:['content/record-voice','dubbing','voice-specialist','Record one line and listen for a clean start and finish before keeping a take.'],
  scan:['splats','city','geospatial-mapping-specialist','Start with The Orrery or an approved scan. Use Walk from here to try a turn.'],
  model:['content/models','model','blender-build-specialist','Check one model’s scale and origin in the scene before placing the rest.'],
  book:['manuscript','fiction','prose-writer','Give the character a reason to act. Try two openings from the same point of view.'],
  film:['story-lab/short','board','film-director','Try two shots. What will the second one change about the first?'],
  replies:['canvas','meeting','project-lead','Choose Combine replies and mark one line in each of two answers before drafting a follow-up.'],
  models:['providers','meeting','project-lead','Check which clients are ready before assigning a model to the next task.'],
  edit:['content','cut','editor','Pin one clip and test a cut. Compare the start and end with the source.'],
  music:['content/music','score','score-composer','Prepare a short original cue. Check the client and cost before generating.'],
  icons:['art-direction/icons','interface','icon-artist','Try one transparent icon over both a light and a dark background.'],
  flow:['content/flow','take','video-prompt-specialist','Import one exported clip and check the camera motion against the shot you planned.'],
  higgsfield:['content/higgsfield','take','video-prompt-specialist','Compare the opening and closing poses before approving a generation.'],
  genie:['content/project-genie','play','gameplay-designer','Import an exported playthrough. Choose the moment where the viewer should take over.'],
  tripo:['content/tripo','model','3d-modeler','Choose one prop. Check its scale and silhouette before putting it in play.'],
  openingMotion:['titles','titlemove','motion-graphics-designer','Save a title, then try a reveal. Give the viewer time to read the complete title at phone size.'],
  opening:['titles','interface','menu-and-hud-specialist','Set a title with room to read. Try it at phone size, then choose a saved level, a film or an animated opening.'],
  titles:['content/details/titles','cut','editor','Time one caption. Check it at phone size and at the next cut.'],
  score:['content/score','score','score-composer','Place one cue against a moment of silence. Check what the timing changes.'],
  crew:['canvas','meeting','main-studio-agent','Bring one decision to Canvas. Ask two department leads what could go wrong.'],
  idea:['production','spark','dreamer','Write what you want someone to feel or do. What could you test in one sitting?']
};

export function creatorRoutes(workflows){
  const tags=new Map(phrases);
  const routes=Object.create(null);
  for(const team of startingTeams(workflows.values())){
    const [tool,job,person]=entryPoints[team.key]??[];
    const work=workflows.get(job??team.steps.find(step=>!step.startsWith('@')));
    const individual=team.key.endsWith('-specialist');
    const terms=individual?[team.key.replace(/(-release)?-specialist$/u,'').replaceAll('-',' ')]:
      [...(tags.get(team.key)??team.terms)];
    routes[team.key]={
      team:team.title,ask:team.ask,tool:tool??work.tool,job:work.key,
      person:person??(individual?team.key:work.jobs[0][0]),terms
    };
  }
  for(const [key,[tool,job,person,ask]] of Object.entries(tasks)){
    routes[key]={tool,job,person,ask,terms:[]};
  }
  return routes;
}

// Runs in the project finder and the floating Guide. This function and
// positivePitch are embedded by jump-host. No requests or browser storage.
export function makeGoalFinder(routes,positivePitch){
  const clean=text=>text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const phrases=[];
  const titles=new Map();
  for(const [key,route] of Object.entries(routes)){
    if(route.team)titles.set(clean(route.team),key);
    for(const term of [route.team,...route.terms]){
      if(!term)continue;
      const value=clean(term);
      if(value)phrases.push([key,' '+value+' ',value.split(' ').length,term===route.team]);
    }
  }
  return query=>{
    const exact=titles.get(clean(query.slice(0,600)));
    if(exact)return exact;
    // Keep a request to skip a cutscene distinct from excluding a topic.
    const ask=query.slice(0,600).replace(/\bskip (?:a |the )?(film|movie|cutscene)\b/giu,'return control');
    const text=clean(positivePitch(ask));
    if(!text)return;
    const has=pattern=>pattern.test(text);
    const film=has(/\b(?:movies?|films?|cinema|screenplay|videos?|cinematic|shorts?)\b/u);
    const game=has(/\b(?:games?|gameplay|playable|player|interactive)\b/u);
    const book=has(/\b(?:novels?|books?|prose|chapters?|manuscript|passage|short story)\b/u);
    if(has(/\b(?:first audience|day (?:one|1) marketing|marketing from day (?:one|1)|find (?:my |our |an? )?(?:first )?(?:players|readers|viewers|audience)|who (?:will|would|might) (?:care|read|watch|play)|grow an audience)\b/u))return 'audience';
    if(has(/\b(?:combine|compare|merge|pick|choose|mix)\b/u)&&has(/\b(?:replies|answers|responses|opinions)\b/u))return 'replies';
    if(has(/\b(?:chat ?gpt|codex|claude|antigravity|gemini|ollama|providers?|subscriptions?)\b/u)||
      has(/\b(?:switch|choose|change|assign|select)\b/u)&&has(/\bmodels?\b/u)&&!has(/\b(?:3d|mesh|blender|tripo)\b/u))return 'models';
    if(has(/\b(?:trailer|trailers|teaser|promo|promotional video|silent hook)\b/u))return 'trailer';
    if(has(/\b(?:ad|ads|advertisements?|advert|commercials?|product video)\b/u))return 'ad';
    if(has(/\b(?:mmorpgs?|mmo rpg|mmos?|online rpg|massively multiplayer|persistent (?:multiplayer )?world)\b/u))return 'mmo';
    if(has(/\b(?:google flow|flow export)\b/u))return 'flow';
    if(has(/\b(?:project genie|google genie)\b/u))return 'genie';
    if(has(/\b(?:higgsfield|seedance)\b/u))return 'higgsfield';
    if(has(/\b(?:eleven ?labs)\b/u))return 'speak';
    if(has(/\b(?:lyria|google music|music (?:from|with|using) google)\b/u))return 'music';
    if(has(/\btripo\b/u))return 'tripo';
    if(has(/\b(?:captions?|subtitles?|srt|vtt)\b/u))return 'titles';
    if(has(/\b(?:(?:main|game|start) menus?|start screens?|title (?:screens?|menus?))\b/u))return 'opening';
    if(has(/\b(?:title (?:animation|sequence|reveal)s?|opening (?:credits|titles?)|animated titles?|animate (?:a |my |the )?titles?)\b/u))return 'openingMotion';
    if(has(/\btitle (?:studio|cards?)\b/u))return 'opening';
    if(has(/\bicons?\b/u))return 'icons';
    if(book&&(film||game||has(/\badapt\b/u)))return 'adapt';
    if(has(/\b(?:return control|cutscenes?)\b/u))return 'resume';
    if(film&&(has(/\b(?:playable|branching|interactive|choose|choices|play through)\b/u)||
      game&&has(/\b(?:turn|into|to|control|decide)\b/u)))return 'play';
    if(has(/\b(?:record|recording|microphone|my own|my)\b/u)&&has(/\b(?:voices?|voiceover|narration|talking)\b/u)&&
      !has(/\b(?:lip sync|lipsync|eleven ?labs|cast|auditions?|sync|mix|edit|cleanup)\b/u))return 'voice';
    if(has(/\b(?:splat(?:s|ting)?|spz|gaussian|guassian|ply)\b/u)&&!has(/\b(?:make|create|train|from|reconstruct|build)\b/u))return 'scan';
    if(has(/\b(?:photos?|photoset|photographs?|images?|pictures?|interiors?|street view|google earth|photogrammetry|reconstruction|house|buildings?|splat|guassian)\b/u)&&
      has(/\b(?:walk|walkable|around|3d|place|house|city|cities|room|inside|map|recreate|reconstruct|enter|train|terrain|world|playable|scans?|splats?|splatting)\b/u)&&
      !has(/\b(?:sim|sims|simulation|voxel|sprite|cartoon|match camera)\b/u))return 'places';
    if(has(/\b(?:cities|city|rooms?|interiors?)\b/u)&&has(/\b(?:real|recreate|reconstruct|scan|rebuild|walkable|map)\b/u))return 'places';
    if(has(/\bblender\b/u)&&has(/\b(?:build|models?|3d|import|glb|geometry|mesh|meshes)\b/u)&&
      !has(/\b(?:shots?|camera|lens|lighting)\b/u))return 'model';
    if(has(/\b(?:stealth game|tactical espionage)\b/u))return 'stealth';
    if(has(/\b(?:2d platformer|side ?scroller|platform game)\b/u))return 'scroll';
    if(game&&has(/\b(?:test|review|playtest)\b/u))return 'review';
    if(has(/\b(?:multi ?player|co ?op|play together|play online|online game|game online|friends online)\b/u))return 'party';
    if(has(/\b(?:remembers?|memory|recall|recognise|recognize)\b/u)&&has(/\b(?:npcs?|character|companion|enemy|conversation|player)\b/u))return 'return';
    if(has(/\b(?:hire|assemble|pick|choose|find|staff|build|select)\b/u)&&has(/\b(?:crew|team|people|specialists?|agents?)\b/u))return 'studio';
    if(has(/\b(?:meet|talk|chat|ask|discuss|message)\b/u)&&has(/\b(?:leads?|agents?|team|crew|departments?|director|producer|specialists?)\b/u))return 'crew';
    if(has(/\b(?:market|promote|publicize|reach people|first players)\b/u))return 'launch';
    if(has(/\b(?:footage|trim|rough cut|timeline|edit clips?|video editing|edit (?:a |my |the )?(?:movie|video|film))\b/u))return 'edit';
    if(has(/\b(?:make|generate|create|write|compose)\b/u)&&has(/\bmusic\b/u))return 'music';
    if(has(/\b(?:compose|score|soundtrack)\b/u)&&!has(/\b(?:player|gameplay|high score|leaderboard|review)\b/u))return 'score';
    if(has(/\b(?:3js|threejs|three js)\b/u))return 'three-js-specialist';
    if(has(/\bue(?:5| 5)?\b/u))return 'unreal-specialist';

    const words=' '+text+' ';
    let key,highest=0;
    for(const [id,term,length,title] of phrases){
      if(!words.includes(term))continue;
      // Favor the longest expression. Engine-specific teams beat a generic
      // platform, and a named style beats the broad animation team.
      const score=length*10+(title?5:0)+(id.endsWith('-specialist')?2:0)+(routes[id].job===id&&id!=='cel'?1:0);
      if(score>highest){highest=score;key=id;}
    }
    if(key)return key;
    if(book)return 'book';
    if(film)return 'film';
    if(has(/\b(?:game|games|level|platformer|gameplay)\b/u))return 'first';
    if(has(/\b(?:my idea|an idea|new idea|start here|i start|where to start|rough idea|plan my project)\b/u))return 'idea';
  };
}
