# Community moderation development status

This branch is incomplete. Do not merge, deploy or enable it. The classifier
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
even after intake is disabled. The test-only intake setting has no environment
mapping; it is not a production rollout switch.

`TestForumCompletePostIntake` submits actual PNG file parts through the Go
router and checks access, missing-file refusal, reads after approval and
withdrawal on isolated PostgreSQL. `TestForumPostBrowser` uses a local portal
build, real account sessions, the player file picker and an explicit moderator
decision. To run the latter, build meta with
`VITE_API_BASE_URL=http://127.0.0.1:55484`, point the database test harness
at a disposable database, and set `ARKIVE_FORUM_POST_BROWSER=1`. The Windows
tests use an isolated store double, not a provisioned private volume. No test
requires a production account, bucket or model service.

Open work includes whole-post automated screening, complete replacement
revisions, intake and decisions for map comments, a real-volume integration
run and retention through appeals. The current manifest expires seven days
after submission; the existing appeal window runs for fourteen days from
the decision. Expiry must not be interpreted as an approval or authorization
to retain the private files indefinitely. No production storage was provisioned.
