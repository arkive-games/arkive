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

The archive tests construct moderation manifests for synthetic forum posts
and marker comments. They cover an unavailable attachment, transactional
publication, revision-bound public reads, withdrawal and bounded cleanup.
They do not exercise a player uploading through the private intake path.
Existing forum image attachment and marker image upload routes still use the
legacy storage path. Do not use them for private staging. Player draft
retention, end-to-end edit and appeal flows, the image-review UI and actual
classifier coverage are not verified. No production storage was provisioned.
