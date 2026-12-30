import {draftWords} from './wording.mjs';
import {checkDraft,draftLimits} from './draft-constraints.mjs';

export function draftChecks(text,plan,canCorrect,e){
  const limits=draftLimits(plan.brief,plan.correction?.text);
  const {count,lengthProblem,label}=checkDraft(text,limits);
  const message=[lengthProblem&&'Check the length.',label&&'Check for a speaker label or direction.'].filter(Boolean).join(' ');
  const suggestion=[limits.dialogue&&'Return only the words spoken aloud.',limits.target&&'Use '+limits.target+'.','Keep the intended meaning.'].filter(Boolean).join(' ');
  return `<dd class="ws-caption" data-draft-check>
    ${count} ${count===1?'word':'words'}${limits.target?' · Target '+e(limits.target):''}${limits.dialogue?' · Dialogue only':''}
    ${message?`<strong>${e(message)}</strong>${canCorrect?`<button type="button" data-draft-reword="${e(suggestion)}">Review correction</button>`:''}`:''}
  </dd>`;
}

// Both values are saved with the workflow. Compare the selected excerpt,
// never the latest reply from a different version of the same step.
const split=new Intl.Segmenter('und',{granularity:'word'});
export function compareDrafts(earlier,later){
  const units=text=>[...split.segment(text)].filter(item=>item.isWordLike)
    .map(({segment,index})=>({key:segment.normalize('NFKC').toLowerCase(),index,end:index+segment.length}));
  const a=units(earlier),b=units(later);
  // Both fields are capped at 380 characters by the material contract.
  const table=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
  for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)
    table[i][j]=a[i].key===b[j].key?1+table[i+1][j+1]:Math.max(table[i+1][j],table[i][j+1]);
  for(let i=0,j=0;i<a.length&&j<b.length;){
    if(a[i].key===b[j].key){
      a[i++].keep=true;
      b[j++].keep=true;
    }else if(table[i+1][j]>=table[i][j+1])i++;
    else j++;
  }
  function pieces(text,items){
    const spans=[];
    let start=0;
    for(const {keep,index,end} of items){
      if(keep)continue;
      if(index>start)spans.push({text:text.slice(start,index)});
      spans.push({text:text.slice(index,end),changed:true});
      start=end;
    }
    if(start<text.length)spans.push({text:text.slice(start)});
    return spans;
  }
  const same=earlier===later?'exact':a.length>0&&a.length===b.length&&table[0][0]===a.length?'words':null;
  return {same,before:pieces(earlier,a),after:pieces(later,b)};
}

function compareParts(inputs,text,e){
  const markup=(parts,tag)=>parts.map(({text,changed})=>changed?`<${tag}>${e(text)}</${tag}>`:e(text)).join('');
  let match;
  const content=inputs.filter(part=>part.field==='material'&&typeof part.value==='string'&&part.value.length<=380).map(part=>{
    const {same,before,after}=compareDrafts(part.value,text);
    if(!match||same==='exact')match=same;
    const step=part.source?.position?'Step '+part.source.position+' · ':'';
    const label=same==='exact'?'Identical text':same==='words'?'Same words in order':'Compare wording';
    return `<section class="ws-word-change" data-draft-diff="${same??'different'}">
      <strong>${e(step+part.author)} · ${label}</strong>
      <p class="ws-caption">${part.fixed?'Fixed by you':part.direction?'Your direction':part.sheet?'Sheet reference':'Selected draft'}</p>
      <p class="ws-pre" dir="auto" data-draft-before>${markup(before,'del')}</p>
      ${same==='exact'?'':`<p class="ws-caption">New draft</p><p class="ws-pre" dir="auto" data-draft-after>${markup(after,'ins')}</p>`}
    </section>`;
  }).join('');
  const note=content?`<p class="ws-caption">Compare the drafts shared with this specialist. Crossed-out words were removed or moved. Underlines show additions or moves. Check punctuation, case and meaning yourself.</p>`:'';
  return {match,content:note+content};
}

export function draftComparison(text,brief,canCorrect,e,inputs=[]){
  const {match,content}=compareParts(inputs,text,e);
  const hint=match==='exact'?'Identical to a shared draft':match?'Same words as a shared draft':'';
  const {parts,options}=draftWords(text,brief);
  const markup=parts.map(({text,kind})=>kind==='new'?`<mark>${e(text)}</mark>`:e(text)).join('');
  const count=parts.filter(p=>p.kind==='new').length;
  return `<dd><details data-draft-words>
    <summary>Check wording · ${hint||(count?count+(count===1?' new word':' new words'):'All words in brief')}</summary>
    ${content}
    ${match&&canCorrect?`<button type="button" data-draft-reword>Ask for different wording</button>
      <small>Opens a private correction for you to edit.</small>`:''}
    <p class="ws-caption">Underlined words are absent from your original request. This checks spelling without case, so review the meaning yourself.</p>
    <strong>Original request</strong><p class="ws-pre" dir="auto">${e(brief)}</p>
    <strong>Draft</strong><p dir="auto" data-draft-text>${markup}</p>
    ${canCorrect&&options.length?`<label>Leave out of the next draft
      <select data-draft-phrase dir="auto"><option value="">Choose a word or name</option>
        ${options.map(value=>`<option value="${e(value)}">${e(value)}</option>`).join('')}
      </select></label>
      <button type="button" data-draft-exclude disabled>Review exclusion</button>
      <small>Opens a private correction. Nothing is sent or changed in this draft.</small>`:''}
  </details></dd>`;
}
