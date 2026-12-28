// Each editor supplies an explicit list of craft choices. Do not pass a raw
// snapshot, a filename, a title, a voice line, an identifier or crew history.
// The options tables contain only fixed menu items. Many editors also have
// free-text fields and casts. Do not infer the list of shareable fields.
export function playSettings(root,data,options,groups,observe){
  offerSettings(root,()=>{
    const rows=[];
    const result=observe();
    if(result)rows.push(result);
    for(const [label,keys] of groups){
      const picked=[];
      for(const key of keys.split(' ')){
        const [name,allowed]=options[key];
        if(allowed.includes(data[key]))picked.push(name+' '+data[key]);
      }
      if(picked.length)rows.push([label,picked.join(', ')]);
    }
    return rows;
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
