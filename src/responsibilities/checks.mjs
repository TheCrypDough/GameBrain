import { createHash } from 'node:crypto';
import { studioLeadership, specialistTeams } from '../specialist-roster.mjs';
import { required, choice, StudioError } from '../studio-fields.mjs';

export const leads = Object.fromEntries([...studioLeadership, ...specialistTeams.map(team=>team.lead)]
  .map(role=>[role.id,role.name]));
export const triggers = {
  handoff:'After a task changes',
  revision:'When a new revision arrives',
  daily:'Every 24 hours',
  weekly:'Every seven days'
};
export const notices = { blockers:'Flag blockers only', each:'Flag every due check' };
export const evidenceTypes = {
  reports:'A report from every task',
  asset:'One exact Library pin',
  web:'Latest local browser build',
  video:'Latest attached movie'
};
export const periods = { '1':'One day', '7':'One week', '30':'Thirty days' };
export const states = {
  active:'Active', paused:'Paused by you', held:'Stopped after three failures',
  expired:'Time limit reached', finished:'Finished by you'
};
export const kinds = {
  assigned:'Responsibility accepted', checked:'Evidence checked', blocked:'Check failed', paused:'Paused',
  resumed:'Resumed', renewed:'Time extended', resolved:'Blocker resolved', finished:'Finished'
};
export const day = 86400000;
export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function duration(days) {
  return Number(choice(days,periods,'duration'))*day;
}
export function contractFor(fields, asset) {
  if (fields.confirm !== 'yes') throw new StudioError('Review the brief and the local reporting limits first.');
  const evidence = choice(fields.evidence,evidenceTypes,'evidence');
  if (evidence === 'asset' && !asset) throw new StudioError('Pin the exact Library version to this project first.',409);
  if (evidence !== 'asset' && fields.version) throw new StudioError('Select the Library pin check or clear the pin.');
  return {
    outcome:required(fields.outcome,'Approved brief',650),
    success:required(fields.success,'Owner test',360),
    lead:choice(fields.lead,leads,'responsible lead'),
    trigger:choice(fields.trigger,triggers,'time to check'),
    notices:choice(fields.notices,notices,'update rule'),
    evidence, ...(asset && {asset:{assetId:asset.assetId,version:asset.id,label:asset.label,title:asset.title,sha256:asset.sha256}})
  };
}
export function currentState(row, now) {
  return row.state!=='finished' && row.expires<=now ? 'expired' : row.state;
}

export function dueNow(item, now, signal, last) {
  if (item.state !== 'active') return false;
  if (!last?.at) return true;
  const trigger=item.contract.trigger;
  if (trigger==='daily' || trigger==='weekly') return now>=last.at+(trigger==='daily'?1:7)*day;
  return last.signal !== signal;
}

// Only the minimum local inputs needed for a check cross this boundary.
// A successful storage check establishes file identity, never quality or rights.
export async function checkEvidence(contract, mission, ref, { libraryFiles, webBuilds, reviewMedia }) {
  const kind=contract.evidence;
  const result=(ok,detail,identity={})=>({kind,ok,detail,...identity});
  if (kind==='reports') {
    if (!mission.approved) return result(false,'Waiting for mission approval.');
    if (!mission.steps.length || !mission.steps.every(t=>t.state==='completed'&&t.report)) {
      return result(false,'A completed task report is missing. Open the mission to check the delivery.');
    }
    return result(true,'Every task has a report. Review what the crew actually demonstrated.');
  }
  if (kind==='asset') {
    const asset=contract.asset;
    if (!ref || ref.id!==asset.version || ref.sha256!==asset.sha256) {
      return result(false,'Restore the exact Library pin in this project.');
    }
    if (!libraryFiles?.verify) return result(false,'Library file checks are unavailable on this host.');
    try { await libraryFiles.verify(ref); }
    catch { return result(false,'The pinned file is missing or its contents changed. Restore it before resolving.'); }
    return result(true,'The exact project pin and file match.',{version:asset.version,sha256:asset.sha256});
  }
  if (!ref) return result(false,kind==='web'?'Attach a browser build to a revision.':'Attach a private movie to a revision.');
  const revision={revision:ref.revision,label:ref.label};
  if (kind==='web') {
    if (!webBuilds?.verify) return result(false,'Browser build checks are unavailable on this host.',revision);
    try {
      if (!ref.build.files?.length || ref.build.files.some(file=>!/^[a-f0-9]{64}$/u.test(file.sha256))) {
        return result(false,'The saved browser build has no verifiable file list.',revision);
      }
      await webBuilds.verify(ref.build);
    } catch { return result(false,'At least one build file could not be verified.',revision); }
    return result(true,'All files in this browser build match the manifest.',{
      ...revision,files:ref.build.files.length,sha256:digest(ref.build.files)
    });
  }
  if (!reviewMedia?.verify) return result(false,'Movie checks are unavailable on this host.',revision);
  try { await reviewMedia.verify(ref.media); }
  catch { return result(false,'The movie file is missing or its contents changed.',revision); }
  return result(true,'The private movie matches this revision.',{...revision,sha256:ref.media.sha256});
}
