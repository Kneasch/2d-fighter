# 2D Fighter Template

A small, readable 2D fighting game template: [Phaser 4](https://phaser.io) + TypeScript + [Vite](https://vite.dev).
It runs in any modern browser on desktop, phone or tablet, with keyboard, gamepad and touch controls,
and ships as a native app for Windows, macOS and Linux ([Tauri](https://tauri.app)) and Android and iOS ([Capacitor](https://capacitorjs.com)).

## Run it locally

You need [Node.js](https://nodejs.org) 20 or newer. Then:

```bash
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Play in your browser with hot reload (http://localhost:5173). |
| `npm run dev:lan` | Same, but reachable from other devices on your Wi-Fi, to test on a phone. |
| `npm run desktop` | Play in a native desktop window with hot reload. Needs Rust (see below). |
| `npm run android` | Install and launch on a connected Android phone or emulator. |
| `npm run ios` | Install and launch on an iPhone or simulator (macOS only). |
| `npm test` | Run the simulation unit tests. |
| `npm run doctor` | Check which platform toolchains are installed. |

## Build for each platform

| Platform | Output | Command | Build on |
|---|---|---|---|
| Web | static site in `dist/` | `npm run build:web` | any OS |
| Windows | `.exe` installer | `npm run build:windows` | Windows |
| macOS | `.dmg` | `npm run build:mac` | macOS |
| macOS (Intel + Apple Silicon) | `.dmg` | `npm run build:mac:universal` | macOS |
| Linux | `.AppImage` and `.deb` | `npm run build:linux` | Linux |
| Android | `.apk` | `npm run build:android` | any OS |
| iOS | Xcode project | `npm run open:ios`, then Product → Archive | macOS |

`npm run build:desktop` builds every desktop format for the OS you are on.
Desktop installers end up in `src-tauri/target/release/bundle/`; the Android APK in `android/app/build/outputs/apk/`.

Each desktop format can only be built on its own OS. You don't need three computers, though:
**GitHub Actions builds all of them for you** (see below).

### Toolchains

Only install what you need for the platforms you build.

- **Desktop (Windows, macOS, Linux):** [Rust](https://rustup.rs), plus the system packages in the
  [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) (on Windows: Microsoft C++ Build Tools and WebView2,
  on macOS: Xcode Command Line Tools, on Linux: WebKitGTK). For `build:mac:universal`, also run
  `rustup target add aarch64-apple-darwin x86_64-apple-darwin`.
- **Android:** [Android Studio](https://developer.android.com/studio), with `ANDROID_HOME` pointing at its SDK. See the
  [Capacitor Android guide](https://capacitorjs.com/docs/android).
- **iOS:** a Mac with Xcode. See the [Capacitor iOS guide](https://capacitorjs.com/docs/ios).

### Builds on GitHub (no local toolchains needed)

`.github/workflows/build.yml` runs on every pull request and push to `main`. It tests the game, then builds the web,
Windows, macOS, Linux and Android versions and checks that iOS compiles. Download the results from the run's
**Artifacts** section in the Actions tab.

To publish a version, push a tag:

```bash
git tag v0.1.0 && git push origin v0.1.0
```

The same builds are then attached to a **draft** GitHub Release that you review and publish.

### Signing

All builds are unsigned, which is fine for testing. Before giving them to players:

- **Windows:** unsigned installers show a SmartScreen warning ("More info" → "Run anyway").
  See [Windows code signing](https://v2.tauri.app/distribute/sign/windows/).
- **macOS:** unsigned apps are blocked by Gatekeeper (right-click → Open). Signing and notarization need an Apple Developer
  account. See [macOS code signing](https://v2.tauri.app/distribute/sign/macos/).
- **Android:** the APK from `build:android` uses a debug key and can be sideloaded. Google Play needs a release build signed
  with your own key. See [Android signing](https://capacitorjs.com/docs/android/deploying-to-google-play).
- **iOS:** installing on devices or publishing needs an Apple Developer account. See
  [Deploying to the App Store](https://capacitorjs.com/docs/ios/deploying-to-app-store).

### Updating the native apps

- The desktop app is configured in `src-tauri/tauri.conf.json` (name, window size, installer options).
- The mobile apps are in `android/` and `ios/`, configured in `capacitor.config.json`.
  `npm run android` / `ios` / `build:android` copy the latest web build into them for you.
- Change `identifier` in `src-tauri/tauri.conf.json` and `appId` in `capacitor.config.json` from `com.example.fighter2d`
  to your own reverse domain before publishing.
- To change the app icon, replace `assets/icon-only.png` (1024×1024) and `assets/splash.png` (2732×2732), then run
  `npm run icons`.

## Controls

| | Move | Jump | Light | Medium | Heavy | Dash |
|---|---|---|---|---|---|---|
| Keyboard | A / D | W | N | J | I | O |
| Gamepad | D-pad / stick | Up | X | Y | B | A or RB |
| Touch | on-screen buttons | | L | M | H | D |

Hold away from your opponent to block. `Esc` or `P` (Start on a gamepad) pauses. `B` shows hitboxes.

- **Dash** is a short forward burst (each character's `dash` in its JSON). It works once per jump in the air, where it
  travels flat. Attacks and jumps can cancel a dash, and Dash can cancel any attack unless the move sets
  `"dashCancel": false`.
- **Back + Dash** puts up a bubble shield: the fighter stops and is invincible for `shield.invincible` frames
  (an attack that touches the bubble is spent), then recovers for `shield.recovery` frames.
- 2-player mode is hidden from the menu for now; `P2_KEYS` in `src/input/sources.ts` still has the old layout.

## How it is organised

```
src/
  sim/      Game rules. Plain TypeScript, no Phaser, no browser APIs.
  data/     Characters as JSON frame data.
  ai/       CPU opponent.
  input/    Keyboard, gamepad and touch, all producing the same input format.
  render/   Phaser scenes that draw the sim state.
tests/      Vitest tests for src/sim.
art/        Pixel art sources (text files).
tools/      The pixel art tool.
src-tauri/  Desktop app shell (Tauri): Windows, macOS, Linux.
android/    Android app shell (Capacitor).
ios/        iOS app shell (Capacitor).
assets/     Source images for app icons and splash screens.
scripts/    Build helpers.
```

The key idea is that **the simulation is separate from Phaser**:

- `stepMatch(match, [p1Input, p2Input])` advances the whole game by exactly one tick (1/60 s).
- `Match` is plain data, so it can be snapshotted, tested, replayed or sent over a network.
- Each player's input is one number per tick (a bitmask). Keyboard, gamepad, touch and the CPU all produce it.
- `FightScene` runs the sim on a fixed timestep and paints the result, so the game plays the same at any refresh rate.

## Extending it

- **New character:** copy a file in `src/data/characters/`, change the numbers, and list it in `index.ts`.
  Give it art with `npm run pixel -- generate fighter <name>` and set `"sprite": "<name>"`.
- **New move:** add it to `MoveName` in `src/sim/types.ts`, give it frame data in the JSON, and map a button to it in `stepFighter`.
- **Art:** see [Pixel art](#pixel-art) below.
- **Sound and effects:** `FightScene.onEvents()` receives every hit and block.
- **Online play:** the sim is deterministic and input-driven, which is what rollback netcode needs.

## Pixel art

The fighters' sprites are made with a small script, `tools/pixel/pixel.mjs`. It has no dependencies and is built to be
driven by AI agents as well as people: sprites are text files, every command can answer in JSON, and previews are
PNGs an agent can look at.

```bash
npm run pixel -- help
```

| Command | What it does |
|---|---|
| `npm run pixel -- generate fighter ninja --color "#2fc27a"` | Draw a complete 64x64 chibi fighter with all eight animations. |
| `npm run pixel -- preview ninja` | Write a labelled sheet of every frame to `art/.preview/ninja.png`. |
| `npm run pixel -- preview ninja --gif walk` | Write an animated GIF of one animation. |
| `npm run pixel -- pose ninja heavy_1 --pose '{"legF":[100,100]}'` | Re-draw a frame from skeleton angles. |
| `npm run pixel -- tween ninja uppercut --keys '[...]' --count 5` | Build an animation by blending key poses. |
| `npm run pixel -- edit ninja --frame all --ops '[...]'` | Draw on frames: pixels, lines, shapes, fills, outlines. |
| `npm run pixel -- recolor ninja ninja_p2 --set t=#8e4ec6` | Make an alternate colour. |
| `npm run pixel -- import sheet.png hero --grid 32x32` | Bring in art made elsewhere (for example Aseprite). |
| `npm run art:export` | Pack every sprite into `public/assets/sprites/` for the game. |
| `npm run art:check` | Check sprites are valid and exports are current (also runs in CI). |

- Sources live in `art/sprites/*.sprite.json`: one character per pixel, with a palette. Commit them with their exports.
- The game picks each frame from the simulation state, so attack art always lines up with the frame data
  (`src/render/sprites.ts`).
- The full guide, written for AI agents, is [`.claude/skills/pixel-art/SKILL.md`](.claude/skills/pixel-art/SKILL.md).
  Claude Code loads it automatically when a task involves art.

Not included yet: crouching, air attacks, throws, special-move motions, character select, audio.
