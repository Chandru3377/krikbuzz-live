require('dotenv').config();
const express = require('express'), http = require('http'), path = require('path');
const { WebSocketServer } = require('ws');
const jwt = require('jsonwebtoken'), bcrypt = require('bcryptjs'), { randomUUID } = require('crypto');
const connect = require('./db'), ai = require('./ai'), game = require('./game');

const KEEP = 20000; // balls kept for replay, about 14 hours

async function start(port = process.env.PORT || 4000) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('Set JWT_SECRET in .env');
  const { data, save, prune, close } = await connect();
  const { users, balls, predictions, chat } = data;
  await prune((balls.at(-1)?.seq || 0) - KEEP);
  const fans = new Set();
  const broadcast = msg => { const s = JSON.stringify(msg); for (const ws of fans) if (ws.readyState === 1) ws.send(s); };
  const wire = ({ state, _id, id, ...b }) => ({ ...b, type: 'ball' });
  const since = n => balls.filter(b => b.seq > (Number(n) || 0)).map(wire);
  const current = () => balls.filter(b => b.gameId === balls.at(-1)?.gameId);

  const adminEmail = process.env.ADMIN_EMAIL?.toLowerCase();
  if (adminEmail && process.env.ADMIN_PASSWORD && !users.some(u => u.email === adminEmail)) {
    const admin = { id: randomUUID(), email: adminEmail, name: 'Admin', role: 'admin', hash: await bcrypt.hash(process.env.ADMIN_PASSWORD, 10) };
    users.push(admin); await save('users', admin);
  }

  function score(ball) {
    const runs = balls.filter(b => b.gameId === ball.gameId && b.innings === ball.innings && b.over === ball.over)
      .reduce((n, b) => n + b.total, 0);
    for (const p of predictions) if (p.gameId === ball.gameId && p.innings === ball.innings && p.over === ball.over) {
      p.points = game.points(p.bucket, runs); save('predictions', p);
    }
    broadcast({ type: 'leaderboard' });
  }
  let busy = false;
  async function tick() {
    if (busy) return balls.at(-1);
    busy = true;
    try {
      const ball = game.nextBall(balls.at(-1));
      ball.id = `ball-${ball.seq}`;
      await save('balls', ball);
      balls.push(ball);
      if (balls.length > KEEP) balls.shift();
      if (ball.seq % 500 === 0) prune(ball.seq - KEEP);
      broadcast(wire(ball));
      if (ball.overEnd) score(ball);
      ai.commentary(ball).then(text => { // runs after the ball is already sent
        ball.commentary = text; save('balls', ball);
        broadcast({ type: 'commentary', ballSeq: ball.seq, text });
      });
      return ball;
    } finally { busy = false; }
  }

  const app = express();
  app.use(express.json({ limit: '10kb' }), express.static(path.join(__dirname, '../public')));
  const fail = (res, code, error) => res.status(code).json({ error });
  const session = u => {
    const user = { id: u.id, email: u.email, name: u.name, role: u.role };
    return { token: jwt.sign(user, secret, { expiresIn: '7d' }), user };
  };
  const auth = (req, res, next) => {
    try { req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), secret); next(); }
    catch { fail(res, 401, 'Log in first'); }
  };
  const match = (req, res, next) => (req.params.id === 'demo' ? next() : fail(res, 404, 'Match not found'));

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
  app.post('/api/auth/signup', async (req, res) => {
    const { email, password, name } = req.body || {};
    if (![email, password, name].every(v => typeof v === 'string' && v.trim()) || !email.includes('@') || password.length < 6)
      return fail(res, 400, 'Enter a name, a valid email and a password of 6+ characters');
    const clean = email.trim().toLowerCase(), hash = await bcrypt.hash(password, 10);
    if (clean === adminEmail || users.some(u => u.email === clean)) return fail(res, 409, 'Email already registered');
    const user = { id: randomUUID(), email: clean, name: name.trim().slice(0, 30), role: 'fan', hash };
    users.push(user); await save('users', user);
    res.status(201).json(session(user));
  });
  app.post('/api/auth/login', async (req, res) => {
    const { email, password } = req.body || {};
    const user = users.find(u => u.email === String(email).trim().toLowerCase());
    if (!user || !(await bcrypt.compare(String(password), user.hash))) return fail(res, 401, 'Wrong email or password');
    res.json(session(user));
  });
  app.get('/api/matches', (req, res) => res.json({ matches: [{ id: 'demo', title: 'India vs Australia', status: 'live', lastSeq: balls.at(-1)?.seq || 0 }] }));
  app.get('/api/matches/:id/balls', match, (req, res) => res.json({ balls: since(req.query.since) }));

  app.post('/api/matches/:id/predictions', auth, match, async (req, res) => {
    const { innings, over, bucket } = req.body || {};
    if (![1, 2].includes(innings) || !Number.isInteger(over) || over < 1 || over > game.OVERS || !game.BUCKETS.includes(bucket))
      return fail(res, 400, 'Send innings, over and bucket (0-5, 6-10 or 11+)');
    const open = game.nextOver(balls.at(-1)), { gameId } = open;
    if (innings !== open.innings || over !== open.over)
      return fail(res, 409, `Only innings ${open.innings}, over ${open.over} is open`);
    const id = [gameId, innings, over, req.user.id].join(':');
    if (predictions.some(p => p.id === id)) return fail(res, 409, 'You already predicted this over');
    const p = { id, gameId, innings, over, bucket, userId: req.user.id, name: req.user.name, points: null };
    predictions.push(p); await save('predictions', p);
    res.status(201).json({ prediction: p });
  });
  app.get('/api/matches/:id/leaderboard', match, (req, res) => {
    const table = {};
    for (const p of predictions) {
      table[p.userId] ??= { name: p.name, points: 0 };
      table[p.userId].points += p.points || 0;
    }
    res.json({ leaderboard: Object.values(table).sort((a, b) => b.points - a.points).slice(0, 20) });
  });

  const recent = new Map();
  app.post('/api/matches/:id/chat', auth, match, async (req, res) => {
    const text = String(req.body?.text || '').trim();
    if (!text || text.length > 200) return fail(res, 400, 'Write 1 to 200 characters');
    const now = Date.now(), times = (recent.get(req.user.id) || []).filter(t => now - t < 10000);
    if (times.length >= 5) return fail(res, 429, 'Slow down: 5 messages per 10 seconds');
    recent.set(req.user.id, [...times, now]);
    if (await ai.isAbusive(text)) return fail(res, 422, 'Message blocked by moderation');
    const message = { id: randomUUID(), name: req.user.name, text, at: now };
    chat.push(message); if (chat.length > 100) chat.shift();
    await save('chat', message);
    broadcast({ type: 'chat', ...message });
    res.status(201).json({ message });
  });
  app.post('/api/matches/:id/ask', auth, match, async (req, res) => {
    const question = String(req.body?.question || '').trim().slice(0, 200);
    if (!question) return fail(res, 400, 'Type a question');
    res.json({ answer: await ai.ask(question, current()) });
  });
  app.post('/api/matches/:id/simulate', auth, match, async (req, res) => {
    if (req.user.role !== 'admin') return fail(res, 403, 'Admins only');
    res.json({ ball: wire(await tick()) });
  });
  app.use((err, req, res, next) => { console.error(err.message); fail(res, err.status || 500, 'Request failed'); });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws, req) => {
    const q = new URL(req.url, 'http://x').searchParams;
    if (q.get('matchId') !== 'demo') return ws.close(1008, 'Match not found');
    // No await here: replay and subscribe happen together, so no ball is missed or reordered.
    for (const b of since(q.get('since'))) ws.send(JSON.stringify(b));
    for (const m of chat.slice(-20)) ws.send(JSON.stringify({ type: 'chat', ...m }));
    fans.add(ws);
    ws.on('close', () => fans.delete(ws));
    ws.on('error', () => fans.delete(ws));
  });
  const timer = setInterval(() => tick().catch(e => console.error(e.message)), Number(process.env.BALL_MS) || 2500);
  await new Promise(r => server.listen(port, r));
  console.log(`Krikbuzz on http://localhost:${server.address().port}`);
  const stop = async () => { clearInterval(timer); for (const ws of wss.clients) ws.terminate(); wss.close(); server.close(); await close?.(); };
  return { port: server.address().port, stop };
}
module.exports = start;
if (require.main === module) start().catch(e => { console.error(e.message); process.exit(1); });
