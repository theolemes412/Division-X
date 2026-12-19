# Security Specification — Division X

## 1. Data Invariants

1. **Identity & Ownership**: Every `/divisions/{divisionId}` document requires `ownerId == request.auth.uid` and `request.auth.token.email_verified == true`.
2. **Master Gate on Subcollections**: Every document under `participants`, `categories`, `expenses`, and `payments` requires the parent `/divisions/{divisionId}` document to exist and belong to `request.auth.uid`, and its `divisionId` and `ownerId` fields must remain immutable after creation.
3. **Integer-Cent Financial Integrity**: `unitAmountCents`, `totalAmountCents`, and `amountCents` must be integers (`is int`) with non-negative bounds (`>= 0`, and `amountCents > 0` for payments).
4. **Strict Key & Size Containment**: Every document enforces `keys().hasAll(...)` and `keys().hasOnly(...)` on creation, `affectedKeys().hasOnly(...)` on update, and `.size()` bounds on every string and map to prevent shadow fields and payload exhaustion.
5. **Temporal Integrity**: `createdAt` is locked to `request.time` on create and immutable on update; `updatedAt` is locked to `request.time` on create and update.
6. **PII Isolation**: `/users/{userId}` stores email and Pix defaults with strictly owner-only `get`, `create`, and `update` access (`list` and `delete` denied).
7. **Terminal Reversal Lock**: Reversed payments (`status == 'reversed'`) cannot be reactivated or modified once reversed.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unauthenticated Division Create**: `{ id: "div1", ownerId: "attacker", name: "Test" }` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Identity Spoofing on Division Create**: Authenticated as `userA`, sending `{ ownerId: "userB", ... }` -> `PERMISSION_DENIED`.
3. **Unverified Email Bypass**: Authenticated with `email_verified: false` attempting write -> `PERMISSION_DENIED`.
4. **Shadow / Ghost Field Injection**: Division create including `{ isAdmin: true, role: "superadmin" }` -> `PERMISSION_DENIED`.
5. **ID Poisoning (1.5KB Document ID)**: Creating `/divisions/<1500_chars>` or invalid regex ID `div/../../etc` -> `PERMISSION_DENIED`.
6. **Cross-Tenant Subcollection Orphan Write**: `userB` attempting to create `/divisions/divOwnedByUserA/expenses/exp1` with `ownerId: "userB"` -> `PERMISSION_DENIED`.
7. **Immutable Field Tampering (`ownerId` / `createdAt`)**: Updating `divisions/div1` changing `ownerId` or `createdAt` -> `PERMISSION_DENIED`.
8. **Client Timestamp Forgery**: Creating a division with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
9. **Negative Financial Amount**: Creating an expense with `totalAmountCents: -5000` or payment with `amountCents: 0` -> `PERMISSION_DENIED`.
10. **PII Scraping / Blanket List on `/users`**: Authenticated user attempting `list` on `/users` or `get` on `/users/otherUserId` -> `PERMISSION_DENIED`.
11. **Terminal State Violation on Reversed Payment**: Attempting to update a payment whose `existing().status == 'reversed'` back to `'confirmed'` -> `PERMISSION_DENIED`.
12. **Unfiltered Collection Query**: Attempting `list` on `/divisions` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED`.
