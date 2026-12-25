const $ = s => document.querySelector(s), api = '/api/matches/demo';
const page = location.pathname.split('/').pop() || 'index.html';
let token = localStorage.getItem('token'), balls = [], picked = 0;
try { balls = JSON.parse(localStorage.getItem('balls')) || []; } catch {}

document.body.insertAdjacentHTML('afterbegin', `<header><span class="logo">🏏 Krikbuzz Live</span><button id="account"></button><nav>${
  [['index.html', 'Live'], ['predict.html', 'Predict'], ['stats.html', 'Scorecard'], ['chat.html', 'Fan zone']]
    .map(([u, t]) => `<a href="${u}" ${u === page ? 'aria-current="page"' : ''}>${t}</a>`).join('')}</nav></header>`);
document.body.insertAdjacentHTML('beforeend', `<div id="msg" role="alert"></div><dialog id="login" aria-label="Log in or sign up"><form id="auth"><h2>Join the crowd</h2>
<input name="name" placeholder="Name (sign up only)" aria-label="Name"><input name="email" type="email" placeholder="Email" aria-label="Email" required>
<input name="password" type="password" minlength="6" placeholder="Password" aria-label="Password" required>
<div class="row"><button value="login">Log in</button><button value="signup">Sign up</button><button type="button" id="close">Close</button></div><p id="autherr" role="alert"></p></form></dialog>`);

let timer;
function say(t) { $('#msg').textContent = t || ''; clearTimeout(timer); timer = setTimeout(() => $('#msg').textContent = '', 4000); }
const account = () => $('#account').textContent = token ? 'Log out' : 'Log in';
function setToken(t) { token = t; t ? localStorage.setItem('token', t) : localStorage.removeItem('token'); account(); }
account();
$('#account').onclick = () => token ? setToken(null) : $('#login').showModal();
$('#close').onclick = () => $('#login').close();
async function call(url, body) {
  if (!token) return $('#login').showModal();
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
    const json = await res.json();
    if (res.status === 401) setToken(null);
    if (!res.ok) throw new Error(json.error);
    return json;
  } catch (e) { say(e.message); }
}
$('#auth').onsubmit = async e => {
  e.preventDefault();
  const res = await fetch('/api/auth/' + (e.submitter.value || 'login'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(e.target))) });
  const d = await res.json();
  if (!res.ok) return $('#autherr').textContent = d.error;
  setToken(d.token); $('#login').close();
};

