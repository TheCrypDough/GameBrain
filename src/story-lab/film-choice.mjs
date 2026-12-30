import {stageTiming} from '../figure/stage-board.mjs';
import {afterChoice,choiceOrigin} from './continuation.mjs';

// The link belongs to the private Studio. A storyboard export contains the
// creator's shots, never a branch ID, an approval or the other ending.
export const choiceFilmSchema=`
  CREATE TABLE IF NOT EXISTS choice_storyboard (
    board TEXT PRIMARY KEY REFERENCES short_storyboard(storyboard_id),
    review TEXT NOT NULL REFERENCES beat_review(id),
    arm TEXT NOT NULL CHECK(arm IN ('left','right'))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS choice_boards ON choice_storyboard(review,arm);
  PRAGMA user_version=237;
`;

export function filmChoice(open,p,key,history=false){
  const choice=choiceOrigin(open,p,key,history);
  const {arm,action,review,reaction,result,later,version,current,id}=choice;
  const {scene}=open(p,id);
  const side=arm==='left'?'A':'B';
  // Deliberate allowlist. The opening is visible in both paths. A clue,
  // interview, character note or line may give away the unchosen outcome.
  const brief=['Opening · '+scene.opening,'Action · '+action,
    'Reaction · '+reaction,'Change · '+result].join('\n');
  const direction='The opening is shot 1. In shot 2 show this action and reaction. Keep the same subject and cost. Do not invent a person, appearance or place. End on the last picture.';
  const fields={title:scene.title,intent:result,name1:'Opening',name2:'Action',name3:'Afterwards',
    picture1:scene.opening,picture2:action+'\n'+reaction,picture3:later,
    frames1:scene.handoff,frames2:scene.reaction,frames3:scene.payoff};
  return {key,id,review,arm,version,current,side,action,brief,direction,last:later,fields};
}

// Save only the approved public-facing pictures of the requested path.
// A retry with the same form ID must return to that same board.
export function blockChoice(store,p,id,review,arm,format,request){
  const path=afterChoice(id,review,arm);
  const {fields,side}=filmChoice(store.storyLab.open,p,path);
  const frames=[fields.frames1,fields.frames2,fields.frames3];
  const board=store.chapterFilms.saveShort(p,{...fields,title:side+' · '+fields.title,
    id:request,format,notes1:'',notes2:'',notes3:'',
    frames1:String(frames[0]),frames2:String(frames[1]),frames3:String(frames[2])},path);
  return stageTiming(board,frames).key;
}

export function filmPaths(root,take,films,e){
  const base=root+'/story-lab';
  const {id,latest,reviews,status,scene}=take;
  const ready=id===latest&&status==='approved'&&!take.checks.blocks.length;
  if(!ready&&!films.length)return '';
  const paths=ready?[scene.film,scene.film==='left'?'right':'left']:[];
  return `<section id="film-a-choice" class="sl-block" aria-label="Film a choice">
    <h3>Film a choice</h3>
    ${ready?`<p>Make a short film from one path. Direct it yourself or let six specialists propose shots, sound and timing.</p>
      <div class="sl-actions">${paths.map(arm=>`<a class="${arm===scene.film?'action':'quiet'}" data-film-arm="${arm}"
        href="${base}/short?path=${afterChoice(id,reviews[0].id,arm)}">Film ${arm==='left'?'A':'B'} · <bdi>${e(scene[arm])}</bdi></a>`).join('')}</div>`:''}
    ${ready&&films.some(row=>row.review===reviews[0].id)?`<p><a class="action" data-join-paths href="${base}/${id}/join">Join both paths in a playable movie</a></p>`:''}
    ${films.length?`<h4>Films from this take</h4><ul>${films.map(row=>`<li>
      <a href="${root}/content/storyboards/${row.board}/1#film-timing">${row.arm==='left'?'A':'B'} · <bdi>${e(row.title)}</bdi></a>
      ${ready&&row.review===reviews[0].id?'':' · Earlier approval'}</li>`).join('')}</ul>`:''}
  </section>`;
}
