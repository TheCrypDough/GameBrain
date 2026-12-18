import { options } from './skill-choices.mjs';
import { traceSheet } from './skill-traces.mjs';

// Each comparison has a specific scope. Both the subject and the symptom
// must fit, and the creator must be asking for an investigation.
const subjects=new Map([
  ['animator', [/\b(?:lift\w*|hoist\w*|pick\w* up|rais(?:e|ing|ed|es)|heavy)\b/iu,
    /\b(?:poses?|suppor\w*|planted|feet|foot|weight|slide\w*|sliding|float\w*|grip|load|contact\w*)\b/iu]],
  ['asset-import-and-performance-specialist', [/\b(?:import\w*|runtime|asset\w*|model\w*|mesh\w*|textures?|materials?)\b/iu,
    /\b(?:memory|vram|resident|draws?|draw calls?|footprint|ram|cost|disk|bytes)\b/iu]],
  ['unity-specialist', [/\b(?:scenes?|reload|play mode|objects?|subscriptions?)\b/iu,
    /\b(?:twice|double\w*|duplicat\w*|second|every (?:visit|entry)|repeat\w*|more than once)\b/iu]],
  ['unreal-specialist', [/\b(?:sequenc\w*|cutscene|cinematic)\b/iu,
    /\b(?:camera|view target|possess\w*|control)\b/iu]],
  ['godot-specialist', [/\b(?:signals?|receivers?|connect\w*|emit\w*|emissions?|callbacks?)\b/iu,
    /\b(?:re[- ]?(?:enter|load|entry|visit)\w*|twice|two|double\w*|after|second|repeat\w*|duplicat\w*|lifecycle)\b/iu]],
  ['three-js-specialist', [/\b(?:memory|leak\w*|loops?|slow\w*|frame rate|stutter\w*|retained)\b/iu,
    /\b(?:loop\w*|dispos\w*|return\w*|re[- ]?(?:enter|load|entry|visit)\w*|restart\w*|each time|growth|back)\b/iu]],
  ['bevy-specialist', [/\b(?:cameras?|entities|entity|spawn\w*|quer(?:y|ies)|components?)\b/iu,
    /\b(?:schedul\w*|tick|order|late|delay\w*|defer\w*|one (?:update|frame)|before|next (?:frame|tick|update))\b/iu]],
  ['brutal-specialist', [/\b(?:clear colou?r|blank|black|empty|nothing|no (?:drawing|image)|first frame)\b/iu,
    /\b(?:window|frame|draw\w*|render\w*|present\w*|update\w*)\b/iu]],
  ['phaser-specialist', [/\b(?:scenes?|listener\w*|keyboard|effects?|sounds?|timers?)\b/iu,
    /\b(?:shutdown|restart\w*|transition\w*|twice|duplicat\w*|repeat\w*|re-?enter\w*)\b/iu]],
  ['gamemaker-specialist', [/\b(?:(?:two )?rooms?|screens?|door\w*|transitions?)\b/iu,
    /\b(?:press\w*|hold\w*|held|key\w*|tap\w*|confirm|collision\w*)\b/iu]],
  ['construct-specialist', [/\b(?:pick\w*|select\w*|event sheet\w*|instances?)\b/iu,
    /\b(?:every\w*|all|too many|wrong|only one|subevent\w*)\b/iu]],
  ['defold-specialist', [/\b(?:input|press\w*|focus|gesture\w*|tap\w*)\b/iu,
    /\b(?:menu\w*|load\w*|collection\w*|scene\w*|transition\w*|message\w*)\b/iu]],
  ['gdevelop-specialist', [/\b(?:touch\w*|overlap\w*|contact\w*|inside|on entry|collision\w*|stand\w*)\b/iu,
    /\b(?:entry|enter\w*|exit\w*|score|every frame|each frame|once|again|repeat\w*|point\w*)\b/iu]],
  ['playcanvas-specialist', [/\b(?:textures?|materials?|assets?|props?|model\w*|mesh\w*)\b/iu,
    /\b(?:publish\w*|preview|builds?|gr[ae]y|missing|wrong|load\w*)\b/iu]],
  ['babylon-js-specialist', [/\b(?:camera\w*|inputs?|handlers?)\b/iu,
    /\b(?:reload\w*|observer\w*|twice|fast\w*|duplicat\w*|after|attach\w*)\b/iu]],
  ['roblox-studio-specialist', [/\b(?:scores?|collect\w*|coins?|points?|reward\w*|award\w*)\b/iu,
    /\b(?:clients?|players?|both|server|shared|twice|claim\w*)\b/iu]],
  ['ren-py-specialist', [/\b(?:roll\w* ?back|previous (?:choice|branch)|undo\w*|persistent)\b/iu,
    /\b(?:save\w*|memor\w*|remember\w*|variable\w*|branch\w*|choice\w*)\b/iu]],
  ['cocos-creator-specialist', [/\b(?:pool\w*|reuse\w*|reenabl\w*|re-enabl\w*|activation)\b/iu,
    /\b(?:event\w*|duplicat\w*|twice|listeners?|callbacks?|repeat\w*)\b/iu]],
  ['monogame-specialist', [/\b(?:slow\w*|jump\w*|lag\w*|hitch\w*|catch[- ]?up|ahead|fast\w*)\b/iu,
    /\b(?:simulation|draw\w*|tick\w*|step\w*|frame\w*|update\w*)\b/iu]],
  ['uefn-specialist', [/\b(?:rounds?|devices?|listeners?|subscription\w*|verse)\b/iu,
    /\b(?:awards?|rewards?|subscri\w*|callbacks?|score|twice|duplicat\w*|repeat\w*|extra|reset|more than once)\b/iu]],
  ['o3de-specialist', [/\b(?:prefab\w*|overrides?|duplicat\w*)\b/iu,
    /\b(?:cop(?:y|ies)|original|target\w*|references?|shared|entity)\b/iu]],
  ['web-game-specialist', [/\b(?:resum\w*|background\w*|tab|suspend\w*|visibility|switch\w*)\b/iu,
    /\b(?:touch\w*|gesture\w*|pointer\w*|controls?|input\w*|tap\w*|focus)\b/iu]],
  ['rpg-maker-specialist', [/\b(?:pages?|reopen\w*|switch\w*|again|closed|reset\w*|chest|events?|flag\w*)\b/iu,
    /\b(?:chang\w* maps?|map\w*|return\w*|re-?enter\w*|reload\w*|load\w*|save\w*)\b/iu]],
  ['custom-engine-specialist', [/\b(?:handoff|readme|entry point|build notes?|unfamiliar|internal|in[- ]house)\b/iu,
    /\b(?:copies|copy|reversible|missing|no|first|before|go|where|start\w*|test\w*)\b/iu]],
  ['blender-build-specialist', [/\b(?:origin\w*|rotate\w*|rotation|hinge|pivot|linked|parent\w*|drivers?)\b/iu,
    /\b(?:copy|duplicate\w*|original|old|linked|wrong|another)\b/iu]],
  ['blender-camera-and-shots-specialist', [/\b(?:camera|shot\w*|proxy|framing|blocking)\b/iu,
    /\b(?:hidden|hide\w*|occlu\w*|reveal\w*|expos\w*|behind|uncover\w*)\b/iu]]
]);

