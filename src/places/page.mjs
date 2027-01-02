import { guideLinks,types } from './location.mjs';

const link=(to,title,e)=>`<a href="${e(to)}" target="_blank" rel="noreferrer">${title} ↗</a>`;
const views=(role='outside')=>`<label>View<select name="role">${Object.entries(types).map(([key,title])=>
  `<option value="${key}" ${key===role?'selected':''}>${title}</option>`).join('')}</select></label>`;
const description=value=>`<label>What does it show?<input name="note" value="${value}" placeholder="North entrance, looking in" maxlength="220"></label>`;
const authorize=`<label class="pl-check"><input type="checkbox" name="cleared" value="yes" required>
  I checked the people, privacy and terms. I can use these images privately for this project.</label>`;
const projectPath=p=>'/studio/projects/'+p.id;
const library=v=>'/studio/library/assets/'+v.asset_id+'/versions/'+v.version;

// A bearing dial uses the real heading and horizontal field of view. No map
// imagery or location network requests are needed to open a saved place.
function dial({heading,fov}){
  function point(degrees){
    const t=degrees*Math.PI/180;
    return (90+61*Math.sin(t)).toFixed(2)+' '+(90-61*Math.cos(t)).toFixed(2);
  }
  return `<svg class="pl-dial" viewBox="0 0 180 180" aria-hidden="true">
    <g stroke="currentColor" fill="none">
      <circle cx="90" cy="90" r="61"/><circle cx="90" cy="90" r="43" stroke-dasharray="1 4"/>
      <circle cx="90" cy="90" r="25"/><path d="M90 26V154 M26 90H154" stroke-dasharray="2 4"/>
      <path d="M90 90L${point(heading-fov/2)} A61 61 0 0 1 ${point(heading+fov/2)} Z" fill="#d6ad65" fill-opacity=".3" stroke="#e7b86d"/>
      <path d="M90 90L${point(heading)}" stroke="#ffdf98" stroke-width="2.5"/>
    </g>
    <circle cx="90" cy="90" r="4" fill="#ffedc1"/>
    <g fill="currentColor" font-size="13" text-anchor="middle"><text x="90" y="18">N</text>
      <text x="90" y="172">S</text><text x="14" y="95">W</text><text x="166" y="95">E</text></g>
  </svg>`;
}
function start({base},e){
  return `<h1>Build a place</h1>
    <nav class="pl-jumps"><a href="${base}/design/layout">Walk through The Tide Room or draw a plan →</a> <a href="${base}/floors">Connect floors →</a></nav>
    <details id="reconstruct" data-local-set><summary>Reconstruct from photos · no coordinates needed</summary>
      <form action="${base}/local" method="post"><label>Private set name<input name="name" maxlength="96" required placeholder="The entrance hall"></label>
        <p>Use 6–48 overlapping photos of one space. Check the camera path, then train a Gaussian splat on this workstation.</p>
        <button class="pl-go">Start with photos</button></form>
    </details>
    <section class="pl-start">
      <h2>Where should we start?</h2>
      <form data-lookup>
        <label>Public place or landmark<input name="words" maxlength="110" required placeholder="Try a station, park or museum" autocomplete="off"></label>
        <button class="pl-go">Find places</button>
      </form>
      <p>Only the words you submit go to ${link('https://www.wikidata.org/wiki/Wikidata:Data_access','Wikidata',e)}. Keep private locations local by entering coordinates below.</p>
      <p data-lookup-state role="status"></p><div data-matches></div>
    </section>
    <details data-new-place><summary>Enter coordinates or refine a match</summary>
      <form method="post" action="${base}" data-site-form>
        <input type="hidden" name="token" value="">
        <label>Place name<input name="name" maxlength="96" required></label>
        <p data-known>Use your own or cleared survey coordinates in decimal degrees.</p>
        <div class="pl-fields">
          <label>Latitude<input name="latitude" type="number" step="any" min="-90" max="90" required></label>
          <label>Longitude<input name="longitude" type="number" step="any" min="-180" max="180" required></label>
        </div>
        <div class="pl-fields pl-three">
          <label>Heading · °<input name="heading" type="number" min="0" max="360" value="0" required></label>
          <label>Tilt · °<input name="pitch" type="number" min="-85" max="85" value="0" required></label>
          <label>View · °<input name="fov" type="number" min="25" max="100" value="70" required></label>
        </div>
        <button class="pl-go">Save private place</button>
      </form>
    </details>`;
}
function intro({site,path},e){
  if(site.localOnly)return `<header><h1>${e(site.name)}</h1><p>Private photo set · No map position</p></header>`;
  const {earth,street}=guideLinks(site);
  return `<header class="pl-where">
    <div><h1>${e(site.name)}</h1>
      <p class="pl-position">${site.latitude}, ${site.longitude} · Heading ${site.heading}°</p>
      <p>${site.source?link('https://www.wikidata.org/wiki/'+site.source.qid,'Wikidata · '+e(site.source.name),e)+' · CC0 · Approximate location':'Creator location'} ·
        <a href="${path}/place.kml">Download placemark</a></p>
      <nav>${link(earth,'Open Google Earth',e)} ${link(street,'Open Street View',e)}</nav>
    </div>${dial(site)}
    <p>Opening a Google view sends the location to Google. A nearby panorama may differ. Scout there and build from independent sources here.
      ${link('https://www.google.com/permissions/geoguidelines/','Google imagery rules',e)}</p>
  </header>`;
}

