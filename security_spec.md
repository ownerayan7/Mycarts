# Mcart Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Zero Secret / PII Leakage**:
   - Private secrets (`app_secrets`, `shop_secrets`) containing Razorpay Key Secrets MUST NEVER be readable outside verified App Owners (`isAdmin()`) or the respective verified Shop Owner.
   - Personal accounts (`users`) containing phone numbers, emails, addresses, and GPS coordinates MUST ONLY be readable (`get`) by the owning UID (`request.auth.uid == uid`) or verified App Owners (`isAdmin()`). `list` on `users` is restricted exclusively to `isAdmin()`.
   - Orders (`orders`), Cart (`cart_items`), and Wishlist (`saved_items`) MUST ONLY be listed/read by the owning Customer, the owning Shop Owner (`shopOwnerId == request.auth.uid`), or `isAdmin()`.
2. **Global Default-Deny Safety Net**: `match /{document=**} { allow read, write: if false; }` denies all unknown paths.
3. **Bootstrapped Multi-Admin With Email Verification Guard**:
   - `isAdminEmail()` requires `request.auth != null && request.auth.token.email_verified == true && (request.auth.token.email == 'devimahamaya11@gmail.com' || request.auth.token.email == '7ownerayan@gmail.com')`.
   - `isAdmin()` requires `isEmailVerified() && (isAdminEmail() || exists(/databases/$(database)/documents/admins/$(request.auth.uid)))`.
4. **Master Gate Relational Integrity & Ownership**:
   - Every `products`, `highlight_offers`, and `orders` document MUST reference an existing parent shop at `/shops/{shopId}`.
   - Every `orders` create MUST bind `customerId == request.auth.uid`, `orderStatus == 'Placed'`, and `shopOwnerId == get(/shops/{shopId}).data.ownerUserId`.
   - Every `reviews` create MUST prove a Delivered order (`get(/orders/{orderId}).data.orderStatus == 'Delivered' && customerId == request.auth.uid && shopId == incoming().shopId`).
5. **Anti-Update-Gap & Terminal State Locks**:
   - Every `create` checks `keys().hasAll(...) && keys().hasOnly(...)` + `createdAt == request.time && updatedAt == request.time`.
   - Every `update` checks `isValid[Entity](incoming())`, `affectedKeys().hasOnly(...)`, immutable `createdAt`, immutable ownership (`ownerUserId`, `customerId`, `shopId`, `shopOwnerId`), and `updatedAt == request.time`.
   - Regular users updating `/users/{uid}` CANNOT self-escalate `role` (unless verified `isAdminEmail()` claiming `app_owner`, or claiming a valid un-claimed `/role_invites/{inviteId}` matching their verified Google email).
   - Regular Shop Owners updating `/shops/{shopId}` CANNOT self-approve (`approvalStatus` stays unchanged unless `isAdmin()` or `isEmployee()`).
   - Cancelled orders (`existing().orderStatus == 'Cancelled'`) and Delivered terminal transitions are protected against invalid customer mutations.
6. **ID Poisoning & Payload Cap Prevention**:
   - Every document ID path variable is validated by `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, length 1..128).
   - Embedded image/media data URLs are strictly capped well under Firestore's 1MB document limit (`<= 500000` chars).
7. **Zero `get()`/`exists()` inside `allow list`**: Every `allow list` predicate uses only `request.auth` and `resource.data` fields.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Read of Users / Orders**: `get(/users/usr_1)` or `list(/orders)` with `auth = null` -> DENIED.
2. **Non-Admin User Reading Another Customer's PII**: `get(/users/usr_victim)` as `{ uid: "attacker", email: "attacker@gmail.com", email_verified: true }` -> DENIED.
3. **Email Spoofing Without Verification**: `get(/app_secrets/primary)` with `{ uid: "spoof", email: "devimahamaya11@gmail.com", email_verified: false }` -> DENIED.
4. **Self-Promotion to App Owner / Employee / Admins**: `update(/users/attacker, { role: "app_owner" })` or `set(/admins/attacker, ...)` -> DENIED.
5. **Shop Owner Secret Leakage**: `get(/shop_secrets/shop_1)` by a regular customer or rival shop owner -> DENIED.
6. **Shadow Ghost Field Injection on Order or User**: `create(/orders/ord_1, { ...validOrder, isAdminApproved: true })` -> DENIED (`keys().hasOnly(...)`).
7. **Order Identity Spoofing**: `create(/orders/ord_2, { ...validOrder, customerId: "victim_uid" })` -> DENIED (`customerId == request.auth.uid`).
8. **Fake Verified Review Without Delivered Order**: `create(/reviews/rev_1, { ...validReview, orderId: "placed_only_order" })` -> DENIED (`orderStatus == 'Delivered'`).
9. **Orphaned Product Without Parent Shop (Master Gate)**: `create(/products/prod_orphan, { ...validProd, shopId: "missing_shop" })` -> DENIED (`exists(/shops/missing_shop)`).
10. **Client-Forged Timestamp / Immutable `createdAt` Mutation**: `create(/shops/shop_1, { ...validShop, createdAt: "2020-01-01T00:00:00Z" })` -> DENIED (`createdAt == request.time`).
11. **Shop Owner Self-Approval Bypass**: `update(/shops/shop_1, { approvalStatus: "approved", merchantVerified: true })` by non-admin shop owner -> DENIED.
12. **ID Poisoning & Oversized Image Payload**: `create(/products/bad..id, ...)` or `imageUrl` > 500KB -> DENIED.
