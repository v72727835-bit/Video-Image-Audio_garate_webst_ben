# aioxo — AI video, image & audio studio

A Next.js 16 + MongoDB app: a public site, a creator dashboard, and a Super Admin
panel. Creators turn a brief into an **editable script and storyboard**, render
the scenes, and download a **finished MP4**. Every credit is tracked in an
append-only ledger.

## Stack

Next.js 16 (App Router, TypeScript) · Tailwind v4 · Redux Toolkit · MongoDB/Mongoose ·
JWT (httpOnly cookie) · FFmpeg · Leonardo.ai · Razorpay

## What works today (and what doesn't)

| Area | Status |
| --- | --- |
| Brief → script → storyboard (rule-based planner, fully editable) | ✅ works |
| Scene generation → QC → assembly → downloadable MP4 (H.264 + AAC, captions, music bed) | ✅ proven end-to-end on the **demo engine** |
| Selective regeneration with version history | ✅ works |
| Credit ledger: reserve → settle → release/refund, idempotent, reconciles | ✅ works |
| Retries (bounded), fail-over, no retry after timeout, auto-refund, stale-job recovery | ✅ works |
| Kill switch, plan gating, spend caps, concurrency caps (admin, audited) | ✅ works |
| Publish approval gate, per-user isolation, encrypted provider keys | ✅ works |
| Image & Product Studio (product→image, photoshoot/remove-bg, product→video) | ✅ works (demo engine; real via Leonardo v2) |
| Brand Studio (brand kit + 1:1/9:16/16:9 export with logo) | ✅ works |
| AI Clone Studio (voice clone with recorded consent + revocation) | ✅ works (needs ElevenLabs key to clone) |
| AI Actor Studio (talking avatar + lip-sync) | ✅ works (demo; real via ElevenLabs Flows, Pro plan) |
| Ad Campaign Studio (AI creative + authorize-before-launch gate) | ✅ works |
| Finance: customer wallet, transactions, monthly budget | ✅ works |
| Master Brain: 26-role taxonomy + typed task contract (trace/task ids) | ✅ works |
| Admin MFA (TOTP) · signed media URLs · account/data deletion | ✅ works |
| **Real** video/image from Leonardo (v2 API) | ⚠️ adapter built, prove with a live key |
| **Real** voice / avatar / music (ElevenLabs) | ⚠️ adapters built; need an ElevenLabs (Pro) key to prove |
| Razorpay payments | ⚠️ built, never run with live keys |
| Marketing Autopilot · cross-project memory · CDN storage | ❌ not built (Phase 3 / later) |

The **Compliance** page in the admin panel shows this live: it runs a real
self-test and assigns PASS / PARTIAL / MISSING / UNVERIFIED from evidence.

## Run locally

```bash
pnpm install
cp .env.example .env.local     # set MONGODB_URI, JWT_SECRET
pnpm dev
```

Without provider keys the studio runs on the **demo engine** (generated gradient
clips, clearly labelled "Demo") so everything can be tried end to end.

## FFmpeg (required to assemble videos)

Locally: `apt install ffmpeg` / `brew install ffmpeg`.

On shared hosting (no root), drop a static build next to the app:

```bash
mkdir -p <app-dir>/bin && cd <app-dir>/bin   # e.g. /var/www/aioxo/bin
curl -L https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz -o ff.tar.xz
tar -xJf ff.tar.xz --strip-components=1 --wildcards '*/ffmpeg' '*/ffprobe' && rm ff.tar.xz
chmod +x ffmpeg ffprobe && ./ffmpeg -version | head -1
```

`./bin` is git-ignored, so deploys leave it alone. Check **Admin → System health**:
it reports whether FFmpeg and storage are available. Every FFmpeg call runs
single-threaded to fit shared-host process limits.

## Deploy with Docker (VPS) + auto-deploy

The image (`Dockerfile`) contains the app and FFmpeg. `docker-compose.yml` runs it next
to the MongoDB already installed on the server and reads secrets from the server's own
`.env` (never committed). Generated videos/audio live in the `aioxo_storage` volume, so
redeploys never wipe them.

One-time setup on the server (installs Docker, moves the app from pm2 to Docker and
rolls back to pm2 if the new container is not healthy, then turns on auto-deploy):

```bash
cd /var/www/aioxo && git fetch -q origin main && git reset -q --hard origin/main
bash scripts/setup-docker-server.sh
```

After that, every push to `main` goes live by itself: a cron job runs
`scripts/autodeploy.sh` every 2 minutes, builds a new image, swaps the container, and
**rolls back automatically** if the new version does not become healthy. A commit that
fails to build is not retried until a newer commit arrives.

```bash
tail -f /var/log/aioxo-deploy.log          # deploy log
docker logs -f aioxo                       # app log
FORCE=1 bash /var/www/aioxo/scripts/autodeploy.sh   # redeploy now
```

## Production build (without Docker)

```bash
npm install --include=dev
npx next build --webpack      # `pnpm build` / `npm run build` already does this
```

`next.config.ts` sets `experimental.cpus = 1` and the build uses webpack
(Turbopack's native bindings aren't available on the shared host).

## Super Admin (`/admin`)

First login seeds the default super admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD`
(defaults `admin@aioxo.in` / `admin12345` — **change them**). Sub-admins get
only the sections you tick.

| Section | Purpose |
| --- | --- |
| Models & kill switch | Per-model price, plan access, priority, on/off — no deploy, reason required, audited |
| Job ledger / Credit ledger | Every job and every credit movement; one-click reconciliation |
| Agents | Roles → services mapping, import the blueprint's 60-role list, execution log |
| Approvals | Review and approve videos before public sharing |
| Economics | Revenue, GST/gateway fees, provider spend, contribution — by plan and model |
| System health | Live checks, backup export, stale-job recovery |
| Compliance | Self-test + feature-by-feature matrix, CSV export |
| API Keys | Leonardo / ElevenLabs / Razorpay — stored **encrypted**, editable without redeploy |

## Environment variables

See [`.env.example`](.env.example). Provider keys can be set from the admin panel
instead of the environment; the panel value wins.
