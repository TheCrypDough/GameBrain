import {findSpecialist,specialistTeams,studioLeadership} from '../specialist-roster.mjs';
import {main} from './meeting-roles.mjs';

// Freeze a roster of real jobs with the meeting. Only Main receives these
// public assignments. The creator still chooses the next recipient.
export function jobOptions(jobs){
  return jobs.map(([id,task])=>({id,name:findSpecialist(id).name,task}));
}

export function meetingRoute(approved){
  if(!approved.nextJobs||approved.role!==main||approved.shape!=='craft-'+main||
    approved.fixed?.route!==undefined||approved.revision)return null;
  const choices=jobOptions(approved.nextJobs);
  if(!choices.length)return null;
  const names=choices.map(option=>option.name);
  return {
    prepare(packet){
      packet.nextTeam=Object.fromEntries(choices.map(({name,task})=>[name,task]));
      packet.fields.maker='Choose exactly one name from nextTeam. Match the task to this moment.';
      packet.fields.route='Write a short concrete deliverable for the chosen maker and a way to judge it. Leave out names. The studio adds the chosen name.';
    },
    limit(format){
      if(!format.properties.route)return;
      const role={type:'string',enum:names,description:'First maker on the next production team'};
      format.properties={maker:role,...format.properties};
      format.required.unshift('maker');
      format.properties.route.description='One concrete deliverable for the maker and how to judge it. No names.';
      format.properties.route.maxLength-=Math.max(...names.map(name=>name.length))+3;
    },
    read(value){
      if(!Object.hasOwn(value,'route'))return value;
      const {maker,route,...rest}=value;
      if(!names.includes(maker)||typeof route!=='string'||!route.trim())throw new Error('Choose a maker on the next production team.');
      return {...rest,route:maker+' · '+route.trim()};
    }
  };
}

const people=[...studioLeadership,...specialistTeams.flatMap(team=>[team.lead,...team.specialists])]
  .sort((a,b)=>b.name.length-a.name.length);
export function firstMaker(value,choices){
  const line=value.trim().toLowerCase();
  // A named role is a suggestion, never a selection. Old or edited answers
  // may start with a different role or contain no recognizable name.
  const named=people.find(person=>{
    const start=person.name.toLowerCase();
    return line.startsWith(start)&&/^(?:\s+·|\s+[-–—]|:|\s+(?:produces|makes|should|will|can|to)\b)/u.test(line.slice(start.length));
  });
  if(!named)return null;
  return {name:named.name,match:choices.find(option=>option.id===named.id)};
}
