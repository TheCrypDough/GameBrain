import {trailerEdition} from './trailer-cards.mjs';
import {sheetMapper} from './sheet.mjs';
import {StudioError} from '../studio-fields.mjs';
import {cutFormats} from '../content-store.mjs';
import {gameDesignFields,gameDesignLenses} from '../game-design-store.mjs';

const text=(key,label,max,rows=1,optional=false,hint='')=>({key,label,max,rows,optional,hint});
const beats=['setup','turn','payoff'];
const chapters=['Opening','Turn','Consequence'];
const marker=beats.flatMap((beat,i)=>[
  {...text(beat+'Name','Shot name',80),heading:'0'+(i+1)+' · '+chapters[i],initial:chapters[i]},
  text(beat,'Framing and action',380,4),
  text(beat+'Cut','Sound or cut',240,2,true)
]);

const editions={
  trailer:trailerEdition,
  board:{
    title:'Storyboard',action:'Create storyboard',destination:'Open storyboard',
    intro:'Arrange the opening, the change and the consequence. Begin with words. Add pictures and timing in the storyboard.',
    consequence:'Creates a new three-shot sequence. Pictures, takes and edit timing stay unassigned.',
    fields:[
      text('title','Sequence title',100),
      {key:'format',label:'Frame format',options:cutFormats,initial:'landscape'},
      text('intent','Whose story is this moment?',1400,3),...marker
    ],
    map:{
      scene:f=>({title:f.title,setup:f.setup,turn:f.turn,payoff:f.payoff}),
      staging:f=>({intent:[f.viewpoint,f.reveal,f.performance].join('\n')}),
      boards:f=>({setup:f.setup,turn:f.turn,payoff:f.payoff}),
      edit:f=>({setupCut:f.setup,turnCut:f.turn,payoffCut:f.payoff})
    },
    // Prefer the board artist for pictures, with the screenwriter as fallback.
    order:['boards','scene','staging','edit']
  },
  design:{
    title:'Game design',action:'Save game design',destination:'Open game design',
    intro:'Start with what the player feels, what they do and how you will know it works. A test plan describes what to try next.',
    consequence:'Saves a private version in Game design. Identical content reuses the current version.',
    fields:[
      {key:'lenses',label:'Game types',choices:gameDesignLenses,optional:true},
      ...gameDesignFields.map(({key,label,max,required,hint})=>text(key,label,max,3,!required,hint))
    ],
    map:{
      play:f=>({fantasy:f.fantasy,loop:f.loop}),rules:f=>({systems:f.systems+'\n'+f.edge}),
      controls:f=>({controls:f.controls+'\n'+f.feedback}),scope:f=>({scope:f.scope}),
      playtest:f=>({playtest:f.playtest+'\n'+f.warning})
    }
  },
  fiction:{
    title:'Chapter draft',action:'Create chapter',destination:'Open chapter',
    intro:'Keep the voice you want. Give the character a reason to act, then end on an image that shows what changed.',
    consequence:'Adds a new draft chapter to Manuscript. It stays separate from approved text and existing chapters.',
    fields:[text('title','Chapter title',100),text('body','Opening, turn and closing image',60000,14)],
    map:{prose:f=>({body:[f.opening,f.turn,f.image].join('\n\n')})}
  },
  characters:{
    title:'Character card',action:'Create character',destination:'Open Character studio',
    intro:'Give the character a motive, a limit to what they know and a line they can always deliver.',
    consequence:'Creates one private character. No live session starts and no release changes. Optional rehearsal notes stay with this copy.',
    fields:[
      text('name','Character name',80),
      text('persona','Persona and voice',960,4),text('canon','Facts the character knows',1500,4),
      text('greeting','First meeting',420),text('fallback','Fallback line',420),
      {...text('choice','Earlier choice',300,2,true),heading:'Rehearsal · optional'},
      text('return','Return visit',420,2,true),
      text('trigger','Trigger',300,2,true),text('reaction','Response',400,2,true),
      text('interrupt','Interruption and recovery',400,2,true),
      text('remember','Memory rule',400,2,true),text('forget','Forget or exclude',400,2,true),
      text('offline','When the model is offline',420,2,true)
    ],
    map:Object.fromEntries(['character','lines','behavior','memory'].map(shape=>[shape,f=>{
      const {check,handoff,...copy}=f;
      return copy;
    }]))
  }
};

export function editionFor(project,entry){
  const {key}=entry.plan;
  if(key==='design'&&project.media!=='game')return null;
  return Object.hasOwn(editions,key)?editions[key]:null;
}

function exactOption(edition,revision,mapper,fields,values){
  if(!revision?.field||!mapper)return;
  const revised=mapper({...fields,[revision.field]:revision.change});
  const alternatives={};
  for(const [key,value] of Object.entries(revised)){
    const field=edition.fields.find(row=>row.key===key);
    if(value!==values[key]&&field&&value.length<=field.max)alternatives[key]=value;
  }
  if(!Object.keys(alternatives).length)return;
  return {id:revision.verdict,mission:revision.review,values:alternatives,
    specialist:'Improvement Council · '+revision.owner};
}

export function proposals(edition,threads){
  return threads.map(({mission,title,tasks})=>{
    const rows=tasks.filter(t=>t.contribution).map(({id,role,specialist,revision,contribution:{shape,fields,held}})=>{
      const mapper=edition.sheet?sheetMapper(edition,role,shape):Object.hasOwn(edition.map,shape)?edition.map[shape]:null;
      const values=mapper?mapper(fields):{};
      const draft=fields.draft??(shape.startsWith('craft-')?Object.values(fields)[0]:fields.check);
      const fixed=held&&Object.keys(values).filter(key=>held.some(id=>
        mapper({...fields,[id]:''})[key]!==values[key]));
      return {id,specialist,shape,values,draft,fields,...(held&&{held,fixed}),exact:exactOption(edition,revision,mapper,fields,values)};
    });
    return {mission,title,rows};
  }).filter(m=>m.rows.length);
}

function checked(value,message='Check the fields in the editor.'){
  if(!value)throw new StudioError(message);
}
export function validateCopy(edition,raw){
  checked(raw&&typeof raw==='object'&&!Array.isArray(raw)&&Object.keys(raw).length===edition.fields.length);
  const fields={};
  for(const {key,label,max,rows,optional,options,choices} of edition.fields){
    checked(Object.hasOwn(raw,key));
    const value=raw[key];
    if(choices){
      checked(Array.isArray(value)&&value.length<=Object.keys(choices).length&&
        value.every(id=>typeof id==='string'&&Object.hasOwn(choices,id))&&new Set(value).size===value.length);
      fields[key]=Object.keys(choices).filter(id=>value.includes(id));
      continue;
    }
    checked(typeof value==='string'&&value.isWellFormed()&&!/\p{Cc}/u.test(value.replace(/[\n\t\r]/gu,'')));
    if(options)checked(Object.hasOwn(options,value));
    else{
      checked(value.trim()||optional,'Enter '+label.toLowerCase()+'.');
      checked(rows!==1||!/[\r\n]/u.test(value),'Keep '+label.toLowerCase()+' on one line.');
      checked(value.length<=max,'Shorten '+label.toLowerCase()+' to '+max+' characters.');
    }
    const normalized=value.replace(/\r\n?/gu,'\n');
    fields[key]=key==='body'?normalized:normalized.trim();
  }
  return fields;
}

export function boardShots(copy){
  return beats.map(key=>({title:copy[key+'Name'],picture:copy[key],notes:copy[key+'Cut']}));
}
