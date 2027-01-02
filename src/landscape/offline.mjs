import {fieldTrip} from './trip.mjs';
const root=document.querySelector('[data-trip]');
try{
  const recipe=JSON.parse(root.dataset.tripData);
  fieldTrip(root)(recipe,(recipe.shots?.length||recipe.handoff?.length)?'opening':false);
}
catch{root.querySelector('[data-tr-note]').textContent='Open this file in a browser with WebGL 2 to explore the landscape.';}
