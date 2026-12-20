import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { hasRescue, hasFlightCourse, seaInputs, flightInputs } from '../flight-source.mjs';
import { checkFlightRuntime, checkRescueRuntime } from '../flight-runtime.mjs';
import { flightPaces, rehearseFlight } from '../flight-rehearsal.mjs';
import { rehearseRescue } from '../rescue-rehearsal.mjs';
import { pickupSettings, checkedRescue } from '../rescue-rules.mjs';
import { rebuildRescue, retimeFlight } from '../environment-three.mjs';
import { webBuildFingerprint } from '../web-build.mjs';
import { StudioError } from '../studio-fields.mjs';
import { digest } from '../responsibilities/checks.mjs';

const same=(a,b)=>{
  if(!isDeepStrictEqual(a,b))throw new StudioError('The copy changed more than the approved setting. Nothing was saved.',409);
};
export const copyKind=build=>hasRescue(build)?'rescue':hasFlightCourse(build)?'flight':null;

const labels={pickupRadius:['Pickup radius','m'],pickupSpeed:['Maximum speed','m/s'],alongsideSeconds:['Time alongside','s']};
function choices({kind,inputs,summary}) {
  if(kind==='flight'){
    const {pace,seconds}=inputs.course;
    return summary.options.filter(item=>item.pace!==pace).map(item=>({
      key:'pace-'+item.pace,field:'pace',value:item.pace,previous:pace,seconds:item.seconds,
      description:`${flightPaces[pace]} (${seconds} s) → ${item.label} (${item.seconds} s)`
    }));
  }
  return Object.entries(pickupSettings).flatMap(([field,values])=>{
    const previous=inputs.rules[field],[label,unit]=labels[field];
    return values.filter(value=>value!==previous).map(value=>({key:field+'-'+value,field,value,previous,
      description:`${label} · ${previous} ${unit} → ${value} ${unit}`}));
  });
}

// Compare everything outside the approved JSON payloads, including the player,
// vendor code, licenses and weather. Large portable games never enter memory as strings.
async function protectedBytes(build,webBuilds,kind){
  const names=['environment-build.json',...(kind==='flight'?['flight-course.json']:[])];
  if(!build.provenance.offlineHtml)return digest(build.files.filter(f=>!names.includes(f.path)));
  const tags=names.map(name=>Buffer.from(`<script type="application/octet-stream" id="file:${name}">`));
  const longest=Math.max(...tags.map(tag=>tag.length));
  const hash=createHash('sha256');
  let carry=Buffer.alloc(0),inside=false,count=0;
  for await(const chunk of webBuilds.archiveChunks(build,build.files[0])){
    let data=carry.length?Buffer.concat([carry,chunk]):chunk;
    carry=Buffer.alloc(0);
    while(data.length){
      if(inside){
        const end=data.indexOf(60);
        if(end<0)break;
        data=data.subarray(end);
        inside=false;
      }
      const next=tags.map(tag=>({tag,at:data.indexOf(tag)})).filter(t=>t.at!==-1).sort((a,b)=>a.at-b.at)[0];
      if(!next){
        const emit=Math.max(0,data.length-longest+1);
        hash.update(data.subarray(0,emit));
        carry=Buffer.from(data.subarray(emit));
        break;
      }
      const start=next.at+next.tag.length;
      hash.update(data.subarray(0,start));
      data=data.subarray(start);
      count++;
      inside=true;
    }
  }
  same([count,inside],[tags.length,false]);
  return hash.update(carry).digest('hex');
}

export async function inspectGame(build,{webBuilds}){
  await webBuilds.verify(build);
  const kind=copyKind(build);
  if(!kind)throw new StudioError('Use the original rescue or flight game for this change.',409);
  const flight=kind==='flight';
  await (flight?checkFlightRuntime:checkRescueRuntime)(build,webBuilds);
  const inputs=flight?await flightInputs(build,webBuilds,{manifest:true}):await seaInputs(build,webBuilds);
  const {summary}=await (flight?rehearseFlight:rehearseRescue)(inputs,{suggest:false});
  const result={kind,inputs,summary};
  return {...result,options:choices(result)};
}

export function buildCopy({build,revisionId,selection,selectionTools,inspected,change},retain){
  const {webBuilds,libraryFiles,scratchRoot}=selectionTools;
  const args={build,revisionId,selection,webBuilds,libraryFiles,scratchRoot};
  if(inspected.kind==='flight')return retimeFlight({...args,pace:change.value},retain);
  const {inputs,summary}=inspected;
  const rescue=checkedRescue({...inputs.rules,[change.field]:change.value});
  return rebuildRescue({...args,inputs,summary,rescue},retain);
}

// Read each staged asset again. The editing function cannot supply a QA verdict,
// a predicted result or a substitute in-memory course to this check.
export async function auditCopy({original,candidate,kind,change},tools) {
  const before=await inspectGame(original,tools);
  const after=await inspectGame(candidate,tools);
  same(before.kind,kind);
  same(after.kind,kind);
  same(before.options.find(o=>o.key===change.key),change);
  const expected=structuredClone(original.provenance);
  if(kind==='flight'){
    const course={...before.inputs.course,pace:change.value,seconds:change.seconds};
    same(after.inputs.course,course);
    expected.files['flight-course.json']=candidate.provenance.files['flight-course.json'];
  }else{
    expected.rescue={...before.inputs.rules,[change.field]:change.value};
    same(after.inputs.rules,expected.rescue);
  }
  same(candidate.provenance,expected);
  same(before.inputs.profile,after.inputs.profile);
  same(before.inputs.second,after.inputs.second);
  const stable=await protectedBytes(original,tools.webBuilds,kind);
  same(stable,await protectedBytes(candidate,tools.webBuilds,kind));
  const test=run=>[run.take,run.steering];
  const a=before.summary,b=after.summary;
  same(a.results.map(test),b.results.map(test));
  same(a.simulatorSha256,b.simulatorSha256);
  const sha=webBuildFingerprint(candidate);
  if(sha===webBuildFingerprint(original))throw new StudioError('These two builds are identical.',409);
  return {sha,protectedSha:stable,simulator:a.simulatorSha256,
    before:a.results,after:b.results,targets:kind==='flight'?a.beacons:a.rules.rafts.length,
    complete:b.results.every(run=>run.finished),
    lost:b.results.some((run,i)=>run.reached<a.results[i].reached)};
}
