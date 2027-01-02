import {reviewQuestions} from '../review-questions.mjs';
import {hasPhrases} from '../bloodshot/word-lock.mjs';
import {options} from '../skill-choices.mjs';

const seats={
  'prose-writer':['Prose Writer','stay close to the narrator’s point of view','replace one verb with a more precise motion or sensation. Keep the narrator’s distance'],
  'film-director':['Film Director','give the eye a detail to follow into the clip','start on a detail already present in the background. Bring the subject into focus last'],
  'narrative-continuity-specialist':['Narrative Continuity Specialist','make the order of events easy to follow even if the clip is skipped','put the actor or changing object first. Keep the sequence unmistakable without adding causes'],
  'gameplay-designer':['Gameplay Designer','make a possible action easy to spot without prescribing a choice','make an existing action stand out. Leave its outcome exactly as written'],
  'editor':['Editor','set a rhythm that carries across the cut to the first picture','break the line into two short beats. Build a pause just before the change']
};

export function firstPhrase(passage){
  const line=passage.split(/[\r\n\u2028\u2029]/u,1)[0];
  const text=new Intl.Segmenter('en',{granularity:'sentence'}).segment(line)[Symbol.iterator]().next().value?.segment.trimEnd();
  if(text&&text.length<=280&&clean(text))return text;
}

function clean(value){
  return value.isWellFormed()&&!/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u.test(value);
}

export const openingReview={
  label:'Story opening',
  reference:'SELECT number AS version FROM story_preview WHERE project=? AND id=?',
  view(store,p,id){
    const row=store.storyPreviews.get(p,id);
    const clip=store.takes.get(p,row.take);
    const game=store.project(p).media==='game';
    const crew=['prose-writer','film-director','narrative-continuity-specialist',game?'gameplay-designer':'editor'];
    const assembly=[
      [...row.passage].length+' opening characters · '+(clip.end_ms-clip.start_ms)/1000+' s film',
      row.choice?'Play lets the reader choose between two paths.':'Play leads to a train switch puzzle.'
    ];
    function draft(opening){
      const shared=opening?['Rewrite only these first words. Keep all the facts.',opening]:
        ['Read, watch or skip, then play. You have no footage or sound.',...assembly];
      const jobs=Object.fromEntries(crew.map(role=>{
        const [name,goal,edit]=seats[role];
        return [role,name+', '+(opening?edit:'give a test to '+goal)+'. Explain why.'];
      }));
      const result=reviewQuestions(shared,jobs);
      result.parts.preview={words:!!opening};
      return result;
    }
    const first=firstPhrase(row.passage);
    const words=first&&draft(first);
    return {title:'Private story',version:row.number,assembly,...draft(),
      ...(words&&{firstWords:first,direction:words.question,selectedParts:words.parts,selectionLabel:'Include my first words for rewrites'}),
      link:'/content/takes/'+row.take+'/story?draft='+row.id+'#crew',reopen:'Return to this opening',
      disclosure:'Ask about timing and play format, or share the first words alone. Your title, credit, ending and media stay out. '+
        (words?'Inspect the optional excerpt before sending. With the original questions and separate replies you can try a suggestion on this version.':
          'To ask for rewrites, start with one sentence of 280 characters or fewer on its own line.')};
  }
};

export function openingExercise(role,spec){
  if(!spec||!Object.hasOwn(seats,role))return;
  const field=spec.words?'opening':'exercise';
  const terms=spec.terms??[];
  const protect=terms.length?' Use all the phrases in wordsToKeep in the opening field. Do not replace any of them with synonyms.':'';
  const prompt=spec.words?
    'Apply the specific change in missionGoal. Offer a different opening in the same language, tense and point of view. Preserve the facts. Give just the proposed prose, with no instructions, labels, quotation wrapper or new plot events.':
    'Give a specific test the creator can try in one sentence. You have no excerpt. Do not invent story details.';
  return options({[field]:null,why:null},prompt+protect+
    ' Explain the effect to look for in a second short sentence. Keep each field to one line under 180 characters.',
    answer=>{
      const change=answer[field].trim(),why=answer.why.trim();
      if(!clean(change)||!clean(why))return;
      if(terms.length&&!hasPhrases([change],terms))
        return 'Needs revision · '+change+'\nMissing · '+terms.filter(term=>!hasPhrases([change],[term])).join(', ');
      return (spec.words?'Opening':'Try')+' · '+change+'\nWhy · '+why+
        (terms.length?'\nKept · '+terms.join(', '):'');
    },180);
}

export function openingSuggestion(reply){
  if(reply.kind!=='opening'||!Object.hasOwn(seats,reply.role))return;
  const match=/^Opening · (.{1,180})\nWhy · (.{1,180})(?:\nKept · (.{1,112}))?$/u.exec(reply.body);
  if(match&&match.slice(1,3).every(value=>clean(value)&&value.trim()&&value.length<=180)&&
    (!match[3]||hasPhrases([match[1]],match[3].split(', '))))return match[1];
}
