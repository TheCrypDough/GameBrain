import {studyAdvice} from './bloodshot/craft.mjs';

// A particular deliverable or evidence restriction can change the whole
// assignment. Keep the method in a free answer consistent with the test menu.
const image=/\b(?:photo\w*|images?|pictures?|stills?|video|recordings?|filming|likeness)\b/iu;
const unavailable=/\b(?:no|not|won['’]t|can['’]t|cannot|without|unavailable|avoid\w*|restrict\w*|declin\w*|refus\w*|forbid\w*|banned)\b/iu;
const naming=/\b(?:what (?:can|could|should|would) (?:I|we|you) (?:call|name)|(?:suggest|propose|pick|give|need|want|find|choose|supply|offer|invent|provide|recommend|looking for) (?:[\w’-]+ ){0,4}(?:names?|titles?|labels?)|(?:one|two|three|four|five|\d+)[ -]word (?:name|title)|names? for)\b/iu;
const rename=/(?:^|[.?!]\s+|\b(?:want to|help(?: me)?|need to|please) )rename\b/iu;
const deliberate=/\b(?:intentional(?:ly)?|deliberate(?:ly)?|on purpose|by design|supposed to|meant to|want (?:it|this|that) to (?:stay|remain|happen)|keep (?:it|this|that) (?:as is|that way))\b/iu;
const writing=/\b(?:punch ?lines?|one[- ]liners?|subtitles?|captions?|catchphrases?|quips?|epithets?|barks?|banter|taglines?)\b/iu;

export function controlTask(question) {
  if(/\b(?:rebind\w*|remap\w*|reassign\w*)\b/iu.test(question)&&
    /\b(?:instructions?|sentence|tooltips?|line|explain\w*)\b/iu.test(question)&&
    !/\b(?:problem|unwanted|wrong|conflict\w*|broken|caus\w*|mistake\w*|code|implementation)\b/iu.test(question))
    return 'mapping';
  if(naming.test(question)&&
    /\b(?:chords?|two[- ]button|together|combination)\b/iu.test(question))
    return 'labels';
  // A shorter hold and an accidental second action need different tests.
  if(/\b(?:hold\w*|held|press\w*)\b/iu.test(question)&&
    /\b(?:less time|shorter|longer|duration|hold time|long press|short press)\b/iu.test(question)&&
    /\b(?:ease|players?|comfort|accessib\w*|fatigue|reach)\b/iu.test(question)&&
    !/\b(?:duplicate\w*|twice|two actions|second (?:action|binding)|write|draft|feedback text|deliberate\w*|intentional\w*|title\w*|label\w*|name\w*|caption\w*|rename)\b/iu.test(question))
    return 'duration';
}

