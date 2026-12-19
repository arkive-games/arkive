# Profile screening: internal sidecar contract

This opt-in backend slice checks display-name edits and normalized custom
avatar uploads for existing users. The supplied implementation is an adapter,
not a classifier. No approved production model, endpoint, capacity or measured
recognition accuracy is implied. Do not enable it in production on the strength
of the simulated integration tests.

The reviewed host Compose mapping must pass `MODERATION_PROFILE_SCREENING`
(default false) and `MODERATION_PROFILE_SCREENING_PORT` (default zero). When
enabled, even trusted profile edits go through pending revisions. Unconfigured,
timed-out or failed checks leave them there. Disabled restores the existing
publication policy; a disabled flag is not a universal hold. To return to manual
review for custom profile edits, retain the separately verified built-in avatar
policy. No switch sweeps or retroactively approves existing work.

Provision a separately authorized, same-region sidecar sharing the API network
namespace. It must bind to loopback only, deny egress and have no body logging,
model training or persistent content cache. Confirm the identity and ownership
of the process on the configured port before enabling. Never point at a proxy.
Only normalized image bytes or the public candidate text cross this boundary.

The adapter posts JSON to `http://127.0.0.1:<port>/v1/screen`. The request
contains an opaque per-request `request`, `policy: arkive-public-content-v1` and
ordered `items` with `type` and either `text` or a base64 `image`. Return HTTP
200 JSON with the same request and policy and a `results` array containing one
zero-based `index` and one `verdict` per item. These key sets are exact and
case-sensitive. Missing, extra, repeated or differently cased keys at either
level make the entire receipt incomplete, regardless of order. Only `safe` on every item permits
publication; `review` and `unsafe` go to a reviewer. Unsupported risk coverage,
including embedded links/text in images, must never be returned as safe.
Do not dereference links. The profile producer currently sends one item and
only supports normalized PNG/JPEG for automatic decisions; multi-item adapter
tests are not proof of forum or map integration.

There are two check slots per process, no waiting queue, a two-second HTTP
deadline, an 8 KiB response limit and no automatic retry. Submission reserves
a slot without waiting in the revision transaction; the check itself runs only
after commit. With both slots occupied, that transaction records `overloaded`
for the new unit and revision and leaves it pending without a service call or
notification. An identical pending resubmission does not create a second audit
or check. Cancelled, overloaded and stale
work stays pending or keeps its newer decision. The existing moderator queue,
report and appeal routes remain in place. Audit outcomes contain no input or
free-form response body. No qualification credit or fake reviewer is created.

Before a separate production approval, run representative synthetic fixtures
against the actual pinned service; measure false negatives, false positives,
Chinese OCR/link coverage, resource usage and outage behavior. Verify image
and schema revisions and the effective host mapping, test rollback against the
same staging database and drain old processes before replacing them. Retain
both audit migrations when disabling screening. The added constraint value
preserves existing history; do not run Down to roll back the feature. Forum
posts/replies, map comments and all their attachments,
bio/registration coverage, community links and editorial data are not enabled
by this change.
