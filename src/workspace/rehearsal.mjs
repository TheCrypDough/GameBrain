import {StudioError} from '../studio-fields.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {dialogueGraph} from './dialogue.mjs';
import {validateCopy} from './workbench.mjs';
import {inLineup} from './lineup-transaction.mjs';
import {draftStamp} from './critique-store.mjs';
import {proposals,verifyChoices} from '../figure/proposals.mjs';
import {visitContract} from '../figure/visit-roles.mjs';
import {visitDefaults,visitOptions} from '../figure/visit-rules.mjs';
import {landKind,originalLand} from '../landscape/plan.mjs';

const check=(ok,message,status=409)=>{
  if(!ok)throw new StudioError(message,status);
};

// An identical cast of the same proposal reopens the same character.
// A new behavior pass can make another visit without cloning the card.
function outputRequest(entry,body){
  const hash=fingerprint(['character-rehearsal',entry.id,body]);
  return [hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20,32)].join('-');
}

function cardFrom(output,thread){
  const {edition,source}=output;
  const rows=source.find(item=>item.mission===thread.mission)?.rows??[];
  const fields={},sources={},notes=[];
  for(const {key,label,max,optional} of edition.fields){
    const choices=rows.filter(row=>Object.hasOwn(row.values,key)&&row.values[key]?.trim());
    check(choices.length<=1,'Several replies cover '+label+'. Choose the line in the character editor.');
    const pick=choices[0];
    check(pick||optional,'Finish '+label+' in the character step first.');
    fields[key]=pick?.values[key]??'';
    if(!pick)continue;
    check(fields[key].length<=max,'Shorten '+label+' in the character step.');
    sources[key]=pick.id;
    notes.push({label,text:fields[key],by:(pick.fixed?.includes(key)?'You and ':'')+pick.specialist});
  }
  const copy=validateCopy(edition,fields);
  check(Object.keys(copy).every(key=>copy[key]===fields[key]),'Review the original character lines before combining them.');
  return {fields:copy,sources,notes};
}

export function castRehearsals(db,write,{workflows,outputs,visits,stage}){
  function finished(p,row,key){
    check(row?.key===key&&row.work?.mission,'Complete the '+(key==='characters'?'character':'behavior')+' step first.');
    check(row.work.decision!=='changes','This step needs changes. Review its workflow first.');
    const details=workflows.details(p,row.work.id);
    const thread=details.threads[0];
    check(details.entry.plan.key===key&&thread?.mission===row.work.mission&&thread.state==='ready'&&
      thread.tasks.length&&thread.tasks.every(task=>task.state==='completed'),
    'Use a finished team reply. Check the latest mission in Producer room.');
    return {details,thread};
  }

  function prepare(p,source){
    const match=typeof source==='string'&&/^([a-f0-9-]{36})\.([1-9]\d?)$/u.exec(source);
    check(match,'Choose a producer step.',400);
    const rows=workflows.lineups.open(p,match[1]).rows;
    const step=rows[Number(match[2])-1];
    const crew=step?.key==='companion'?finished(p,step,'companion'):null;
    const author=crew?rows.find(row=>row.position<step.position&&row.work?.id===crew.details.entry.parent):step;
    const {details,thread}=finished(p,author,'characters');
    const {fields,sources,notes}=cardFrom(outputs.start(p,details),thread);
    const graph=dialogueGraph({kind:'characters',fields});
    const settings={...visitDefaults};
    let credits=[];
    if(crew){
      const {plan}=crew.details.entry;
      check(graph.nodes.some(node=>node.memory)&&!plan.visit&&['choice','return'].every(field=>{
        const task=thread.tasks.find(t=>t.id===sources[field]);
        return task&&plan.inputs?.some(part=>part.mission===thread.mission&&part.task===task.id&&
          part.field===field&&part.value===fields[field]&&part.stamp===draftStamp(task));
      }),'Connect the choice and return from the same saved conversation before rehearsing both teams.');
      const runs=proposals([crew.thread],visitContract);
      const keys=[];
      for(const option of runs.flatMap(r=>r.people.flatMap(person=>person.settings))){
        keys.push(option.token);
        settings[option.control]=option.value;
      }
      check(keys.length===Object.keys(visitDefaults).length,'Finish the eight companion settings first.');
      credits=verifyChoices(runs,[],keys,settings);
    }
    const rules=Object.entries(settings).map(([key,value])=>{
      const pick=credits.find(c=>c.control===key);
      const [label,options]=visitOptions[key];
      return {label,text:options[value],by:pick?(pick.held?'You and ':'')+pick.name:'Studio default'};
    });
    const spec={figure:{...stage.standIn('b').data,name:'Partner'},graph,...settings};
    const game={kind:landKind,land:originalLand,frame:{turn:-18,tilt:14,distance:225,clock:0},guest:spec};
    const body={fields,sources,previous:0};
    const stamp=fingerprint([p,source,details.entry.id,body,game,credits,notes,rules]);
    return {card:{...body,request:outputRequest(details.entry,body)},workflow:details.entry.id,settings,credits,
      preview:{stamp,game,notes,rules,author:author.position,behavior:crew?step.position:null}};
  }
  function save(p,input){
    check(input&&Object.keys(input).length===2&&typeof input.stamp==='string'&&typeof input.source==='string',
      'Review the proposal before saving.',400);
    return inLineup(db,write,token=>{
      const {card,workflow,settings,credits,preview}=prepare(p,input.source);
      check(preview.stamp===input.stamp,'The proposed scene changed. Play it again before saving.');
      const output=outputs.save(p,workflow,card,false,token);
      const visit=visits.fromRehearsal(p,workflow,output,settings,credits,token);
      return {visit,workflow,output};
    });
  }
  return {preview:(p,source)=>prepare(p,source).preview,save};
}
