# Security Specification — Entre Nous (Firestore Rules)

## 1. Data Invariants
1. **Strict PII Isolation**: `email`, `birthdate`, `preferences`, and `permissions` reside exclusively in `/users/{userId}` and are readable/writable only by `request.auth.uid == userId`. `/profiles/{profileId}` never contains PII.
2. **Adult Age Gate**: Every `/users/{userId}` with `age` and every `/profiles/{profileId}` enforces `age is number && age >= 18 && age <= 120`.
3. **Owner-Matched Identity**: Document creation and updates validate `uid == request.auth.uid` (or `fromUid == request.auth.uid`, `senderId == request.auth.uid`, `reporterUid == request.auth.uid`).
4. **Match Containment & Master Gate**: `/matches/{matchId}` requires `request.auth.uid in participantIds` (`participantIds.size() == 2`). Subcollection `/matches/{matchId}/messages/{messageId}` uses `get(/databases/$(database)/documents/matches/$(matchId))` to guarantee only match participants read or write messages.
5. **Immutable Timestamps & Keys**: `createdAt` must equal `request.time` on creation and never change on update. `updatedAt` and `lastMessageAt` must equal `request.time`.
6. **Bounded Arrays & Media Payloads**: `interests.size() <= 10`, `photoUrls.size() <= 6`, `mediaDataUrl.size() <= 750000` (protects 1MB Firestore document limit).
7. **Verified Authenticated Access**: All user mutations require `request.auth != null && request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read of `/profiles/uid1`**: `auth = null` -> DENIED.
2. **Cross-user PII read `/users/otherUid`**: `auth.uid = 'userA'` reading `/users/userB` -> DENIED.
3. **Underage profile creation `/profiles/userA`**: `{ age: 16, ... }` -> DENIED.
4. **Shadow field injection on `/profiles/userA`**: `{ ..., isAdmin: true }` -> DENIED (`hasOnly` rejects).
5. **Client-forged `createdAt` timestamp on `/matches/m1/messages/msg1`**: `{ createdAt: '2020-01-01T00:00:00Z' }` -> DENIED (`!= request.time`).
6. **Impersonating sender in message `/matches/userA__userB/messages/m1`**: `auth.uid = 'userA'`, `{ senderId: 'userB' }` -> DENIED.
7. **Non-participant reading `/matches/userB__userC/messages/m1`**: `auth.uid = 'userA'` -> DENIED (Master Gate `get()`).
8. **Oversized ID poisoning `/profiles/<200 chars>`**: -> DENIED (`isValidId` max 128 + regex).
9. **Spoofed swipe `/swipes/userB__userA` created by `userA`**: `fromUid: 'userB'` -> DENIED.
10. **Blanket profile list bypass querying paused profiles**: `list /profiles` without `where('isPaused', '==', false)` -> DENIED.
11. **Unverified email write**: `auth.token.email_verified = false` creating `/profiles/userA` -> DENIED.
12. **Unbounded media payload > 750KB in message**: `{ mediaDataUrl: '<800KB string>' }` -> DENIED.
