import {StudioError} from '../studio-fields.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {dialogueCues,reviewLimit} from './format.mjs';

const id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const offset=/^(?:0|[1-9]\d{0,4})$/u;
const invalid=()=>{throw new StudioError('Choose a passage from the saved screenplay in this project.',404)};

export function scriptMark(subject){
  if(typeof subject!=='string')invalid();
  const [kind,revision,key,a,b,...extra]=subject.split('.');
  if(kind!=='script'||!id.test(revision)||!id.test(key)||extra.length||!offset.test(a)||!offset.test(b)||
    +b<=+a||+b-+a>reviewLimit)invalid();
  return {revision,key,start:+a,end:+b};
}

export function scriptReturn(subject,discussion){
  const {revision,key}=scriptMark(subject);
  const q=new URLSearchParams({script:revision,review:subject});
  if(discussion)q.set('discussion',discussion);
  return '/manuscript/screenplays?'+q+'#scene-'+key;
}

function excerpt(s,{start,end}){
  const text=s?.body.slice(start,end);
  if(!text?.trim()||!text.isWellFormed()||end>s.body.length)invalid();
  return text;
}

const questions={
  'dialogue-specialist':'Voice · Try the same intent in a distinctive voice or a telling silence.',
  'narrative-continuity-specialist':'Point of view · Test what someone can know before the reveal.',
  screenwriter:'Motive · How could a visible action reveal the need behind this beat?',
  'character-development-specialist':'Emotion · What would earn the change of feeling?',
  editor:'Pace · Try a pause or a trim without losing the beat. Give a listening test.',
  'film-director':'Theme · How could an image carry the question without explaining it?',
  'storyline-specialist':'Setup · Propose a detail to check for a later payoff.'
};

function view(store,p,subject){
  const mark=scriptMark(subject);
  const script=store.screenplays.open(p,mark.revision);
  const at=script.scenes.findIndex(s=>s.key===mark.key),scene=script.scenes[at];
  const text=excerpt(scene,mark);
  const cues=dialogueCues(scene.body).filter(c=>c.end>mark.start&&c.start<mark.end);
  const count=cues.length;
  const assembly=['Scene '+(at+1)+' · Characters '+(mark.start+1)+'–'+mark.end,
    count+' spoken line'+(count===1?'':'s')+' touched · '+text.split('\n').length+' script line'+(text.includes('\n')?'s':'')];
  const facts=assembly.join(' · ');
  const basic=reviewQuestions([facts,'No script is attached. Suggest a test the writer can try. Leave the story open.'],questions);
  const selected=reviewQuestions([facts,'Keep the words. Choose one focus and a way to test the reading.',
    '⟦'+text+'⟧'],questions);
  const spoken=cues.some(c=>c.start<=mark.start&&c.end>=mark.end);
  const alternative=reviewQuestions([facts,'Offer alternative wording for the marked passage. Preserve its intention, action and facts.',
    '⟦'+text+'⟧'],spoken?{
    'dialogue-specialist':'Give the line a casual, conversational cadence.',
    'narrative-continuity-specialist':'Say it with the concrete nouns and information already available to the speaker.',
    screenwriter:'Keep the same request and state. Change only the sentence rhythm.',
    'character-development-specialist':'Repeat one existing word or add a pause. Keep every action intact.',
    editor:'Be as brief as possible. Keep the same meaning and a speakable rhythm.',
    'film-director':'Write a quiet version an actor could whisper to someone very close.',
    'storyline-specialist':'Repeat a key word for emphasis without changing the meaning.'
  }:{
    'dialogue-specialist':'Try the same idea in a more distinctive voice.',
    'narrative-continuity-specialist':'Stay strictly inside the known point of view.',
    screenwriter:'Let the action carry the motive.',
    'character-development-specialist':'Convey emotion through restraint.',
    editor:'Try a tighter rhythm. Keep the meaning.',
    'film-director':'Make the intention easy to stage.',
    'storyline-specialist':'Try a detail that could be remembered later.'
  });
  alternative.parts.screenplay={facts,text,alternative:true,spoken};
  basic.parts.screenplay={facts};
  selected.parts.screenplay={facts,text};
  return {title:'Screenplay · Scene '+(at+1),version:script.version,assembly,...basic,
    alternative:alternative.question,alternativeParts:alternative.parts,
    direction:selected.question,selectedParts:selected.parts,selectionLabel:'Include my selected screenplay lines',
    link:scriptReturn(subject),reopen:'Return to the marked words',
    disclosure:'The standard draft shares the scene number, range and line counts. Include the exact words only if you want the crew to read them. Private direction, other scenes and chapter text stay here.'};
}

export const passageReview={
  label:'Screenplay passage',view,
  reference(db,p,subject){
    const mark=scriptMark(subject);
    const row=db.prepare(`SELECT r.version,s.body FROM screenplay_revision r
      JOIN screenplay_scene s ON s.revision=r.id WHERE r.project=? AND r.id=? AND s.key=?`)
      .get(p,mark.revision,mark.key);
    excerpt(row,mark);
    return {version:row.version};
  }
};

export function passageNotes(db,p,script,subject,token){
  const mark=scriptMark(subject);
  if(mark.revision!==script.id)invalid();
  const text=excerpt(script.scenes.find(s=>s.key===mark.key),mark);
  const post=discussionFor(db,p,subject,script.version,token);
  return {mark,text,post,subject};
}

export function discussionMarks(db,p,script){
  const prefix='script.'+script.id+'.';
  return db.prepare(`SELECT subject,count(*) AS total FROM creative_discussion
      WHERE project_id=? AND subject>=? AND subject<? AND version=? GROUP BY subject ORDER BY max(rowid) DESC`)
    .all(p,prefix,prefix+'g',script.version).map(({subject,total})=>{
      const {key,start,end}=scriptMark(subject);
      return {key,start,end,total,path:scriptReturn(subject)};
    });
}
