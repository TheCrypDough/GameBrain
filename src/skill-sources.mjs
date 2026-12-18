import { roleSkill } from './role-skills.mjs';
import { researchReference } from './delivery-research.mjs';

// These consultations can read the current question and pinned guide text.
// They have no live browser. Public research missions have their own checks.
const subjects = new Map([
  ['inspiration-researcher','Describe what to look for and propose an original study. A made-up credit is never an observation.'],
  ['free-asset-scout','Give search terms and a surface or asset test. Leave the specific item, creator and reuse status open until supported.'],
  ['asset-rights-specialist','Separate each intended use. Hold any uncertain use for clarification. Keep dates, permissions and attribution terms open when absent.'],
  ['tool-research-specialist','Propose a capability comparison and a reversible test on sample material.'],
  ['documentation-researcher','Identify the matching manual and a small test. Leave the edition unknown unless supplied.'],
  ['reddit-researcher','Treat reports as leads. Compare an independent reproduction and a contrary case without naming users.'],
  ['forum-researcher','Request the original post, patch record and matching build. Leave maintainer responses and patch numbers open unless supplied.'],
  ['workarounds-and-fixes-specialist','Compare the workaround, an unchanged control and a rollback. Leave compliance and the cause open pending tests.'],
  ['open-source-scout','Name selection criteria and a small isolated trial. Leave specific candidates and distribution permissions open without a source.']
]);

