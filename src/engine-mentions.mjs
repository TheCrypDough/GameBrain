import { researchReference, deliveryReference } from './delivery-research.mjs';
import { StudioError } from './studio-fields.mjs';

const engineNames={
  'unity-specialist':'Unity(?: (?:LTS|beta))?',
  'unreal-specialist':'Unreal(?: Engine)?|UE',
  'three-js-specialist':'Three[ .]?js|3[ .]?js',
  'babylon-js-specialist':'Babylon[ .]?js',
  'ren-py-specialist':"Ren[ '’.]?Py",
  'roblox-studio-specialist':'Roblox(?: Studio)?'
};
const platforms=['Windows','Linux','macOS','Mac','Omarchy','Android','iOS','Steam Deck','Xbox','PlayStation','Nintendo Switch','WebGL','Web','Browser'];
const one=matches=>new Set(matches.map(value=>value.toLowerCase())).size===1 ? matches[0] : '';

function productPattern(role) {
  const engine = role && researchReference(role);
  if (!engine) throw new StudioError('Choose an engine specialist or delivery specialist for this research.', 409);
  const name = engine.product ?? role.name.replace(/ Specialist$/u,'');
  return engineNames[role.id] ?? RegExp.escape(name);
}

export function namedVersions(role, text) {
  // PlayStation 5 and Nintendo Switch 2 identify hardware, not a build.
  if (['playstation-release-specialist','nintendo-switch-release-specialist','xbox-release-specialist'].includes(role?.id)) return [];
  const product = productPattern(role);
  const pattern = new RegExp('\\b(?:'+product+')\\s*(?:version\\s+|v)?(r?\\d+(?:\\.\\d+){0,3}(?:[abfp]\\d+)?(?:-(?:stable|rc\\d+|alpha\\d+|beta\\d+))?)(?!\\w|\\.\\d|\\s*[-+])','giu');
  return role.id === 'custom-engine-specialist' ? [] : [...text.matchAll(pattern)].map(result => result[1]);
}

// Only suggest a version immediately qualified by this product. When a
// migration or platform comparison is ambiguous, the creator can specify it.
export function researchSetup(role,brief) {
  const product = productPattern(role);
  if (deliveryReference(role)) return {version:'', target:''};
  const versions = namedVersions(role, brief);
  const ambiguous=/\b(?:migrat(?:e|ing|ion)|upgrad(?:e|ing)|downgrad(?:e|ing)|versus|vs|preview|release candidate|beta|alpha|rc|(?:to|or|and|from)\s+(?:v|r)?\d+(?:\.\d+)*)\b/iu.test(brief);
  // Avoid attributing another tool’s target to this engine across sentences.
  const context=brief.replace(/\bweb game\b/giu, 'game');
  const systems=platforms.filter(platform=>new RegExp('\\b'+RegExp.escape(platform)+'\\b','iu').test(context));
  const target=one(systems);
  const adjacent=brief.split(/[.!?]\s+|[\n;]/u).filter(sentence=>new RegExp('\\b(?:'+product+')(?![a-z])','iu').test(sentence)).join(' ');
  const explicit=target && new RegExp('\\b(?:on|for|target(?:ing)?)\\s+'+RegExp.escape(target)+'\\b','iu').test(adjacent);
  return {version:ambiguous?'':one(versions),target:explicit?target:''};
}
