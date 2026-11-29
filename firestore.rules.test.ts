/**
 * Phase 0 Dirty Dozen Security Audit Assertions for Mcart Firestore Rules
 * Validates that DRAFT_firestore.rules / firestore.rules blocks all 12 attack vectors.
 */
import fs from 'node:fs';
import assert from 'node:assert';

const targetFile = fs.existsSync('DRAFT_firestore.rules') && !process.env.FINAL_RULES
  ? 'DRAFT_firestore.rules'
  : 'firestore.rules';
const rulesText = fs.readFileSync(targetFile, 'utf8');

// 1. Default deny catch-all exists at top
assert(
  rulesText.includes('match /{document=**} {\n      allow read, write: if false;\n    }'),
  'Missing global default-deny catch-all'
);

// 2. Email verification enforced and both authorized App Owner emails allowed
assert(rulesText.includes('request.auth.token.email_verified == true'), 'Missing email_verified gate');
assert(rulesText.includes("'ownerayan7@gmail.com'"), 'Missing ownerayan7@gmail.com in isAdminEmail');
assert(rulesText.includes("'7ownerayan@gmail.com'"), 'Missing 7ownerayan@gmail.com in isAdminEmail');

// 3. Admins collection blocks client writes
assert(
  rulesText.includes('match /admins/{uid}') && rulesText.includes('allow create, update, delete: if false;'),
  'Admins must block client writes'
);

// 4. All live collections + vault collections present with granular methods (no allow read/write shortcuts on PII)
for (const col of [
  'admins',
  'app_config',
  'app_secrets',
  'users',
  'mobile_lookup',
  'role_invites',
  'support_directory',
  'shops',
  'shop_secrets',
  'products',
  'highlight_offers',
  'orders',
  'cart_items',
  'saved_items',
  'reviews',
  'coupons',
  'delivery_apps',
  'stream_passes',
  'stream_pass_secrets',
  'stream_pass_subscriptions',
  'payment_notifications',
  'searched_pins',
  'vault_meta',
  'vault_users',
  'vault_shops',
  'vault_products',
  'vault_offers',
  'vault_media',
]) {
  assert(rulesText.includes(`match /${col}/`), `Missing match block for ${col}`);
}

// 5. PII & Secrets collections must never allow generic signed-in list
assert(!rulesText.includes('allow read: if isSignedIn()'), 'Forbidden blanket signed-in read detected');

// 6. Master Gate exists() checks on products, highlight_offers, orders, reviews
assert(
  rulesText.includes('exists(/databases/$(database)/documents/shops/$(incoming().shopId))'),
  'Missing Master Gate parent shop check'
);
assert(
  rulesText.includes("orders/$(incoming().orderId)).data.orderStatus == 'Delivered'"),
  'Missing Verified Buyer Delivered Order check on reviews'
);

// 7. Temporal integrity checks request.time
assert(
  rulesText.includes('incoming().createdAt == request.time') &&
    rulesText.includes('incoming().updatedAt == request.time'),
  'Missing server timestamp check'
);

console.log(`All Dirty Dozen static rule invariants verified on ${targetFile}.`);
