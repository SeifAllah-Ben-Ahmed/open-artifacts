// A comment wakes an idle session of the Claude desktop app. Claude Code starts a plugin's monitor only in its terminal, so
// the plugin's background `Stop` hook (`asyncRewake`) waits there instead, and ends with exit code 2 once a message waits:
// Claude Code then starts a turn, whose `UserPromptSubmit` hook hands the message over.
//
// The commands are the ones in `plugins/claude-code/hooks/hooks.json`, run from source against a real daemon
// (`open-artifacts daemon run`) in a temporary OPEN_ARTIFACTS_HOME; the test stands in for Claude Code.
//
//  (a) A request from the page: the hook ends with 2 and names the artifact, and the next hook has the request.
//  (b) In the terminal, in `claude -p`, and in a session without artifacts, the hook ends at once with 0.
//  (c) The next `Stop` starts another: the one before it ends with 0, and only the new one wakes.
//  (d) The daemon restarts while the hook waits: a request sent after that still wakes the session.
//  (e) The app is killed: its hook ends too.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { api, readDaemon } from '@openartifactsai/harness-kit';
import { until } from './lib/http.mjs';
import { repoRoot, tmpDir } from './lib/target.mjs';

const T = { timeout: 60000 };
const CLI = path.join(repoRoot, 'packages', 'daemon', 'src', 'bin', 'open-artifacts.ts');
const { hooks } = JSON.parse(fs.readFileSync(path.join(repoRoot, 'plugins', 'claude-code', 'hooks', 'hooks.json'), 'utf8'));
/** The arguments after the launcher of the plugin's hooks of an event: the background ones, or the others. */
const commands = (event, background) => hooks[event].flatMap((entry) => entry.hooks).filter((hook) => !!hook.asyncRewake === background).map((hook) => hook.args.slice(1));

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createNetServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

