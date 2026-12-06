import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { godotJobSchema } from '../src/godot-jobs.mjs';
import { createGodotRunner } from '../src/godot-runner.mjs';
import { createProductionRunner } from '../src/production-runner.mjs';
import { createMissionWorker } from '../src/mission-worker.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

const fields = { title: 'Weather Signal', media: 'game', creator: 'GameBrain', description: 'Restore the relay.' };
const goal = { title: 'Check the station', goal: 'Verify the project smoke test.' };
const testTask = { agentId: 'gamebrain-godot', action: 'test', specialist: 'QA', instructions: 'Run the project smoke test.' };

test('Godot job receipts survive migration and stale jobs stay interrupted', async t => {
  const root = await mkdtemp(join(tmpdir(), 'gamebrain-godot-jobs-'));
  const filename = join(root, 'studio.sqlite');
  let store = openStudio(filename);
  t.after(async () => {
    store?.close();
    await rm(root, { recursive: true });
  });
  const project = store.createProject(fields);
  const mission = store.missions.create(project, goal);
  store.missions.addTask(project, mission, testTask);
  store.missions.addTask(project, mission, { ...testTask, action: 'build' });
  const [smoke, build] = store.missions.details(project, mission).tasks;
  const first = { id: 'a'.repeat(64), taskId: smoke.id, workspace: root, action: 'test' };
  const second = { id: 'b'.repeat(64), taskId: build.id, workspace: root, action: 'build' };
  const at = 1_000_000;
  let jobs = store.godotJobs;
  jobs.enqueue(first, at);
  const claim = jobs.claim(first.id, at);
  assert.equal(jobs.enqueue(first, at).status, 'running');
  assert.throws(() => jobs.enqueue({ ...first, workspace: join(root, 'other') }, at), /no longer matches/u);
  jobs.enqueue(second, at);
  assert.equal(jobs.claim(second.id, at), null);
  jobs.renew(first.id, claim.token, at + 30_000);
  store.close();
  store = undefined;
  const legacy = new DatabaseSync(filename);
  try {
    legacy.exec(godotJobSchema);
    legacy.exec(`
      INSERT INTO godot_job SELECT id, task_id, workspace, action, status, token, lease_until,
        answer, output_directory, manifest_hash, created_at FROM local_job WHERE provider = 'godot';
      ALTER TABLE revision_preview DROP COLUMN hosted;
      ALTER TABLE revision DROP COLUMN web_download;
      ALTER TABLE revision DROP COLUMN release_details;
      DROP TABLE creator_follow;
      DROP TABLE creator_profile;
      DROP TABLE feedback_detail;
      DROP TABLE release_marketing_media;
      DROP TABLE release_activity_seen;
      DROP TABLE release_activity_daily;
      DROP TABLE launch_placement;
      DROP TABLE brief_tool_search_plan;
      DROP TABLE automatic_tool_search_scope;
      DROP TABLE project_tool_search;
      DROP TABLE specialist_model;
      DROP TRIGGER automatic_council_after_revision;
      DROP TABLE automatic_council_intake;
      DROP TABLE automatic_council_scope;
      DROP TABLE storyboard_cut;
      DROP TABLE storyboard_version;
      DROP TABLE storyboard;
      DROP TABLE game_design_version;
      DROP TABLE revision_cover;
      DROP TABLE art_replacement;
      DROP TABLE art_decision;
      DROP TABLE release_rating;
      DROP TABLE feedback_update;
      DROP TABLE feedback_followup;
      DROP TABLE project_follow;
      DROP TABLE project_announcement;
      DROP TABLE release_campaign;
      DROP TABLE library_flow;
      DROP TABLE workbench_desktop_finding;
      DROP TABLE release_target;
      DROP TABLE release_destination_seen;
      DROP TABLE release_destination_daily;
      DROP TABLE release_restore;
      DROP TABLE workbench_browser_finding;
      DROP TABLE release_apple_check;
      DROP TABLE release_play_check;
      DROP TABLE steam_install_check;
      DROP TABLE content_audio_cue;
      DROP TABLE revision_characters;
      DROP TABLE project_character;
      DROP TABLE content_playable_film;
      DROP TABLE spotlight_result;
      DROP TABLE spotlight_vote;
      DROP TABLE spotlight_entry;
      DROP TABLE spotlight_round;
      DROP INDEX release_revision_publication;
      DROP TABLE release_moderation_decision;
      DROP TABLE community_release_report;
      DROP TABLE community_vote;
      DROP TABLE community_session;
      DROP TABLE community_account;
      DROP TABLE revision_caption;
      DROP TABLE content_caption;
      DROP TABLE library_handoff;
      DROP TABLE content_narration;
      DROP TABLE library_render;
      DROP TABLE workbench_retest;
      DROP TABLE workbench_mission;
      DROP TABLE workbench_finding;
      DROP TABLE revision_council;
      DROP TABLE revision_comparison;
      DROP TABLE library_gameplay;
      DROP TABLE specialist_guide;
      DROP TABLE specialist_message;
      DROP TABLE mission_proposal_draft;
      DROP TABLE content_clip;
      DROP TABLE content_cut;
      DROP TABLE project_library_version;
      DROP TABLE library_version;
      DROP TABLE library_asset;
      DROP TABLE revision_editor_test;
      DROP TABLE local_job;
      ALTER TABLE mission_task DROP COLUMN input;
    `);
  } finally {
    legacy.close();
  }
  store = openStudio(filename);
  jobs = store.godotJobs;
  assert.deepEqual(jobs.status(second.id, at + 120_000).input, {});
  assert.equal(jobs.status(first.id, at + 120_000).status, 'running');
  assert.equal(jobs.status(first.id, at + 150_000).status, 'interrupted');
  jobs.finish(first.id, claim.token, { status: 'completed', answer: 'Late process result' }, at + 150_001);
  assert.equal(jobs.enqueue(first, at + 150_002).status, 'interrupted');
  assert.equal(jobs.claim(second.id, at + 150_002).status, 'running');
});

