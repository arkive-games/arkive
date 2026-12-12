# Account, feedback and progress release handoff

## Included in this PR

| Surface | What works with this API and a migrated database |
| --- | --- |
| Private site feedback | Signed-in visitors submit through Contact and read their own paginated history. Site administrators list open or resolved tickets and mark tickets resolved. Feedback is not a public thread or a moderation report. |
| Email verification | An unverified account requests a message in Edit Profile and submits the code. Request acknowledgement does not guarantee delivery. The resend timer is a UI convenience; server limits remain authoritative. |
| Private progress | AION2, Palworld and PBZ map markers, Glimmith intro puzzles and V Rising V Blood bosses read and update account progress. V Blood uses boss prefab IDs, not individual encounter locations. Guest progress stays on the device; signing in does not upload it. This is guide progress, not game-save synchronization. |

Forum post/comment reporting was already integrated before this PR. Do not use
site feedback to report forum content. Retired AION2 legacy features are out of scope.

## Backend contracts implemented

| Surface | Delivered contract and acceptance coverage |
| --- | --- |
| RO3 cloud builds (`backend-go/internal/ro3`, `frontend/apps/ro3/src/lib/apiBuildGateway.ts`) | Implements [the cloud build contract](ro3-build-cloud-frontend-contract.md): private owner drafts, retry-safe creates (`requestId`), revision-checked updates/unpublish/delete, isolated per-account favorites, public snapshots (`editable: false`), and unified moderation policy gating (`pending` vs `published` outcomes). |
| Unified moderation cases & trust governance (`backend-go/internal/core/policy`, `frontend/apps/meta/src/moderation/apiGateway.ts`) | Implements scoped report and appeal case queues, revision-checked case decisions, appeal restoration and violation overturns, author private decision history with persisted 14-day appeal deadlines, and site-administrator-only revision-checked trust adjustments (`grant`, `restrict`, `restore`) with audit history. |
| Moderation outcome notifications (`backend-go/internal/core/notify`, `backend-go/internal/core/policy`) | Delivers private moderation notifications linked to `moderationUnitId` and `moderationCaseId` without duplicating notices on appeal overturns. |

## Release order for new dependencies

Frontend deployment starts on eligible pushes; backend release waits for master
CI. Never depend on the two workflows finishing in order. Ship additive schema
and backwards-compatible API changes first, with the new entry still disabled
or in a later PR. Record the migration result, running backend revision and a
read-only capability probe before enabling the client. A published image or a
green workflow is insufficient. Keep old clients working during rollback.

In isolation, run the new frontend against the old backend: unavailable endpoints,
invalid receipts and lost replies must not report success or discard drafts.
Verify recovery and disabling the entry without a destructive rollback. Perform
production writes below only with separate authorization and designated accounts;
independent review reads the resulting evidence.

## Production release checklist

1. Back up the database and apply the new core migrations with the Go release
   before enabling the portal and game bundles. Do not start the retired Python service.
2. Configure a dedicated approved Tencent SES verification template or the
   existing SMTP relay. Follow [the mail and progress runbook](account-mail-and-map-progress.md);
   do not reuse the password-reset template or put credentials in this repository.
3. With designated test accounts, receive and use a real verification email,
   reload Edit Profile and verify the address remains confirmed. Check that the
   password-reset mail still uses its own template.
4. Submit a private feedback ticket, resolve it as an administrator, check its
   status as the author and verify an unrelated account cannot read it.
5. With two independent signed-in sessions, mark a point, focus the second
   session and check the same map. Clear after confirmation, then check that
   another map, a different account and guest storage are unchanged.

Opening or merging this PR is not evidence of production deployment, mailbox
delivery or live acceptance of these workflows.
