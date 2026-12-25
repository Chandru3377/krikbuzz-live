# Architecture

One Node process serves the web pages, the REST API and the WebSocket hub.

    Simulator (timer) -> save ball in MongoDB -> memory -> WebSocket fans
                                                  \-> commentary (async, LLM or template)
    Browser -> REST: auth, predictions, chat, ask

| File | Job |
|---|---|
| src/server.js | routes, roles, WebSocket, ticking, scoring |
| src/game.js | ball generation, legal balls, next open over, points |
| src/ai.js | commentary, moderation, grounded answers |
| src/db.js | load on start, write through, delete old balls |
| public/ | four pages sharing one script and stylesheet |

## Key decisions
- **Ordering:** `seq` only increases and resumes from the database after a restart.
- **Reconnect:** missed balls are sent and the socket subscribed in one synchronous step, so nothing slips between.
- **Predictions:** the server allows only the over after the latest one with a ball, once per fan.
- **Grounding:** code computes every figure. The LLM only classifies questions; commentary containing digits is replaced.
- **Storage:** the latest 20,000 balls are kept (about 14 hours), pruned every 500 balls and on start.

## At 100,000 fans
A single process breaks first: per-ball fan-out, memory per socket and reconnect storms.
The next step is several WebSocket instances fed by Redis pub/sub, one simulator, a recent-ball cache,
and shared storage for rate limits and prediction uniqueness.

## Not built
Redis scaling, AI innings summary, true push notifications.
