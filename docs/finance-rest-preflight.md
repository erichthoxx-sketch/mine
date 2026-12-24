# Read-only server preflight candidate (not connected to the import button)

## Observed issue and scope

The existing SDK collection query and fresh snapshot listeners can time out even when a single-document server transaction works. This is compatible with a problem on the SDK query/listen path (network, streaming, browser or multi-tab persistence), but does not establish a cause. No production query, credential, or data was used to test this module.

The official Firestore REST API accepts the active user's Firebase Authentication ID token and applies existing Firestore Security Rules:
https://firebase.google.com/docs/firestore/use-rest-api#authentication_and_authorization

The candidate uses only the existing user's UID, two direct collection queries under that UID, an explicit **read-only** transaction, and no new permissions. It never uses an administrator/service-account token, arbitrary endpoint, proxy, token persistence, logging, or redirect. The token exists only while calling the fixed Google API endpoint. Permission denial is terminal, not retried through another identity. If App Check or browser policy rejects the request, leave it blocked.

## Snapshot contract

- Firestore SDK account object/UID must match at entry and throughout; require explicit false pending-write metadata for both collections and bounded `waitForPendingWrites`.
- First REST `runQuery` starts a read-only transaction; second uses its validated opaque base64 transaction ID. A read-only Firestore transaction is documented as giving a consistent snapshot in time (the server SDK notes it may be as much as 60 seconds old): https://docs.cloud.google.com/nodejs/docs/reference/firestore/latest/firestore/firestore . The general `RunQuery` response also permits monotonically increasing `readTime` values, guaranteeing that previously returned documents did not change. We deliberately require the same exact, fresh, server-issued time across all data frames and both collections. A legitimate progression can therefore be rejected by this conservative candidate; that is a **snapshot-proof rejection, not an outage diagnosis**. We do not infer a pinned timestamp or silently accept differently stamped results. If this happens during a later authorized diagnostic, review explicit `readOnly.readTime` pinning using a server-issued timestamp separately. No pagination limit, offset or collection-group traversal is requested.
- Require fully consumed valid JSON stream, no error/skipped rows, explicit server read time even for empty data, no duplicate/out-of-owner document IDs. Optional `done` may terminate the stream, but is not mandatory per API. HTTP bytes are limited as they arrive (24 MiB maximum per response, or a smaller test cap), with early Content-Length rejection, strict UTF-8 decoding and cancellation on overflow/timeout. No fallback to unbounded `response.text()`; missing stream support fails closed. Fail closed on unsupported Firestore value types or non-safe numbers rather than silently changing the schema.
- The result is a deep-frozen pair of decoded arrays. It is returned only after checking account and pending flags again. Global timeout cancels HTTP requests. Read-only rollback runs best-effort within its own short timeout; the transaction can expire without writes if cleanup is unavailable.
- The module is not called by current production import code, and no live behavior is claimed. Tests use synthetic responses and a fake credential string.

Official API:
- https://firebase.google.com/docs/firestore/reference/rest/v1/projects.databases.documents/runQuery
- https://firebase.google.com/docs/firestore/reference/rest/v1/TransactionOptions
- https://firebase.google.com/docs/firestore/reference/rest/v1/projects.databases.documents/rollback

## Required before any actual CSV save

The current flow `salesReady()` returns a boolean then reads mutable listener-cache fields. Do not copy this REST result into `store.data` and rely on subsequent listeners. Preview must consume the immutable pair directly and must not allow save if the authenticated account changed.

A fresh read-only snapshot **is a point-in-time preview, not a global edit lock**. `waitForPendingWrites` acknowledges only writes pending at invocation; later writes can start. False pending metadata and unchanged account are checked before/after each asynchronous operation, but cannot eliminate concurrent server writers or events not yet delivered. The reader releases its read-only transaction before returning and never acquires an import/writer lock. A fresh read-only snapshot does not lock the database against new writes. Re-read/validate after explicit approval and before applying the plan. Existing `putMany` and the separate history write do not make a compare-and-set transaction. An import can still race another writer adding a different price row for the same date/book/kind. Firestore client transactions read named documents, not arbitrary query phantoms; rely on a shared generation/lease, checked by all affected sales writers (imports, manual edits, restore/deletes), and atomic compare-and-set for exact affected docs and history before applying any changed rows. Preserve the existing monotonic/idempotent `safeSalesImport` checks. If the lock, account, pending state, or source changes, refresh the preview rather than applying stale results. Do not switch to privileged REST writes or disable security rules to get past a denied read.

A later, reviewed read-only UI test could compare the snapshot against the existing CSV without enabling a Save action. It should first verify connectivity in the normal authenticated application using the user's own session. No live retry, token access, write, or deployment is part of this source-only candidate.