function find({storage},e){
  return `<section class="pl-find" id="search">
    <h2>Find photographs</h2>
    <form data-around>
      <label>Search radius<select name="radius"><option value="100">100 metres</option>
        <option value="350" selected>350 metres</option><option value="1000">1 kilometre</option>
        <option value="5000">5 kilometres</option></select></label>
      <button class="pl-go">Find nearby</button>
    </form>
    <form data-keywords>
      <label>Or search by subject<input name="words" placeholder="Building name and room" maxlength="110" required></label>
      <button>Search photos</button>
    </form>
    <p>Nearby sends coordinates and radius to Wikimedia Commons. Subject search sends only the words. Both load previews. Results can show a different place or time. Check the file page before keeping a copy.</p>
    <p data-search-state role="status"></p>
    <a data-fallback target="_blank" rel="noreferrer" hidden>Search on Commons ↗</a>
    <div data-results class="pl-gallery"></div>
    <template data-selection>
      ${storage?`<form data-collect>
        ${views()}${description('')}
        <label>Full credit<input name="credit" maxlength="200" required></label>
        <label>Terms for this use<input name="terms" maxlength="225" required placeholder="What am I allowed to do?"></label>
        ${authorize}
        <button class="pl-go">Keep original</button>
        <p role="status"></p>
      </form>`:'<p>Enable private Library storage to keep pictures.</p>'}
    </template>
    <p><small>Review attribution, adaptations, distribution and any releases before publishing. ${link('https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia','About reuse',e)}</small></p>
  </section>`;
}
function add({path,images,storage},e){
  if(!storage)return '';
  return `<details id="own" data-place-add><summary>Add your own photos or plans</summary>
    <form action="${path}/upload" method="post" enctype="multipart/form-data">
      <label>Images<input name="photos" type="file" multiple required accept="image/png,image/jpeg,image/webp"></label>
      <p>Up to eight images with the same credit and view. JPEG, PNG or WebP, up to 16 MiB and 24 megapixels each, 32 MiB total. Remove private metadata first. The Library keeps original files.</p>
      <div class="pl-fields"><label>Title<input name="title" maxlength="96" required></label>${views()}</div>
      ${description('')}
      <div class="pl-fields">
        <label>Credit<input name="credit" maxlength="200" required></label>
        <label>Usage terms<input name="rights" maxlength="400" required></label>
      </div>
      ${authorize}<button>Add images</button>
    </form>
    ${images.length?`<form action="${path}/pin" method="post">
      <div class="pl-fields"><label>Or use a project image<select name="pin">
        ${images.map(v=>`<option value="${v.id}">${e(v.title)} · ${e(v.label)}</option>`).join('')}
      </select></label>${views()}</div>${description('')}${authorize}
      <button>Use pinned image</button>
    </form>`:''}
  </details>`;
}

