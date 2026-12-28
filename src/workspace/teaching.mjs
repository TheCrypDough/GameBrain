// A teaching request is still a single, reviewable assignment. Keep the
// prompt distinct from the production contract, including on revisions.
export const lessonJob='Teach one technique from your specialty. Answer the question directly in plain language.';
export const lessonGoal='Use my facts, mark assumptions and give one reversible exercise.';
export const lessonTest='I can try one change, compare the result and undo it if it gets worse.';
export const lessonFields=[
  ['answer','Short answer',258,'Answer the exact question. Use only details supplied by the creator. If something essential is missing, explain what to measure first.'],
  ['why','Why it works',226,'Explain the effect in everyday language. Explain one craft term only if it helps.'],
  ['action','Try it now',230,'Give one reversible action the creator can do. Keep all other settings fixed. Avoid menu names or commands you cannot confirm.'],
  ['check','What to watch for',180,'Say what to compare before and after. Give one observable difference.'],
  ['handoff','Next question',172,'Ask one short follow-up about what the creator noticed. End with a question mark.']
];
// A small local model can start its next answer inside the current value,
// for example "Sounds behind the camera feel distant. action> Move ...".
const marker=/(?:^|[.!?。！？]\s+)(?:<\/?)?(?:answer|why|action|check|handoff)(?:[>：:]\s+(?=\S)|,\s*[?？]$)/iu;
export const mixedLessonField=value=>typeof value==='string'&&marker.test(value.trim());

export function lessonContext(text){
  const info='You are teaching a beginner. You have no recording, screenshot, game or project. Give a short exercise using the creator’s wording and facts. One short sentence per field, no labels inside sentences. Teach a reversible change to one single variable. In action, mention how to reset it. Distinguish an experiment from a claim about the source. Never invent measurements, dialogue, diagnoses or tools.';
  // Treat these as two marks in text, without guessing what either means.
  const marks=[...text.matchAll(/\bframe\s+(\d{1,7})\b(?![.,:/+'’\s–-]\d)/giu)];
  const rates=[...text.matchAll(/(?<![\d.,/:+-])\b(\d{1,3}(?:\.\d{1,3})?)\s*(?:fps\b|frames per second\b)/giu)];
  if(marks.length!==2||rates.length>1)return info;
  const [a,b]=marks.map(m=>Number(m[1])),rate=Number(rates[0]?.[1]);
  const millis=rate>=1&&rate<=480?' (about '+Math.round(1000*Math.abs(b-a)/rate)+' ms at '+rate+' fps)':'';
  return info+' Two marks in the brief are frame '+a+' and frame '+b+'. The gap is '+Math.abs(b-a)+(Math.abs(b-a)===1?' frame':' frames')+millis+'. If these are meant to coincide, the earlier mark may move later or the later mark earlier. Change only one and compare.';
}
