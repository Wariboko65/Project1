# Who's the AI?

A social-deduction party game for phones. Six players answer the same question.
Two of them are AIs pretending to be human. Vote them out before they fool you.

## Play

```bash
npm install
npm run dev      # local dev server
npm run build    # production build in dist/
```

The game is a Progressive Web App: open it on a phone and choose "Add to Home
Screen" to install it full-screen with its own icon. It also works offline after
the first visit.

## How it works

- **Daily**: everyone gets the same suspects and questions each day (seeded by date),
  with a shareable emoji result, like a daily puzzle.
- **Quick play**: a fresh random game every time.
- **2 lives**: eliminating a real human costs a life. Catch both AIs to win.
- **Speed bonus**: faster correct votes score more.
- **Learn the tells**: every caught AI reveals the giveaway in its answer.

## Code map

| Path | What it does |
|---|---|
| `src/game/content.ts` | Question bank: human answers, AI answers + their "tells" |
| `src/game/engine.ts` | Seeded RNG, game rules, scoring, sharing, local stats |
| `src/game/sfx.ts` | Synthesized sound effects (Web Audio) and haptics |
| `src/screens/*` | Title, How to play, Lobby, Play, Result |
| `src/components/Avatar.tsx` | Animated SVG suspects (blink, talk, robot reveal) |

## Roadmap

1. **Live AI players**: replace the scripted answers with LLM agents that write
   new answers per question and adapt to how the group plays.
2. **Real multiplayer**: friends join a room by link, and humans and AIs are mixed in.
3. **"You're the AI" mode**: try to pass as a machine, or as a human.
4. **Native apps**: wrap with Capacitor for the App Store and Play Store.
