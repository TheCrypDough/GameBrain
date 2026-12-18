import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Read the selected GameBrain text profile only. SkillEvaluator 1.3.0 may
// return success when context comparison was unavailable for every role.
const comparison = 'Context Deduplication';
const checks = new Set([
  'Schema & Repository Governance', 'Semantic Version Validation', 'Security Scan',
  'PII Scan', 'License Compliance', 'Code Risk Analysis', 'Secrets Detection',
  'Code Integrity & Hygiene', 'Unicode Smuggling Detection', 'QUALITY',
  'SCRIPT_LINT', 'Harness Compatibility', comparison
]);
const none = items => Array.isArray(items) && items.length===0;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

export function checkSummary(id,doc) {
  const require = (ok,reason) => { if(!ok) throw new Error(id+' · '+reason); };
  require(doc?.version==='1.3.0','Expected a SkillEvaluator 1.3.0 report.');
  require(typeof doc.target_path==='string' && doc.target_path.split(/[\\/]/u).at(-1)===id &&
    Array.isArray(doc.skills) && doc.skills.length===1 && doc.skills[0]?.name===id && doc.skills[0].passed===true &&
    Array.isArray(doc.quality_summary) && doc.quality_summary.length===1 && doc.quality_summary[0]?.skill_name===id,'Wrong or missing role.');
  require(doc.overall_status==='passed' && doc.overall_passed===true && doc.total_errors===0 &&
    doc.total_skipped===0 && doc.total_advisory_skipped===0 && none(doc.incomplete_scans) &&
    Number.isSafeInteger(doc.total_warnings) && doc.total_warnings>=0,'Failed, skipped or incomplete checks.');
  require(doc.total_validators===checks.size && Array.isArray(doc.results) && doc.results.length===checks.size &&
    new Set(doc.results.map(v=>v?.validator)).size===checks.size,'Missing or repeated check.');
  let warnings=0;
  for(const result of doc.results) {
    require(checks.has(result?.validator),'Unexpected check.');
    require(result.passed===true && result.status==='passed' && result.skipped===false &&
      result.summary?.errors===0 && none(result.incomplete_scans) &&
      Number.isSafeInteger(result.summary.checks_performed) && result.summary.checks_performed>0 &&
      Number.isSafeInteger(result.summary.warnings) && result.summary.warnings>=0,
      'Check the result for '+result.validator+'.');
    warnings+=result.summary.warnings;
  }
  require(warnings===doc.total_warnings,'Warning count does not match the results.');
  const step=doc.results.find(r=>r.validator===comparison);
  require(step.summary.warnings===0 && none(step.findings) && none(step.legacy?.warnings) &&
    Array.isArray(step.legacy.messages) && step.legacy.messages.every(v=>typeof v==='string'),'Read the context comparison findings.');
  const count = pattern => {
    const values=step.legacy.messages.flatMap(line=>pattern.exec(line)?.[1]??[]);
    return values.length===1?Number(values[0]):0;
  };
  const files=count(/^\[OK\] file_collection: Collected (\d+) file\(s\)$/u);
  const sections=count(/^\[OK\] chunking: Extracted (\d+) chunk\(s\)$/u);
  require(files===2 && Number.isSafeInteger(sections) && sections>0,'Check both the guide and the practice page.');
  const groups=step.llm_analysis;
  const direct=step.legacy.messages.includes('[OK] context_dedup: No redundant content detected (threshold: 0.8)');
  if(groups==null) {
    require(direct,'Missing comparison evidence.');
  } else {
    require(!direct && Number.isSafeInteger(groups.clusters_total) && groups.clusters_total>0 &&
      groups.clusters_total===groups.clusters_completed && groups.clusters_refused===0 &&
      groups.clusters_failed===0 && none(groups.failures),'Missing, refused or failed group review.');
  }
  return {files,sections,groups:groups?.clusters_completed??0,warnings:doc.total_warnings};
}

export function verifySkillEvaluation(directory) {
  const roles=readdirSync(new URL('../src/skills/',import.meta.url)).sort();
  if(!roles.length||roles.some(name=>!/^gamebrain-[a-z0-9-]+$/u.test(name)))throw new Error('Check the installed role names.');
  if(!lstatSync(directory,{throwIfNoEntry:false})?.isDirectory())throw new Error('Expected a report directory.');
  const scope=new Set(roles);
  if(readdirSync(directory).some(id=>id.startsWith('gamebrain-') && !scope.has(id)))
    throw new Error('Found an extra role. Give each evaluation its own output directory.');
  const totals={skills:0,checks:0,files:0,sections:0,groups:0,warnings:0};
  const hashes=[],warningsByCheck={};
  for(const id of roles) {
    const folder=join(directory,id);
    if(!lstatSync(folder,{throwIfNoEntry:false})?.isDirectory())throw new Error(id+' · Missing report folder.');
    const reports=readdirSync(folder).filter(f=>f.startsWith('skillevaluator-output-') && f.endsWith('.json'));
    if(reports.length!==1)throw new Error(id+' · Expected one report per role.');
    const file=join(folder,reports[0]);
    const entry=lstatSync(file);
    if(!entry.isFile() || entry.size>2*1024*1024)throw new Error(id+' · Check the report type and size.');
    const bytes=readFileSync(file);
    let report;
    try {report=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));} catch {throw new Error(id+' · Unreadable JSON report.');}
    const one=checkSummary(id,report);
    for(const {validator,summary} of report.results) {
      if(summary.warnings)warningsByCheck[validator]=(warningsByCheck[validator]??0)+summary.warnings;
    }
    hashes.push([id,digest(bytes)]);
    totals.skills++;
    totals.checks+=checks.size;
    for(const key of Object.keys(one))totals[key]+=one[key];
  }
  return {...totals,warningsByCheck,reportDigest:digest(JSON.stringify(hashes))};
}

if(process.argv[1] && fileURLToPath(import.meta.url)===resolve(process.argv[1])) {
  try {
    if(process.argv.length!==3)throw new Error('Usage · node ops/verify-skill-evaluation.mjs <report-directory>');
    const result=verifySkillEvaluation(process.argv[2]);
    console.log(JSON.stringify(result,null,2));
  } catch(error) {
    console.error(error.message);
    process.exitCode=1;
  }
}
