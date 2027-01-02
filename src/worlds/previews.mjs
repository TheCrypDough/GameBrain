import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {storyWords} from './sampler.mjs';
import {stagePlans} from './set-crew.mjs';
import {reviewAnswers} from '../review-answers.mjs';
import {stageLimit} from '../figure/stage-story.mjs';
import {choiceCheck} from './choice.mjs';

export const previewSchema=`
  CREATE TABLE IF NOT EXISTS story_preview (
    id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES project(id),
    take TEXT NOT NULL REFERENCES shot_take(id), number INTEGER NOT NULL CHECK(number>0),
    previous TEXT REFERENCES story_preview(id), created TEXT NOT NULL,
    title TEXT NOT NULL, credit TEXT NOT NULL, passage TEXT NOT NULL, ending TEXT NOT NULL,
    choice TEXT REFERENCES beat_take(id), decision TEXT REFERENCES beat_review(id),
    CHECK((decision IS NULL)=(choice IS NULL)), UNIQUE(take,number)
  ) STRICT;
  PRAGMA user_version=283;
`;

export function openingReadiness(lab,p,saved){
  if(!saved?.choice)return {expired:false,stageWarning:''};
  const source=lab.open(p,saved.choice);
  const expired=!lab.currentApproval(source,saved.decision);
  return {expired,stageWarning:expired?'':stageLimit(source.scene)};
}

export function storyPreviews(db,write,takes,lab,library){
  const latest=db.prepare('SELECT id,number FROM story_preview WHERE project=? AND take=? ORDER BY number DESC LIMIT 1');
  const history=db.prepare('SELECT id,number,title,previous,created FROM story_preview WHERE project=? AND take=? ORDER BY number DESC');
  const version=db.prepare('SELECT * FROM story_preview WHERE project=? AND id=?');
  const insert=db.prepare(`INSERT INTO story_preview
    (id,project,take,number,previous,created,title,credit,passage,ending,choice,decision) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
  function get(p,id){
    const row=version.get(p,id);
    if(!row)throw new StudioError('Choose a saved story in this project.',404);
    return row;
  }
  function plans(p,saved,mission){
    return stagePlans(reviewAnswers(db,p,'staging.'+saved.id,saved.number,mission));
  }
  function open(p,take,draft){
    const versions=history.all(p,take);
    const selected=draft===null?versions[0]?.id:draft;
    const saved=selected===undefined?null:get(p,selected);
    if(saved&&saved.take!==take)throw new StudioError('Open a version of this take.',404);
    const {expired,stageWarning}=openingReadiness(lab,p,saved);
    const replies=saved?reviewAnswers(db,p,'sampler.'+saved.id,saved.number):[];
    return {versions,saved,expired,replies,stageWarning,plans:saved?plans(p,saved):[]};
  }
  function keep(p,take,input){
    return write(()=>{
      const current=latest.get(p,take);
      if(input.latest!==(current?.id??''))throw new StudioError('Another version arrived. Open the latest story before saving.',409);
      const parent=input.previous?get(p,input.previous):null;
      if((parent&&parent.take!==take)||(!parent&&current))throw new StudioError('Choose an earlier version of this story.',409);
      const clip=takes.get(p,take);
      const pin=library.videoSource(p,clip.file);
      if(clip.end_ms-clip.start_ms>30000||!(pin.size>0&&pin.size<=256*1024*1024))
        throw new StudioError('Choose a supported short trim.',409);
      const {title,credit,passage,ending}=storyWords({ending:'',...input},{privateDraft:true});
      choiceCheck(lab,p,input,{privateDraft:true});
      const choice=input.choice||null,decision=input.decision||null;
      if(parent&&parent.title===title&&parent.credit===credit&&parent.passage===passage&&
          parent.ending===ending&&parent.choice===choice&&parent.decision===decision)return parent.id;
      const id=randomUUID();
      insert.run(id,p,take,(current?.number??0)+1,parent?.id??null,new Date().toISOString(),title,credit,passage,ending,choice,decision);
      return id;
    });
  }
  return {open,get,keep,plans};
}
