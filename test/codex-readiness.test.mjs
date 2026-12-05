import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { inspectCodexWorkspace } from '../src/inspect-codex.mjs';
import { JsonLineDecoder } from '../src/openbot-source/json-lines.mjs';

const server = `
  import assert from 'node:assert/strict';
  import { createInterface } from 'node:readline';
  const lines = createInterface({ input: process.stdin });
  const scenario = process.argv[1];
  let stage = 0;

  for await (const line of lines) {
    const message = JSON.parse(line);
    stage++;
    if (stage === 1) {
      assert.equal(message.method, 'initialize');
      assert.equal(message.params.clientInfo.name, 'gamebrain');
      console.log(JSON.stringify({ id: message.id, result: {} }));
    } else if (stage === 2) {
      assert.deepEqual(message, { method: 'initialized' });
    } else {
      assert.equal(stage, 3);
      assert.equal(message.method, 'thread/start');
      assert.deepEqual(message.params, {
        cwd: process.cwd(), ephemeral: true, sandbox: 'read-only', approvalPolicy: 'never'
      });
      const response = { id: message.id, result: {
        cwd: process.cwd(), thread: { ephemeral: true }, approvalPolicy: 'never',
        sandbox: { type: 'readOnly', networkAccess: scenario === 'open-network' }
      } };
      if (scenario === 'unexpected-request') {
        const request = { id: 50, method: 'item/commandExecution/requestApproval' };
        process.stdout.write(JSON.stringify(response) + '\\n' + JSON.stringify(request) + '\\n');
      } else {
        console.log(JSON.stringify(response));
      }
    }
  }
`;

test('opens an ephemeral Codex thread through stdio and closes without sending a turn', async t => {
  const workspace = await mkdtemp(join(tmpdir(), 'gamebrain codex test-'));
  t.after(() => rm(workspace, { recursive: true, force: true }));

  await assert.deepEqual(await inspectCodexWorkspace(workspace, {
    executable: process.execPath, args: ['--input-type=module', '-e', server, 'read-only']
  }), {
    provider: 'codex', transport: 'stdio', host: process.platform, workspace: await realpath(workspace),
    thread: 'ephemeral', sandbox: 'read-only', commandNetworkAccess: false, approvalPolicy: 'never'
  });

  await assert.rejects(inspectCodexWorkspace(workspace, {
    executable: process.execPath, args: ['--input-type=module', '-e', server, 'open-network']
  }), /did not confirm.*read-only readiness settings/);

  await assert.rejects(inspectCodexWorkspace(workspace, {
    executable: process.execPath, args: ['--input-type=module', '-e', server, 'unexpected-request']
  }), /unexpected protocol message or action request/);
});

test('decodes split UTF-8 and a final response without a newline', () => {
  const decoder = new JsonLineDecoder();
  const line = Buffer.from('{"method":"notice","params":"café"}\r\n{"id":1,"result":{}}');
  const boundary = line.indexOf(0xc3) + 1;
  assert.deepEqual(decoder.push(line.subarray(0, boundary)), []);
  assert.deepEqual(decoder.push(line.subarray(boundary)), [{ method: 'notice', params: 'café' }]);
  assert.deepEqual(decoder.end(), [{ id: 1, result: {} }]);
});