test('selects the local Godot specialist without OpenBot and keeps failed checks visible', async t => {
  const workspace = await realpath(await mkdtemp(join(tmpdir(), 'gamebrain-godot-runner-')));
  const store = openStudio(':memory:');
  let providerCalls = 0;
  let at = Date.now();
  const godot = createGodotRunner({ jobs: store.godotJobs, outputRoot: join(workspace, 'unused'), clock: () => at });
  const runner = createProductionRunner({ godot, openBot: {
    async listAgents() { throw new Error('OpenBot is absent'); },
    async queue() { providerCalls++; throw new Error('Unexpected dispatch'); }
  } });
  const server = createStudioServer({ store, runner, accessKey: 'godot-test-local-studio-key' });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await runner.stop();
    store.close();
    await rm(workspace, { recursive: true });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  function send(path, fields) {
    return fetch(origin + path, { method: fields ? 'POST' : 'GET', body: fields && new URLSearchParams(fields),
      headers: { Cookie: cookie, Origin: origin }, redirect: 'manual' });
  }
  const login = await send('/studio/sign-in', { key: 'godot-test-local-studio-key' });
  cookie = login.headers.get('set-cookie').split(';')[0];
  const projectId = store.createProject(fields);
  const index = `/studio/projects/${projectId}/missions`;
  assert.match(await (await send(`${index}?agents=1`)).text(), /Local Godot worker \(gamebrain-godot\)/u);
  const mission = (await send(index, goal)).headers.get('location');
  const missionId = mission.split('/').at(-1);
  assert.equal((await send(`${index}/scope`, { workspace, mode: 'mission', agents: testTask.agentId, 'allow-test': 'yes' })).status, 303);
  assert.equal((await send(`${mission}/tasks`, { ...testTask, action: 'improve' })).status, 400);
  assert.equal((await send(`${mission}/tasks`, testTask)).status, 303);
  const worker = createMissionWorker({ missions: store.missions, runner, clock: () => at });
  assert.equal(await worker.tick(), false);
  assert.equal((await send(`${mission}/authorize`, { mode: 'mission', reviewed: store.missions.details(projectId, missionId).reviewKey })).status, 303);
  assert.equal(await worker.tick(), true);
  await runner.stop();
  at += 4000;
  assert.equal(await worker.tick(), true);
  assert.equal(providerCalls, 0);
  const failed = store.missions.details(projectId, missionId);
  assert.equal(failed.complete, false);
  assert.equal(failed.tasks[0].run_state, 'failed');
  assert.match(failed.tasks[0].answer, /Add a gamebrain-godot.json/u);
  assert.deepEqual(store.godotJobs.builds(projectId), []);
});
