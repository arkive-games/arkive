# Community moderation development status

This branch is for independent review, not production activation. The classifier
used in integration tests is a loopback simulation.

Forum text comments and nested replies have a separate, default-off screening
path. The private media archive stores only binding metadata in PostgreSQL.
The staging store does not implement the public blob-store interface. A local
Linux provider checks that its directory is owned by the service account and
has mode 0700. These checks do not establish that the host has no other
publisher or backups serving that volume. Deployment would separately require
an approved mount outside all served paths and a retention policy.

The isolated forum intake accepts a multipart post and its final image count.
It persists the reservation before storing normalized files. The ordinary
decision endpoint checks the revision and the entire manifest before exposing
any image. The old attach, detach and edit paths cannot mutate a managed post
even after intake is disabled.

## Runtime intake settings

Ship the compatible core and apply its migrations on **all** instances before
updating clients or changing modes. Do not mix old writers and enabled
instances behind one load balancer. Inputs are read at startup, not hot
reloaded. Drain the old configuration before admitting traffic to the new one.

| Setting | Default | Effect |
| --- | --- | --- |
| `MODERATION_FORUM_POST_INTAKE` | false | Complete forum posts only; does not toggle forum comments or maps. |
| `MODERATION_MARKER_COMMENT_INTAKE_GAMES` | empty | Comma-separated game keys for complete map comments/replies, e.g. `glimmith`. No implicit wildcard. |
| `MODERATION_FORUM_POST_SCREENING_PORT` | 0 | Approved checker in the core network namespace on IPv4 loopback; 0 leaves admitted posts in review. |
| `MODERATION_MARKER_COMMENT_SCREENING_PORT` | 0 | Separate loopback port for selected maps. No external URL or external-link fetching. |

Stage one builds and uploads the usual selection from the current checkout.
The portal (including Glimmith), AION2, Palworld, PBZ and V Rising use the
compatible forum, map and reviewer sources. Ordinary updates and emergency
fixes go in those tracked sources; do not rebuild a historical site package.
There is no mode switch in these editors. Keep all new intake disabled during
this compatibility period, including while draining old core replicas.
Do not restore a pre-contract core once the new clients or managed data are in use.

The candidate-only delta is in `frontend/integration/community-candidate/feature.patch`.
Only the isolated backend integration checkout applies it, before building
the candidate portal and running the real browser suite. Conflicts with future
source changes require reconciling the test delta, not downgrading production.
The upload job never applies this delta or downloads a test artifact. It verifies
the compatible build identity, site, revision and script contents for the exact dist.

Stage two requires a separately reviewed source change, not an environment flag.
Supply one current, redacted routing batch: authoritative traffic membership,
running version and direct forum and map capability results for every serving
replica, evidence that all old replicas have drained, and the verification time.
Reject absent, stale or mismatched evidence. Image tags, load-balanced samples
and synthetic fixtures are not production evidence. Revalidate if routing or
configuration changes; activate intake only after allowing cached clients to
upgrade. A conflict preserves the draft; retry requires a new author action.

For Compose use the core template (or production plus Komodo); add
`docker-compose.private-media.yml` **only** with a registered private host
directory. Its bind mount never creates a missing host directory. Merely
mounting it does not enable either intake. Keep a separately authorized
checker on loopback in the same network namespace; do not publish its port.
Missing/invalid storage rejects image submissions but does not disable text,
browsing, or private intake enforcement. An unavailable checker leaves an
admitted revision private and pending. A capability read reports policy, not
storage health; an unknown response is not permission for legacy writes.

The portal uses the forum capability. The shared map editor pins the selected
game's mode and sends private files as a distinct multipart field on the
existing authenticated upload route. A mode mismatch returns a conflict; a
legacy server that requires the old file field cannot admit the private
multipart form. To roll back, disable the forum switch or remove the specific
map key; keep the compatible backend and mount. New submissions follow the
selected mode while previously managed images and decisions keep their
revision checks. Do not route these clients to a pre-capability backend.

`TestDeployedCommunityIntake` launches the actual Linux executable against
disposable PostgreSQL, restarts the same DB in multiple configurations, and
checks isolated per-game uploads, unavailable storage/checker, pending decisions,
public reads and physical cleanup. With `ARKIVE_FORUM_POST_BROWSER=1` it also
uses the built portal's forum and Glimmith player editors. Classifier verdicts
in this test are simulated; production activation requires separate approval.

