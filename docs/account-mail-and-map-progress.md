# Account email verification and map progress

Deploy the core API and its migrations before the portal and game clients.

## Mail

Users request verification from the account profile editor and paste the full
code from their email. Verification is explicit; merely opening a message
does not change the account. The code is bound to the account and its current
address. Unknown, inactive and already verified recipients get the same
acknowledgement. An acknowledgement does not assert delivery.

With Tencent SES, retain the existing reset template and configure
`SES_VERIFY_TEMPLATE_ID` to a **different approved template** with the
existing sender. It takes `name` and `token`; render the token as selectable
text and direct the reader to the Arkive account profile editor. Do not
include tracking links or log the code. SMTP deployments send a separate
plain-text/HTML verification message using their current relay. No transport
means no verification mail. Validate delivery to a designated test mailbox
after configuring the provider; unit tests cannot establish deliverability.

## Map completion

Completions are private per account, game, map and marker identity namespace.
They are stored by full marker ID, not by array position or display label.
Schema version 1 assumes the game exporter retains the meaning of its IDs.
Before reassigning existing IDs, migrate them explicitly or introduce a new
namespace. A map rebuild must not silently reuse an ID for another point.

Writes set one marker's desired state. They are idempotent; changes to
different points do not replace each other. Clearing targets only the named
map of the authenticated account. The client reads on entry, reconnect and
window focus. A failed account write never becomes a guest completion.
Guest records remain local and are not automatically imported into an account.
