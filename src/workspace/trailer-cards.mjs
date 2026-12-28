import {promoColors,promoFormats,promoFraming,promoCopy} from '../promo.mjs';
import {StudioError} from '../studio-fields.mjs';

export const trailerShapes={
  'audience-researcher':'trailerViewer',
  'positioning-strategist':'trailerProof',
  'store-copywriter':'trailerA',
  'social-media-specialist':'trailerB',
  'trailer-and-shorts-producer':'trailerClose',
  editor:'trailerFrame'
};

export const trailerPasses=[
  ['audience-researcher','audience','positioning-strategist'],
  ['positioning-strategist','proof','store-copywriter'],
  ['positioning-strategist','proof','social-media-specialist'],
  ['store-copywriter','hook','social-media-specialist'],
  ['social-media-specialist','other','trailer-and-shorts-producer'],
  ['positioning-strategist','proof','editor']
];

const options={
  format:promoFormats,
  palette:Object.fromEntries(Object.keys(promoColors).map(key=>[key,key[0].toUpperCase()+key.slice(1)])),
  framing:promoFraming,
  focus:{0:'Top or left',25:'Near the start',50:'Middle',75:'Near the end',100:'Bottom or right'}
};
function pick(key,label,task){
  const choices=Object.values(options[key]);
  return [key,label,Math.max(...choices.map(v=>v.length)),task+' Choose one of '+choices.join(', ')+'.',choices];
}
// An invited action is safe to propose without deciding pricing or availability.
// The creator can still write a different invitation in the editor.
const invitations=['Watch the film','Play the game','Try the demo','Watch the trailer','See how it ends',
  'Choose your path','Follow the project','Take a closer look','Share your reaction'];
export const trailerForms={
  trailerViewer:[['audience','Intended viewer',140,'Name one plausible viewer and the question worth testing with them.']],
  trailerProof:[['proof','Visible evidence',160,'Name one visible detail from the brief. Stop before any hidden outcome. Do not assume the result of an attempt.']],
  trailerA:[['hook','Opening A',54,'Write directly to one viewer. Show what is at stake in six words. No release claims or spoilers.']],
  trailerB:[['other','Opening B',54,'Ask a suspenseful question the footage can answer. Take a different angle from A. Never give away the outcome.']],
  trailerClose:[
    ['action','Invitation',32,'Choose an invitation consistent with the brief. If access is unclear, choose Take a closer look. Options include '+invitations.join(', ')+'.',invitations],
    pick('format','Screen','Choose the first screen for this audience.')
  ],
  trailerFrame:[
    pick('palette','Accent','Choose a contrasting accent for both openings.'),
    pick('framing','Picture','Preserve the edges unless the crop is justified.'),
    pick('focus','Crop position','Keep key action in frame when cropping. Choose Middle when keeping the whole frame.')
  ]
};
function mapFields(shape){
  return fields=>Object.fromEntries(trailerForms[shape].map(([key])=>{
    const value=fields[key];
    if(!options[key])return [key,value];
    return [key,Object.entries(options[key]).find(([,label])=>label===value)?.[0]??''];
  }));
}
const select=(key,label,hint)=>({key,label,hint,options:options[key],prompt:'Choose '+label.toLowerCase()});
export const trailerEdition={
  title:'Trailer cards',action:'Save trailer cards',destination:'Edit latest cards',
  intro:'Write two openings for one moment. Keep the ending the same so you can tell which opening works.',
  consequence:'Saves a private version for this project. Only the words on the cards and the framing choices go to the trailer editor.',
  fields:[
    {key:'title',label:'Title on screen',max:48,rows:1},
    {key:'hook',label:'Opening A',max:54,rows:1,hint:'Give the viewer a reason to stay. Try reading it in 1.6 seconds.'},
    {key:'other',label:'Opening B',max:54,rows:1,optional:true,hint:'Try a question or a different point of view.'},
    {key:'action',label:'Closing invitation',max:32,rows:1,hint:'Use a real next step. The last frame holds for 2.2 seconds.'},
    select('format','Screen'),select('palette','Accent'),select('framing','Picture'),
    select('focus','Crop position','Only applies to a crop. The narrower dimension decides whether it moves across or down.'),
    {key:'audience',heading:'Private working notes',label:'Intended viewer',max:140,rows:2,optional:true},
    {key:'proof',label:'Visible evidence',max:160,rows:2,optional:true,hint:'What moment in the footage proves the line?'}
  ],
  map:Object.fromEntries(Object.keys(trailerForms).map(shape=>[shape,mapFields(shape)]))
};
export function checkTrailer({title,action,hook,other}){
  if(/[\p{Cc}\p{Zl}\p{Zp}]/u.test(title))throw new StudioError('Use one line for the title.');
  promoCopy({hook,action});
  if(other)promoCopy({hook:other,action});
}

// Keep notes and credits out of the public copy, including browser previews.
export function trailerCopy({title,hook,other,action,format,palette,framing,focus}){
  return {title,hook,other,action,format,palette,framing,focus};
}