`TestForumCompletePostIntake` submits actual PNG file parts through the Go
router and checks access, missing-file refusal, reads after approval and
withdrawal on isolated PostgreSQL. `TestForumPostBrowser` uses a local portal
build, real account sessions, the player file picker and an explicit moderator
decision. To run the latter, build meta with
`VITE_API_BASE_URL=.`, point the database test harness
at a disposable database, and set `ARKIVE_FORUM_POST_BROWSER=1`. The Windows
tests use an isolated store double, not a provisioned private volume. No test
requires a production account, bucket or model service.

Pending private images expire seven days after upload. Rejection, filing an
appeal and processing an open appeal do not extend retention. An author
has fourteen days after rejection to file; a timely appeal can be decided
later. Overturning the original penalty corrects the trust record even when
files have expired. Only the current, complete revision inspected by the
reviewer can be restored. Without it the original stays unpublished and the
author must submit the images again as a new revision.

The forum post and map comment/reply editors submit complete replacements.
The Glimmith tutorial in the portal and the AION2, Palworld, PBZ and V Rising
entry points consume the shared map editor. The browser fixture covers the
tutorial and portal moderation desk, not every game's production build.
Standalone gallery uploads and guide data are not complete comment submissions.
See [map community](map-community.md) for the player acceptance path.

## Private retention operations

The core Go server starts cleanup after migrations and joins it before closing
the pool and volume. It runs independently of intake and classifier settings.
No directory is created or registered automatically. An installation needs a
dedicated, private Linux filesystem shared by **all** serving instances, the
same service UID, 0700 directory permissions, working hard links and durable
directory sync. No public server, CDN or backup export may serve this tree.
The approved operator must separately register the volume UUID in the single
row of `core.community_volume_binding` and in the volume's owner-only regular
file `.arkive-private-volume`. Set `ARKIVE_COMMUNITY_PRIVATE_ROOT` to its
absolute path on each core instance. Never clone this identity onto an empty
or different mount. A missing or mismatched witness disables private storage
and cleanup; repair the mount and restart. No deployment config is changed here.

- Each accepted upload gets a database timestamp. A retained image keeps it,
  even if its new revision has other, more recent uploads. At 168 hours it
  cannot be reviewed as a candidate, reused, or approved. A current public
  copy remains readable; an old published image must be selected again for a
  new upload if its retention deadline no longer permits reuse.
- Deletion is per object, never by directory scan or digest alone. A retired
  copy needs proven ownership, an observed retirement, a newer published
  replacement, no effective reference and the original 168-hour minimum.
  Previously untracked files, old random temporary names and unknown initial
  upload times are **not** backfilled or swept. Legacy public blobs remain
  outside the archive. Removing a file does not erase the moderation history.
- A startup pass and subsequent passes (one minute after each batch) handle
  at most 16 attachments and 16 orphan write records each, with a ten-second
  batch context. Physical deletion can lag expiry by a polling interval plus
  backlog, storage stalls or downtime; access checks do not wait for cleanup.
  A transaction locks the reference during unlink; repeated deletion is
  idempotent, including after an unlink whose database acknowledgement was lost.
- Check the structured `private media maintenance` counts and startup errors.
  For both `community_private_media` and `community_media_write_leases`, monitor
  due rows (`collect_at <= now()`), oldest due time, rows with
  `cleanup_failures > 0`, and unproven rows (`first_uploaded_at IS NULL`).
  File failures retry after 1, 2, 4, 8, 16, 32 and 64 minutes. Failure eight
  parks the individual record. Uncertain ownership or references also park a
  record. Investigate the mount and provenance before a separately authorized
  operator re-arms only the verified row; never reset the queue wholesale.
  Missed startup, a missing core process or a detached volume requires an alert.
- To roll back client intake, disable it and keep this compatible core worker,
  schema and registered mount operating for existing objects. Do not drop
  the retention columns, recreate the volume, or revive old approval paths.
  Rolling back the worker binary suspends deletion and needs an explicit
  compensating retention plan. No production mount, model or recognition
  result has been verified.

With an isolated PostgreSQL instance on Linux, run `go test ./internal/core
-run TestPrivateRetention -count=2 -v`. The tests inspect files on an actual
0700 volume, including deadline-crossing edits, competing workers, lost
acknowledgements, restart, deferred retries, batch limits, active/retired
comparisons, unresolved provenance and untouched unrelated data.
