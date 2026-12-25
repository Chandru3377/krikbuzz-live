const OVERS = 5; // overs per innings in the demo match
const TEAMS = [
  { name: 'India', players: 'Rohit,Gill,Kohli,Surya,Pant,Hardik,Jadeja,Axar,Kuldeep,Bumrah,Siraj'.split(',') },
  { name: 'Australia', players: 'Head,Warner,Marsh,Maxwell,Stoinis,David,Inglis,Cummins,Starc,Zampa,Hazlewood'.split(',') }
];
const fresh = (gameId, innings) => ({ gameId, innings, runs: 0, wickets: 0, legal: 0, striker: 0, non: 1, next: 2 });

// Creates the next delivery from the previous ball (so a restart resumes correctly).
function nextBall(prev, random = Math.random) {
  let s = prev ? { ...prev.state } : fresh(1, 1);
  if (prev?.inningsEnd) s = prev.innings === 1 ? fresh(prev.gameId, 2) : fresh(prev.gameId + 1, 1);
  const bat = TEAMS[s.innings - 1], bowl = TEAMS[2 - s.innings];
  const over = Math.floor(s.legal / 6) + 1;
  const r = random();
  const extra = r < 0.04 ? 'wide' : r < 0.06 ? 'noball' : null;
  const wicket = !extra && r > 0.93;
  const runs = extra || wicket ? 0 : [0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4, 4, 6][Math.floor(random() * 13)];
  const total = runs + (extra ? 1 : 0);
  const ball = {
    seq: (prev?.seq || 0) + 1, gameId: s.gameId, innings: s.innings, over,
    ball: (s.legal % 6) + 1, team: bat.name, batter: bat.players[s.striker],
    bowler: bowl.players[10 - ((over - 1) % 5)], runs, total, extra, wicket
  };
  s.runs += total;
  if (!extra) s.legal++;
  if (wicket) { s.wickets++; s.striker = s.next++; }
  if (runs % 2) [s.striker, s.non] = [s.non, s.striker];
  const overEnd = !extra && s.legal % 6 === 0;
  if (overEnd) [s.striker, s.non] = [s.non, s.striker];
  const inningsEnd = s.wickets === 10 || s.legal === OVERS * 6;
  return Object.assign(ball, {
    score: s.runs, wickets: s.wickets, overs: `${Math.floor(s.legal / 6)}.${s.legal % 6}`,
    runRate: s.legal ? +(s.runs * 6 / s.legal).toFixed(2) : 0,
    isWicket: wicket, overEnd: overEnd || inningsEnd, inningsEnd, state: s
  });
}

const bucketOf = n => (n <= 5 ? 0 : n <= 10 ? 1 : 2);
const BUCKETS = ['0-5', '6-10', '11+'];
function points(guess, runs) {
  const d = Math.abs(BUCKETS.indexOf(guess) - bucketOf(runs));
  return d === 0 ? 10 : d === 1 ? 3 : 0;
}
// The only over that can be predicted: the one after the latest over with a ball.
function nextOver(last) {
  if (!last) return { gameId: 1, innings: 1, over: 1 };
  const { gameId, innings, over, inningsEnd } = last;
  if (inningsEnd || over === OVERS) // the last over of an innings has started or finished
    return innings === 1 ? { gameId, innings: 2, over: 1 } : { gameId: gameId + 1, innings: 1, over: 1 };
  return { gameId, innings, over: over + 1 };
}
module.exports = { nextBall, nextOver, points, BUCKETS, OVERS, TEAMS };
