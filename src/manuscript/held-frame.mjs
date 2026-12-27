// Holding a frame is a private, read-only URL. Keep known approvals and
// movies in that URL. Never substitute the latest pass on a refresh.
const tab='target="_blank" rel="noopener"';
function unavailable({take,passage},root){
  const url=root+'/story-lab/';
  if(take.latest!==take.id)
    return `<a href="${url}${take.latest}">Open the latest take to review its source and choices</a>`;
  if(passage.changed||take.status==='source-changed')
    return `<a href="${url}${take.id}">Review the changed source before adapting this take again</a>`;
  if(take.checks.blocks.length)
    return `<a href="${url}${take.id}">Check this scene before making a playable cut</a>`;
}

export function prepareCut(comparison,root){
  const {film,take,passage,review}=comparison;
  if(!film)return '';
  const reason=unavailable(comparison,root);
  if(reason)return reason;
  if(review&&review!==take.reviews[0]?.id)return '<a href="#held">Check the changed approval</a>';
  const approval=take.status==='approved'?take.reviews[0].id:null;
  const ready=approval&&film.print?.pinned;
  const action=ready?root+'/story-lab/'+take.id+'/cut':root+'/manuscript/'+passage.revision+'/compare';
  const fields=ready?{board:film.id,version:film.print.versionId,review:approval}:
    {board:film.id,take:take.id,review:approval,print:film.print?.versionId};
  return `<form action="${action}" method="get" ${tab}>
    ${Object.entries(fields).filter(([,value])=>value).map(([name,value])=>
      `<input type="hidden" name="${name}" value="${value}">`).join('')}
    <input type="hidden" name="frame" data-cut-frame>
    <button class="action" type="submit">${ready?'Review playable cut':'Keep this frame'} ↗</button>
  </form>${ready?'':`<span>${approval?'Prepare a pinned MP4':'Review the latest take'} without losing your place.</span>`}`;
}

export function heldFrame(comparison,root){
  const {film,take,passage,mark,review}=comparison;
  if(!mark)return '';
  const {shot,frame,offset}=mark;
  const {print,passes}=film;
  const url=root+'/story-lab/'+take.id;
  const reel=root+'/content/storyboards/'+film.id+'/1/reel';
  const approval=take.status==='approved'?take.reviews[0].id:null;
  const approved=review||approval;
  const here=(version,author=approved)=>root+'/manuscript/'+passage.revision+'/compare?board='+film.id+
    '&amp;take='+take.id+'&amp;frame='+frame+(author?'&amp;review='+author:'')+(version?'&amp;print='+version:'');
  const reviewLink=`<a href="${url}#review" ${tab}>Review take ${take.version} ↗</a>`;
  const make=`<a href="${reel}" ${tab}>Make rehearsal MP4 ↗</a>`;
  function steps(){
    const reason=unavailable(comparison,root);
    if(reason)return reason;
    if(review&&review!==approval)return `<span>The approval changed.</span> ${reviewLink}
      ${approval?`<a href="${here(print?.versionId,approval)}">Use current approval</a>`:
        `<a href="${here(print?.versionId,null)}">Check the latest decision</a>`}`;
    const decision=approval?`<span>Take ${take.version} approved</span>`:reviewLink;
    const movie=!print?passes.length?'':make:print.pinned?`<span>Rehearsal ${print.number} pinned</span>`:
      `<a href="/studio/library/assets/${print.assetId}#version-${print.versionId}" ${tab}>Pin rehearsal ${print.number} again ↗</a>`;
    const ready=approval&&print?.pinned;
    const next=ready?`<a class="action" data-open-cut href="${url}/cut?board=${film.id}&amp;version=${print.versionId}&amp;review=${approval}&amp;frame=${frame}">Review playable cut</a>`:
      `<a class="quiet" href="${here(print?.versionId)}">Check again</a>`;
    return `${decision} ${movie} ${next}
      ${!print&&passes.length?`<div class="ms-line ms-pass-list"><span>Choose the opening</span>
        ${passes.map(pass=>`<a href="${here(pass.versionId)}">Rehearsal ${pass.number}${pass.pinned?'':' · Unpinned'}</a>`).join('')}
      </div>`:''}`;
  }
  return `<section id="held" data-held-frame="${frame}" aria-label="Held frame">
    <div class="ms-line">
      <h2>Shot ${shot} · F${frame} · +${offset}</h2>
      <button class="quiet" type="button" data-seek-held hidden>Go to F${frame}</button>
    </div>
    <div class="ms-line" data-prepare-actions>${steps()}</div>
  </section>`;
}
