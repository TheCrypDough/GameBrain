import {specialistTeams,studioLeadership} from '../specialist-roster.mjs';
import {roleAliases} from '../crew-vocabulary.mjs';

// A shared directory for the workspace and the keyboard switcher. All paths
// are maintained here. Search data contains no project text or account state.
const tools={
  Project:[
    ['workspace','Workspace','resume overview latest current continue home'],
    ['workspace/sheets','Production sheets','working documents departments earlier version compare export JSON Markdown proposals'],
    ['workspace/lineups','Team lineups','crew workflow assignments production plan producer order invite multiple departments'],
    ['canvas','Live Canvas','group chat main agent team discuss question review feedback comments'],
    ['','Project overview','files revisions approvals publish release export download builds versions upload'],
    ['production','Production plan','brief outputs schedule continuity project links deliverables'],
    ['decisions','Project decisions','rules approvals direction'],
    ['#project-assets','Project assets','files library pin upload art music footage'],
    ['tools','Project tools','integrations skills find suggest software'],
    ['workbench','Workbench','check build debug engines steam mobile iOS Android platforms'],
    ['team','Studio team','agents roles roster contacts department heads organization'],
    ['missions','Missions','work tasks dispatch approve pause stop permissions yolo'],
    ['#revisions','Revision review','council of judges improvement council reviewers compare approvals QA tests'],
    ['responsibilities','Crew responsibilities','workload status ownership blockers due assignments'],
    ['providers','Providers & models','models switch sign in chatgpt codex claude code google gemini antigravity local ollama OpenBot']
  ],
  Write:[
    ['manuscript','Manuscript','author chapter book novel draft write adapt'],
    ['manuscript/screenplays','Screenplays','script film movie screenplay action dialogue FDX Fountain scriptwriting'],
    ['manuscript/find','Find in this story','search clues passages names outlines continuity story bible screenplays boards shot choices'],
    ['manuscript/continuity','Continuity','author guidance character voice motivation clue payoff point of view'],
    ['manuscript/outlines','Outlines','structure plot alternate beats dependencies'],
    ['manuscript/map','Chapter map','book chapters structure outline links impact'],
    ['manuscript/reading','Reading copy','export book epub html'],
    ['bible','Story bible','canon narrative worldbuilding character continuity'],
    ['story-lab/new','Write a scene','beat script writing screenplay author'],
    ['story-lab/moment','Rehearse an idea','pitch own moment scene game film plan crew']
  ],
  Visuals:[
    ['look','Look Studio','style palette grade color colour film lut cartoon anime hyperrealism photorealism live action feature animation realistic pixel art futurism cel drawing'],
    ['look/sheets','Design sheets','turnaround model sheet character design visual development pose references prop states light study silhouette'],
    ['art-direction','Art Direction','review image pin approve replace concepts'],
    ['art-direction/generate','Generate artwork','prompt concept image google nano banana sorceress'],
    ['art-direction/icons','Icon workshop','transparent png hud ui logo'],
    ['levels','Level Studio','rpg branching quest reward hero companion keeper voxel island landscape blocks seam earth grove map paint jump household 3d life simulation resident schedule daily routine NPC relationship first person shooter beacon course fps aim controller HUD stealth patrol infiltration sight guards stealth action detection decoy cover arcade platformer tile grid gameplay scroll sidescroller side scrolling terrain physics controls movement game playtest'],
    ['encounters','Encounter Studio','game encounter combat enemy counter guard action attack dodge enemy creature rival frames lanes fight playtest'],
    ['titles','Title Studio','motion typography opening credits title card game start screen main menu play film opener animation MP4','library'],
    ['film-stage','Film stage','3d film scene camera shot set lights motion GLB model cast animation video movie staging scene background cinematography directing cut action'],
    ['actors','Performance Studio','3d animation character full body acting rig rigging actor lighting pose walk run wardrobe GLB Blender'],
    ['cels','Cel Studio','hand drawn cartoon anime animation drawing 2d brush ink timeline exposure onion skin sprites'],
    ['multiplane','Multiplane Studio','hand drawn layered camera parallax dolly zoom drawings focus playable scene endings'],
    ['content/frames','Panels and sprites','atlas sheet frame grid tiles 2d animation game assets'],
    ['content/frames/animate','Light table','stop motion stopmotion animation puppet clay photos pictures sequence onion skin exposure timing sprites'],
    ['content/models','Blender models','3d build objects mesh'],
    ['content/tripo','Tripo models','3d generate object mesh'],
    ['content/materials','Poly Haven materials','textures surfaces pbr free assets']
  ],
  Film:[
    ['story-lab/short','Direct a short film','make movie two shots cut film crew video'],
    ['content/storyboards','Storyboards','shots animatic board imported director rough cut sequence'],
    ['content/footage','Project footage','find video clip pinned library asset code take log keeper where used frame notes reference rough cuts'],
    ['content/assembly','Assemble clips','start rough cut pinned footage trims combine reorder sequence timeline montage bloodshot edit video','library'],
    ['content','Content Studio','edit film timeline movie footage clips render export captions bloodshot mix balance sound color light preview'],
    ['content/matches','Match shots','shoot progress unfinished shots footage missing pin keeper shot search continuity character costume clothing wardrobe props places compare references file check changes between shots'],
    ['content/takes','Take log','compare A B keeper scene shot performance direction reference playback alternatives review trim version'],
    ['content/references','Shot references','camera lens framing visual reference board'],
    ['content/register','Asset register','asset list track organize files pin variant season wardrobe outfits costume face voice character continuity locations props shot prompt code'],
    ['content/details/titles','Titles and captions','open title ZIP MP4 reopen subtitles captions editable timeline typography text lettering titles bloodshot srt vtt'],
    ['content/details/print','Open print ZIP','restore editable project bloodshot pin artwork moving print film reopen offline zip'],
    ['content/details/new?artwork=1','Pin artwork','bloodshot surface track tracking cloth clothing logo decal emblem fabric vfx moving patch poster crest','bloodshot'],
    ['content/reframe','Reframe a shot','bloodshot tracking motion camera pins vertical square portrait crop footage follow subject video','library'],
    ['content/moves','Camera moves','lens path keyframes framing blocking'],
    ['content/shots','Blender shots','camera render scene 3d'],
    ['content/frame-notes','Frame notes','draw markup compare annotate'],
    ['content/recordings','Edit recordings','trim timeline words transcript captions multicam audio'],
    ['content/flow','Google Flow','video clips ai generation'],
    ['content/higgsfield','Higgsfield shots','video generative seedance']
  ],
  Play:[
    ['story-lab','Story lab','game playable movie branch interactive choices scene edit gameplay build test'],
    ['content/details','Playable details','bloodshot playable clue moving ring target interaction choice branches filmed endings tap video','library'],
    ['content/playable-film','Playable film','movie decisions branching interactive editor'],
    ['content/project-genie','Project Genie','google world ai playthrough'],
    ['systems','Systems lab','gameplay crafting resources progression economy inventory recipes unlocks xp costs rules mechanics playtest'],
    ['game-design','Game design document','gdd mechanics bmad design guide','game'],
    ['workbench/browser-qa','Browser QA','web test controls playtest game debugging'],
    ['workbench/editor-checks','Editor checks','regression test qa import engines'],
    ['workbench/source-review','Source review','code bug change debug fix patch']
  ],
  Cast:[
    ['casting','Cast a character','casting voices auditions performance actor draft'],
    ['characters','Live characters','npc ai dialogue behavior character studio lip sync'],
    ['auditions','Character test','audition animated pair scene rehearsal'],
    ['content/motion/perform','Capture a performance','mocap video to animation movement mediapipe pose bones skeleton GLB bvh bloodshot gesture actor character game'],
    ['content/motion','Motion capture','mocap skeleton animation rig retarget kimodo motionbricks soma'],
    ['content/deformation','Cloth and deformation','animation physics nedo costume garment fashion simulation']
  ],
  Worlds:[
    ['places/floors','Connect floors','rooms upstairs downstairs steps stairs staircase floors architecture landing level building location walk film interior'],
    ['places/design/layout#match-camera','Match a photo','bloodshot camera match angle lens fit photo reference shot position set film walk game landmarks room 3d','bloodshot'],
    ['places/design/layout#sky','Light a room','bloodshot panorama daylight hdr hdri sky room sun shadows walkthrough film gameplay 3d lighting'],
    ['places','Build a place','reconstruct from photos interior house capture floor plan room city real place walk around'],
    ['scout','Location scout','maps location reference interiors site exterior photos real place'],
    ['splats','Splat camera','gaussian splats splatting spz ply location 3d walk photos reconstruction walkthrough'],
    ['content/earth-camera','Google Earth cameras','earth studio location import flight track point landmark viewfinder best framing'],
    ['content/city','City districts','streets blocks buildings generation urban map'],
    ['landscape','Landscape','terrain sculpt generator live weather forest plants coast mountains rain wind water daylight elevation heightmap 3d scenery landform'],
    ['content/terrain','Geographic terrain','landscape real world elevation mapping heights center landmark fit flight place terrain under the shot'],
    ['content/environment','Weather and water','wind foliage physics waves ocean rain trees environment simulation'],
    ['street','Street set','location walk building interior city street layout camera'],
    ['harbor','Shared world','game multiplayer shared set online','game']
  ],
  Sound:[
    ['content/record-voice','Record voice','microphone my own voice narration voiceover voice over','record'],
    ['content/voice','Voice takes','elevenlabs eleven labs dialogue speech narration'],
    ['content/voice/auditions','Voice auditions','compare actor recording elevenlabs'],
    ['content/score','Score composer','compose score soundtrack music midi'],
    ['content/music','Generate music','google lyria soundtrack composition'],
    ['content/sounds/edit','Sound edit','sound post mix foley audio track trim dialogue cleanup adr spatial sound emitter mono stereo wav captions'],
    ['content/sounds','Sound effects','foley sfx ambience'],
    ['content/sounds/design','Compare effects','sound design timing audio']
  ],
  Release:[
    ['production/audience','First audience','day one marketing find readers viewers players audience test first pitch'],
    ['marketing','Marketing','ad trailer campaign share socials launch audience'],
    ['finish','Finish & share','offline screening playtest feedback reply export download version release listing publish'],
    ['marketing/launch','Launch plan','publish release kit campaign tasks'],
    ['content/launch-clips','Launch clip','ad promo trailer shorts vertical video'],
    ['content/covers','Compare covers','image poster thumbnails campaign','library'],
    ['marketing/steam','SteamPipe preview','steam store package publish pc depot'],
    ['marketing/announcement','Announcement','share message social'],
    ['marketing/audience','Audience activity','analytics feedback discovery traffic'],
    ['#audience-feedback','Audience feedback','comments reviews messages'],
    ['release-history','Release history','discover release rollback restore past versions']
  ]
};

export const sections=Object.keys(tools);
// Also embedded in the keyboard finder. Keep the same tool visibility in both views.
export function toolAvailable(need,media,library,bloodshot,record){
  if(!need)return true;
  if(need==='game')return media==='game';
  return library&&(need==='library'||need==='bloodshot'&&bloodshot||need==='record'&&record);
}

export function destinations(media,library,bloodshot=false,record=false){
  return sections.flatMap(group=>tools[group].filter(([,,,need])=>
    toolAvailable(need,media,library,bloodshot,record)
  ).map(([path,name,terms])=>({group,path,name,terms})));
}

export function directory(){
  const people=[...studioLeadership,...specialistTeams.flatMap(t=>[t.lead,...t.specialists])];
  const peopleIndex=people.map(r=>[r.id,r.name,r.team,roleAliases(r)]);
  return {tools,people:peopleIndex};
}