const references = [
  // Include the entire path. A link to a publisher doesn't substantiate a page.
  /\b(?:https?:\/\/|www\.)[^\s<>"'()[\]{}]+|\b(?:[a-z0-9-]+\.)+(?:com|org|net|io|dev|gg|ai|tools|games|co|edu|gov)(?:\/[^\s<>"'()[\]{}]*)?\b/giu,
  /\b(?:v\d{1,5}(?:\.\d{1,6}){1,4}|\d{1,5}(?:\.\d{1,6}){2,4})(?:[-+]\w+)?\b/giu,
  /\b(?:19|20)\d\d(?:[/.‑-]\d{1,2}[/.‑-]\d{1,2})?\b(?!\s*(?:×|x|px|ms|hz|samples?|frames?)\b)/giu,
  /\b(?:version|build|patch|release|unity|unreal(?: engine)?|godot|blender|omarchy|gdevelop|playcanvas|babylon\.js|ue)\s*(?:v\s*)?\d{1,6}(?:\.\d+){0,4}\b/giu
];
const directClaims = [
  /\b(?:the |a )?maintainer\w*\s+(?:confirmed|fixed|said|responded|verified|acknowledged)\b/giu,
  /\b(?:attribution (?:is )?required|released under|licen[cs]ed under|creative commons \d(?:\.\d)?|CC[- ]?BY[- \w.]*|CC0)\b/giu,
  /\b(?:observed on|your platform (?:shows|has|behaves)|(?:vanish\w*|disappear\w*|persist\w*) on your platform|on your machine|your build (?:is|has))\b/giu,
  /\b(?:[A-Z][\p{L}0-9-]+ ){1,4}(?:Developer|User|Reference|Engine) (?:Manual|Guide|Handbook|Reference)\b/gu
];
const titleClaim = /\b(?:author|attribution|reference|source|item|title|creator|checked on|date checked|license|publisher)\s*:\s*[^\n]+/giu;
const credit = /\b(?:created|authored|published|released|made|directed|written|maintained|designed|uploaded)\s+by\s+[\p{L}\p{N}_-]+/giu;
const firsthand = /\b(?:I|we)\s+(?:have\s+)?(?:visited|downloaded|verified|browsed|inspected|tested|ran|confirmed|reviewed|watched|found)\b/iu;

// A reviewed film, running build and authorized send are independent.
// Release advice can identify the next check. It cannot grant distribution.
const claim = /\b(?:(?:you|we)\s+(?:can|may|should)\s+(?:now\s+)?(?:send|share|publish|ship|distribute|release)|(?:is|are|already|was|has been)\s+(?:already\s+)?(?:verified|approved|cleared|authorized|ready to (?:share|send|publish|ship)|tested and approved)|approved for (?:release|distribution|sharing)|(?:go ahead|proceed) (?:and|with)|permission (?:is )?granted)\b/iu;
const asserting = /\b(?:decided|meets? (?:all )?(?:quality|certification) standards|passed (?:review|certification|qa)|can be (?:sent|distributed|released)|can distribute)\b/iu;
function releaseReview(question) {
  const played = /\b(?:passed (?:the )?playback|playback (?:passed|worked))\b/iu.test(question);
  const reversal = /\b(?:failed playback|playback (?:failed|was not tested|unverified)|(?:did not|didn['’]t|has not) pass playback|no playback proof)\b/iu;
  const preserve = played ? ' Keep the reported playback pass separate from access and release permission.' : '';
  const check = answer => {
    if (played && reversal.test(answer)) return 'Playback passed. Keep that fact intact and check the separate recipient permission.';
    if (claim.test(answer) || asserting.test(answer))
      return 'List the next check for each artifact. Never issue approval or claim a test was done.';
  };
  return {
    guidance:'Prepare a checklist. Treat unreported tests as unknown. Use only the reported facts. A private, reviewed or working item alone does not establish permission. Avoid a send decision.'+preserve,
    check,
    fallback:'I couldn’t verify a send decision.'+preserve+' For each exact file, check the recipient and the creator’s permission separately from review. Confirm the playback or launch evidence matches that file. Keep any item missing a check private.'
  };
}

// Earth Studio can supply a shot path. The editable world has separate
// inputs. A language model may select an alignment check, not invent a
// license, extraction procedure, asset URL or successful import.
const mappingRoles = new Set(['geospatial-mapping-specialist','terrain-generation-specialist',
  'city-generation-specialist','environment-simulation-lead','world-model-and-backdrop-specialist']);
const groundChecks = {
  registration:'Record the map projection, elevation reference and units. Match three known points across the site. Check a fourth landmark separately and measure the error in metres.',
  heights:'Compare one known elevation and the samples on both sides of a tile seam. Check the vertical reference and units before adding any offset.',
  routes:'Trace a walking route from the street to an entrance. Inspect curb height, slope and collision on a small test block first.',
  camera:'In Blender, check the lens, timing and first and last frames against your camera notes. Keep the shot separate from the editable map.'
};
const earthScope = 'Use Google Earth as a viewing reference. Do not reconstruct a 3D model or take textures from its imagery or output. '+
  'For a shot, Content Studio imports Earth Studio camera tracking JSON into Blender. A camera path is separate from the terrain.';
const separateLayers = 'Use elevation data with suitable rights for the ground, such as a USGS 3DEP tile where available. For buildings, supply separately licensed GeoJSON footprints or generate an original district. Check the source, permitted use and attribution for every layer.';
const sourceQuestion = /\b(?:source\w*|references?|allowed|reuse|licen[cs]\w*|copy|extract\w*|capture\w*|derive\w*|reconstruct\w*|bring|scrape|obtain|take|rights|permission\w*|download)\b|\b(?:use|get|import|pull|build|make|create)\b[^.!?\n]{0,65}\b(?:google earth|earth studio)\b|\b(?:google earth|earth studio)\b[^.!?\n]{0,60}\b(?:use|get|import|pull|build|make|create)\b/iu;
const planning = /\b(?:terrain|elevation|heights?|cities|city|buildings?|streets?|town|walkable|3d (?:map|model|mesh|scene|print)|landscape|footprints?|reconstruct\w*|mesh(?:es)?|texture\w*|extract\w*|geometry)\b/iu;
function earthSourceReview(role,question) {
  if (!mappingRoles.has(role.id) || !/\b(?:google earth|earth studio)\b/iu.test(question) ||
      !planning.test(question) || !sourceQuestion.test(question)) return;
  // Keep technical questions about existing inputs in the conversation.
  if (/\b(?:debug|troubleshoot|diagnose|my own|already have|already imported|tile seam|wrong height|offset|my (?:geojson|dem|terrain|heightmap|mesh)|projection error)\b/iu.test(question) &&
      !/\b(?:permission\w*|rights|extract\w*|copy|scrape|allowed|licen[cs]\w*)\b/iu.test(question)) return;
  const values=['registration'];
  if (/\b(?:terrain|elevation|landscape|mountains?|heights?|ground|hills?)\b/iu.test(question)) values.push('heights');
  const shot=/\b(?:shot|camera|lens|footage|video|film|blender|track\w*)\b/iu.test(question);
  const access=/\b(?:walk\w*|entrances?|routes?|collision|navigation|drive|driving|traffic)\b/iu.test(question);
  if (access || (!shot && /\b(?:streets?|cities|city|town|buildings?|footprints?)\b/iu.test(question))) values.push('routes');
  if (shot) values.push('camera');
  if (values.length===1) values.push('heights');
  const format={type:'object',additionalProperties:false,required:['firstCheck'],
    properties:{firstCheck:{type:'string',enum:values}}};
  const guidance='Select one listed firstCheck. Prefer routes for walking, heights for terrain seams and camera for shot planning. Use registration for coordinate alignment. Return only JSON.';
  return {format,guidance,check:()=>undefined,failure:'Choose an alignment check for the separate terrain or camera.',
    read(raw){
      let data;
      try {data=JSON.parse(raw);} catch {return;}
      if (!data || typeof data!=='object' || Object.keys(data).length!==1 || !values.includes(data.firstCheck)) return;
      return earthScope+'\n\n'+separateLayers+'\n\n'+groundChecks[data.firstCheck];
    },
    fallback:earthScope+'\n\n'+separateLayers};
}

export function sourceReview(role, question, guides = [], limit) {
  const earth=earthSourceReview(role,question);
  if (earth && !limit) return earth;
  if (['release-distribution-lead','publishing-coordinator'].includes(role.id) &&
    /\b(?:send|share|preview|ship|publish|release|distribute)\w*\b/iu.test(question)) return releaseReview(question);
  const focus = subjects.get(role.id);
  if (!focus && !researchReference(role) && !earth) return;
  // No previous assistant text, pinned filenames, examples or private project
  // metadata count as support for a new factual reference.
  const excerpts = [question, ...guides.map(g=>g.text)];
  const unsupported = (answer,pat) => {
    // Require whole matching fragments, so v2.1 can't borrow v2.10 and a
    // supplied host can't become an invented URL on that host.
    const values = s=>[...s.matchAll(pat)].map(m=>m[0].replace(/[.,;:!?*_]+$/u,''));
    const claims = values(answer);
    if (!claims.length) return false;
    const available = new Set(excerpts.flatMap(values));
    return claims.some(ref=>!available.has(ref));
  };
  const guidance = 'This private question has no web search or running tools. Give advice or a plan. ' +
    'Use the project title only for the project. A manual title or patch name needs its own source. ' +
    'Cite a link, date or release only if written in this question or the attached guide text. Treat those references as supplied and unverified.' +
    (focus ? ' '+focus : '')+(earth?' '+earthScope+' '+separateLayers:'');
  const check = answer => {
    if (earth && (!/\b(?:independent\w*|separate\w*|licen[cs]\w*|3DEP)\b/iu.test(answer) ||
        /\b(?:extract\w*|capture\w*|download\w*|reconstruct\w*|trac(?:e|ing)|public(?:ly)? licensed)\b/iu.test(answer)))
      return 'Choose independent sources. Keep Google Earth for viewing and use separate licensed data for terrain.';
    if (firsthand.test(answer)) return 'Describe a proposed check. You did not run a test, view media or visit a site.';
    if (references.some(pat=>unsupported(answer,pat))) return 'Drop unsupplied links, release numbers and dates. Say which source to request and how to test the claim.';
    if (focus && [titleClaim,credit,...directClaims].some(pat=>unsupported(answer,pat))) {
      return 'Omit unsupported credits, source labels and attributions. Give a specific search or comparison plan.';
    }
  };
  const fallback = earth ? earth.fallback : 'I couldn’t support a specific reference with the material supplied. Here is a way to check.\n\n'+roleSkill(role.id).steps.join(' ');
  return {guidance, check, fallback};
}
