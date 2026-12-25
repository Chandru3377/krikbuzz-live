const test = require('node:test'), assert = require('node:assert');
Object.assign(process.env, { JWT_SECRET: 'test', BALL_MS: '200', MONGODB_URI: '', GROQ_API_KEY: '', ADMIN_EMAIL: 'a@x.com', ADMIN_PASSWORD: 'secret123' });
const WebSocket = require('ws'), start = require('../src/server'), game = require('../src/game');

test('scoring and legal balls', () => {
  assert.equal(game.points('11+', 14), 10);
  assert.equal(game.points('6-10', 14), 3);
  assert.equal(game.points('0-5', 14), 0);
  const wide = game.nextBall(null, () => 0.01);
  assert.equal(wide.overs, '0.0'); assert.equal(wide.score, 1);
});

test('API contract and 50-client realtime replay', async () => {
  const app = await start(0), base = `http://localhost:${app.port}`;
  const post = (url, body, token) => fetch(base + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  const openOver = async () => {
    const { balls } = await (await fetch(base + '/api/matches/demo/balls')).json();
    return game.nextOver(balls.at(-1)).over;
  };
  try {
    assert.deepEqual(await (await fetch(base + '/api/health')).json(), { status: 'ok' });
    const { token } = await (await post('/api/auth/signup', { email: 'f@x.com', password: 'secret123', name: 'Fan' })).json();
    assert.equal((await post('/api/matches/demo/simulate', {}, token)).status, 403);
    assert.equal((await post('/api/matches/demo/predictions', { innings: 1, over: await openOver(), bucket: '6-10' }, token)).status, 201);
    assert.equal((await post('/api/matches/demo/predictions', { innings: 1, over: 4, bucket: '0-5' }, token)).status, 409);
    assert.equal((await post('/api/matches/demo/chat', { text: 'you idiot' }, token)).status, 422);
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await post('/api/matches/demo/chat', { text: 'go' }, token)).status);
    assert.equal(codes.at(-1), 429);
    const answer = await (await post('/api/matches/demo/ask', { question: 'Will it rain?' }, token)).json();
    assert.match(answer.answer, /can't answer/);
    await new Promise(r => setTimeout(r, 700));
    const results = await Promise.all(Array.from({ length: 50 }, () => new Promise(resolve => {
      const ws = new WebSocket(`ws://localhost:${app.port}/ws?matchId=demo&since=1`), seqs = [];
      ws.on('message', d => {
        const m = JSON.parse(d);
        if (m.type === 'ball') seqs.push(m.seq);
        if (seqs.length === 6) { ws.close(); resolve(seqs); }
      });
    })));
    for (const seqs of results) assert.deepEqual(seqs, [2, 3, 4, 5, 6, 7]);
  } finally { await app.stop(); }
});

test('next over and player questions', async () => {
  assert.deepEqual(game.nextOver({ gameId: 1, innings: 2, over: 5 }), { gameId: 2, innings: 1, over: 1 });
  const { ask } = require('../src/ai'), balls = [{ batter: 'Kohli', bowler: 'Starc', runs: 4 }];
  assert.match(await ask('How many runs has Kohli scored?', balls), /4 runs from 1 balls/);
  assert.match(await ask('How many runs will Kohli score?', balls), /only give/);
});

test('target and result', () => {
  let ball = game.nextBall(null, () => 0.5);
  while (!(ball.innings === 2 && ball.inningsEnd)) ball = game.nextBall(ball);
  assert.ok(ball.target > 0);
  assert.match(ball.result, /won by|tied/);
});