function el(tag, text, cls) { const n = document.createElement(tag); n.textContent = text ?? ''; if (cls) n.className = cls; return n; }
const mark = b => b.wicket ? 'W' : b.extra ? (b.extra === 'wide' ? 'Wd' : 'Nb') : String(b.runs);
const dot = b => el('span', mark(b), 'dot' + (b.wicket ? ' w' : b.runs === 4 ? ' r4' : b.runs === 6 ? ' r6' : ''));
const sum = (list, f) => list.reduce((n, b) => n + f(b), 0);
const groups = (list, key) => list.reduce((m, b) => (m.set(b[key], [...(m.get(b[key]) || []), b]), m), new Map());
function table(id, head, rows) {
  $(id).replaceChildren(...[head, ...rows].map((r, i) => { const tr = el('tr'); tr.append(...r.map(c => el(i ? 'td' : 'th', c))); return tr; }));
}
function nextOver() {
  const b = balls.at(-1);
  if (!b || (b.inningsEnd && b.innings === 2)) return { innings: 1, over: 1 };
  if (b.inningsEnd || b.over === 5) return b.innings === 1 ? { innings: 2, over: 1 } : null;
  return { innings: b.innings, over: b.over + 1 };
}
function render() {
  const b = balls.at(-1); if (!b) return;
  const game = balls.filter(x => x.gameId === b.gameId), inn = game.filter(x => x.innings === b.innings);
  if (page === 'index.html') {
    $('#team').textContent = `${b.team} batting, innings ${b.innings}`;
    $('#score').textContent = `${b.score}/${b.wickets}`;
    const chase = b.result || (b.target ? `Target ${b.target}. Need ${b.target - b.score} from ${b.ballsLeft} balls` : '');
    $('#meta').textContent = `${b.overs} overs, run rate ${b.runRate}${chase ? '. ' + chase : ''}`;
    $('#thisover').replaceChildren(...inn.filter(x => x.over === b.over).map(dot));
    const mine = inn.filter(x => x.batter === b.batter);
    $('#batnow').textContent = `${b.batter} ${sum(mine, x => x.runs)} (${mine.filter(x => x.extra !== 'wide').length})`;
    const bowled = inn.filter(x => x.bowler === b.bowler);
    $('#bowlnow').textContent = `${b.bowler} ${bowled.filter(x => x.wicket).length}/${sum(bowled, x => x.total)}`;
    $('#feed').replaceChildren(...game.slice(-30).reverse().map(x => {
      const item = el('li'); item.append(dot(x), `${x.over - 1}.${x.ball} ${x.batter}`, el('small', x.commentary)); return item;
    }));
  }
  if (page === 'predict.html') {
    const n = nextOver();
    $('#predtitle').textContent = n ? `Innings ${n.innings}, over ${n.over}` : 'Reopens next match';
  }
  if (page === 'stats.html') {
    if (!$('#innings')) {
      $('main').insertAdjacentHTML('afterbegin', '<div id="innings" class="row"><button value="1">1st innings</button><button value="2">2nd innings</button></div><section><h2 id="summary"></h2></section>');
      $('#innings').onclick = e => { if (e.target.value) { picked = +e.target.value; render(); } };
    }
    const shown = picked || b.innings, inn = game.filter(x => x.innings === shown), end = inn.at(-1);
    for (const btn of $('#innings').children) btn.setAttribute('aria-pressed', +btn.value === shown);
    $('#summary').textContent = end ? `${end.team} ${end.score}/${end.wickets} (${end.overs} overs). ${b.result || (b.target ? 'Target ' + b.target : '')}` : 'This innings has not started';
    const overs = [...groups(inn, 'over')].map(([o, l]) => [o, sum(l, x => x.total)]);
    const max = Math.max(1, ...overs.map(o => o[1]));
    $('#chart').replaceChildren(...overs.map(([o, r]) => { const bar = el('div', `${r} (ov ${o})`); bar.style.height = r / max * 100 + '%'; return bar; }));
    table('#bat', ['Batter', 'R', 'B', '4s', '6s'], [...groups(inn, 'batter')].map(([n, l]) =>
      [n, sum(l, x => x.runs), l.filter(x => x.extra !== 'wide').length, l.filter(x => x.runs === 4).length, l.filter(x => x.runs === 6).length]));
    table('#bowl', ['Bowler', 'Balls', 'R', 'W'], [...groups(inn, 'bowler')].map(([n, l]) =>
      [n, l.filter(x => !x.extra).length, sum(l, x => x.total), l.filter(x => x.wicket).length]));
    const top = [...groups(inn, 'batter'), ['No batter yet', []]].map(([n, l]) => [n, sum(l, x => x.runs)]).sort((a, c) => c[1] - a[1])[0];
    $('#high').replaceChildren(...[`Top scorer: ${top[0]}, ${top[1]} runs`, `Best over: ${max} runs`,
      `Boundaries: ${inn.filter(x => x.runs === 4).length} fours, ${inn.filter(x => x.runs === 6).length} sixes`].map(t => el('li', t)));
  }
}
const keep = () => localStorage.setItem('balls', JSON.stringify(balls = balls.slice(-150)));
async function leaders() {
  if (page !== 'predict.html') return;
  const { leaderboard } = await (await fetch(api + '/leaderboard')).json();
  if (leaderboard.length) $('#leaders').replaceChildren(...leaderboard.map(p => el('li', `${p.name}: ${p.points} points`)));
}
function connect() {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=demo&since=${balls.at(-1)?.seq || 0}`);
  ws.onopen = () => $('#chat')?.replaceChildren();
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.type === 'ball' && m.seq > (balls.at(-1)?.seq || 0)) {
      balls.push(m); keep(); render();
      if (m.wicket && window.Notification?.permission === 'granted') navigator.serviceWorker?.ready.then(r => r.showNotification('Wicket!', { body: `${m.batter} is out. ${m.score}/${m.wickets}` }));
    }
    if (m.type === 'commentary') { const b = balls.find(x => x.seq === m.ballSeq); if (b) { b.commentary = m.text; keep(); render(); } }
    if (m.type === 'leaderboard') leaders();
    if (m.type === 'chat' && $('#chat')) { const item = el('li', `${m.name}: ${m.text}`); $('#chat').append(item); item.scrollIntoView({ block: 'nearest' }); }
  };
  ws.onclose = () => { say('Connection lost. Reconnecting…'); setTimeout(connect, 1500); };
}
async function boot() {
  render();
  try {
    const last = (await (await fetch('/api/matches')).json()).matches[0].lastSeq;
    if ((balls.at(-1)?.seq || 0) > last) balls = []; // server was reset
    const from = Math.max(0, last - 120);
    balls = (await (await fetch(`${api}/balls?since=${from}`)).json()).balls; keep(); render(); connect(); leaders();
  } catch { say('Offline: showing the last saved scorecard'); setTimeout(boot, 4000); }
}
if (page === 'predict.html') $('#buckets').onclick = async e => {
  const n = nextOver(), bucket = e.target.textContent;
  if (e.target.tagName === 'BUTTON' && n && await call(api + '/predictions', { ...n, bucket })) say(`Saved ${bucket} for over ${n.over}`);
};
if (page === 'index.html') $('#notify').onclick = async () => say(await window.Notification?.requestPermission() === 'granted' ? 'Wicket alerts are on while the site is open' : 'Alerts are not allowed');
if (page === 'chat.html') {
  const chat = $('#chatform'), askForm = $('#askform');
  chat.onsubmit = async e => { e.preventDefault(); if (await call(api + '/chat', { text: chat.elements.text.value })) chat.reset(); };
  $('#emoji').onclick = e => e.target.tagName === 'BUTTON' && call(api + '/chat', { text: e.target.textContent });
  askForm.onsubmit = async e => { e.preventDefault(); const d = await call(api + '/ask', { question: askForm.elements.q.value }); if (d) $('#answer').textContent = d.answer; };
  $('#chips').onclick = e => { if (e.target.tagName === 'BUTTON') { askForm.elements.q.value = e.target.textContent; askForm.requestSubmit(); } };
  $('#mic').onclick = () => {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Speech) return say('Voice is not supported in this browser');
    const r = new Speech(); r.lang = 'en-IN';
    r.onresult = e => { askForm.elements.q.value = e.results[0][0].transcript; askForm.requestSubmit(); };
    r.onerror = () => say('Could not hear you. Try again.'); r.start(); say('Listening…');
  };
}
navigator.serviceWorker?.register('sw.js');
boot();
