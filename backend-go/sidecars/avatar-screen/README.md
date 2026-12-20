# Local CPU avatar triage

This worker provides optional local risk signals for human reviewers, not a comprehensive
classifier. All switches below default off. No frontend or publisher changes
are required. Do not enable broad profile or community screening for this rollout.

| Core option | Effect |
| --- | --- |
| `MODERATION_BUILTIN_AVATARS=true` | Existing, independent publication of allowed system presets and reset for unrestricted active users. |
| `MODERATION_AVATAR_TRIAGE=true`, `MODERATION_AVATAR_TRIAGE_PORT=25892` | Hold custom uploads, even for trusted users. Check eligible, normalized PNG/JPEG avatars only. Preserve the old public avatar until a human approves the revision. |
| `MODERATION_AVATAR_APPROVAL_REUSE=true` (requires triage) | Allow one explicit switch back to the same account's exact human-approved normalized bytes within the original 24 hours. No backfill from legacy decisions. |

The vision model is the original MobileNetV2, not MobileNetV2Mid or Inception:
[NSFWJS 4.4.0](https://www.npmjs.com/package/nsfwjs/v/4.4.0), by Infinite Red,
bundles the weights from [GantMan/nsfw_model](https://github.com/GantMan/nsfw_model).
The package is MIT; the upstream project grants MIT except as otherwise noted
([upstream license](https://github.com/GantMan/nsfw_model/blob/master/LICENSE)).
Keep the supplied notices with the installation. The lockfile pins the package
and runtime artifacts by integrity. The 2,619,461-byte decoded quantized weight
shard is checked on each start (SHA-256
`8e7dddbb16acacc1bf1601b1b8a761e730ff934b7f2d7771312b2f000e5f5f13`).
Nothing loads from a CDN; no weights ship in git, the portal or the core image.

Offline text recognition uses Tesseract.js 7.0.0 (Apache-2.0), English and
simplified Chinese integer language files from @tesseract.js-data 1.0.0
(MIT packaging, upstream Tesseract traineddata Apache-2.0). jsQR 1.4.0
(Apache-2.0) detects QR codes without visiting the encoded target. Preserve
the upstream license notices. Nothing logs the recognized text or payload.

**Decision boundary.** The vision model evaluates five scores. A sum of at
least 0.8 for Porn and Hentai requests manual safety review, not rejection or
a penalty. The cutoff is a triage heuristic, not a calibrated probability of
harm. Drawing and cartoon style are not risk triggers. A lower score still
needs review. A QR code, recognized link, or combined incentive and action
can escalate a case. An isolated word, including SALE, is not a violation.
OCR and simple rules do not establish intent or cover all advertising,
languages, scams, gore, violence or sexual content. The backend enforces this boundary even against
a false safe result. No custom avatar is automatically approved by this model.
This mode takes precedence for custom avatars if broad profile screening is
also enabled. It does not send names or community content to the worker.

**One-time switch back.** Only a fresh, byte-verified site administrator decision
for an eligible owner mints a grant. A complete local check with no recognized
text or QR and a combined Porn/Hentai/Sexy score below 0.2 can request a
lookup, never approve new content. Core re-reads and verifies the immutable
bytes, owner, current revision, latest matching decision, account eligibility,
report holds, remaining use and original deadline in the publication transaction.
The model audit stays incomplete; the grant ledger links the published unit to
its original human decision. There is no new human decision or reviewer credit.
Selecting the already-public avatar is not a saving and does not spend a use.
An open report freezes the grant without hiding the avatar. An upheld report
on either unit or a revoked decision clears only a current avatar still
dependent on that grant. Dismissal of all open reports allows an explicit
reselection only within the original unused window; nothing replays automatically.

An administrator removing a current avatar through the account management route
also revokes its specific approval and records the actor on the hide decision.
This still applies when grants are no longer being issued. Removal supersedes
pending avatar revisions; a concurrent independent approval may return a conflict
to the administrator, who must reload the profile before choosing to remove it.
A player's voluntary reset does not revoke an otherwise valid grant. Keep the
moderation ledger and the administrator reset revisions on rollback.

One active inference and one bounded waiting request; further arrivals fail closed. The worker checks input size and
dimensions, returns 503 on overload and ends timed-out inferences; run it under
a supervisor. The core has its own two-slot limit and deadline. Its existing
revision audit records the versioned policy and outcome (review, incomplete,
manual, overloaded or unavailable); there are no images, URLs or scores in
logs. The model keeps no image history. Core's existing private candidate
storage, human review, reporting and appeal policies are unchanged.

## Install and verify in staging

1. Prepare a dedicated directory outside all web roots. Install Node 22 LTS
   with WASM SIMD. From this directory run `npm ci --omit=dev --ignore-scripts
   --no-audit --no-fund` and `node prepare-ocr.cjs` against an approved registry or prefilled cache. Keep
   this install step separate from the offline runtime; do not mount credentials
   or account data. For QA, install dev dependencies, prepare the OCR files
   and run `npm test`. The eight subject-labelled Font Awesome Free icons are
   by Fonticons (CC BY 4.0); the QR and text controls are synthetic. Neither
   constitutes independent moderation labels for actual uploads. No GPU or paid API.
2. For a Linux systemd host, put the installed directory under
   `/opt/arkive/avatar-screen`; install the included unit, with the actual
   Node path. The worker must share **core's network namespace**. For a
   containerized core, provision a stable operator-managed namespace handle
   and set `NetworkNamespacePath=` to it in the unit override. Verify it
   again after core recreation. Host loopback and container loopback are not
   interchangeable. Do not publish a port, use a proxy, or weaken egress
   restrictions to make it reachable. Without an approved namespace handle,
   do not start the service for a containerized core.
3. Start the unit in staging, confirm `/readyz` on loopback returns 200
   **from that core namespace** and confirm the runtime cannot initiate
   outbound connections or write content to persistent storage. The unit
   denies connect, disables core dumps and swap, and limits memory to 512 MiB.
   Require matching kernel/systemd support, a swap-free runtime, no body
   capture/profiling and a separately maintained service account boundary.
4. Use the reviewed core binary and Compose environment mapping. With a fresh
   disposable PostgreSQL and the local sidecar, set only
   `ARKIVE_TEST_AVATAR_TRIAGE_PORT` and `ARKIVE_TEST_POSTGRES_URL` for
   `go test ./internal/core -run '^TestAvatar(OnlyTriage|ApprovalReuse)$' -count=1 -v`
   under backend-go. This test resets the test schema. Check pending state,
   unchanged public avatar, versioned audit and eventual human approval. Verify
   a restricted user, built-in preset/reset and an outage independently.
5. **Stop/rollback:** turn off approval reuse and recreate core to disable new
   grants and consumption without disabling report/revocation enforcement. Keep
   the grant tables and triggers. Stop the worker and keep avatar triage enabled
   for fail-closed manual handling (including when both built-in and broad
   profile switches are off). Disabling the triage flag requires recreating
   core; with neither other policy enabled, pre-existing trusted-tier direct
   publication can resume. Do not do this when manual review is required.
   Pending candidates, reports, audits and prior decisions are not replayed.

On a 13th-gen i7-13700KF, isolated Linux, Node 22.17.0, a cold worker became
ready in about 2.2 s and peaked near 334 MiB RSS. Four synthetic 256x256
avatars took 49-94 ms each; two concurrent submissions completed in 47 and
91 ms; a third concurrent submission received 503 in 2 ms. Reserve one CPU and start staging
with 512 MiB **available for the worker alone**. This is not a production SLA.
An artificial sale graphic did not trigger the sexual-content threshold; it
still needed manual review. No harmful ground-truth set or representative
user sample was evaluated; precision and recall are unknown.
