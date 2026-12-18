import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { checkSummary, verifySkillEvaluation } from '../ops/verify-skill-evaluation.mjs';

const id='gamebrain-screenwriter';
const noOverlap='[OK] context_dedup: No redundant content detected (threshold: 0.8)';
function fixture(name=id) {
  const results=[
    'Schema & Repository Governance', 'Semantic Version Validation', 'Security Scan',
    'PII Scan', 'License Compliance', 'Code Risk Analysis', 'Secrets Detection',
    'Code Integrity & Hygiene', 'Unicode Smuggling Detection', 'QUALITY',
    'SCRIPT_LINT', 'Harness Compatibility', 'Context Deduplication'
  ].map(validator=>({
    validator,passed:true,status:'passed',skipped:false,incomplete_scans:[],
    summary:{checks_performed:2,errors:0,warnings:validator==='Harness Compatibility'?6:0}
  }));
  Object.assign(results.at(-1),{
    findings:[],legacy:{warnings:[],messages:[
      '[OK] file_collection: Collected 2 file(s)','[OK] chunking: Extracted 10 chunk(s)'
    ]},
    llm_analysis:{clusters_total:3,clusters_completed:3,clusters_refused:0,clusters_failed:0,failures:[]}
  });
  return {
    version:'1.3.0',target_path:'src/skills/'+name,skills:[{name,passed:true}],
    quality_summary:[{skill_name:name}],total_validators:13,total_errors:0,total_warnings:6,
    total_skipped:0,total_advisory_skipped:0,incomplete_scans:[],overall_status:'passed',
    overall_passed:true,publication_status:'incomplete',results
  };
}

test('a completed group review and an explicit empty comparison both count',()=>{
  const doc=fixture(), step=doc.results.at(-1);
  assert.deepEqual(checkSummary(id,doc),{files:2,sections:10,groups:3,warnings:6});
  doc.target_path='src\\skills\\'+id;
  delete step.llm_analysis;
  assert.throws(()=>checkSummary(id,doc),/Missing comparison evidence/);
  step.legacy.messages.push(noOverlap);
  assert.equal(checkSummary(id,doc).groups,0);
});

test('a positive headline cannot conceal failed, repeated or skipped work',()=>{
  for(const change of [
    d=>d.version='other',d=>d.total_skipped++,d=>d.total_advisory_skipped++,d=>d.total_errors++,
    d=>d.total_warnings--,d=>d.incomplete_scans.push('missing'),d=>d.target_path='another',
    d=>d.skills[0].name='another',d=>d.quality_summary[0].skill_name='wrong',d=>d.results.pop(),
    d=>d.results[0]=d.results[1],d=>d.results[0].validator='unexpected',d=>d.results[1].skipped=true,
    d=>d.results[2].summary.checks_performed=0,d=>d.results[0].summary.errors++,
    d=>d.results[0].incomplete_scans.push('unfinished'),d=>d.results.at(-1).status='skipped',
    d=>d.results.at(-1).legacy.messages[0]='[OK] file_collection: Collected 1 file(s)',
    d=>d.results.at(-1).legacy.messages.pop(),d=>d.results.at(-1).legacy.warnings.push('missing vector'),
    d=>d.results.at(-1).llm_analysis.clusters_refused++,d=>d.results.at(-1).llm_analysis.clusters_failed++,
    d=>d.results.at(-1).llm_analysis.failures.push('failed'),d=>d.results.at(-1).llm_analysis.clusters_completed--,
    d=>d.results.at(-1).findings.push('review'),d=>d.results.at(-1).legacy.messages.push(noOverlap)
  ]) {
    const doc=fixture();
    change(doc);
    assert.throws(()=>checkSummary(id,doc),/gamebrain-screenwriter/,String(change));
  }
});

test('the local CLI expects exactly one readable report per installed role and identifies changes',t=>{
  const root=mkdtempSync(join(tmpdir(),'gamebrain-skill-reports-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const roles=readdirSync(new URL('../src/skills/',import.meta.url)).sort();
  const pathFor=role=>join(root,role,'skillevaluator-output-one.json');
  const script=fileURLToPath(new URL('../ops/verify-skill-evaluation.mjs',import.meta.url));
  const run=()=>spawnSync(process.execPath,[script,root],{encoding:'utf8',windowsHide:true});
  const missing=run();
  assert.equal(missing.status,1);
  assert.match(missing.stderr,/Missing report folder/);
  for(const role of roles) {
    mkdirSync(join(root,role));
    writeFileSync(pathFor(role),JSON.stringify(fixture(role)));
  }
  const ok=run();
  assert.equal(ok.status,0,ok.stderr);
  const {reportDigest,...summary}=JSON.parse(ok.stdout),n=roles.length;
  assert.deepEqual(summary,{skills:n,checks:13*n,files:2*n,sections:10*n,groups:3*n,warnings:6*n,
    warningsByCheck:{'Harness Compatibility':6*n}});
  assert.match(reportDigest,/^[a-f0-9]{64}$/u);
  const file=pathFor(roles[0]);
  writeFileSync(file,JSON.stringify(fixture(roles[0]))+'\n');
  assert.notEqual(verifySkillEvaluation(root).reportDigest,reportDigest);
  writeFileSync(file,'{');
  assert.throws(()=>verifySkillEvaluation(root),/Unreadable JSON/);
  writeFileSync(join(root,roles[0],'skillevaluator-output-two.json'),'{}');
  assert.throws(()=>verifySkillEvaluation(root),/one report/);
  mkdirSync(join(root,'gamebrain-unknown'));
  assert.throws(()=>verifySkillEvaluation(root),/extra role/);
});
