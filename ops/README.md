# Russian application-download mirror

Public entry point: https://download.subvost.fun/

The Russian download site serves static copies. It does not
proxy arbitrary URLs, subscriptions, or VPN traffic. GitHub Releases remains
the canonical publisher and primary download; Russia is an explicit secondary
option on the main site only. Existing application update
feeds are deliberately unchanged: old Windows/Android clients restrict asset
hosts to GitHub, and macOS appcasts are signed independently of their DMGs.

## Files and publication

- `/var/www/subvost-downloads/`: page, catalogue, verified manifest, release files.
- `/var/www/subvost-downloads/.staging/`: private, HTTP-inaccessible file staging.
- `/var/lib/subvost-download-mirror/`: lock and last-success receipt.
- `/opt/subvost-download-mirror/sync-mirror.py`: deployed synchronizer.
- `subvost-download-mirror.service` / `.timer`: unprivileged, hourly sync.
- `/etc/nginx/sites-available/subvost-downloads`: isolated HTTPS virtual host.
- `/etc/nginx/ssl/subvost-download/`: certificate installed/renewed by acme.sh.

The synchronizer selects the newest release for each supported installer slot,
not the GitHub global `latest` flag. It also copies checksums and corresponding
source archives from those release tags. Every file requires the exact official
repository URL, size, and upstream SHA-256. Two bounded downloads at a time,
atomic publication, failed-download cleanup, process lock, 16 GiB total mirror
ceiling, 4 GiB current-set ceiling, and 8 GiB free-disk reserve prevent a failed
refresh from consuming the disk or publishing partial files. Old files are not
automatically deleted or overwritten. A storage-limit failure retains the last
working catalogue and is visible in the service journal.

The retained-version ceiling was raised from 12 to 16 GiB on 2026-10-05 after
measuring 11.86 GiB of retained releases and a 1.50 GiB qualified new set, with
18.89 GiB free. No old installer was deleted. The independent 4 GiB current-set
limit and 8 GiB free-space reserve remain unchanged; reaching either still
refuses publication. Budget errors now identify the specific crossed limit.

Manual refresh / inspection:

On 2026-10-15 the bounded retained-version ceiling was raised from 18 to 19 GiB
for Android 1.0.9 (54), after inspecting the retained releases and the server's
11 GiB available space. Old immutable links are retained; no file was deleted.
The separate 4 GiB current-set limit and mandatory 8 GiB free-space reserve
remain unchanged. Publication still refuses a release that crosses either guard.

```sh
systemctl start subvost-download-mirror.service
systemctl status subvost-download-mirror.service
journalctl -u subvost-download-mirror.service -n 50
cat /var/lib/subvost-download-mirror/last-success.json
systemctl list-timers subvost-download-mirror.timer
```

That timer refreshes **release files and catalogue**, not scripts or website UI.
The independent `subvost-download-site.timer` checks `main` every ten minutes.
It publishes a fixed allowlist of static `docs/` files only after the exact commit
passes the `Site checks` push workflow. Each file is verified against its Git blob
hash, then the complete snapshot is activated atomically. Failed checks, downloads,
or checksums leave the current site intact. Three snapshots are retained.

The root-owned `/opt/subvost-download-mirror/sync-site.py` runs as `subvost-site`,
which can write only `/var/lib/subvost-download-site`. It never executes upstream
scripts and does not need GitHub or SSH credentials. Nginx serves `current/` there
for UI, while catalogue, manifest, file list and installers stay under the old
root. Website publishing cannot overwrite those generated resources.

GitHub Pages still publishes `main:/docs` independently as a working backup,
without a forced redirect. Each site loads its own relative `catalog.json`.
Only the main site requests the mirror manifest and offers verified copies.
Pages points to GitHub Releases. Its static `docs/files.html` serves browsers
without scripts and is excluded from site sync. The main site keeps its generated
file list. Publish catalog changes alongside new releases.
Legacy update feeds remain unchanged until clients explicitly trust the mirror.

The signed native macOS 1.0.0 (build 66) appcast is a separate publication at
`/macos-ne-universal/appcast.xml`, with source in `updates/macos-ne-universal/appcast.xml`.
Deploy its exact signed bytes to `/var/www/subvost-downloads/macos-ne-universal/appcast.xml`
with the isolated exact nginx location; do not reformat XML or point the older
helper/Legacy feeds at it. The enclosure remains the official GitHub release URL.
The site synchronizer cannot overwrite this independently signed feed.

Inspect publication with `journalctl -u subvost-download-site.service -n 50`,
`readlink /var/lib/subvost-download-site/current`, and
`systemctl list-timers subvost-download-site.timer`. Stop this timer before a
manual rollback, then atomically repoint `current` to a retained revision.

The RU node's existing conservative TCP/443 traffic guard remains unchanged.
Direct downloads consume RU node traffic
and count toward that shared guard; a guard cutoff or RU outage can affect the
mirror. The GitHub download alternative remains available on the main page.

## Verification and rollback

### Subscription-page download links

The versionless `/get/SubVost-VPN-…` links are a public contract, not files in
the website UI snapshot. Nginx must serve `/get/` from the release mirror root.
The release synchronizer now selects the newest eligible installer for each
platform/architecture/Legacy/package slot and publishes all 19 required links
atomically, after checking every target's size and SHA-256. Old immutable release
files are preserved. Missing slots, unverified files, and disallowed releases do
not replace the working link set. Versionless responses use `Cache-Control:
no-store`; versioned `/releases/` responses retain their existing cache policy.

Deploy `sync-mirror.py` and `subvost-downloads.nginx.conf` together, run the mirror
sync, validate `nginx -t`, and reload only nginx. Check the actual `/get/` URLs,
not just the homepage. The `get` symlink points at a content-pinned directory
under `.aliases/`; previous tiny link sets are retained for an atomic pointer
rollback. A release-directory deletion is never part of rollback.

Run `node --test docs/tests/*.test.mjs` and
`python3 -m unittest discover -s ops -p 'test_*.py' -v` before deployment. Verify
HTTPS, CORS on manifest, JS MIME type, HEAD/Content-Length, HTTP Range (206),
full SHA-256, platform selection and mirror-unavailable fallback.

To stop refreshing, disable the mirror timer; this leaves already downloaded
files online. To roll back website links, revert the mirror UI commit and
redeploy. Do not delete the release directory as a rollback operation. No
existing subscription, geodata, CDN, or VPN virtual host is changed by this
mirror deployment.
