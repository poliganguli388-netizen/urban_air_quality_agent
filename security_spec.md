# Aura Firestore Security Specification

## 1. Data Invariants
1. **Identity & Verified Email Gate**: Every read and write requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **Master Ownership Gate**: Every `/users/{userId}/...` subcollection document (`private`, `savedLocations`, `advisories`) requires the parent `/users/{userId}` document to exist with `uid == request.auth.uid` on single-document reads/creates/updates/deletes, and enforces `resource.data.uid == request.auth.uid` directly on `list` queries without invoking `get()`.
3. **Immutable Ownership & Temporal Integrity**: `uid` must equal `request.auth.uid` on create and remain immutable on update. `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time`.
4. **Strict Schema & Size Bounds**: Every document enforces exact `keys().hasAll(...)` and `keys().hasOnly(...)` on create, action-scoped `affectedKeys().hasOnly(...)` on update, strict enum checks, coordinate bounds (`latitude` in `[-90, 90]`, `longitude` in `[-180, 180]`), and bounded string lengths.
5. **PII Isolation**: User email and display name live exclusively inside `/users/{userId}/private/{privateId}` and are readable/writable solely by the verified owner.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Write**: Create `/users/userA` with `request.auth == null` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Create `/users/userA/private/info` with `email_verified: false` -> `PERMISSION_DENIED`.
3. **Cross-User Profile Hijack**: Authenticated `userB` writes `/users/userA` -> `PERMISSION_DENIED`.
4. **UID Spoofing Inside Payload**: Authenticated `userA` creates `/users/userA/savedLocations/loc1` with `uid: "userB"` -> `PERMISSION_DENIED`.
5. **Orphaned Subcollection Write**: Authenticated `userA` creates `/users/userA/advisories/adv1` before parent `/users/userA` exists -> `PERMISSION_DENIED`.
6. **Shadow Ghost Field Injection**: Authenticated `userA` creates `/users/userA` with extra `isAdmin: true` field -> `PERMISSION_DENIED`.
7. **Immutable Timestamp Tampering**: Authenticated `userA` creates `/users/userA/savedLocations/loc1` with backdated `createdAt` (`!= request.time`) -> `PERMISSION_DENIED`.
8. **Immutable Field Mutation on Update**: Authenticated `userA` updates `/users/userA` changing `uid` or `createdAt` -> `PERMISSION_DENIED`.
9. **Path ID Poisoning**: Authenticated `userA` writes `/users/userA/savedLocations/bad$id..with spaces` -> `PERMISSION_DENIED`.
10. **Denial-of-Wallet Oversized Prompt**: Authenticated `userA` updates `/users/userA` with `customPrompt` > 12,000 chars -> `PERMISSION_DENIED`.
11. **Invalid Enum / Out-of-Range Coordinates**: Authenticated `userA` creates `/users/userA/savedLocations/loc1` with `latitude: 145` -> `PERMISSION_DENIED`.
12. **Blanket Collection Scrape (`list`)**: Authenticated `userB` queries `savedLocations` owned by `userA` -> `PERMISSION_DENIED`.
