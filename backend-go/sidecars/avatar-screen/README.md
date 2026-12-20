# Local CPU avatar triage

This worker is an optional signal for human reviewers, not a comprehensive
classifier. Both switches below default off. No frontend or publisher changes
are required. Do not enable broad profile or community screening for this rollout.

| Core option | Effect |
| --- | --- |
| `MODERATION_BUILTIN_AVATARS=true` | Existing, independent publication of allowed system presets and reset for unrestricted active users. |
| `MODERATION_AVATAR_TRIAGE=true`, `MODERATION_AVATAR_TRIAGE_PORT=25892` | Hold custom uploads, even for trusted users. Check eligible, normalized PNG/JPEG avatars only. Preserve the old public avatar until a human approves the revision. |

The model is the original MobileNetV2, not MobileNetV2Mid or Inception:
[NSFWJS 4.4.0](https://www.npmjs.com/package/nsfwjs/v/4.4.0), by Infinite Red,
bundles the weights from [GantMan/nsfw_model](https://github.com/GantMan/nsfw_model).
The package is MIT; the upstream project grants MIT except as otherwise noted
([upstream license](https://github.com/GantMan/nsfw_model/blob/master/LICENSE)).
Keep the supplied notices with the installation. The lockfile pins the package
and runtime artifacts by integrity. The 2,619,461-byte decoded quantized weight
shard is checked on each start (SHA-256
`8e7dddbb16acacc1bf1601b1b8a761e730ff934b7f2d7771312b2f000e5f5f13`).
Nothing loads from a CDN; no weights ship in git, the portal or the core image.

**Decision boundary.** One CPU WASM thread evaluates five scores. A sum of at
least 0.8 for Porn and Hentai requests manual safety review, not rejection or
a penalty. The cutoff is a triage heuristic, not a calibrated probability of
harm. Drawing and cartoon style are not risk triggers. A lower score still
needs review: the model does not cover ads, text, QR links, scams, gore, or
every form of sexual content. The backend enforces this boundary even against
a false safe result. No custom avatar is automatically approved by this model.
This mode takes precedence for custom avatars if broad profile screening is
also enabled. It does not send names or community content to the worker.

One active inference, no waiting queue. The worker checks input size and
dimensions, returns 503 on overload and ends timed-out inferences; run it under
a supervisor. The core has its own two-slot limit and deadline. Its existing
revision audit records the versioned policy and outcome (review, incomplete,
manual, overloaded or unavailable); there are no images, URLs or scores in
logs. The model keeps no image history. Core's existing private candidate
storage, human review, reporting and appeal policies are unchanged.

## Install and verify in staging

1. Prepare a dedicated directory outside all web roots. Install Node 22 LTS
   with WASM SIMD. From this directory run `npm ci --omit=dev --ignore-scripts
   --no-audit --no-fund` against an approved registry or prefilled cache. Keep
   this install step separate from the offline runtime; do not mount credentials
   or account data. Run `npm test` with synthetic inputs. No GPU or paid API.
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
   `go test ./internal/core -run '^TestAvatarOnlyTriage$' -count=1 -v`
   under backend-go. This test resets the test schema. Check pending state,
   unchanged public avatar, versioned audit and eventual human approval. Verify
   a restricted user, built-in preset/reset and an outage independently.
5. **Stop/rollback:** stop the worker first and keep avatar triage enabled
   for fail-closed manual handling (including when both built-in and broad
   profile switches are off). Disabling the triage flag requires recreating
   core; with neither other policy enabled, pre-existing trusted-tier direct
   publication can resume. Do not do this when manual review is required.
   Pending candidates, reports, audits and prior decisions are not replayed.

On a 13th-gen i7-13700KF, isolated Linux, Node 22.17.0, a cold worker became
ready in about 1.5 s and peaked near 216 MiB RSS. Four synthetic 256x256
avatars took 43-58 ms each; with two concurrent submissions one took 44 ms
and the other received 503 in 1 ms. Reserve one CPU thread and start staging
with 512 MiB **available for the worker alone**. This is not a production SLA.
An artificial sale graphic did not trigger the sexual-content threshold; it
still needed manual review. No harmful ground-truth set or representative
user sample was evaluated; precision and recall are unknown.
