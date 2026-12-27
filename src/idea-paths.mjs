import { StudioError } from './studio-fields.mjs';

// Keep the creator's note apart from the brief. Project context, public
// listing copy and the other film crew all read the original idea.
export const directionNoteSchema = `
  CREATE TABLE IF NOT EXISTS idea_direction_note (
    plan_id TEXT PRIMARY KEY REFERENCES studio_idea(plan_id),
    body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 600)
  ) STRICT;
  PRAGMA user_version = 160;
`;

export function directionNote(raw = '') {
  if (typeof raw !== 'string' || !raw.isWellFormed() || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(raw)) {
    throw new StudioError('Use plain text for your direction note.');
  }
  const text = raw.replace(/\r\n?/gu, '\n').trim();
  if (text.length > 600) throw new StudioError('Keep your direction note to 600 characters.');
  return text;
}

export function ideaDirectionNote(db, projectId, planId) {
  return db.prepare(`SELECT n.body FROM idea_direction_note n
    JOIN studio_idea i ON i.plan_id = n.plan_id WHERE i.project_id = ? AND n.plan_id = ?`)
    .get(projectId, planId)?.body ?? '';
}

// Both versions are private work in the same film project. The original
// request and mission stay put, even when two tabs are planning at once.
export const pairedIdeaSchema = `
  CREATE TABLE IF NOT EXISTS paired_idea (
    project_id TEXT PRIMARY KEY REFERENCES studio_idea(project_id),
    plan_id TEXT NOT NULL UNIQUE,
    plan_mission TEXT UNIQUE REFERENCES mission(id)
  ) STRICT;
  PRAGMA user_version = 99;
`;

export function readIdea(db, projectId, view) {
  const idea = db.prepare(`SELECT i.*, b.body, g.role_id AS guest_id, p.plan_id AS second_id, p.plan_mission AS second_mission,
    EXISTS(SELECT 1 FROM revision v WHERE v.project_id = i.project_id) AS has_revision,
    EXISTS(SELECT 1 FROM project_announcement a WHERE a.project_id = i.project_id AND a.published IS NOT NULL) AS announced
    FROM studio_idea i JOIN project_brief b ON b.id = i.brief_id AND b.project_id = i.project_id
    LEFT JOIN paired_idea p ON p.project_id = i.project_id
    LEFT JOIN idea_guest g ON g.project_id = i.project_id
    WHERE i.project_id = ?`).get(projectId);
  if (!idea) return;
  const { second_id, second_mission, ...first } = idea;
  const other = { film: 'interactive', interactive: 'film' }[first.direction];
  if (view == null || view === first.direction) {
    return { ...first, paired: Boolean(second_id), other, other_mission: second_mission };
  }
  if (second_id && view === other) {
    return { ...first, paired: true, secondary: true, other: first.direction, other_mission: first.plan_mission,
      direction: other, plan_id: second_id, plan_mission: second_mission };
  }
}
