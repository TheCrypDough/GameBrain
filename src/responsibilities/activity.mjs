// Use exactly the same comparisons on the mission page, the Studio inbox
// and the floor. Nothing outside Studio runs when a check becomes due.
export const signalSql=`CASE json_extract(r.contract,'$.trigger')
  WHEN 'revision' THEN coalesce((SELECT v.id FROM revision v WHERE v.project_id=m.project_id
    ORDER BY v.rowid DESC LIMIT 1),'none')
  WHEN 'handoff' THEN json_array(m.state,m.ready_at,s.active,(
    SELECT json_group_array(json_array(t.id,w.state,w.updated_at,w.attention_count) ORDER BY t.position)
      FROM mission_task t LEFT JOIN mission_run w ON w.task_id=t.id WHERE t.mission_id=m.id
  ))
  ELSE '' END`;

export const flags=`SELECT m.id,m.project_id,m.title,r.updated AS at,
  CASE WHEN r.blocker IS NOT NULL THEN 'blocker'
    WHEN r.expires<=unixepoch('subsec')*1000 THEN 'expired-check'
    ELSE 'due' END AS kind
  FROM crew_responsibility r JOIN mission m ON m.id=r.mission_id
  LEFT JOIN execution_scope s ON s.id=m.scope_id
  LEFT JOIN crew_check e ON e.mission_id=r.mission_id AND e.serial=r.checked
  WHERE r.state<>'finished' AND (
    r.blocker IS NOT NULL OR (r.state='active' AND r.contract ->> '$.notices'='each' AND (
      e.at IS NULL OR r.expires<=unixepoch('subsec')*1000 OR
      CASE r.contract ->> '$.trigger'
        WHEN 'daily' THEN e.at+86400000<=unixepoch('subsec')*1000
        WHEN 'weekly' THEN e.at+604800000<=unixepoch('subsec')*1000
        ELSE e.record ->> '$.signal' <> (${signalSql}) END
    ))
  )`;
