import { choice, StudioError } from './studio-fields.mjs';
import { flags } from './responsibilities/activity.mjs';
import { guestIndex } from './guest-review.mjs';

const views = { overview: true, attention: true, active: true };
const pageSize = 20;
const previewSize = 6;
const matching = `
  SELECT p.id, p.title, p.media, p.created_at, nullif(n.value,'') AS working_title,
    EXISTS(SELECT 1 FROM production_plan stage WHERE stage.project_id=p.id) AS planned
  FROM project p LEFT JOIN studio_working_title n ON n.rowid=(
    SELECT max(rowid) FROM studio_working_title WHERE project_id=p.id)
  WHERE ($format = '' OR p.media = $format OR
    ($format = 'manuscript' AND EXISTS(SELECT 1 FROM chapter_version c WHERE c.project_id = p.id))) AND ($query = '' OR
    instr(lower(n.value), lower($query)) > 0 OR instr(lower(p.title), lower($query)) > 0 OR instr(lower(p.description), lower($query)) > 0 OR instr(lower(p.creator), lower($query)) > 0
    OR EXISTS (SELECT 1 FROM studio_idea i JOIN project_brief b ON b.id = i.brief_id
      WHERE i.project_id = p.id AND i.direction IS NULL AND instr(lower(b.body), lower($query)) > 0))
`;

export function readStudioOverview(db, { query = '', format = '', view = 'overview', page = 1 } = {}, { mediaTypes, activeHold }) {
  query = typeof query === 'string' ? query.trim() : '';
  if (query.length > 120) throw new StudioError('Use up to 120 characters to search projects.');
  if (format) choice(format, {...mediaTypes,manuscript:'Has manuscript'}, 'project format');
  choice(view, views, 'Studio view');
  page = Number(page);
  const offset = (page - 1) * pageSize;
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(offset + pageSize + 1)) {
    throw new StudioError('Choose a valid Studio page.');
  }
  const projectRows = view === 'overview' ? db.prepare(`WITH matching AS (${matching})
    SELECT p.*, l.release_id, ${activeHold('r.revision_id')} IS NOT NULL AS held, b.body AS open_idea,
      EXISTS(SELECT 1 FROM chapter_version c WHERE c.project_id = p.id) AS has_chapters
    FROM matching p LEFT JOIN listing l ON l.project_id = p.id LEFT JOIN release r ON r.id = l.release_id
    LEFT JOIN studio_idea i ON i.project_id = p.id AND i.direction IS NULL
    LEFT JOIN project_brief b ON b.id = i.brief_id AND b.project_id = p.id
    ORDER BY p.created_at DESC, p.id LIMIT ? OFFSET ?
  `).all({ $query: query, $format: format }, pageSize + 1, offset) : [];
  const work = db.prepare(`
    WITH matching AS (${matching}), guests AS (${guestIndex}), delivery AS (
      SELECT p.id AS project_id, p.title AS project, m.id AS item_id, m.title, t.id AS task_id, t.specialist,
        r.updated_at AS at, r.state AS delivery_state, CASE
          WHEN r.state = 'uncertain' THEN 'unconfirmed'
          WHEN r.state = 'needs-evidence' THEN 'evidence'
          WHEN r.attention_count > 0 THEN 'requests'
          WHEN r.last_error IS NOT NULL THEN 'retry'
          ELSE 'delivery' END AS kind
      FROM matching p JOIN mission m ON m.project_id = p.id JOIN mission_task t ON t.mission_id = m.id
      JOIN mission_run r ON r.task_id = t.id
      WHERE r.state IN ('queued', 'starting', 'running', 'uncertain', 'needs-evidence')
        OR (r.state = 'sending' AND (r.first_sent_at IS NOT NULL OR r.last_error IS NOT NULL))
    ), ranked_deliveries AS (
      SELECT *, row_number() OVER (PARTITION BY item_id ORDER BY (kind = 'delivery'), at DESC, task_id) AS mission_rank FROM delivery
    ), items AS (
      SELECT project_id, project, item_id, title, task_id, specialist, at, delivery_state, kind,
        CASE WHEN kind = 'delivery' THEN 'active' ELSE 'attention' END AS bucket,
        CASE WHEN kind = 'retry' THEN 1 ELSE 0 END AS priority
      FROM ranked_deliveries WHERE mission_rank = 1
      UNION ALL
      SELECT p.id,p.title,c.id,c.title,NULL,NULL,c.at,NULL,c.kind,'attention',
        CASE WHEN c.kind='blocker' THEN 0 ELSE 2 END
      FROM matching p JOIN (${flags}) c ON c.project_id=p.id
      UNION ALL
      SELECT p.id, p.title, p.id, CASE count(*) WHEN 1 THEN 'Review one private response'
        ELSE 'Review ' || count(*) || ' private responses' END, NULL, NULL,
        unixepoch(max(g.submitted_at), 'subsec') * 1000, NULL, 'guests', 'attention', 2
      FROM matching p JOIN guests g ON g.project_id = p.id AND g.aside = 0 GROUP BY p.id, p.title
      UNION ALL
      SELECT p.id, p.title, v.id, v.label, NULL, NULL, unixepoch(v.created_at, 'subsec') * 1000,
        NULL, 'revision', 'attention', 2
      FROM matching p JOIN revision v ON v.project_id = p.id LEFT JOIN review w ON w.revision_id = v.id
      WHERE w.revision_id IS NULL
      UNION ALL
      SELECT p.id, p.title, v.id, v.label, NULL, NULL, unixepoch(d.updated_at, 'subsec') * 1000,
        NULL, 'release-draft', 'attention', 2
      FROM matching p JOIN revision v ON v.project_id = p.id JOIN listing_draft d ON d.revision_id = v.id
      UNION ALL
      SELECT p.id, p.title, m.id, m.title, NULL, NULL, unixepoch(m.created_at, 'subsec') * 1000,
        NULL, 'draft', 'attention', 2
      FROM matching p JOIN mission m ON m.project_id = p.id
      WHERE m.state = 'draft' AND EXISTS(SELECT 1 FROM mission_task t WHERE t.mission_id = m.id)
    ), ranked AS (
      SELECT *, row_number() OVER (PARTITION BY bucket ORDER BY priority, at DESC, item_id, kind) AS work_rank FROM items
      WHERE $view = 'overview' OR bucket = $view
    )
    SELECT project_id, project, item_id, title, task_id, specialist, delivery_state, kind, bucket FROM ranked
    WHERE work_rank > $offset AND work_rank <= $through ORDER BY bucket, work_rank
  `).all({ $query: query, $format: format, $view: view, $offset: view === 'overview' ? 0 : offset,
    $through: view === 'overview' ? previewSize + 1 : offset + pageSize + 1 });

  const panel = (rows, limit) => ({ rows: rows.slice(0, limit), hasNext: rows.length > limit });
  const workLimit = view === 'overview' ? previewSize : pageSize;
  return { query, format, view, page, projects: panel(projectRows, pageSize),
    attention: panel(work.filter(row => row.bucket === 'attention'), workLimit),
    active: panel(work.filter(row => row.bucket === 'active'), workLimit) };
}