describe('a comment wakes an idle session of the Claude desktop app', () => {
  const ctx = { children: [] };

  const start = async () => {
    const json = path.join(ctx.home, 'daemon.json');
    fs.rmSync(json, { force: true });
    ctx.daemon = spawn(process.execPath, [CLI, 'daemon', 'run', '--port', String(ctx.port)], { env: ctx.env, cwd: ctx.workspace, stdio: 'ignore' });
    ctx.exited = new Promise((resolve) => ctx.daemon.once('exit', resolve));
    assert.ok(await until(() => fs.existsSync(json), 30000), 'the daemon did not start');
    ctx.state = await readDaemon(ctx.home);
  };
  const stop = async () => {
    if (!ctx.daemon || ctx.daemon.exitCode !== null) return;
    ctx.daemon.kill('SIGTERM');
    await Promise.race([ctx.exited, new Promise((resolve) => setTimeout(resolve, 10000))]);
    if (ctx.daemon.exitCode === null) ctx.daemon.kill('SIGKILL');
  };
  /** Runs a hook as Claude Code does: its input on stdin. `ended` resolves with its exit code and output. */
  const run = (args, session, entrypoint = 'claude-desktop') => {
    const child = spawn(process.execPath, [CLI, ...args], { env: { ...ctx.env, CLAUDE_CODE_ENTRYPOINT: entrypoint }, cwd: ctx.workspace, stdio: ['pipe', 'pipe', 'pipe'] });
    ctx.children.push(child.pid);
    const out = { stdout: '', stderr: '' };
    for (const name of ['stdout', 'stderr']) child[name].on('data', (chunk) => (out[name] += chunk));
    child.stdin.end(JSON.stringify({ session_id: session, cwd: ctx.workspace, hook_event_name: args[1] }));
    return { child, ended: new Promise((resolve) => child.once('close', (code) => resolve({ code, ...out }))) };
  };
  const [handOver] = commands('UserPromptSubmit', false);
  const [stopHook] = commands('Stop', false);
  const [wake] = commands('Stop', true);
  /** The end of a turn: both `Stop` hooks at once, as Claude Code runs them. Resolves once the background one waits. */
  const endTurn = async (session) => {
    const before = waits(session);
    const background = run(wake, session);
    assert.equal((await run(stopHook, session).ended).stdout, '');
    assert.ok(await until(() => waits(session) > before || background.child.exitCode !== null, 15000), 'the hook did not start to wait');
    return background;
  };
  /** How often the daemon said a background hook of the session waits. */
  const waits = (session) => fs.readFileSync(path.join(ctx.home, 'logs', 'daemon.log'), 'utf8').split(`idle claude-code:${session}: a background hook waits`).length - 1;
  const ask = (id, text) => api(ctx.state, 'artifacts.ask', { id, text });
  const publish = async (session, title) => {
    const result = await api(ctx.state, 'tools.call', {
      name: 'Artifact',
      arguments: { action: 'publish', type_url: 'open-artifacts://type/note', title, open: 'never' },
      caller: { harness: 'claude-code', session, workspace: ctx.workspace },
    });
    assert.match(String(result.url), /^open-artifacts:\/\/artifact\/art_/, JSON.stringify(result.error));
    return result.url.split('/').pop();
  };

  before(async () => {
    ctx.home = tmpDir('rewake-home-');
    ctx.workspace = tmpDir('rewake-ws-');
    const type = path.join(ctx.home, 'types', 'note');
    fs.mkdirSync(type, { recursive: true });
    fs.writeFileSync(path.join(type, 'artifact-type.json'), JSON.stringify({ schema: 1, id: 'note', title: 'Note', server: { kind: 'static', entry: 'index.html' } }));
    fs.writeFileSync(path.join(type, 'index.html'), '<!doctype html><title>Note</title>');
    fs.writeFileSync(path.join(type, 'SKILL.md'), '---\nname: note\ndescription: A note.\n---\nWrite index.html.\n');
    ctx.port = await freePort();
    ctx.env = { ...process.env, OPEN_ARTIFACTS_HOME: ctx.home, OPEN_ARTIFACTS_APP_HOME: ctx.home };
    for (const name of ['CLAUDE_CODE_SESSION_ID', 'OPEN_ARTIFACTS_SESSION', 'OPEN_ARTIFACTS_HARNESS', 'ORCA_PANE_KEY']) delete ctx.env[name];
    await start();
  }, T);
  after(async () => {
    for (const pid of ctx.children) if (alive(pid)) process.kill(pid, 'SIGKILL');
    await stop();
  });

  it('(a) a request ends the waiting hook with exit code 2, and the turn it starts has the request', T, async () => {
    const id = await publish('desk-a', 'Trends');
    const hook = await endTurn('desk-a');
    const sent = await ask(id, 'Make the third figure hopeful');
    assert.deepEqual([sent.via, sent.nudged], ['inbox', true]);
    const { code, stdout, stderr } = await hook.ended;
    assert.equal(code, 2);
    assert.equal(stdout, '');
    assert.match(stderr, new RegExp(`^Open Artifacts: The person sent comments or requests from the artifact "Trends"\\. .*open-artifacts://artifact/${id}`));
    assert.doesNotMatch(stderr, /hopeful/, 'the notice says nothing a page wrote but the title');
    const turn = JSON.parse((await run(handOver, 'desk-a').ended).stdout);
    assert.equal(turn.hookSpecificOutput.hookEventName, 'UserPromptSubmit');
    assert.match(turn.hookSpecificOutput.additionalContext, /Make the third figure hopeful/);
  });

  it('(b) in the terminal, in claude -p and without artifacts the hook ends at once', T, async () => {
    await publish('desk-b', 'Quiet');
    const ends = await Promise.all([run(wake, 'desk-b', 'cli').ended, run(wake, 'desk-b', 'sdk-cli').ended, run(wake, 'desk-none').ended]);
    assert.deepEqual(ends, Array(3).fill({ code: 0, stdout: '', stderr: '' }));
  });

  it('(c) the hook of the next turn replaces the one that waits', T, async () => {
    const id = await publish('desk-c', 'Twice');
    const first = await endTurn('desk-c');
    const second = await endTurn('desk-c');
    assert.deepEqual(await first.ended, { code: 0, stdout: '', stderr: '' });
    await ask(id, 'Again');
    assert.equal((await second.ended).code, 2);
  });

  it('(d) a daemon that restarts while the hook waits still wakes the session', T, async () => {
    const id = await publish('desk-d', 'Restart');
    const hook = await endTurn('desk-d');
    const before = waits('desk-d');
    await stop();
    await start();
    assert.ok(await until(() => waits('desk-d') > before, 20000), 'the hook did not wait again');
    await ask(id, 'After the restart');
    assert.equal((await hook.ended).code, 2);
  });

  it('(e) the hook ends with the app that started it', T, async () => {
    await publish('desk-e', 'Closed');
    const before = waits('desk-e');
    const app = spawn(
      process.execPath,
      ['-e', `const c = require('node:child_process').spawn(process.execPath, process.argv.slice(1), { stdio: ['pipe', 'ignore', 'ignore'] }); c.stdin.end(JSON.stringify({ session_id: 'desk-e' })); console.log(c.pid); setInterval(() => {}, 1000);`, CLI, ...wake],
      { env: { ...ctx.env, CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' }, cwd: ctx.workspace, stdio: ['ignore', 'pipe', 'inherit'] },
    );
    ctx.children.push(app.pid);
    const pid = Number(await new Promise((resolve) => app.stdout.once('data', (chunk) => resolve(String(chunk)))));
    ctx.children.push(pid);
    assert.ok(await until(() => waits('desk-e') > before, 15000), 'the hook did not start to wait');
    app.kill('SIGKILL');
    assert.ok(await until(() => !alive(pid), 15000), 'the hook outlived the app');
  });
});
