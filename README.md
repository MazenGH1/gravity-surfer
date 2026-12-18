# GRAVITY SURFER

A four-sided orbital runner. Bank green energy cells, rotate around gates and use the ceiling when the deck breaks away. Survive as long as possible.

[![Play now](https://img.shields.io/badge/PLAY%20NOW-Gravity%20Surfer-C4FF38?style=for-the-badge)](https://mazengh1.github.io/gravity-surfer/)

[![Gravity Surfer gameplay showing the first laser gate and a trail of energy cells](docs/gameplay.jpg)](https://mazengh1.github.io/gravity-surfer/)

## Controls

| Action | Keyboard | Touch | Standard gamepad |
|---|---|---|---|
| Start / retry | Enter or Space | Start / Run again | A |
| Steer | A / D or arrows | Swipe sideways | Stick or D-pad |
| Flip to opposite wall | Space or Up | Tap the playfield | A |
| Rotate a quarter turn | Q / E or Shift + arrows | Curved arrows | LB / RB |
| Pause / resume | Esc | Pause / Resume | Start |
| Toggle frame counter | F | — | — |

Remap the five flight keys under Settings. Escape cancels a binding. The arrow aliases, Shift, F and Escape are reserved. You can also adjust the palette, contrast, motion, effects, music, resolution and frame cap.

**First run.** Collect the four green diamonds straight ahead. A centre laser arrives around 75 m. Move sideways, flip or rotate toward the next green row. Stay near the centre of your chosen face until the trailing edge of the current gate has cleared. A row of green cells marks its clear face. A gap on an adjacent wall can catch you if you rotate too early. The amber line on pulse gates shows the cycle, with the bright beam active during the first 115 of 180 ticks.

Each metre earns one point. Each cell earns 25 times the multiplier, which increases every five consecutive cells up to ×8. A hit resets the combo. The cyan shield absorbs one hit and grants 85 ticks of recovery. The amber hourglass slows travel for five seconds and the pink magnet attracts nearby cells for eight seconds. Death ends the run. There is no account, public leaderboard, tracking or external asset request.

## Play locally

Use Node.js 24 and a current browser with WebGL 2. Open a terminal in the folder containing this README and run

```sh
npm start
```

Open [the game](http://127.0.0.1:8080/). The server binds to loopback and generates a temporary signing key on startup. No package installation is required to run the game or tests. Use the exact host shown by the terminal. Direct file URLs cannot load ES modules reliably.

## Project map

| Path | Purpose |
|---|---|
| public/index.html, style.css, icon.svg | Responsive shell, controls and graphics |
| public/loop.js | Fixed updates, interpolation, lifecycle, adaptive quality |
| public/input.js, ui.js | Keyboard, touch, controller and UI strings |
| public/physics.js, spawner.js | Shared deterministic simulation and patterns |
| public/renderer.js | Raw WebGL 2 batch, procedural geometry and effects |
| public/audio.js | Reusable Web Audio voices and adaptive music |
| public/save.js, net.js | Local save validation and bounded replay log |
| server.js | HTTP, signed sessions and authoritative replay |
| tests/game.test.js, tests/server.test.js | Gameplay and HTTP integration tests |
| package.json, package-lock.json, build.js | Commands and pinned build tool |
| dist/ | Four ready-to-host static files |

For translation, the static English copy is in index.html. Dynamic labels and hazard names are in ui.js. Run status and frame counter text live in loop.js. Use the document language attribute for the target locale.

## Build and deploy

The source and generated assets are both included. After editing the source run

```sh
npm ci
npm run build
npm test
npm audit
```

Only esbuild 0.28.2 is a direct development dependency. The runtime has no third-party JS. The build bundles ES modules, minifies CSS and JS, and mangles private simulation field names. Keep the server and client on the same revision.

**GitHub Pages.** The [workflow](.github/workflows/pages.yml) runs tests and npm audit on each push. Successful builds on main deploy only dist/ to [the live game](https://mazengh1.github.io/gravity-surfer/). See the [MIT license](LICENSE) for reuse terms.

**Static hosting.** Publish the contents of dist/ at any HTTPS path, including a GitHub Pages project subdirectory. All paths are relative. The static page uses a browser-generated seed. Local scores are always labelled unverified. It makes no verification requests. The static CSP meta tag applies to resources. Configure the additional response headers at the host if supported.

**Verified hosting.** On a single Node host run the build first. Generate 32 random bytes once with the following command and put the result in your hosting platform's secret manager as RUN_SECRET. Keep it out of the repository, screenshots, browser and logs.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Set NODE_ENV to production, ORIGIN to the exact public HTTPS origin such as https://surf.example.com without a trailing slash, and PORT to 8080 or another local port. Run npm start from this directory. Production requires HTTPS and a 64-digit hexadecimal secret. Keep public/ on the server for shared simulation modules. Only files from dist/ are served in production.

Terminate TLS on a reverse proxy on the same machine. Redirect HTTP to HTTPS. Mount the service at the origin root. Preserve the canonical Host, overwrite X-Real-IP with the actual client address, deny direct external access to Node and disable body/IP logging if following the privacy defaults. Example nginx directives inside an existing TLS virtual host follow.

```nginx
location / {
    client_max_body_size 64k;
    proxy_set_header Host $http_host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_pass http://127.0.0.1:8080;
    access_log off;
}
```

The example assumes the proxy receives client connections directly. Configure trusted upstreams separately if a CDN sits in front. Rotating the secret or restarting the process invalidates active sessions. Multiple replicas require shared atomic token consumption and shared rate limits.

## Simulation and fairness

The 60 Hz simulation uses xorshift32 and integral centimetres. The forward speed in cm per tick is `min(72, 30 + floor(43t / (t + 3000)))`. This rises from 18 to 43.2 m/s. The renderer interpolates between ticks. Elapsed time is clamped at 100 ms and catch-up is bounded to six steps. A hidden tab pauses.

A turn takes 12 ticks. The position and a single unwrapped roll angle follow smoothstep `3u² − 2u³`. Exact quarter-turn bases avoid trigonometry in the simulation. The renderer uses trig only for presentation. Hazard collision uses relative linear sweeps against face-local slab bounds expanded by the rider's core. The saw uses the envelope of its spinning teeth. Decorative glow, limbs and board tips do not define the rider hitbox. World objects move relative to the rider and recycle behind the camera. Score saturates at 999,999,999.

Pattern masks are relative to one reserved clear face. The next clear face is either unchanged or one adjacent turn away. Rows are at least 3,000 cm apart. Waiting 400 cm after a row and leaving 400 cm before the next still gives 2,200 cm, over 30 ticks at the speed cap. A centred rider only needs 12 ticks to reach the next safe face. This is a feasible route, not a guarantee of recovery from every position.

## Performance checks

Raw WebGL 2 suits a corridor built from planar surfaces. The CPU projects a small set of shapes into a reusable interleaved buffer. The GPU draws one blended triangle batch with a trivial shader. CSS handles menus separately. No shadows, textures, post-processing targets or per-frame mesh creation are required.

The pools hold 96 world slots, 96 sparks and 5,000 input transitions. The view sorts only nearby active slots. Auto drops a level after two seconds below 50 FPS and recovers after seven seconds above 57 FPS. Lower settings reduce halo layers, particle bursts and resolution. Per-frame geometry and physics avoid explicit new objects or arrays. Browser APIs, HUD text, gamepad polling and audio automation can allocate internally.

1. Press F, select Display and record representative active play in the browser Performance panel. Test 60, 120 and 144 Hz on matching hardware. Compare frame times with 16.67, 8.33 and 6.94 ms budgets. Repeat with the 60 cap.
2. Throttle the CPU or raise resolution and verify quality drops and recovers. Switch tabs, resize and check the pause screen. Repeat in portrait and landscape on a real phone.
3. For a full memory soak, play for ten wall-clock minutes with sound and the HUD enabled. Take post-GC heap snapshots after warm-up and at regular intervals. Look for growing detached nodes, voice counts, retained arrays and GPU memory. Inspect a frame capture for a single scene draw.
4. Run npm test. This checks 128 seeds over 1,536,000 physics ticks, maximum speed, collision, shield recovery, scoring, terminal replay length and refresh-rate independence.

In a local headless Chrome benchmark at 1152 × 680, 36,000 rendered simulation steps took 218.23 s. Three frame intervals exceeded 17 ms and the longest was 131.4 ms. This accelerated ten simulated minutes with the renderer and simulation in isolation. It excluded the regular HUD, networking and audio. Post-GC JS heap readings at steps 6k, 12k, 18k, 24k and 30k were 2.12, 1.79, 1.80, 1.84 and 1.79 MB. The harness closed before the last heap read. The full production game also showed 60 FPS with its cap enabled. These are local observations, with no physical phone or integrated-GPU certification.

## Security report and verification

- POST /run accepts an empty JSON object and issues a signed seed, server timestamp and random nonce. A server-only HMAC-SHA256 covers the payload. Active signatures expire in 15 minutes. A valid signature is consumed before replay, including failed replay attempts.
- POST /finish accepts only token, ticks and a flat list of alternating zero-based tick and input mask values. Held steering persists. Flip commands last one tick. The server recomputes the terminal state and score. There is no raw score write endpoint. It rejects early endings, post-death input, conflicting bits, repeated transitions, more than 20 transitions per rolling second, turns less than 12 ticks apart, implausible score ceilings and elapsed time outside a 1.8 s allowance including the countdown.
- Pausing, losing focus, a major stall, exhausting the input buffer or expiry switches the run to local only. Local saves use range checks and a versioned checksum. This detects accidental damage and casual edits. A skilled user can forge the checksum or alter the displayed result.
- The service enforces exact same-origin JSON POSTs, an allowlist of public files, bounded bodies and timeouts, 240 requests per IP per minute, 24 per IP per API route and 120 globally per API route per minute. Tokens are single-use. There are no accounts or player names. In-memory request buckets expire. Rejection logs contain status and reason only. No raw submissions or addresses are persisted by the app.
- A strict CSP disallows inline scripts and eval. The server sets nosniff, anti-framing, referrer and permissions policies, cross-origin isolation controls for resources and windows, and HSTS on HTTPS. No cross-origin access is granted. The client uses text content for dynamic UI. No external scripts need SRI.
- Run npm test for local HTTP tests covering origin, size limits, tampered, expired and reused tokens, false timing, extra score fields, rate limits and security headers. Change the stored best without recomputing the checksum and reload to verify the save is discarded. Test a paused run and a normal run separately. Use npm audit before deployment.
- Replay proves a score is reachable. It cannot prove a human supplied the inputs. A bot can plan against the seed, fabricate a valid log and wait out the clock. Aggregate timing does not attest individual actions. Minification and property mangling only slow casual inspection. There is no persistent public ranking. Before running a competitive service, add edge rate limits, a worker pool for replay, shared transactional storage, authenticated accounts and review of suspicious input patterns.

Security references include the [OWASP REST Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html) and [MDN CSP reference](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy).