function gallery({path,pictures,project},e){
  const cards=pictures.map(v=>{
    const review=v.review;
    const file=library(v);
    return `<article id="image-${v.version}" class="pl-photo">
      ${v.pinned?`<a href="${file}/preview" target="_blank" rel="noreferrer"><img src="${file}/preview" alt="${e(v.note||v.title)}" loading="lazy"></a>`:''}
      <small>${types[v.role]} · ${review.width} × ${review.height}</small><h3>${e(v.title)}</h3>
      ${v.note?`<p>${e(v.note)}</p>`:''}
      ${v.pinned?`<a href="${projectPath(project)}/splats?photo=${v.version}#make-photo">Make a splat →</a>`:
        `<a href="/studio/library/assets/${v.asset_id}#version-${v.version}">Pin this version again</a>`}
      <details><summary>Source & view</summary>
        <p>${e(v.credit||'Check author')} · ${e(v.rights||'Check terms')}</p>
        ${review.restrictions?`<p>${e(review.restrictions)}</p>`:''}
        ${v.source?link(v.source,'Source',e):''}
        ${v.pinned?`<a href="${file}/download">Download original</a>
        <form action="${path}/label" method="post">
          <input type="hidden" name="id" value="${v.id}"><input type="hidden" name="revision" value="${v.revision}">
          ${views(v.role)}${description(e(v.note))}<button>Update view</button>
        </form>`:''}
      </details>
    </article>`;
  });
  return `<section id="pictures" class="pl-saved"><header><h2>Source images · ${cards.length}</h2>
    <a href="${path}/sources.json">Download source notes</a></header>
    ${cards.length?`<div class="pl-gallery">${cards.join('')}</div>`:'<p>Collect a street approach and both sides of the entrance before working on rooms.</p>'}
  </section>`;
}
function coverage({pictures,project},e){
  const tips={approach:'Start on the street with a wide view of the building and its neighbors.',
    outside:'Cover the exterior from overlapping angles. Keep track of the direction of each view.',
    door:'Capture the same doorway from each side. Measure the opening and threshold height.',
    inside:'Move through each room at a steady height. Look back toward the door before leaving.',
    plan:'Use a cleared plan and one known length to check scale and connect rooms.',detail:'Check signs, materials, lighting and other details up close.'};
  const counts=Object.fromEntries(Object.keys(tips).map(k=>[k,pictures.filter(v=>v.pinned&&v.role===k).length]));
  const next=Object.keys(tips).find(k=>!counts[k]);
  const root=projectPath(project);
  return `<section class="pl-progress"><h2>From street to room</h2>
    <ul>${Object.entries(counts).map(([k,count])=>`<li ${count?'class="pl-found"':''}>${types[k]} <strong>${count}</strong></li>`).join('')}</ul>
    <p>${e(tips[next]??'Compare new angles against the model. Walk back outside and check that the door lines up from both directions.')}</p>
    <p>Counts show what you collected. Accuracy needs measurements and independent views.</p>
    <nav><a href="${root}/content/terrain">Terrain</a><a href="${root}/content/city">City districts</a>
      <a href="${root}/scout">Location scout</a><a href="${root}/splats">Splat camera</a></nav>
  </section>`;
}
export function placeContent(view,e){
  const {project,base,path,site,list}=view;
  return `<section class="pl-page" data-places data-base="${base}" data-path="${path}">
    <nav><a href="${projectPath(project)}">← ${e(project.title)}</a>
      ${site?`<a href="${base}">All places</a>`:`<a href="${projectPath(project)}/scout">Location scout</a>`}</nav>
    ${site?`${intro(view,e)}<nav class="pl-jumps">
      <a href="${path}/layout">Draw a layout &amp; walk through</a>
      <a href="${path}/reconstruct">Reconstruct from photos</a>
      ${site.localOnly?'':'<a href="#search">Find photographs</a>'}${view.storage?'<a href="#own" data-open-add>Add images</a>':''}
      <a href="#pictures">Saved images · ${view.pictures.length}</a></nav>
      ${coverage(view,e)+add(view,e)+(site.localOnly?'':find(view,e))+gallery(view,e)}`:start(view,e)}
    ${!site&&list.length?`<section class="pl-saved"><h2>Saved places</h2>
      ${list.map(s=>`<a class="pl-site" href="${base}/${s.id}"><strong>${e(s.name)}</strong><span>${s.localOnly?'Private photo set':`${s.latitude}, ${s.longitude} · ${s.heading}°`}</span></a>`).join('')}
    </section>`:''}
    <script type="module" src="/places/client.mjs"></script>
  </section>`;
}
