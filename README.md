# Who's the AI?

A social-deduction party game for phones. Six players answer the same question.
Two of them are AIs pretending to be human. Vote them out before they fool you.

## Play

```bash
npm install
npm run build
ANTHROPIC_API_KEY=sk-ant-... npm start   # http://localhost:8787
```

`npm start` runs one Node server that serves the game and hosts multiplayer rooms
and live AI players. Without `ANTHROPIC_API_KEY` it still works, using the
scripted answer bank.

For development, run `npm run dev:server` and `npm run dev` side by side. Vite
forwards game traffic to the server.

The game is a Progressive Web App: open it on a phone and choose "Add to Home
Screen" to install it full-screen with its own icon.

## Modes

- **Daily**: everyone gets the same suspects and questions each day, with a
  shareable emoji result. Runs entirely on the device.
- **Quick play**: you against 4 humans and 2 **live AI players**, which get fresh
  answers every game. If the server can't be reached it falls back to offline play.
- **With friends**: 2–8 people join a room by code or link. Everyone gets a
  **secret alias**, everyone types their own answers, and up to 2 AIs (never
  more AIs than real players) try to blend into the group chat. The group votes
  together; the most votes leaves, and a tied vote is settled at random, so the
  game always moves on. Voting out a real friend costs a life, and the AIs win
  if they're still hiding after 8 rounds. At the end, the reveal shows who was who.

### Every round online

1. **Answer** the question like you'd text a friend.
2. **Interrogate**: in Quick play you ask one suspect one follow-up question
   (type your own or tap a suggestion). With friends, 2–3 players take turns
   each round to question anyone, and the AIs and scripted players ask too, so
   asking doesn't give away who's human. If someone asks you, you reply.
   The questions and replies appear for everyone when voting starts.
   With live AI on, the suggested questions (marked ✨) are written about what
   each suspect actually said, and the bots ask those too. You can always type
   your own question instead.
   The scripted human players' answers are human-written, but with live AI on,
   their replies to questions about their own answer are written by Claude in
   their voice (with no giveaway), so they don't dodge every question.
3. **Vote** someone out.

### Extras

- **😈 Double Agent** (host toggle, 3+ players): one real player is secretly
  told to act like an AI. They win if the room votes them out, and it still
  costs the room a life.
- **Audience**: anyone who opens the link after the game started (or when the
  room is full) watches and votes for fun. Their picks show on the reveal, and
  they get a seat in the next game if there's room.
- **📺 TV mode** (optional; phones work fine on their own): open the game on a TV, laptop or projector and tap
  "Play on a TV" (or go to `/?tv=CODE` to show a room you already made). The
  big screen shows a QR code and room code to join, the group chat, the
  interrogation, the reveal and the results, with sound. Everyone still plays
  on their phones, and the first phone to join is the host. The TV never gets a
  seat or a vote, and it reconnects by itself if the page is refreshed.
- **54 questions, fresh first**: each device remembers which questions it has
  played, and new games lead with ones you haven't seen. In a room with friends
  the game picks questions nobody in the room has had yet. (The Daily stays the
  same for everyone.)
- **Day streaks**: 🔥 counts the days in a row you've played (any mode).
- **Share image**: "Share result" sends a picture card plus the emoji text
  where the phone supports it; "Save result image" downloads it.

## How the AI players work (`server/ai.ts`)

Each AI seat gets a persona (a tired nursing student, a corny dad, a teenager…)
and calls Claude with the question plus:

- **the room's real answers so far**, so it copies how *this* group types
  (length, casing, slang, emoji);
- **the giveaways that got earlier AIs caught**, so it adapts as the game goes on;
- its own earlier answers, so it stays in character.

On *Normal* the AI deliberately leaves one subtle giveaway, which is shown as
"the tell" when it's caught. On *Sneaky* it tries to leave none. Any API error or
timeout falls back to a scripted answer, so a round never stalls.

Settings (see `.env.example`): `ANTHROPIC_API_KEY`, `AI_MODEL` (default
`claude-opus-5-5`), `AI_MODE=offline`, `PORT`.

## Deploy

Any host that runs a Docker container or Node 22.18+ and supports WebSockets
(Render, Railway, Fly.io, a VPS…):

```bash
docker build -t whos-the-ai .
docker run -p 8787:8787 -e ANTHROPIC_API_KEY=sk-ant-... whos-the-ai
```

Rooms live in memory, so run a single instance (fine for thousands of players).

### App on Vercel (or any static host), server on Render

Static hosts can't run the game server. To serve the app from Vercel, set this
environment variable in the Vercel project, then redeploy:

```
VITE_SERVER_URL=https://your-game.onrender.com
```

The app then connects to the Render server for Quick play and rooms. It also
pings the server when it opens, so a sleeping free-plan server starts waking up
straight away.

## Code map

| Path | What it does |
|---|---|
| `server/index.ts` | HTTP + WebSocket server: serves the game, routes room messages |
| `server/room.ts` | Room rules: seats, secret aliases, phases, votes, lives, reveals |
| `server/ai.ts` | Live AI players (Claude), personas, scripted fallback |
| `src/shared/protocol.ts` | Message types shared by client and server |
| `src/online/*` | Connection (auto-reconnect), lobby, online play, results |
| `src/game/content.ts` | Question bank: human answers, AI answers + their "tells" |
| `src/game/engine.ts` | Seeded RNG, game rules, scoring, sharing, local stats |
| `src/game/sfx.ts` | Synthesized sound effects (Web Audio) and haptics |
| `src/screens/*` | Title, How to play, offline Lobby/Play/Result, party entry |
| `src/components/GameParts.tsx` | Shared HUD, player strip, chat feed, vote bar, reveal card |
| `src/components/Avatar.tsx` | Animated SVG suspects (blink, talk, robot reveal) |

## Roadmap

1. **Hosting + domain** so friends can join from a link anywhere.
2. **AI-generated questions** for rooms without scripted players, so there are no repeats at all.
3. **"You're the AI" mode**: try to pass as a machine.
4. **Native apps**: wrap with Capacitor for the App Store and Play Store.
5. **Moderation** of player-typed answers before public launch.
