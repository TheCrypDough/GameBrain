import {StudioError} from '../studio-fields.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {expectedShape} from './deliverable.mjs';
import {fieldList} from './contribution.mjs';

// The same specialist can be asked for different work in two workflows.
// An edited assignment gets the open draft form. The role and field
// together own the destination, even if two contributors share a form.
const input=(key,label,extra={})=>({key,label,max:1200,rows:3,optional:true,...extra});
export function sheetEdition(entry){
  const {plan}=entry;
  const sections=plan.jobs.map(([role,job],i)=>{
    const shape=plan.locks?.find(f=>f.role===role)?.shape??plan.sequence?.find(row=>row.id===role)?.shape
      ??expectedShape(plan.key,role,job);
    const fields=fieldList(shape).map(([id,label,limit])=>input('seat'+(i+1)+'_'+id,label,{id,max:Math.max(1200,limit)}));
    return {role,name:findSpecialist(role).name,shape,job,fields};
  });
  return {sheet:true,title:'Production sheet',action:'Save sheet',intro:'Turn selected proposals into a working document. Write your own details, keep exact wording or edit any field.',
    consequence:'Saves a private version. Unchanged inserts credit the contributor. You control the next assignment and release.',
    sections,fields:[
      input('title','Sheet title',{max:140,rows:1,optional:false,initial:plan.title}),
      input('purpose','Direction for this version',{hint:'Write the parts of the brief you want to keep in the sheet.'}),
      ...sections.flatMap(section=>section.fields)
    ],map:{}};
}

export function sheetMapper(edition,role,shape){
  const section=edition.sections.find(row=>row.role===role&&row.shape===shape);
  return section?fields=>Object.fromEntries(section.fields.map(({key,id})=>[key,fields[id]])):null;
}

export function planSheet(edition,values){
  return {title:values.title,sections:edition.sections.map(({role,name,shape,fields})=>({
    role,name,shape,fields:fields.map(({key,id,label})=>({key,id,label}))
  }))};
}

// Render a historical version with its own labels, even after the current
// roster or a tool's output format changes.
export function sheetData(output){
  const {fields,sheet,links,version}=output;
  return {format:'gamebrain.production-sheet.v1',title:sheet.title,version,direction:fields.purpose,
    sections:sheet.sections.map(({name,role,fields:list})=>({
      role,name,fields:list.filter(f=>fields[f.key]).map(({key,id,label})=>({
        id,label,value:fields[key],...(links[key]&&{credit:links[key].name})
      }))
    })).filter(section=>section.fields.length)};
}

export function checkSheet(edition,fields){
  if(!edition.sections.some(section=>section.fields.some(field=>fields[field.key]))){
    throw new StudioError('Write or insert at least one specialist field before saving.');
  }
}
function markdown(data){
  // Indented blocks keep authored text literal even when it contains
  // HTML, markdown links, code examples or a new heading.
  const lines=text=>text.split('\n').map(line=>'    '+line).join('\n');
  const result=['# GameBrain production sheet · v'+data.version,lines(data.title)];
  if(data.direction)result.push('## Direction',lines(data.direction));
  for(const group of data.sections){
    result.push('## '+group.name);
    for(const {label,value,credit} of group.fields){
      result.push('### '+label,lines(value));
      if(credit)result.push('From '+credit);
    }
  }
  return result.join('\n\n')+'\n';
}

export function sendSheet(response,output,format,check){
  if(output.kind!=='sheet')throw new StudioError('Choose a production sheet.',404);
  const data=sheetData(output),json=format==='json';
  const body=json?JSON.stringify(data,null,2)+'\n':markdown(data);
  check();
  response.setHeader('Content-Type',(json?'application/json':'text/markdown')+'; charset=utf-8');
  response.setHeader('Content-Disposition','attachment; filename="gamebrain-sheet-v'+data.version+'.'+(json?'json':'md')+'"');
  response.end(body);
}
