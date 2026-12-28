import {fieldTrip} from './trip.mjs';
const root=document.querySelector('[data-trip]');
try{fieldTrip(root)(JSON.parse(root.dataset.tripData));}
catch{root.querySelector('[data-tr-note]').textContent='Open this file in a browser with WebGL 2 to explore the landscape.';}
