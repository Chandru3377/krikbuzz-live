# Krikbuzz Live
Node, Express, ws, MongoDB and a plain HTML/JS client served by the same server.

## Run (PowerShell)
    npm install
    copy .env.example .env    # then edit JWT_SECRET and ADMIN_PASSWORD
    npm start                 # open http://localhost:4000
    npm test

`MONGODB_URI` (MongoDB Atlas) is required for persistence. `GROQ_API_KEY` enables LLM commentary,
question classification and moderation; without it, templates, keywords and a word list are used.

## Deploy (Render)
Push to GitHub, create a Web Service, build `npm install`, start `npm start`, add the `.env` values.

## Walkthrough
- Reconnect: the client sends its last `seq`; the server replays later balls, then subscribes it in the same synchronous step.
- No invented stats: code computes every number; the LLM only picks the question type. Commentary with digits is rejected.
- At 100,000 fans: one process's fan-out and reconnect storms break first. Add instances with Redis pub/sub,
  a single simulator, and a shared store (rate limits and predictions are currently in memory per instance).

## Assumptions and limits
Demo innings are 5 overs; overs are numbered from 1; "next one" means the neighbouring bucket.
Replay covers the latest 20,000 balls; older ones are deleted. Only the next over can be predicted. Not built: Redis scaling, AI innings summary, true push notifications.

Live: https://krikbuzz-live-smks.onrender.com

Bonus: voice Ask the match (Chrome), offline last scorecard, wicket alerts while the site is open.

