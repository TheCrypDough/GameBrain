import {standalone} from '../figure/portable.mjs';
import {styleTeams} from '../workspace/style-teams.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {motionDesk} from './page.mjs';
import {sheets} from './sheets.mjs';

const names={
  toonacting:'Cartoon',animecut:'Anime',featurepose:'Acting',claytake:'Stop motion',
  paperjoint:'Cutout',spritegrid:'Pixel art',titlemove:'Titles'
};

export function offlineTiming(){
  return standalone('timing',e=>{
    const list=Object.keys(sheets);
    return `<main class="rl xs xs-offline">
      <div class="xs-mast"><strong>GameBrain <span> / </span> Motion</strong>
        <details><summary>Working offline</summary>
          <p>Choose a shot, play it and use the frame buttons to check a contact or cut. You can change sheets without losing your draft.</p>
          <p>Save settings for each sheet before you close the page. Keep a .gbframes take for the Light Table. No sign-in or internet connection is needed.</p>
        </details>
      </div>
      <nav class="xs-strip" aria-label="Choose an exposure sheet">
        ${list.map((key,i)=>`<button type="button" data-choice="${key}" aria-pressed="${i===0}" aria-controls="sheet-${key}">
          <canvas width="180" height="100" aria-hidden="true"></canvas>${names[key]}</button>`).join('')}
      </nav>
      <div data-sheets>${list.map((key,i)=>{
        const {role}=styleTeams.find(entry=>entry.key===key);
        const info={key,name:findSpecialist(role).name};
        return `<article data-exposure="${e(JSON.stringify({key}))}" id="sheet-${key}"${i?' hidden':''}>${motionDesk(info,null,e)}</article>`;
      }).join('')}</div>
    </main>`;
  });
}
