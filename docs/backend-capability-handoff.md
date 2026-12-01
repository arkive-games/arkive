# Account, feedback and progress release handoff

## Included in this PR

| Surface | What works with this API and a migrated database |
| --- | --- |
| Private site feedback | Signed-in visitors submit through Contact and read their own paginated history. Site administrators list open or resolved tickets and mark tickets resolved. Feedback is not a public thread or a moderation report. |
| Email verification | An unverified account requests a message in Edit Profile and submits the code. Request acknowledgement does not guarantee delivery. The resend timer is a UI convenience; server limits remain authoritative. |
| Private progress | AION2, Palworld and PBZ map markers, Glimmith intro puzzles and V Rising V Blood bosses read and update account progress. V Blood uses boss prefab IDs, not individual encounter locations. Guest progress stays on the device; signing in does not upload it. This is guide progress, not game-save synchronization. |

Forum post/comment reporting was already integrated before this PR. Do not use
site feedback to report forum content. Retired AION2 legacy features are out of scope.

## Backend contracts still needed

| Owner | Missing work and acceptance criteria |
| --- | --- |
| RO3 backend integration (tc-imba) | Implement [the cloud build contract](ro3-build-cloud-frontend-contract.md): private owner drafts, retry-safe creates, revision-checked updates, favorites and public snapshots. Only approved revisions should appear publicly. Then replace the unavailable production adapter and validate with two accounts. |
| Moderation backend and portal adapter owners | The portal can list and decide content units; its unified reports, appeals and trust sections do not read real cases. The existing forum report queue is not an all-content case API. Supply scoped lists, revision-checked case decisions, appeal/restoration and administrator-only trust adjustments with auditable reasons. Wire the real adapter and verify forbidden roles cannot act. |
| Moderation and notification backend owners | Connect case outcomes to affected users and the corresponding content/case, under the [moderation policy](ARKIVE_CONTENT_MODERATION_SPEC.yaml). Existing forum notifications alone do not establish case notification delivery. Verify an appeal, resulting visibility, audit history and recipient notification together. |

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
