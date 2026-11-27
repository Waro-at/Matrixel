# Lumina Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every conversation (`/users/{userId}/conversations/{conversationId}`) and message (`/users/{userId}/conversations/{conversationId}/messages/{messageId}`) belongs exclusively to one verified authenticated user (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. **Parent Relational Integrity**: A message document cannot exist without a valid parent conversation owned by the same `userId`, and `message.conversationId` must match the path `{conversationId}`.
3. **Immutable Identity & Creation Time**: `ownerId`, `conversationId`, and `createdAt` can never be changed after creation.
4. **Temporal Integrity**: `createdAt` and `updatedAt` must always equal server `request.time`.
5. **Bounded Payloads**: All IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), strings have explicit `.size()` caps, and `attachments` is capped at `<= 6` items to protect against oversized documents.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Unauthenticated Read/Write**: `request.auth == null` reading or writing `/users/u1/conversations/c1`.
2. **Unverified Email Write**: `request.auth != null` with `request.auth.token.email_verified == false` creating a conversation.
3. **Cross-User Read/List**: User `u2` listing `/users/u1/conversations` or fetching `/users/u1/conversations/c1`.
4. **Owner Spoofing on Create**: User `u1` creating `/users/u1/conversations/c1` with `ownerId: "u2"`.
5. **Shadow / Ghost Field Injection**: User `u1` adding `isAdmin: true` or `extraField: "x"` to a conversation or message payload.
6. **ID Poisoning**: Document ID `conversationId` containing slashes, spaces, or >128 chars.
7. **Client-Spoofed Timestamp**: Sending a past or future `createdAt` / `updatedAt` instead of `serverTimestamp()`.
8. **Immutable Field Tampering**: Updating a conversation to alter `ownerId` or `createdAt`.
9. **Orphaned Message Creation**: Creating `/users/u1/conversations/nonexistent/messages/m1` without an existing or batched parent conversation.
10. **Mismatched `conversationId` in Message**: Creating `/users/u1/conversations/c1/messages/m1` with `conversationId: "c2"`.
11. **Invalid Role Injection**: Creating a message with `role: "system"` instead of `"user"` or `"assistant"`.
12. **Unbounded Array / Oversized Content Attack**: Sending 7 attachments or `content.size() > 200000`.