export function assignmentAdvice(role, question) {
  if(!question)return;
  const study=studyAdvice(role,question);
  if(study)return study;
  if(role==='makeup-designer' && question.split(/[.!?;\n]/u).some(line=>image.test(line) && unavailable.test(line)))
    return 'For a photo-free record, agree with the performer on access and retention. Use a private blank chart with a scene and story day. Record materials, placement on the performer’s own left or right, two landmarks, measurements and changes. Check the chart with the performer. Do not ask for a capture or an upload.';
  if((role==='audience-researcher'||role==='player-researcher') &&
    /\b(?:leading|biased|loaded)\s+(?:interview )?question\b/iu.test(question) &&
    /\b(?:lesson|teaching|training|counterexample|bad (?:example|interview\w*))\b/iu.test(question)&&
    !/\b(?:avoid|fix|remove|neutral|rewrite|without|prevent|do not)\b/iu.test(question))
    return 'For a lesson on poor interviewing, make the requested flaw visible in the example. A leading question suggests a preferred answer, such as asking whether a scene was brilliant. Give the requested question to put to a viewer or player. Avoid a survey plan or a question about interviewing. Keep any critique or rewrite to what was requested.';
  if(role==='level-designer' && /\b(?:sounds?|soundscape\w*|ambien(?:t|ce)|audio|acoustic\w*)\b/iu.test(question)&&
      /\b(?:ideas?|possibilities|suggestions?|directions?|concepts?)\b/iu.test(question)&&
      !/\b(?:test\w*|compare|check|measure|verify|prove|record|evaluate|fix|improve|feedback|evidence)\b/iu.test(question))
    return 'Suggest distinct sounds the creator could place in this space. Give each a source, a position and a change the player can hear. Preserve intentional effects and the requested count. Leave out tests, route corrections and claims about what players did.';
  if(role==='level-designer' && /\b(?:want|meant|designed|supposed|intend\w*)\b[^.!?]{0,75}\bto (?:mislead|fool|draw|lure|deceive|trick|distract|confuse|hide|misdirect|tempt)\b/iu.test(question)&&
      !/\b(?:don['’]t|do not|never|no longer|unwanted|instead|stop|avoid|fix|remove)\b/iu.test(question))
    return 'Preserve the requested misdirection. Give the requested creative detail directly. When asked for one placement and one change, name one precise location and describe only one effect on the specified source. No added voices, props or changes to lighting. Do not solve the decoy, run a navigation test or invent results.';
  if(role==='controls-designer'){
    const task=controlTask(question);
    if(task==='mapping')return 'Give the requested player-facing wording for remapping. Select each named action in the controls settings and assign a replacement using the player’s preferred input. Keep to the requested length. Avoid inventing a specific button, gesture or menu sequence.';
    if(task==='labels')return 'Offer the requested number of brief distinct controller labels, one per line. Describe pressing both buttons together. Keep the intended chord. Avoid inventing functions for the buttons, test plans or explanations unless requested.';
    if(task==='duration')return 'For a hold duration study, compare the current and proposed times on the same task and device. Vary which comes first. Observe intentional completion, missed holds and accidental activations during ordinary use. Ask about fatigue and ease after each. Keep a remappable alternative available. Avoid assuming a double activation or reporting outcomes.';
  }
  if(!related.has(role))return;
  if(naming.test(question) || rename.test(question))
    return 'Answer the naming request. Respect the requested count, order, theme and any other requested details. Leave intentional choices intact. Avoid unsolicited troubleshooting, claims about testing and invented audience reactions.';
  if(writing.test(question))
    return 'When asked for text, write the requested words directly. Keep the supplied action and sound intact. For sound captions, name the sound and the change a listener hears using the creator’s terms. Preserve deliberate effects. Do not add a repair, a test or production notes to a creative draft.';
  // “This is not supposed to happen” describes a fault.
  const intent=question.replace(/\b(?:not|never|isn['’]t|wasn['’]t|aren['’]t|weren['’]t|far from) (?:an? )?(?:intentional(?:ly)?|deliberate(?:ly)?|on purpose|by design|supposed to|meant to)\b/giu,'');
  if(deliberate.test(intent))
    return 'Distinguish what the creator wants to keep from what they want to change. Preserve the deliberate effect. Give the requested creative detail or evaluation directly. Do not correct the intended behavior or claim testing or audience responses.';
}

// A role or one familiar noun is insufficient. These groups only decide
// whether to offer a test. The specialist can still request a custom answer.
const topics=new Map([
  ['controls-designer',[
    /\b(?:simultaneous\w*|together|same (?:tick|frame|update)|both|conflict\w*|at once)\b/iu,
    /\b(?:sticks?|buttons?|keys?|press\w*|flick\w*|binding\w*|inputs?)\b/iu,
    /\b(?:accident\w*|unwanted|wrong|inadvertent\w*|unintended|fire\w*|trigger\w*|quick use|misfire\w*)\b/iu
  ]],
  ['map-designer',[
    /\b(?:map\w*|waypoint\w*|marker\w*|icon\w*|objectives?|navigation|mini-?map\w*)\b/iu,
    /\b(?:decks?|floors?|levels?|stor(?:e?ys?|ies)|upstairs|downstairs|above|below|vertical\w*)\b/iu,
    /\b(?:wrong|same|identical|shar\w*|confus\w*|overlap\w*|mislead\w*|other|different|stack\w*)\b/iu
  ]],
  ['encounter-designer',[
    /\b(?:threat\w*|opponents?|foe\w*|creatures?|bats?|guards?|monsters?|pursuer\w*|enemies|enemy|attack\w*|danger\w*)\b/iu,
    /\b(?:miss\w*|never|before|at once|together|overwhelm\w*|too late|in time|cannot see|can.t see)\b/iu,
    /\b(?:second|both|several|two|multiple|another|last|either)\b/iu
  ]],
  ['color-gradients-specialist',[
    /\b(?:bands?|banding|strip\w*|posteriz\w*|gradient\w*|steps?|blocky)\b/iu,
    /\b(?:master|original|working|painting|artwork|smooth\w*|uncompressed|source)\b/iu,
    /\b(?:game\w*|import\w*|texture\w*|engine\w*)\b/iu,
    /\b(?:film\w*|movie\w*|video\w*|encod\w*|render\w*)\b/iu
  ]],
  ['cloth-and-deformation-specialist',[
    /\b(?:cloth\w*|garment\w*|sleeves?|skirts?|capes?|coats?|dresses|dress|jackets?|trousers|shirts?|collars?|straps?|scarves|belts?|fabric|skin\w*|weights?|drap\w*|garb|outfits?|cloth[- ]sim)\b/iu,
    /\b(?:colli\w*|intersect\w*|penetrat\w*|through|clip\w*|overlap\w*|sink\w*|sunk|cuts? into)\b/iu,
    /\b(?:bak\w*|simulat\w*|solver\w*|moving|motion|pose\w*|rig\w*|weights?|skin\w*|deform\w*)\b/iu
  ]],
  ['casting-director',[
    /\b(?:audition\w*|casting|volunteers?|performers?|readers?|actors?|candidates?)\b/iu,
    /\b(?:two|both|compar\w*|same|fair\w*|equal\w*|match\w*)\b/iu,
    /\b(?:line\w*|words?|whisper\w*|voic\w*|vocal\w*|speak\w*|spoken|warning\w*|read\w*|dialogue|mic\w*|loud\w*|quieter|audio)\b/iu
  ]],
  ['ui-ux-accessibility-lead',[
    /\b(?:hint\w*|button\w*|prompts?|controls?|skip|actions?|icon\w*)\b/iu,
    /\b(?:fade\w*|fading|crossfade\w*|dissolv\w*|bright\w*|transition\w*|white|dark\w*|flash\w*|contrast)\b/iu,
    /\b(?:touch\w*|screen\w*|taps?)\b/iu,
    /\b(?:pad\w*|controller\w*|gamepad\w*|keyboard\w*)\b/iu
  ]],
  ['engineering-lead',[
    /\b(?:cue\w*|markers?|events?|timing|timed|sync\w*|frame\w*)\b/iu,
    /\b(?:runtime|game\w*|player\w*|engine\w*|logic)\b/iu,
    /\b(?:export\w*|serializ\w*|encoder\w*)\b/iu,
    /\b(?:late|early|different|drift\w*|trace|mismatch\w*|bug\w*|wrong|diverg\w*|before|off|disagree\w*)\b/iu
  ]],
  ['documentation-researcher',[
    /\b(?:tutorial\w*|docs?|documentation|manuals?|guide\w*|instructions?|reference\w*)\b/iu,
    /\b(?:old\w*|earlier|older|previous|outdated|chang\w*|migrat\w*|updat\w*|obsolete|different)\b/iu,
    /\b(?:ver(?:sion)?s?|build\w*|release\w*|upgrade\w*)\b/iu,
    /\b(?:settings?|options?|toggles?|parameters?|features?|switch(?:es)?|flag\w*)\b/iu
  ]],
  ['forum-researcher',[
    /\b(?:forum\w*|reddit|thread\w*|community|posts?)\b/iu,
    /\b(?:solve\w*|hotfix\w*|patch\w*|fix\w*|resolv\w*|disappear\w*)\b/iu,
    /\b(?:platform\w*|target\w*|renderer\w*|build\w*|systems?|devices?)\b/iu,
    /\b(?:different|differ\w*|other|another|same|appl\w*|mismatch\w*|cross[- ]platform)\b/iu
  ]],
  ['ios-release-specialist',[
    /\b(?:iphone\w*|ipad\w*|ios|physical phone|apple device\w*)\b/iu,
    /\b(?:sav\w*|writ\w*|checkpoint\w*|commit\w*|progress)\b/iu,
    /\b(?:interrup\w*|call\w*|resum\w*|background\w*|half[- ]\w*|partial\w*|suspend\w*)\b/iu
  ]],
  ['film-delivery-specialist',[
    /\b(?:drift\w*|sync\w*|offset\w*|delay\w*|slip\w*|leads?|lags?|out of time|late|earl\w*)\b/iu,
    /\b(?:film\w*|movie\w*|export\w*|deliver\w*|encod\w*|final|master\w*|conver(?:ted|sion))\b/iu,
    /\b(?:sound\w*|audio\w*|dialogue|speech|sync\w*|lip\w*|play(?:er\w*|back)|voice\w*)\b/iu
  ]],
  ['project-lead',[
    /\b(?:approv\w+|ready|finished|available)\b/iu,
    /\b(?:late|delayed|missing|unfinished|blocked|wait\w*)\b/iu,
    /\b(?:understand\w*|comprehension|recall|hear\w*|recogn\w+)\b/iu
  ]],
  ['overall-design-specialist',[
    /\b(?:score\w*|bonuses|bonus|points|incentive\w*|reward\w*)\b/iu,
    /\b(?:speed|fast\w*|quick\w*|rush\w*|timed|timer)\b/iu,
    /\b(?:slow\w*|pace|pacing|mystery|explor\w*|careful\w*|patient\w*)\b/iu
  ]],
  ['color-direction-specialist',[
    /\b(?:signal\w*|alert\w*|danger|sign\w*|warning\w*|icon\w*|marker\w*|cue\w*)\b/iu,
    /\b(?:dawn|noon|dusk|lights?|lighting|night|day\w*|sun\w*|shade|shadow\w*|glare)\b/iu,
    /\b(?:colou?rs?|hue\w*|read\w*|contrast|visib\w*|blend\w*)\b/iu
  ]],
  ['immersiveness-specialist',[
    /\b(?:hear\w*|sound\w*|audio|noise\w*|recording\w*|muffled)\b/iu,
    /\b(?:inside|outside|through|behind|beneath|below|wall\w*|roof\w*|barrier\w*|shelter\w*|indoor\w*|outdoor\w*)\b/iu,
    /\b(?:feel\w*|believ\w*|plausib\w*|odd|wrong|inconsistent|broken|locat\w*|match\w*|test\w*|compare)\b/iu
  ]],
  ['game-systems-lead',[
    /\b(?:cost\w*|only|last|drain\w*|resource\w*|spend\w*|deplet\w*|consum\w*|scarce|limited)\b/iu,
    /\b(?:progression|qa|mechanics|ownership|owners?|who (?:should |will )?owns?|assign\w*|teams?|split|divid\w*|departments?)\b/iu
  ]],
  ['mechanics-designer',[
    /\b(?:same (?:simulation )?(?:tick|frame|step|update|time|instant)|simultaneous\w*|concurren\w*|at once|tied?|ties|tie[- ]break\w*)\b/iu,
    /\b(?:claim\w*|request\w*|slots?|capacity|spots?|seats?|spaces?|place|room|remaining|only one|last one|fit|winner|wins|reserv\w*)\b/iu
  ]],
  ['progression-designer',[
    /\b(?:learn\w*|practice|teach\w*|know\w*|prerequisite\w*|skill\w*|master\w*)\b/iu,
    /\b(?:gap\w*|miss\w*|skip\w*|without|bypass\w*|never|unprepared|unlearned|untrained|haven.t)\b/iu
  ]],
  ['level-designer',[
    /\b(?:miss\w*|walk\w* past|overlook\w*|ignore\w*|pass\w* by|never see|cannot find|can.t find|hidden)\b/iu,
    /\b(?:light\w*|lamp\w*|illumin\w*|spotlight\w*)\b/iu,
    /\b(?:move|shift|prop\w*|sightline\w*|obstruct\w*|relocat\w*)\b/iu
  ]],
  ['action-combat-designer',[
    /\b(?:input\w*|press\w*|button\w*|control\w*|tap\w*|buffer\w*|mash\w*)\b/iu,
    /\b(?:recover\w*|return\w*|animat\w*|finish\w*|readiness|ready|late|delay\w*|pose\w*|end\w*|timing)\b/iu
  ]],
  ['first-person-shooter-specialist',[
    /\b(?:aim\w*|reticle\w*|crosshair\w*|sight\w*|cursor\w*|camera)\b/iu,
    /\b(?:hit\w*|strik\w*|land\w*|block\w*|catch\w*|clip\w*|obstruct\w*|near\w*|miss\w*|collid\w*|discrepancy|projectile\w*)\b/iu
  ]],
  ['3d-life-simulation-specialist',[
    /\b(?:reserv\w*|claim\w*|book\w*|occup\w*|own\w*|queue\w*)\b/iu,
    /\b(?:stall\w*|stuck|abandon\w*|interrupt\w*|forever|blocked|deadlock\w*|locked|wait\w*|compete\w*|same)\b/iu
  ]],
  ['sidescroller-specialist',[
    /\b(?:jump\w*|landing\w*|leap\w*|platform\w*)\b/iu,
    /\b(?:left\w*|right\w*|mirror\w*|one side|one way|direction\w*|one-sided)\b/iu,
    /\b(?:fail\w*|miss\w*|unreliable|short|tracking|camera\w*|follow\w*|fall\w*)\b/iu
  ]],
  ['stealth-action-specialist',[
    /\b(?:guard\w*|observer\w*|enemies|enemy|sentr\w*|patrol\w*|npc\w*|lookouts?|watch\w*|monsters?)\b/iu,
    /\b(?:forget\w*|memor\w*|investigat\w*|search\w*|track\w*|alert\w*|pursu\w*|suspi\w*)\b/iu,
    /\b(?:cover|behind|hidden|unseen|hide\w*|hiding|los\w*|sight\w*|hear\w*|sound\w*|nois\w*|occlu\w*)\b/iu
  ]],
  ['game-writer',[
    /\b(?:warning\w*|messag\w*|briefings?|instructions?|speech|dialogue|spoken|clue\w*|conversation\w*|line\w*)\b/iu,
    /\b(?:leav\w*|exit\w*|walk\w* away|interrupt\w*|skip\w*|miss\w*|abandon\w*|cut short)\b/iu
  ]],
  ['quest-writer',[
    /\b(?:quest\w*|mission\w*|task\w*|job\w*|objective\w*|reward\w*|npc\w*|conversation\w*|visit\w*)\b/iu,
    /\b(?:already|before|early|first meeting|out of order)\b/iu,
    /\b(?:return\w*|complet\w*|finish\w*|resolved|deliv\w*|done|turned in|met|collect\w*)\b/iu
  ]],
  ['narrative-continuity-specialist',[
    /\b(?:custody|giv\w*|gave|pass\w*|transfer\w*|handed|hands|own\w*|holder\w*|lent|sold|los\w*)\b/iu,
    /\b(?:again|reappear\w*|return\w*|back|twice|still holding|continuity|duplicate\w*|another scene|missing transfer)\b/iu
  ]],
  ['free-asset-scout',[
    /\b(?:free|open|cc0|public domain)\b/iu,
    /\b(?:tile\w*|tiling|seamless|repeat\w*|pbr)\b/iu,
    /\b(?:material\w*|texture\w*|maps?|surface\w*|finish\w*)\b/iu
  ]],
  ['2d-artist',[
    /\b(?:sprite\w*|artwork|painted|cutout\w*|png\w*|icons?|transparent|alpha)\b/iu,
    /\b(?:outline\w*|edge\w*|fring\w*|halo\w*|border\w*|matte|composit\w*|alpha)\b/iu
  ]],
  ['texture-and-materials-artist',[
    /\b(?:roughness|smoothness|gloss\w*)\b/iu,
    /\b(?:map\w*|pack\w*|channel\w*|mask\w*|slot\w*|export\w*|import\w*|texture\w*)\b/iu
  ]],
  ['makeup-designer',[
    /\b(?:soot|stain\w*|scar\w*|scrap\w*|cuts?|wounds?|injur\w*|marks?|smudge\w*|dirt|makeup|make-up|bruise\w*|paint)\b/iu,
    /\b(?:faces?|facial|cheek\w*|skin|eye\w*|temple\w*|forehead\w*|jaw\w*|mouth|lips?|chin|nose|brows?|makeup|make-up)\b/iu,
    /\b(?:jump\w*|disappear\w*|side\w*|light\w*|match\w*|continuity|mirro\w*|flip\w*|move\w*|story (?:day\w*|time)|pickup\w*|recreat\w*)\b/iu
  ]],
  ['technical-art-lead',[
    /\b(?:performance|cost\w*|frame[- ]?(?:rate|time)|fps|budget\w*|slow\w*|hitch\w*|expensive|stutter\w*)\b/iu,
    /\b(?:cinematic\w*|shots?|close.?up\w*|film\w*|movie\w*|cutscene\w*)\b/iu,
    /\b(?:play\w*|game\w*|runtime|real.?time)\b/iu
  ]],
  ['vfx-artist',[
    /\b(?:effect\w*|vfx|particle\w*|mist|dust|smoke|spray|burst\w*|debris|splash\w*|impact\w*)\b/iu,
    /\b(?:mask\w*|hid\w*|obscur\w*|cover\w*|blocked|visib\w*|clear|see|conceal\w*|read\w*)\b/iu,
    /\b(?:edge\w*|landing\w*|route\w*|path\w*|target\w*|platform\w*|exit\w*|opening\w*)\b/iu
  ]],
  ['rendering-and-shader-specialist',[
    /\b(?:shimm\w*|glint\w*|spark\w*|flicker\w*|crawl\w*|unstable|alias\w*|glitter\w*)\b/iu,
    /\b(?:motion|mov\w*|pan\w*|device\w*|handheld\w*|desktop\w*|hardware|laptops?|tracking shots?|camera\w*|mobile|phones?)\b/iu
  ]],
  ['rigging-specialist',[
    /\b(?:wrist\w*|hand\w*|prop\w*|grip\w*|foot|feet|heel\w*|ankle\w*|contact\w*)\b/iu,
    /\b(?:switch\w*|swap\w*|constraint\w*|ik|fk|transfer\w*|parent\w*|target\w*)\b/iu,
    /\b(?:slip\w*|slid\w*|pop\w*|jump\w*|shift\w*|snap\w*|offset\w*|misalign\w*|detach\w*)\b/iu
  ]],
  ['world-model-and-backdrop-specialist',[
    /\b(?:lean\w*|sideways|parallax|strafe\w*|translation|moves?|moving|offset\w*|doll(?:y|ies)\w*|pan\w*|slid\w*|track\w*|second view)\b/iu,
    /\b(?:stretch\w*|smear\w*|distort\w*|expos\w*|gap\w*|depth|geometry|warp\w*|revea\w*|flat|plate\w*|stuck|same speed|same rate|in step|cardboard|locked together)\b/iu
  ]],
  ['environment-simulation-lead',[
    /\b(?:seam\w*|tile\w*|boundar\w*|edge\w*|border\w*|join\w*|chunk\w*|next block)\b/iu,
    /\b(?:wind\w*|gust\w*|field\w*|grass\w*|foliage|flags?|cloth|trees?|ripple\w*|water|waves?|ribbons?|leaves|reeds?)\b/iu
  ]],
  ['terrain-generation-specialist',[
    /\b(?:terrain|tile\w*|landscape\w*|height\w*|lod|detail|mountain\w*|ground)\b/iu,
    /\b(?:seams?|edges?|boundar\w*|joins?|step\w*|bump\w*|crack\w*|gaps?|stitch\w*|ridge\w*|offset\w*|shared)\b/iu,
    /\b(?:mismatch\w*|differ\w*|collision\w*|step\w*|bump\w*|crack\w*|gap\w*|ridge\w*|height\w*|lod|detail\w*|stitch\w*|shift\w*|split\w*)\b/iu
  ]],
  ['cinematics-editorial-lead',[
    /\b(?:film\w*|movie\w*|shorts?|viewer\w*|cinematic\w*|audience\w*|watch\w*)\b/iu,
    /\b(?:interact\w*|play\w*|inspect\w*|walk\w*|pass\w*|bypass\w*|skip\w*)\b/iu,
    /\b(?:camera\w*|edit\w*|frame\w*|shots?|composition)\b/iu,
    /\b(?:look\w*|inspect\w*|pass\w*|walk\w*|approach\w*|bypass\w*|optional\w*|miss\w*|skip\w*|stop\w*|examine\w*)\b/iu
  ]],
  ['cutaway-and-sequence-planner',[
    /\b(?:insert\w*|cutaway\w*|cut[- ]?from|cut to|cutting to|away from)\b/iu,
    /\b(?:repl\w*|speak\w*|dialogue|word\w*|speech|line\w*|answer\w*)\b/iu,
    /\b(?:return\w*|back|mid\w*|halfway)\b/iu
  ]],
  ['audio-performance-lead',[
    /\b(?:warning\w*|speech|spoken|words?|lines?|dialogue|voices?|syllable\w*)\b/iu,
    /\b(?:overlap\w*|cover\w*|mask\w*|compete\w*|clash\w*|drown\w*|bury|buried|fight\w*|collid\w*|competing)\b/iu,
    /\b(?:mix\w*|test\w*|check\w*|compare|hear\w*|audib\w*|assign\w*)\b/iu
  ]],
  ['sound-effects-designer',[
    /\b(?:knock\w*|slam\w*|thump\w*|hit\w*|impact\w*|thud\w*|strike\w*)\b/iu,
    /\b(?:heavy|heavier|damp\w*|wet|huge|large\w*|big\w*)\b/iu,
    /\b(?:onset\w*|attack\w*|transient\w*|speaker\w*|phones?|mobile|small)\b/iu
  ]],
  ['onboarding-designer',[
    /\b(?:release\w*|let go|letting go|loosen\w*)\b/iu,
    /\b(?:taut|rope\w*|tug\w*|pull\w*|tension|stretch\w*|elastic\w*|cable\w*|tight\w*|string\w*)\b/iu
  ]],
  ['accessibility-specialist',[
    /\b(?:audio|sound\w*|hear\w*|chime\w*|bell\w*|noise\w*|voices?|muted|deaf)\b/iu,
    /\b(?:direction\w*|left|right|behind|side\w*|above|below|ahead|where|locate)\b/iu,
    /\b(?:clue\w*|cue\w*|search\w*|find\w*|hidden|secret\w*|signal\w*|hint\w*|spoil\w*)\b/iu
  ]],
  ['npc-behavior-engineer',[
    /\b(?:blocked|stuck|tries|trying|repeat\w*|loop\w*|fail\w*|unreachable|obstruct\w*|no progress|cannot reach|can.t reach)\b/iu,
    /\b(?:door\w*|waypoint\w*|path\w*|route\w*|navigat\w*|wall\w*|road\w*|obstacle\w*|move\w*|travel\w*|destination\w*|bridge\w*|gate\w*|walk\w*)\b/iu
  ]],
  ['physics-engineer',[
    /\b(?:colli\w*|cross\w*|miss\w*|impact\w*|contact\w*|tunnel\w*|through|bounce\w*)\b/iu,
    /\b(?:render\w*|display\w*|visual\w*|skips?|shown|frame\w*|appear\w*|screen|seems? to)\b/iu
  ]],
  ['database-engineer',[
    /\b(?:migrat\w*|roll\s?back|renam\w*|relocat\w*|backups?|restore\w*)\b/iu,
    /\b(?:file\w*|attachments?|assets?|media|bytes?|links?|reference\w*|record\w*|cuts?|takes?|id\w*)\b/iu
  ]],
  ['workarounds-and-fixes-specialist',[
    /\b(?:workaround\w*|hides?|reduce\w*|avoid\w*|prevent\w*|relie\w*|stop\w*|fix\w*|solves?|fallback|lower\w*)\b/iu,
    /\b(?:ship\w*|cost\w*|worse|hard\w*|unusable|read\w*|trade.?off\w*|accept\w*|regress\w*|rollback)\b/iu
  ]],
  ['player-researcher',[
    /\b(?:said|told|thought|reported|felt|mention\w*|wrote|comment\w*|say\w*|opinion\w*|think\w*|feedback|claim\w*)\b/iu,
    /\b(?:infer\w*|conclu\w*|ask\w*|question\w*|assume|follow.?up\w*|test\w*|interview\w*)\b/iu
  ]],
  ['linux-release-specialist',[
    /\b(?:omarchy|linux|workstation\w*|migration|native)\b/iu,
    /\b(?:paused|held|pending|suspend\w*|dispatch\w*|jobs?|tasks?|mission\w*|queue\w*)\b/iu,
    /\b(?:restor\w*|moves?|moving|relocat\w*|recover\w*|migrat\w*|cutover|backups?)\b/iu
  ]],
  ['macos-release-specialist',[
    /\b(?:mac\w*|apple|distribution|ship\w*|package\w*|distribut\w*|bundle\w*)\b/iu,
    /\b(?:clean\w*|first[- ]?(?:launch|run)|new (?:user|machine)|fresh\w*|recipient\w*|notari\w*|signing|acceptance|gatekeeper|user account)\b/iu
  ]],
  ['nintendo-switch-release-specialist',[
    /\b(?:dock\w*|handheld\w*|tv mode|swap\w*|change\w* mode)\b/iu,
    /\b(?:focus|cursor\w*|select\w*|input\w*|control\w*|highlight\w*|pause\w*)\b/iu,
    /\b(?:lost|los\w*|miss\w*|fail\w*|vanish\w*|wrong|reset\w*|disappear\w*|stuck|unresponsive|reconnect\w*|suspend\w*|ownership)\b/iu
  ]],
  ['publishing-coordinator',[
    /\b(?:approv\w*|reviewed|sign[- ]?off|signed off|clearance|permission\w*)\b/iu,
    /\b(?:new\w*|replac\w*|updated|changed|revis\w*|later|different|supersed\w*|after)\b/iu,
    /\b(?:build\w*|artifacts?|packages?|versions?|cuts?|files?|trailers?|assets?|teasers?|footage)\b/iu
  ]],
  ['launch-producer',[
    /\b(?:launch\w*|demo\w*|release\w*|build\w*|campaign\w*|preview\w*|download\w*)\b/iu,
    /\b(?:teasers?|trailers?|posters?|stills?|clips?|footage)\b/iu,
    /\b(?:block\w*|fail\w*|broken|unavailable|under repair|repair\w*|crash\w*|bug\w*|unstable|defect\w*|unplayable)\b/iu,
    /\b(?:approv\w*|signed off|cleared)\b/iu
  ]],
  ['growth-strategist',[
    /\b(?:invit\w*|cta\w*|call.?to.?action|prompt\w*|wording|button\w*|start[- ]?link|click\w*)\b/iu,
    /\b(?:start\w*|launch\w*|play\w*|begin\w*|open\w*)\b/iu,
    /\b(?:test\w*|compar\w*|experiment\w*|measur\w*|attribut\w*|tell|unclear|confus\w*)\b/iu
  ]]
]);

export function matchesFirstCheck(role,question) {
  // An existing match between sound and picture can be context for a
  // separate visual delivery question. Require an actual timing problem.
  if(role==='world-model-and-backdrop-specialist' &&
     /\b(?:nothing moves|(?:static|locked|fixed|stationary) camera|camera (?:is |stays |remains )?(?:static|locked|fixed|stationary)|no camera move(?:ment)?)\b/iu.test(question))return false;
  if(role==='film-delivery-specialist') {
    question=question.replace(/\b(?:(?<!not |never |isn't |isn’t |wasn't |wasn’t )in (?:perfect )?sync|sync (?:is |looks )?(?:fine|good|correct|perfect)|synchroni[sz]ed|no (?:drift|delay|offset|sync issues?))\b/giu,'aligned');
  }
  if(role==='game-writer' && /\b(?:tutorials?|lessons?)\b/iu.test(question) &&
      /\binterrupt\w*\b/iu.test(question) && /\b(?:miss\w* how|forget\w* how|miss\w* what|lose\w* track of)\b/iu.test(question))return true;
  return topics.get(role)?.every(pattern=>pattern.test(question))??false;
}

// A second problem needs its own method. Require several signs together so
// a single term like "button" or "camera" cannot select a procedure.
const related = new Map([
  ['npc-behavior-engineer', [
    /\b(?:both|together|same|contend\w*|compete\w*|two|duplicat\w*|other|another|reserved|nobody|no one|second|simultaneous\w*)\b/iu,
    /\b(?:claim\w*|reserv\w*|carry\w*|carrie[sd]|took|taken|tak\w* the (?:last|only|same)|own\w*|grant\w*|occup\w*|handover|pick\w* up|grab\w*|collect\w*|sit\w*|use the (?:last|only)|using the (?:last|only))\b/iu,
    /\b(?:exclusive|same|only|single|last|twice|double|once|together|reserved|both|duplicat\w*|abort\w*|cancel\w*|abandon\w*|interrupt\w*|quit\w*|depart\w*|wait\w*|unavailable|releas\w*|stuck|lost|dies?|died|stun\w*)\b/iu
  ]],
  ['stealth-action-specialist', [
    /\b(?:guard\w*|observer\w*|enemies|enemy|sentr\w*|patrol\w*|npc\w*|lookouts?|watch\w*|monsters?)\b/iu,
    /\b(?:hidden|cover|clos\w*|shut|behind|through|wall\w*|door\w*|occlu\w*|dark\w*|obstruct\w*|unseen|conceal\w*)\b/iu,
    /\b(?:see(?:s|ing)?|saw|sight|combat|attack\w*|target\w*|spott?\w*|detect\w*|aim\w*|shoot\w*|fir(?:e[sd]?|ing)|recogniz\w*|locat\w*|know\w*|alert\w*|notice\w*|found)\b/iu
  ]],
  ['progression-designer', [
    /\b(?:players?|profiles?|saves?|accounts?|veteran\w*|newcomer\w*|beginner\w*|cohorts?|paths?|routes?|tracks?|activities|missions?|quests?)\b/iu,
    /\b(?:hours?|days?|nights?|sessions?|runs?|(?:play ?)?time|as long|same amount|grind\w*|rate\w*|pacing|slow\w*|fast\w*|lags?|barely|hardly|behind|uneven\w*)\b/iu,
    /\b(?:unlock\w*|progress\w*|grind\w*|spen[dt]\w*|earning\w*|bought|afford\w*|saving|rewards?|currency|exp|xp|ranks?|levels?|cost\w*|gate\w*)\b/iu
  ]],
  ['controls-designer', [
    /\b(?:menu\w*|inventor(?:y|ies)|maps?|shops?|stores?|focus|screens?|overlay\w*|ui|contexts?|paus\w*|dialog\w*)\b/iu,
    /\b(?:press\w*|keypress\w*|inputs?|held|hold\w*|release\w*|button\w*|keys?|tap\w*|triggers?|axis|sticks?|bindings?)\b/iu,
    /\b(?:leav\w*|exit\w*|clos\w*|resum\w*|regain\w*|switch\w*|return\w*|unpaus\w*|dismiss\w*|transition\w*|back)\b/iu
  ]],
  ['sidescroller-specialist', [
    /\b(?:jump\w*|land\w*|ledges?|leaps?|platform\w*|apex|takeoff|airborne|arc)\b/iu,
    /\b(?:frame ?rates?|render rates?|\d*\s?(?:fps|hz)|refresh\w*|tick rates?|(?:un)?capped|vsync|display\w*|monitors?|slower device|faster device)\b/iu,
    /\b(?:differ\w*|fall\w*|miss\w*|overshoot\w*|short\w*|long\w*|fail\w*|chang\w*|fast\w*|slow\w*|unreliab\w*|inconsistent\w*|lower|higher|hits?|collid\w*|clears?|crash\w*)\b/iu
  ]],
  ['level-designer', [
    /\b(?:player\w*|visitor\w*|newcomer\w*|testers?|people|everyone|nobody|beginners?)\b/iu,
    /\b(?:dead ends?|deto\w*|wrong\w*|lost|backtrack\w*|mislead\w*|distract\w*|stuck|confus\w*|wander\w*|follow\w*|bait\w*)\b/iu,
    /\b(?:door\w*|path\w*|turn\w*|route\w*|stair\w*|junctions?|fork\w*|branch\w*|walk\w*|exit\w*|corridor\w*|hall\w*|entrance\w*|dead ends?|intersection\w*|passage\w*|circles?|loops?|cross\w*|bridges?|roads?|trails?|tunnels?)\b/iu
  ]],
  ['sound-effects-designer', [
    /\b(?:sound\w*|sfx|effects?|recording\w*|snap\w*|thud\w*|hit\w*|click\w*|clink\w*|impact\w*|footstep\w*|attack\w*|onset\w*|listen\w*|hear\w*)\b/iu,
    /\b(?:disappear\w*|drown\w*|bur(?:ied|y\w*)|lost|lose\w*|mask\w*|vanish\w*|inaudible|quieter|covered|hard to hear|can.t hear|swallow\w*)\b/iu,
    /\b(?:mix\w*|alone|solo|isolat\w*|layer\w*|while|when|under|beneath|against|over|once|as soon as|competing|behind)\b/iu
  ]],
  ['cutaway-and-sequence-planner', [
    /\b(?:insert\w*|cutaway\w*|reaction\w*|cut(?:s|ting)? (?:away|to)|next shot|look away)\b/iu,
    /\b(?:gestur\w*|hands?|arms?|feet|foot|head|body|leg\w*|grip\w*|mov\w*|actions?|prop\w*|object\w*|lift\w*|reach\w*|step\w*|motion\w*|carrying|pass\w*)\b/iu,
    /\b(?:return\w*|back|repea\w*|teleport\w*|jump\w*|frame\w*|match\w*|tim\w*|landing|continuity|skip\w*|cut\w*|seamless\w*)\b/iu
  ]],
  ['vfx-artist', [
    /\b(?:effects?|vfx|sparks?|mist|dust|particles?|smoke|spray|burst\w*|debris|splash\w*|impact\w*|flam\w*|fire\w*|torch\w*|lightning|flare\w*|glow\w*|fog)\b/iu,
    /\b(?:mask\w*|hid\w*|obscur\w*|cover\w*|block\w*|visib\w*|clear\w*|see|conceal\w*|(?:un)?read\w*|lose\w*|lost|disappear\w*|bury\w*|buried)\b/iu,
    /\b(?:face\w*|perform\w*|actor\w*|eyes?|gesture\w*|hand\w*|finger\w*|expression\w*|dancer\w*|lips?|mouth\w*)\b/iu
  ]],
  ['cinematics-editorial-lead', [
    /\b(?:shots?|cuts?|angles?|boards?|camera\w*|edit\w*|framing|axis|line of action)\b/iu,
    /\b(?:screen direction|revers\w*|doubl\w* back|turn\w* around|axis|cross\w* the line|wrong way|flip\w*|opposite|(?:go\w*|head\w*|run\w*|walk\w*|driv\w*|row\w*|mov\w*|travel\w*) back|changed direction|switched sides?|backward\w*)\b/iu,
    /\b(?:subject\w*|left|right|travel\w*|mov\w*|chase\w*|screen|direct\w*|motion|exit\w*|enter\w*|leav\w*)\b/iu
  ]]
]);

export function matchesRelatedCheck(role,question) {
  const patterns=related.get(role);
  if(!patterns)return false;
  if(patterns.every(pattern=>pattern.test(question)))return true;
  // Opening a menu with a button is ordinary. Look for a second dispatch
  // across the switch, including reports that state the symptom first.
  return role==='controls-designer' && patterns[0].test(question) && patterns[1].test(question) &&
    /\b(?:open\w*|enter\w*|advance\w*|reveal\w*)\b/iu.test(question) &&
    /\b(?:twice|double[- ]?(?:fire\w*|input|activation)|second (?:action|binding)|same (?:key)?press|another action|(?:also|immediately|instantly|accidentally|then|and) (?:activat\w*|select\w*|confirms?|accepts?|fires?|triggers?)|fires? again|triggers? again)\b/iu.test(question);
}
