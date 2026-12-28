import { required, StudioError } from './studio-fields.mjs';

export const gameDesignSchema = `
  CREATE TABLE game_design_version (
    project_id TEXT NOT NULL REFERENCES project(id),
    version INTEGER NOT NULL CHECK(version > 0),
    content TEXT NOT NULL CHECK(json_valid(content)),
    created_at TEXT NOT NULL,
    PRIMARY KEY(project_id, version)
  ) WITHOUT ROWID, STRICT;
  PRAGMA user_version = 54;
`;

export const gameDesignLenses = {
  shooter: 'First-person shooter', life: '3D life simulation', rpg: 'RPG', mmorpg: 'MMORPG', sidescroller: 'Sidescroller',
  stealth: 'Stealth action', voxel: 'Voxel', puzzle: 'Puzzle', adventure: 'Adventure', strategy: 'Strategy',
  racing: 'Racing', sandbox: 'Sandbox', horror: 'Horror'
};

export const gameDesignFields = [
  { key: 'fantasy', label: 'Player fantasy', max: 400, required: true, hint: 'Who is the player and what experience should they have?' },
  { key: 'loop', label: 'Core gameplay loop', max: 550, required: true, hint: 'What does the player do, what changes and why do they repeat it?' },
  { key: 'controls', label: 'Controls and feedback', max: 360, hint: 'Describe the player inputs and what makes the results readable.' },
  { key: 'systems', label: 'Mechanics and progression', max: 550, hint: 'Describe the rules, rewards, crafting or shared systems that matter.' },
  { key: 'world', label: 'World, levels and presentation', max: 440, hint: 'Describe the location, encounters, story or audiovisual direction for this slice.' },
  { key: 'scope', label: 'First playable slice', max: 370, hint: 'Name what the team should build first and what can wait.' },
  { key: 'playtest', label: 'Playtest acceptance', max: 550, required: true, hint: 'Name the actions and visible results that would demonstrate success.' }
];

function record(row) {
  return row ? { version: row.version, created_at: row.created_at, design: JSON.parse(row.content) } : null;
}

export function gameDesignMarkdown(project, { version, design }) {
  const lenses = design.lenses.map(id => gameDesignLenses[id]).join(', ');
  const sections = gameDesignFields.filter(({ key }) => design[key]).map(({ key, label }) => `## ${label}\n\n${design[key]}`);
  return [`# ${project.title.replace(/[\r\n]+/gu, ' ')} · Game Design Document`, `Version ${version}`,
    ...(lenses ? [`Design lenses · ${lenses}`] : []), ...sections].join('\n\n') + '\n';
}

export function createGameDesignStore(db, write, project) {
  function game(projectId) {
    const item = project(projectId);
    if (item.media !== 'game') throw new StudioError('A Game Design Document belongs to a game project.', 404);
    return item;
  }

  function latest(projectId) {
    return record(db.prepare('SELECT * FROM game_design_version WHERE project_id = ? ORDER BY version DESC LIMIT 1').get(projectId));
  }

  function get(projectId, version) {
    const item = record(db.prepare('SELECT * FROM game_design_version WHERE project_id = ? AND version = ?').get(projectId, version));
    if (!item) throw new StudioError('Game design version not found in this project.', 404);
    return item;
  }

  return {
    latest,
    get,
    page(projectId, version) {
      game(projectId);
      const current = latest(projectId);
      return { current, selected: version === undefined ? current : get(projectId, version) };
    },
    save(projectId, fields) {
      const design = { lenses: Object.keys(gameDesignLenses).filter(id => fields[`lens-${id}`] === 'yes') };
      for (const { key, label, max, required: mustEnter } of gameDesignFields) {
        if (mustEnter || fields[key]?.trim()) design[key] = required(fields[key], label, max);
      }
      const content = JSON.stringify(design);
      const commit = () => {
        game(projectId);
        const current = latest(projectId);
        if (current && JSON.stringify(current.design) === content) return current.version;
        const version = current?.version ?? 0;
        if (fields.previous !== String(version)) throw new StudioError('The game design changed. Reopen its latest version before saving.', 409);
        db.prepare('INSERT INTO game_design_version VALUES (?, ?, ?, ?)').run(projectId, version + 1, content, new Date().toISOString());
        return version + 1;
      };
      return db.isTransaction ? commit() : write(commit);
    }
  };
}
