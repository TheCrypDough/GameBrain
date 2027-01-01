export function projectPicture(path,art,e){
  if(!art?.connected||!art.version)return '';
  return `<a class="pj-picture" href="${path}/project-art">
    <img class="pj-still" data-align="${art.position}" src="${path}/project-art/current/${e(art.token)}"
      alt="${e(art.title)} · ${e(art.label)}">
    <span>Change project art</span></a>`;
}

export function artSettings({home,current,choice,title,rows,n,more,connected},e){
  const base=home+'/project-art';
  const saved=current.version&&choice?.id===current.version;
  const position=saved?current.position:5;
  const name=item=>e(item.title)+' · '+e(item.label);
  const prior=`<input type="hidden" name="prior" value="${e(current.token)}">`;
  const list=index=>base+'?page='+index+(choice?'&amp;image='+e(choice.id):'')+'#ha-library';
  return `<section class="ha-studio">
    <a class="ha-home" href="${home}">← ${e(title)}</a>
    <header><h1>Project art</h1><p>Only on your private project home. Your cover on Discover stays the same.</p></header>
    ${connected&&choice?`<div class="ha-work">
      <form method="post" action="${base}" id="ha-preview">
        <figure>
          <img alt="${name(choice)}" class="pj-still" data-align="${position}" src="${base}/image/${choice.id}">
          <figcaption><span>${saved?'Current picture':'Preview'}</span> ${name(choice)}</figcaption>
        </figure>
        <div class="ha-adjust"><label for="ha-align">Crop position</label>
          <input type="range" min="0" max="10" step="1" id="ha-align" name="position" value="${position}">
        </div>
        ${prior}<input type="hidden" name="version" value="${choice.id}">
        <div class="ha-row"><button class="action" name="action" value="set">Use on project home</button>
          <a href="${home}">Cancel</a></div>
        <a href="${home}/titles?image=${choice.id}">Design a title with this picture →</a>
        <p role="status"></p>
      </form>
      <section id="ha-library"><h2>Pinned images</h2>
        <div class="ha-grid">${rows.map(row=>`<a href="${base}?page=${n}&amp;image=${row.id}#ha-preview"
          ${choice.id===row.id?'aria-current="true"':''}><img loading="lazy" alt="" src="${base}/image/${row.id}">
          <span>${e(row.title)}</span><small>${e(row.label)}</small></a>`).join('')}</div>
        ${more||n>1?`<nav class="ha-row" aria-label="Image pages">
          ${n>1?`<a href="${list(n-1)}">Previous</a>`:''}<span>Page ${n}</span>
          ${more?`<a href="${list(n+1)}">Next</a>`:''}</nav>`:''}
      </section>
      <script type="module" src="/floor/art-client.mjs"></script>
    </div>`:`<h2>${connected?'Start with a still':'Reconnect your Studio Library to see pictures'}</h2>`}
    <div class="ha-note">
      <div><p>Pin a still PNG or JPEG from your Library. Choose one up to 4 MiB and 16 megapixels, no more than 8192 pixels on either side.</p>
      <a href="/studio/library?kind=image">Browse Library images →</a></div>
      ${current.version?`<form method="post" action="${base}">
        <p>Using ${name(current)}. Unpinning this version also brings back the room.</p>
        ${prior}<button class="quiet" name="action" value="room">Restore room illustration</button>
      </form>`:''}
    </div>
  </section>`;
}