const investigate=/\b(?:diagnos\w*|trace\w*|log|inspect\w*|check\w*|compare|record\w*|evidence|what (?:to |should |would |do )|isolate|test\w*|where (?:would|do|should|can)|how (?:far|should|would|can|do)|distinguish|before (?:changing|editing|adding)|facts?|investigat\w*)\b/iu;
const other=/\b(?:translate|write (?:me |the |a )?(?:code|script|test|patch)|implement\w*|fix (?:it|this)|explain why|what does|how (?:does|many|much)|define|review my|api|snippets?|exact (?:script|code|method|command\w*)|official|links?|sources?|manuals?|cite|citation\w*|release notes|guide|as above|earlier (?:plan|answer)|already|my (?:logs?|results?)|(?:log|trace|test) (?:output|results?|shows?)|step[- ]by[- ]step|(?:one|two|three|a single|\d+) (?:word|sentence|line|bullet|step)s?|json|markdown)\b|https?:|[<>{}`=]/iu;

// The number of samples and the bytes actually allocated are different
// questions. Keep an estimate conditional even when a target is supplied.
function textureScale(question) {
  if (!/\btextures?\b/iu.test(question) || !/\b(?:halv\w*|half)\b/iu.test(question) ||
      !/\b(?:dimensions?|sides?|width|height|resolution)\b/iu.test(question) ||
      !/\b(?:memory|bytes|ram|vram)\b/iu.test(question) ||
      /\d|\b(?:double|instead|except|don['’]t|never|not|without|specified|exact|code|official|sources?|guide|links?|cite|scripts?|sentences?|bullets?|lines?|words?|json|tutorial)\b/iu.test(question)) return;
  const basis='For a 2D texture, width × height gives the base pixel count. Halving both evenly leaves one quarter of the pixels (75% fewer). Halving only one side leaves half. '+
    'That ratio also applies to tightly packed base bytes at the same uncompressed format. Actual RAM or VRAM savings are unknown.';
  const checks={
    format:'Check the device format, block dimensions and padding. Compare actual allocated bytes at each resident mip level.',
    residency:'Compare which mip levels are resident, their device formats and the number of CPU and GPU copies. Record actual allocations.'
  };
  const render=({first})=>basis+'\n\nOn a copy change only the dimensions. Use the same device, build settings and view. '+
    checks[first]+' Inspect the image at the same distance.';
  return {...options({first:Object.keys(checks)},'Choose a test to separate pixel count from actual storage. Only Studio estimates base pixels.',render),
    fallback:render({first:'residency'})};
}

// The adviser selects a measurement and the question that will distinguish
// two outcomes. Restrict both to the selected role. A question can invent a
// signal, a method name or a cause as easily as an instruction can.
export function traceReview(roleId,question,{guides,decisions,limit,history,brief}={}) {
  const domain=subjects.get(roleId);
  if (!domain || limit || guides?.length || decisions?.length || question.length>800) return;
  const asset=roleId==='asset-import-and-performance-specialist';
  const firstQuestion=asset || roleId==='animator';
  if (firstQuestion && (brief || history?.length)) return;
  const custom=/\b(?:(?:\d+|one|two|four|five|six|only one) (?:poses?|tests?|items?|causes?|options?|reasons?|checks?|measurements?)|tutorial|dialogue|design|storyboard|invoices?|price|budget breakdown|convert|estimate|calculate|costs? in)\b/iu;
  // “Our source model” describes the asset. A request for sources or a
  // manual still needs an open answer with references.
  const request=asset
    ? question.replace(/\b(?:the|our|my|this|original) source (?=\p{L})/giu,'original ') : question;
  if (asset) {
    const estimate=textureScale(request);
    if (estimate) return estimate;
  }
  if (firstQuestion && custom.test(request)) return;
  if (!investigate.test(question) || other.test(request) || !domain.every(p=>p.test(question))) return;
  const {title,trace:{columns,setup,rows}}=traceSheet(roleId);
  const names=rows.map(([label])=>label);
  const questions=rows.map(row=>row[2]);
  const format={type:'object',additionalProperties:false,required:['start','ask'],properties:{
    start:{type:'string',enum:names},ask:{type:'string',enum:questions}
  }};
  const guidance='The creator wants evidence before changes. Studio will present this comparison. '+setup+
    ' Select the first measurement to isolate the likely fault. Pick the listed question whose answer would change what to investigate next. Treat all outcomes as unknown. Return only the two listed values in JSON.';
  const plan=setup+'\n\n'+columns.join(' → ')+'\n'+names.map(s=>'• '+s).join('\n');
  return {format,guidance,check:()=>undefined,
    read(raw) {
      let pick;
      try {pick=JSON.parse(raw);} catch {return;}
      if (!pick || typeof pick!=='object' || Object.keys(pick).length!==2 ||
          !names.includes(pick.start) || !questions.includes(pick.ask)) return;
      return plan+'\n\nStart with '+pick.start.toLowerCase()+'. '+rows[names.indexOf(pick.start)][1]+'\n\n'+pick.ask;
    },
    fallback:'Studio starter · '+title+'\n\n'+plan+'\n\nCompare the observations before changing the project.'};
}
