# Avatar publication

The default is `AVATAR_PUBLICATION_MODE=direct`. A signed-in, active account without a publication restriction can select a catalog avatar, restore its default or upload a supported image. This includes new accounts. The existing portal and endpoints are unchanged. The server decodes and normalizes uploads before it writes them. A failed or throttled request does not change the public profile. Nicknames, other profile edits, guides and community content retain their own policies.

Direct mode takes precedence over `MODERATION_BUILTIN_AVATARS`, `MODERATION_AVATAR_TRIAGE`, `MODERATION_AVATAR_APPROVAL_REUSE` and profile screening **for avatar submissions only**. It never needs a model. Publication creates a reportable profile revision, not a human approval or qualification credit. Existing pending changes are not published by a migration: a subsequent avatar choice supersedes pending avatar revisions but leaves pending nicknames alone.

## Removal and release

The existing site-administrator removal (`DELETE /users/{id}/avatar`) clears the current avatar. For a verifiable uploaded object it also blocks that account from resubmitting the same normalized bytes. Only after determining that the image itself violates policy, pass the exact normalized object basename as `confirmedImage` on the same request to block matching future submissions across accounts. A mismatch returns a conflict. This is not a scan or purge of other profiles or CDN caches. An open report is not a ruling. A voluntary reset never creates a ruling.

If storage cannot verify the current upload because a read fails or returns inconsistent bytes, removal returns 503. No reset or ruling is committed. After storage recovers, reload the current avatar before requesting removal again: a new request acts on the then-current avatar. Do not automatically retry a removal or interpret a 503 as a successful takedown. A definitively missing original does not justify a same-image restriction.

The disposition ID is the administrator reset unit ID in moderation history. Site administrators may revoke a specific disposition using `POST /moderation/avatar-dispositions/{id}/release` with a JSON `reason`. An overturned appeal of its hide decision also lifts that disposition. Neither restores an obsolete public value or cancels another effective ruling. Old administrator resets with a matching hide decision and a byte-verified approval can be matched account-locally. Unknown historical reset reasons, unverified objects, general report text and past model results are not content-wide decisions. There is no production data backfill.

A legacy rejection with an active violation on the exact avatar-only revision prevents automatic publication by that owner when the original object can be verified. An upheld report on the owner's verified approval is also grounds to require fresh independent review. These are not cross-account content findings. An absent original is not proof, and a temporary storage outage fails the request without storing the incoming bytes. A later independent approval or an explicit release of the particular adverse decision or upheld report is respected.

## Deploy and revert

Release the reviewed Go image with its normal core migrations to every API replica. No portal release, model host, paid service or additional enablement setting is required. Check each serving replica's runtime version before declaring completion. Mixed old binaries can still queue submissions and do not know the new rulings. Drain old writers before opening traffic to the new policy.

To return to prior review behavior, keep this version and schema, set `AVATAR_PUBLICATION_MODE=legacy` on every API replica and restart it. The previous built-in, profile screening, avatar triage and approval-reuse settings then govern new submissions. Effective image dispositions still apply. This is not a retroactive review of already published avatars. Do not roll the database back or run an older writer against new dispositions.

## Isolated verification

Use only a disposable PostgreSQL database: the Go integration harness resets its core schema. Build the unmodified portal via `VITE_API_BASE_URL=. pnpm --filter meta build` from `frontend/` after installing the locked packages and Playwright Chromium. Set `ARKIVE_TEST_POSTGRES_URL` to the isolated database and `ARKIVE_DIRECT_AVATAR_BROWSER=1`. From `backend-go/`, run `go test ./internal/core -run '^(TestDirectAvatar.*|TestAvatarApprovalReuse)$' -count=1 -v`. The browser submits an image at the player editor, reloads, and checks an anonymous profile and decoded image. This fixture uses a real Go router and PostgreSQL with synthetic accounts and in-memory object storage, not production data or a live bucket.
