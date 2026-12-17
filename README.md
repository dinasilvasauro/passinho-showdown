# passinho-showdown
Passinho Showdown — a mobile DDR-style rhythm game of Rio baile funk passinho dance battles. Five dancers, five stages, one champion.

## Play

It's a static site with no build step and no framework: `index.html`, `style.css`, `app.js`, plus `assets/`.

```sh
python3 -m http.server 8000   # then open http://localhost:8000 on your phone or desktop
```

Serve it over HTTP. Opening `index.html` as a `file://` URL blocks the MP3 fetch, and the game then falls back to the synth beat. Hold the phone in portrait and turn the sound on. Audio starts on your first tap of the title screen, because mobile browsers need a tap before they play sound.

## How to play

- Arrows (← ↓ ↑ →) rise from the bottom of the screen toward the outlined receptors at the top, in time with the music.
- When an arrow reaches its outline, tap the matching **touch zone at the bottom** of the screen. There are four big zones, one per lane.
- On desktop, use the **arrow keys** (or **D F J K**). **Esc** pauses, and **Enter** presses the highlighted button.
- Timing windows: **PERFECT** (±50 ms), **GREAT** (±100 ms), **GOOD** (±150 ms), and **MISS** for anything later. The floating judgment also shows EARLY or LATE.
- **Combo:** every 10 hits in a row adds +10% to the points per note, up to ×2. Every 10 combo plays a sound and shows a banner.
- **Hype meter:** hits fill it and misses drain it. If it empties, the crowd turns on you and your run ends.
- **Options:** music and effects volume, scroll speed, and an audio offset. Raise the offset if notes feel early, for example with Bluetooth headphones.

## The tournament

Five dancers enter: **Bot** (you, the velociraptor) and four rivals: **Faísca**, **Tico Molas**, **Lua Nova** and **Kaique Turbo**. Each rival has their own colors, outfit and skill level. The surviving dancers dance beside the lanes with live score bars. Rival scores are simulated from each rival's accuracy profile, with hot and cold streaks. They also lean slightly toward how you're doing, so every stage stays close.

| # | Stage | Venue | Track | BPM | Ends at |
|---|-------|-------|-------|-----|---------|
| 1 | **The Rooftop** | Passinho on a laje at sunset: water tank, favela skyline, kites | `stage1-laje.mp3` | 128 | 1:15 |
| 2 | **The Plaza** | Night in the praça: street lamps, wave pavement, a small crowd | `stage2-praca.mp3` | 135 | 1:11 |
| 3 | **Local Battle** | A neighborhood competition with a sound-system wall | `stage3-competicao.mp3` | 140* | 1:41 |
| 4 | **Indoor Showdown** | An indoor competition with moving stage lights and haze | `stage4-indoor.mp3` | 150 | 1:30 |
| 5 | **Supremo Final** | The SUPREMO ENERGY grand final: mega arena, LED walls, lasers, pyro | `stage5-final.mp3` | 160 | 1:48 |

- **Stage 1 is a warm-up:** nobody is eliminated. With five dancers and a 1-vs-1 final, only four eliminations fit.
- **After stages 2, 3 and 4** the **lowest score is eliminated** (5 → 4 → 3 → 2). You advance as long as you don't finish last.
- **Stage 5 is a 1-vs-1 duel.** Win it for the champion screen, with confetti and a fanfare.
- If you are eliminated, or your hype runs out, the game shows the place you finished and a **Retry Stage** button.
- Charts are generated from each stage's BPM on a beat grid. Density and scroll speed rise every stage: from about 1.5 notes/s with half and quarter notes, up to about 4.4 notes/s at the final, with eighths, syncopated 3-3-2 "tamborzão" off-beats and jumps. The loudness of each bar of the real track shapes the density, so breakdowns are lighter.
- Each stage stops at a clean phrase boundary between 60 s and 120 s into its track and fades out. The full songs are not played.

\* The brief listed stage 3 at 142 BPM. Beat analysis of the actual MP3 shows a steady **140 BPM**, so the chart uses 140 to stay in sync. The tempo and first-beat offset of every track were measured from the audio files.

## Music and sound

**The real MP3 soundtrack is included** in `assets/music/`: `stage1-laje.mp3`, `stage2-praca.mp3`, `stage3-competicao.mp3`, `stage4-indoor.mp3`, `stage5-final.mp3` and `menu.mp3`. Each stage decodes and plays its MP3 through WebAudio, so audio and notes stay in sample-accurate sync.

The built-in **WebAudio synthesized tamborzão/funk beat is a fallback only**. It is a kick, clap, conga and hat pattern at the stage BPM. It plays if a track fails to load (the stage intro says so) and keeps the game fully playable. `menu.mp3` has the same kind of fallback loop.

Every interaction has synthesized sound feedback: separate PERFECT, GREAT, GOOD and MISS sounds, a tap on empty lanes, combo milestones, UI button taps, the stage-intro whistle and countdown, a drum roll and elimination sting on the results screen, crowd cheers on stage clear, a fail sound when the hype runs out, and a victory fanfare.

## Mobile notes

- Portrait layout built for a 390×844 phone, tested down to 375×667. Touch targets are big.
- Double-tap zoom and pinch zoom are disabled across the whole document, with `touch-action: none`, `user-scalable=no` and `preventDefault` on touch and gesture events.
- CSS and JS use versioned asset URLs (`?v=1`) for cache-busting. Bump `ASSET_V` in `app.js` and the query strings in `index.html` when you ship a change.

## Debug URL flags (for testing)

- `?stage=N`: jump straight to stage N (1–5) after the title tap.
- `?autoplay` or `?autoplay=0.6`: the game plays itself, hitting that fraction of notes.
- `?short`: shortens every stage to a few bars.
- `?synth`: forces the synthesized fallback music.
