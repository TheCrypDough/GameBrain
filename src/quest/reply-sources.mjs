// Only an explicit Open fetches a recording. The original stays pinned;
// Keep sends the chosen bounds and a check on the decoded samples.
export function projectReadings({q,base,origin,report,receive,words}){
  const dialog=q('studio'),select=q('readings'),open=q('load-take'),refresh=q('refresh-takes');
  const path=base+'/levels?replyAudio=';
  let reading,suggested;
  function cancel(){
    reading?.abort();reading=null;
  }
  function state(){
    select.disabled=refresh.disabled=!!reading;
    open.disabled=!!reading||!select.value;
  }
  async function load(version){
    if(reading||!dialog.open)return;
    const job=reading=new AbortController();
    const current=()=>reading===job&&dialog.open;
    state();
    report(version?'Opening the project recording…':'Finding pinned recordings…');
    try{
      const response=await fetch(path+(version?'review':'list'),{
        redirect:'error',signal:job.signal,headers:{accept:'application/json'},
        ...(version&&{method:'POST',body:new URLSearchParams({version,line:words()})})
      });
      if(!response.ok){
        const data=await response.json();
        if(current())report(data.error||'Refresh project recordings and try again.');
        return;
      }
      const old=origin();
      if(version){
        const digest=response.headers.get('X-GameBrain-Recording');
        const bytes=await response.arrayBuffer();
        if(!current())return;
        if(!/^[a-f0-9]{64}$/u.test(digest??'')||bytes.byteLength<9600||bytes.byteLength>5760000||bytes.byteLength%2)throw Error();
        const mark=/^(\d{1,4})\.([.pfuosaen]{1,288})$/u.exec(response.headers.get('X-GameBrain-Mouth')??'');
        const timing=mark&&Number(mark[1])<2000?{offset:Number(mark[1]),marks:mark[2]}:null;
        receive(new Int16Array(bytes),{version,digest},old?.id===version?old:null,timing);
      }else{
        const {rows}=await response.json();
        if(!current())return;
        select.replaceChildren(new Option(rows.length?'Choose a project recording':'No pinned recordings',''));
        for(const row of rows)select.add(new Option(row.title+' · '+row.label+' · '+row.id.slice(0,6),row.id));
        if(suggested){
          if(rows.some(row=>row.id===suggested))select.value=suggested;
          report(select.value?'Audition pinned. Open the recording to try it with the character.':
            'This audition is no longer pinned. Refresh the list or choose another voice.');
          return;
        }
        if(old&&rows.some(row=>row.id===old.id))select.value=old.id;
        report(!rows.length?'Pin a WAV or MP3 in the project Library first.':select.value?
          'Open the original to adjust the selected words.':'Choose a recording to review with this line.');
      }
    }catch{
      if(current())report('Could not load this recording. Refresh the list and try again.');
    }finally{
      if(reading===job){reading=null;state();}
    }
  }
  select.onchange=state;
  open.onclick=()=>{if(select.value)void load(select.value);};
  refresh.onclick=()=>void load();
  return {cancel,show(){
    cancel();
    suggested=q('library').dataset.reading;
    delete q('library').dataset.reading;
    select.replaceChildren();void load();
  }};
}
