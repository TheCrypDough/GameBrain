const panel=document.querySelector('[data-role-paths]');
if(panel){
  const picker=panel.querySelector('select');
  const view=panel.querySelector('[data-rp-orders]');
  const paths=JSON.parse(view.dataset.rpOrders);
  function label(tag,value){
    const child=document.createElement(tag);
    child.textContent=value;
    return child;
  }
  function draw(){
    const path=paths.find(item=>item.key===picker.value);
    view.hidden=!path;
    if(!path)return;
    panel.querySelector('[data-rp-ask]').textContent=path.ask;
    view.querySelector('[data-rp-title]').textContent=path.title;
    view.querySelector('[data-rp-count]').textContent=[path.format,path.steps.length+' steps',path.count+' people'].join(' · ');
    view.querySelector('details p').textContent=path.check;
    view.querySelector('ol').replaceChildren(...path.steps.map(({title,part},i)=>{
      const row=document.createElement('li');
      row.append(label('span',String(i+1).padStart(2,'0')));
      const text=document.createElement('div');
      if(part){
        row.dataset.rpPart=part.lead?'lead':'job';
        text.append(label('strong',title),label('small',part.lead?'Leads this step':part.fields),label('p',part.job));
      }else text.textContent=title;
      row.append(text);
      return row;
    }));
  }
  picker.addEventListener('change',draw);
  window.addEventListener('pageshow',draw);
  draw();
}
