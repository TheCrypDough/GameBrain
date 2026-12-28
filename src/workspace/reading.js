// This same small player runs in Studio and offline. Only the exported
// graph is consulted. The take and its timing edits live for this tab.
(()=>{
  function clock(ms){
    const part=(n,size=2)=>String(n).padStart(size,'0');
    return part(Math.floor(ms/3600000))+':'+part(Math.floor(ms/60000)%60)+':'+
      part(Math.floor(ms/1000)%60)+','+part(ms%1000,3);
  }
  function save(take){
    let ms=0;
    const file=take.map(({line,input},i)=>{
      const start=ms;
      ms+=Math.round(input.valueAsNumber*1000);
      // Keep authored words visible in players that interpret tags.
      const subtitle=line.split(/\r\n?|\n/u).map(row=>row.trim()).filter(Boolean).join('\r\n')
        .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
      return [i+1,clock(start)+' --> '+clock(ms),subtitle,''].join('\r\n');
    }).join('\r\n');
    const url=URL.createObjectURL(new Blob([file],{type:'application/x-subrip;charset=utf-8'}));
    const a=document.createElement('a');
    a.download='Conversation.srt';a.href=url;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  for(const room of document.querySelectorAll('[data-reading]')){
    const graph=JSON.parse(room.dataset.reading);
    const $=name=>room.querySelector('[data-'+name+']');
    const take=[];
    const direction=room.closest('.ws-read')?.querySelector('[data-direction]');
    const player=$('replies-to-character');
    const record=$('record');
    const reset=$('reset');
    function note(line){
      if(!line)return;
      const row=document.createElement('li');
      const label=document.createElement('label');
      const text=document.createElement('span');
      text.dir='auto';
      text.textContent=line;
      const input=document.createElement('input');
      input.type='number';input.step='.1';input.min='0.5';input.max='60';input.required=true;
      const index=take.length+1;
      input.value=Math.max(1,Math.ceil([...line].length/16));
      input.setAttribute('aria-label','Seconds for line '+index);
      label.append(input,' s');
      row.append(text,label);
      record.append(row);
      take.push({line,input});
    }
    function play(id,focus){
      const node=graph.nodes.find(row=>row.id===id);
      const cue=id.replace(/-kept$/u,'');
      if(direction){
        const rows=[...direction.querySelectorAll('[data-cue]')];
        for(const row of rows)row.hidden=row.dataset.cue!==cue;
        direction.hidden=rows.every(r=>r.hidden);
      }
      $('beat').textContent=node.beat;
      $('memory').textContent=node.memory?'Choice kept':'No choice kept';
      $('say').textContent=node.line||({away:'You step away.',pause:'The conversation pauses.',
        choice:'Your choice will change what you hear when you return.'})[cue];
      $('say').classList.toggle('read-stage',!node.line);
      note(node.line);
      $('lines').textContent=take.length+(take.length===1?' line':' lines');
      player.replaceChildren();
      if(take.length>=100){
        player.textContent='Take complete. Review the lines or start over.';
        if(focus)reset.focus({preventScroll:true});
        return;
      }
      for(const action of node.options){
        const b=document.createElement('button');
        b.type='button';
        b.dataset.takeAction=action.id;
        b.textContent=action.label;
        b.dir='auto';
        b.addEventListener('click',()=>play(action.to,true));
        player.append(b);
      }
      if(focus){
        player.firstElementChild.focus({preventScroll:true});
        const bounds=$('beat').getBoundingClientRect();
        if(bounds.top<0||bounds.top>innerHeight)$('beat').scrollIntoView({block:'start'});
      }
    }
    reset.addEventListener('click',()=>{
      take.length=0;
      record.replaceChildren();
      play(graph.start,true);
    });
    $('subtitles').addEventListener('click',()=>{
      if(take.every(item=>item.input.reportValidity()))save(take);
    });
    play(graph.start,false);
  }
})();
