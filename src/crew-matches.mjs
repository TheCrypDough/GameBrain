import {normalized} from './crew-search.mjs';

function applies(text, term, at) {
  const left = text.slice(0,at);
  const right = text.slice(at+term.length);
  switch (term.trim()) {
    case 'score': return !/\b(?:high|top|best|final|team|your|total|player|player s|my|low|points|current|save|keep|increase|display|show|track|double|update|the game|save the|track the|update the|increase the|show the|display the)\s*$/u.test(left)
      && !/^(?:a goal|\d+|points|goals|board|counter|display|hud|on the hud|to the hud|on the scoreboard|multiplier|screen|attack|bonus)\b/u.test(right);
    case 'levels': return !/\b(?:audio|volume|gain|sound|audible|music|noise|water|sea|blood|difficulty|energy|stress|brightness|contrast|exposure|health|light|skill)$/u.test(left);
    case 'maps': return !/\b(?:height|displacement|texture|normal|color|colour|roughness|shadow|uv|light|material|metallic|google)$/u.test(left);
    case 'platforms': return !/\b(?:floating|jumping|jump between|falling|moving|vanishing|jump on|wooden|sinking|rotating|swinging)$/u.test(left);
    case 'writing': return !/\b(?:file|reading and|database)$/u.test(left);
    default: return true;
  }
}

export function identifySpecialists(brief,{phrases,leadIds,councilIds}) {
  const leaders=new Set(leadIds);
  const text=normalized(brief);
  const contains=value=>text.includes(normalized(value));
  const hits = [];
  const omitted = new Set();
  // Prefer a specific title such as "Continuity Editor" over the shorter
  // "Editor" inside it. A separate request for both still selects both.
  const spans=[];
  for (const [id,terms] of phrases) {
    for(const term of terms) {
      for(let at=text.indexOf(term);at>=0;at=text.indexOf(term,at+term.length-1)) {
        if (!applies(text,term,at)) continue;
        const craft = term===' writing ' && ['film','movie','screenplay','screenwriting'].some(contains) &&
          !['playable','game','interactive'].some(contains) ? 'screenwriter' : id;
        spans.push({id:craft,at,end:at+term.length});
      }
    }
  }

  // A store called Steam is different from a steam effect. Likewise BRUTAL
  // may be an engine, while "a brutal level" is ordinary difficulty.
  for(const [name,id] of [['Steam','steam-release-specialist'],['BRUTAL','brutal-specialist'],['Construct','construct-specialist']]){
    const term=normalized(name);
    const at=text.indexOf(term);
    const product=name==='Steam' ? /\bSteam\b(?!\s+(?:effects?|cloud|rising|engine|from|rises|vents|pours|hiss))/u.test(brief)
      : name==='BRUTAL' && /\bBRUTAL\b/u.test(brief);
    if(at>=0 && (text===term || product)) spans.push({id,at,end:at+term.length});
  }
  if(contains('blender')){
    const camera=['camera','shot','shots','cinematography','lens'].some(contains);
    const at=text.indexOf(' blender ');
    spans.push({id:camera?'blender-camera-and-shots-specialist':'blender-build-specialist',at,end:at+' blender '.length,blender:true});
  }

  // Keep "no voice or lip sync" together, but stop at a new sentence.
  const boundaries = new Set();
  let offset=0;
  for(const part of brief.split(/[.!?。！？;\n]+/u)){
    const words = normalized(part).trim();
    if(!words) continue;
    offset += words.length + 1;
    boundaries.add(offset);
  }
  const ends=[...boundaries];
  const sentenceStart=at=>ends.findLast(end=>end<=at)??0;
  const skip=at=>/\b(?:no|without|avoid|skip|exclude|instead of|not|(?:don t|do not|never) (?:use|ask|include|involve|invite|hire|add|assign|staff|(?:send|show|forward)(?: (?:this|it))? to|share(?: (?:this|it))? with))(?: (?:the|a|an|any|our))?$/u
    .test(text.slice(sentenceStart(at),at));
  spans.sort((a,b)=>a.at-b.at || b.end-a.end);
  let end=-1, excluded=false;
  for(const span of spans){
    if(span.end<=end) continue;
    const linked = span.at === end-1 || /^(?:or|and|nor)(?: (?:the|a|an|any|our))?$/u.test(text.slice(end,span.at));
    excluded = skip(span.at) || (excluded && linked && sentenceStart(span.at)<end-1);
    end=span.end;
    if(!excluded) hits.push(span.id);
    else if(span.blender) {
      omitted.add('blender-camera-and-shots-specialist');
      omitted.add('blender-build-specialist');
    } else omitted.add(span.id);
  }
  const requested=[...new Set(hits.filter(id=>!omitted.has(id)))];
  const split = ['playable movie','playable film','interactive film','interactive movie'].some(contains) ||
    (['film','movie','cutscene'].some(contains) && ['player','in play','when i play','player action','during gameplay'].some(contains));
  const namedLeads = requested.filter(id=>leaders.has(id));
  const reviews = requested.filter(id=>councilIds.includes(id));
  const matches = requested.filter(id=>!leaders.has(id) && !reviews.includes(id));
  return { matches,namedLeads,reviews,split,omitted:[...omitted] };
}
