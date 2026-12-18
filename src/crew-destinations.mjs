// Compare only the recipients of this question. The main lead can speak
// and then compare, so show both requests even with one saved choice.
export function teamChanged(before, after, members) {
  return members.some(id=>before?.[id]?.key!==after?.[id]?.key);
}

export function teamModels(root,changed) {
  const panel=root.querySelector('[data-team-models]');
  let clients=JSON.parse(panel.dataset.teamModels);
  let requested=[], pending;
  const heading=panel.querySelector('summary');
  const list=panel.querySelector('ul');
  const review=panel.querySelector('button');
  const details=panel.querySelector('details');
  const form=panel.closest('form');

  function render(members) {
    requested=members;
    const affected=Boolean(pending && teamChanged(clients,pending,members));
    const chosen=(affected?pending:clients);
    const calls=members.flatMap(id=>chosen[id]??[]);
    panel.hidden=!affected && !calls.length;
    review.hidden=!affected;
    form.querySelector('[data-send],#team-permission').hidden=affected;
    panel.toggleAttribute('data-changed',affected);
    if (affected) details.open=true;
    heading.textContent=(affected?'New choices · ':'')+(calls.length?
      'Up to '+calls.length+(calls.length===1?' subscription request':' subscription requests'):'No subscription requests');
    list.replaceChildren();
    for (const {name,service,model} of calls) {
      const row=document.createElement('li');
      row.textContent=name+' · '+service+' · '+model;
      list.append(row);
    }
    panel.querySelector('[data-sharing]').hidden=!calls.length;
  }

  function labelServices() {
    for(const label of root.querySelectorAll('[data-service-for]')){
      const service=clients[label.dataset.serviceFor]?.service;
      label.textContent=service?(label.dataset.label?' · ':'')+service:'';
      label.hidden=!service;
    }
    for(const option of root.querySelectorAll('[data-lead] option[data-name]')){
      const service=clients[option.value]?.service;
      option.textContent=option.dataset.name+(service?' · '+service:'');
    }
  }
  labelServices();

  review.onclick=()=>{
    if (!pending || review.hidden) return;
    clients=pending;
    pending=undefined;
    panel.dataset.teamModels=JSON.stringify(clients);
    labelServices();
    render(requested);
    changed();
  };
  return {
    render,
    include(fields) {
      for (const id of requested) {
        if (clients[id]) fields.set('model-'+id, clients[id].key);
      }
    },
    review(models) {
      pending=models;
      render(requested);
    },
    focusReview() {
      if (review.hidden) return false;
      review.focus();
      return true;
    }
  };
}
