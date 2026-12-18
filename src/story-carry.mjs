import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { StudioError } from './studio-fields.mjs';

const refresh = () => new StudioError('Compare the latest shot with the current story fact before saving.',409);
const message = {
  absent: 'The shot was removed. A different shot with the same name or image cannot take its place.',
  ambiguous: 'More than one placement has this ID. Check the storyboard before choosing a shot.',
  replaced: 'The framing, sound, media, trim or staging for this shot changed. Review that change before adding a fact to it.',
  format: 'The storyboard format changed. Check the new framing before choosing a fact.',
  old: 'There is no later version of this storyboard yet.',
  duplicate: 'This decision already applies to that shot and format.'
};

function neighbors(board, index) {
  const label=(shot,i)=>shot ? 'Shot '+(i+1)+' · '+shot.title : null;
  const previous=board.shots[index-1], next=board.shots[index+1];
  return { before:label(previous,index-1), after:label(next,index+1), previous, next };
}

// A placement belongs to one storyboard. Follow it through every saved
// version so removal and reuse of an ID cannot bridge a gap. Neither a
// matching title, timeline position nor a repeated media pin is an ID.
export function compareFact(db, book, entryId, placement) {
  const { project, facts, version } = book;
  const fact = facts.find(item=>item.id===entryId && !item.replacedBy);
  if (!fact || fact.place.kind!=='board') throw refresh();
  const [,id,number,shotId] = fact.place.key.split('/');
  const from = Number(number);
  if (!isDeepStrictEqual(placement(project.id,fact.place.key),fact.place)) throw refresh();
  const base = { project, version, fact };
  const stop = reason => ({ ...base, reason: message[reason] });
  const sequence = db.prepare(`SELECT v.version,v.content FROM storyboard_version v JOIN storyboard b ON v.storyboard_id=b.id
    WHERE b.id=? AND b.project_id=? AND v.version>=? ORDER BY v.version`).iterate(id,project.id,from);
  let source, latest;
  for (const row of sequence) {
    if (row.version!==(latest?latest.version+1:from)) throw refresh();
    const board=JSON.parse(row.content);
    const index=board.shots.findIndex(item=>item.id===shotId);
    if (index<0) return stop('absent');
    if (board.shots.some((item,i)=>i!==index && item.id===shotId)) return stop('ambiguous');
    const shot=board.shots[index];
    latest={version:row.version, format:board.format, intent:board.intent, shot, ...neighbors(board,index)};
    source??=latest;
    if (source.format!==board.format) return stop('format');
    if (!isDeepStrictEqual(source.shot,shot)) return stop('replaced');
  }
  if (!source || !latest) throw refresh();
  if (source.version===latest.version) return stop('old');
  const target=placement(project.id,['board',id,latest.version,shotId].join('/'));
  if (facts.some(item=>item.decision===fact.decision && item.place.key===target.key &&
      (item.medium===fact.medium || item.medium==='both' || fact.medium==='both'))) return stop('duplicate');
  const token=createHash('sha256').update(JSON.stringify([project.id,version,fact,target,source,latest])).digest('hex');
  const changes=[];
  if (!isDeepStrictEqual(source.previous,latest.previous)) changes.push('The lead-in changed.');
  if (!isDeepStrictEqual(source.next,latest.next)) changes.push('The following shot changed.');
  if (source.intent!==latest.intent) changes.push('The sequence has a new intent.');
  return {...base,source,latest,target,token,changes};
}
