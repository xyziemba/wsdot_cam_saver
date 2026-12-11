# wsdot-cam-saver

A Cloudflare Worker that saves every new image from 11 WSDOT traffic cameras around the
I-5 Mercer St exit (exit 167, Seattle) into Cloudflare R2, every 2 minutes. The archive is
meant to become training data for an image classifier, so the goal is complete, timestamped,
de-duplicated images.

## How it works

Every 2 minutes a cron trigger runs one collection pass. Each camera is handled on its own, in
parallel (`Promise.allSettled`):

1. Fetch the image (descriptive `User-Agent`, 20 s timeout, no retries).
2. Skip it unless the status is 200 and `Content-Type` starts with `image/`.
3. Take the capture time from `Last-Modified` (or the fetch time, marked `ts_source=fetch`).
4. Build the key `{slug}/{YYYY}/{MM}/{DD}/{slug}_{YYYYMMDD}T{HHMMSS}Z.jpg` (UTC).
5. `BUCKET.head(key)`: if it exists, it is a repeat and is skipped.
6. Otherwise `BUCKET.put` with the content type and custom metadata: `camera_id`, `slug`,
   `source_url`, `last_modified`, `fetched_at`, `etag` (if sent), `bytes`, `ts_source`.

Each camera logs one JSON line per run:
`{"slug":"mercer","outcome":"saved","bytes":71038,"ms":555}`. Outcomes are `saved`,
`duplicate`, `http_error`, `not_image` and `fetch_error`.

Because the key comes from the capture time, the same image always has the same key, so no
state is kept anywhere else. Day folders are UTC days; convert to Pacific time when analyzing.

| File | What it is |
| --- | --- |
| `src/cameras.ts` | The camera list. The only file to edit to add or remove a camera. |
| `src/keys.ts` | Key building and the capture-time fallback. |
| `src/collector.ts` | Fetch, check, de-duplicate and store one camera; run all cameras. |
| `src/index.ts` | Worker entry: the `scheduled` handler and the `/run` manual trigger. |
| `scripts/manifest.mjs` | Lists the bucket and writes `manifest.csv` and a per-camera summary. |
| `test/` | Vitest tests that run in the Workers runtime (`@cloudflare/vitest-plugin`). |

## Setup and deploy

Requirements: Node 20 or later and a Cloudflare account. R2 must be turned on in the dashboard
(Cloudflare asks for a payment method even within the free amounts).

```bash
npm install
```

```bash
npx wrangler login
```

```bash
npx wrangler r2 bucket create wsdot-cams
```

Set `CONTACT` in `wrangler.jsonc` to an email address or URL where WSDOT can reach you. It is
added to the `User-Agent` of every request.

Test, then deploy:

```bash
npm test
```

```bash
npx wrangler deploy
```

Set the token for the manual trigger (any long random string):

```bash
npx wrangler secret put RUN_TOKEN
```

Run one pass by hand and see the per-camera results:

```bash
curl -H "Authorization: Bearer $RUN_TOKEN" https://wsdot-cam-saver.<your-subdomain>.workers.dev/run
```

Every other path, and `/run` without the right token, returns 404.

Watch the logs live:

```bash
npx wrangler tail
```

The Workers dashboard (Observability is turned on in `wrangler.jsonc`) shows CPU time per run.

### Local run

```bash
npx wrangler dev --test-scheduled --var RUN_TOKEN:localtok
```

Then open `http://localhost:8787/__scheduled` to run one scheduled pass against the real
cameras, writing to a local R2 simulation in `.wrangler/`. Opening it twice in a row should show
`saved` and then `duplicate` for each working camera.

## Adding or removing a camera

Edit `src/cameras.ts` and deploy again. Keep a camera's `slug` unchanged once it has been
collecting, because it is the folder name. To find more cameras, WSDOT's Traveler Information
API (free, needs an access code) returns the full statewide camera list.

Each scheduled run makes up to 3 subrequests per camera (fetch, head, put). The free plan allows
50 per run, so the list can grow to 16 cameras before it has to be split across Workers or the
plan changes.

## Downloading the archive

R2 has no egress charges. Create an R2 API token with read access (dashboard: R2, Manage API
tokens), then use any S3 client. With [rclone](https://rclone.org/):

```ini
# ~/.config/rclone/rclone.conf
[r2]
type = s3
provider = Cloudflare
access_key_id = <access key id>
secret_access_key = <secret access key>
endpoint = https://<account id>.r2.cloudflarestorage.com
acl = private
```

```bash
rclone copy r2:wsdot-cams ./wsdot-cams --progress
```

Add `--metadata` to keep the custom metadata on download.

### Manifest and summary

```bash
export R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=...
```

```bash
npm run manifest -- --summary --since 24h
```

This writes `manifest.csv` (key, slug, capture time, bytes) and prints, for each camera, the
images saved, average size, median gap between new images, and a one-year storage projection.
Add `--heads` to fill in `camera_id`, `fetched_at`, `etag` and `ts_source` from each object's
metadata (one R2 read each), and `--prefix mercer/2026/12/` to limit it to one camera or day.

Duplicate and error counts are not stored in the bucket. They come from the logs
(`wrangler tail`, or the Workers Observability view).

## Status at handoff (2026-12-11)

Checked from a non-Cloudflare machine and with `wrangler dev`:

- 9 of 11 camera URLs return JPEGs with `Last-Modified` and `ETag` headers.
- `mercer-ramps` (`005vc16679.jpg`) and `roanoke` (`005vc16802.jpg`) return 404. They stay in
  the list so their `http_error` count shows in the logs; find their current URLs on the
  [WSDOT Travel Center map](https://wsdot.com/Travel/Real-time/Map/) or remove them.
- Images are 53–74 KB (about 67 KB on average), larger than the 20–50 KB first assumed.
- Cameras refresh about every 60 seconds (3 cameras sampled every 20 s for 10 minutes: new
  `Last-Modified` every 50–70 s). A 2-minute poll therefore saves about every other image.
  Polling every minute (`* * * * *`) would capture them all and still fits the free plan
  (1,440 runs a day; about 390,000 R2 writes and checks a month).
- Storage at the measured size, 9 working cameras: about 13 GB a month (160 GB a year) at the
  2-minute interval, about 26 GB a month (320 GB a year) at 1 minute. Stored-data cost in the
  first year is roughly $17 at 2 minutes and $35 at 1 minute, rising each month as the archive
  grows.
- Not yet confirmed: whether WSDOT serves images to Cloudflare's own servers. That is only known
  after the first deploy; if every camera logs `http_error` or `fetch_error`, it does not, and
  the fallback is a small always-on machine running the same logic and writing to R2 through
  its S3 API.

## Limits and cost

The collector fits in the Workers free plan: 720 runs a day (limit 100,000), up to 33
subrequests a run (limit 50), and CPU time per run well under the 10 ms limit, since images are
passed to R2 without being decoded or hashed. R2 storage passes its free 10 GB within the first
month and then costs $0.015 per GB-month ($0.0185 from January 1, 2027).

Placeholder images that WSDOT serves when a camera is offline are saved like any other image;
filter them when cleaning the dataset.
