// Capture from the running stage on the same turn as the draw. The two
// canvases stay independent of reply selection, playtesting and save data.
export function comparisons(root,capture){
  const panel=root.querySelector('[data-ac-study]');
  const pins=[...panel.querySelectorAll('[data-ac-pin]')];
  const slots=pins.map(p=>p.parentElement.querySelector('canvas'));
  const captions=pins.map(p=>p.parentElement.querySelector('small'));
  const save=panel.querySelector('[data-ac-pair-png]');
  const clear=panel.querySelector('[data-ac-clear-pins]');
  const hint=panel.querySelector('[data-ac-pin-status]');
  const original=hint.textContent;
  function state(){
    save.disabled=slots.some(slot=>slot.hidden);
    clear.disabled=slots.every(slot=>slot.hidden);
  }
  pins.forEach((button,i)=>{
    button.onclick=()=>{
      const slot=slots[i];
      // A failed capture must leave the previous pin intact.
      const next=document.createElement('canvas');
      next.width=slot.width;next.height=slot.height;
      try{
        const context=next.getContext('2d',{alpha:false});
        const note=capture(context,next.width,next.height);
        if(!note)throw new Error();
        slot.getContext('2d',{alpha:false}).drawImage(next,0,0);
        slot.hidden=false;captions[i].textContent=note;
        button.textContent='Replace '+button.dataset.acPin;
        hint.textContent='Pinned '+button.dataset.acPin+'. '+original;
      }catch{hint.textContent='This frame could not be drawn. Check the preview and try again.';}
      state();
    };
  });
  clear.onclick=()=>{
    slots.forEach((slot,i)=>{
      slot.hidden=true;
      slot.getContext('2d').clearRect(0,0,slot.width,slot.height);
      captions[i].textContent='';
      pins[i].textContent='Pin '+pins[i].dataset.acPin;
    });
    hint.textContent=original;state();pins[0].focus();
  };
  save.onclick=()=>{
    const sheet=document.createElement('canvas');
    sheet.width=1500;sheet.height=slots[0].height+112;
    const g=sheet.getContext('2d',{alpha:false});
    g.fillStyle='#101816';g.fillRect(0,0,sheet.width,sheet.height);
    slots.forEach((slot,i)=>{
      const x=20+i*740;
      g.drawImage(slot,x,20);
      g.fillStyle='#abebd6';g.font='bold 25px sans-serif';
      g.fillText(pins[i].dataset.acPin,x,sheet.height-38);
      g.fillStyle='#f7f8f4';g.font='22px sans-serif';
      g.fillText(captions[i].textContent,x+45,sheet.height-38,670);
    });
    const link=document.createElement('a');
    link.download='gamebrain-pose-study.png';
    link.href=sheet.toDataURL('image/png');
    link.click();
  };
}
