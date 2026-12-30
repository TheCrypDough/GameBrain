// Each editor supplies an explicit list of craft choices. Do not pass a raw
// snapshot, a filename, a title, a voice line, an identifier or crew history.
// The options tables contain only fixed menu items. Many editors also have
// free-text fields and casts. Do not infer the list of shareable fields.
import {playCoach} from './play-coach.mjs';

export function playSettings(root,data,options,groups,observe,kind){
  const controls=keys=>keys.split(' ').flatMap(key=>{
    const [name,allowed]=options[key];
    return allowed.includes(data[key])?[[name,String(data[key])]]:[];
  });
  coachMoment(root,playCoach(kind,observe,()=>Object.fromEntries(groups.flatMap(([,keys])=>controls(keys)))));
  offerSettings(root,()=>{
    const rows=[];
    const result=observe();
    if(result)rows.push(result);
    for(const [label,keys] of groups){
      const picked=controls(keys).map(([name,value])=>name+' '+value);
      if(picked.length)rows.push([label,picked.join(', ')]);
    }
    return rows;
  });
}

// Each editor describes the exact moment when Guide opens. Only fixed
// craft advice and the timing or counts shown in the Guide may enter a
// draft. Keep prose, project labels, hidden state and IDs in the editor.
export function coachMoment(root,read){
  root.dataset.guideMoment='';
  root.addEventListener('gamebrain:read-moment',event=>{
    event.detail.offer(read());
  });
}

export function offerSettings(root,read){
  root.dataset.guideChoices='';
  root.addEventListener('gamebrain:pick-settings',event=>{
    const {list,question,feedback}=event.detail;
    const values=read();
    for(const [label,value] of values){
      const button=document.createElement('button');
      const line=label+' · '+value;
      button.type='button';
      button.textContent=line;
      button.onclick=()=>{
        const text=question.value;
        const next=text+(text.endsWith('\n')||!text?'':'\n')+line;
        if(text.split('\n').includes(line)){
          feedback.textContent='This setting is already in the draft.';
          return;
        }
        if(next.length>question.maxLength){
          feedback.textContent='Shorten the draft by '+(next.length-question.maxLength)+' characters to add this setting.';
          return;
        }
        question.value=next;
        question.dispatchEvent(new Event('input',{bubbles:true}));
        feedback.textContent='Added '+label+'. You can edit or remove the line above.';
      };
      list.append(button);
    }
  });
}
