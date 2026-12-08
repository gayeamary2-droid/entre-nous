/**
 * Security Rules Specification Verification Suite (Dirty Dozen Reference)
 * Maps each of the 12 adversarial payloads in security_spec.md to expected PERMISSION_DENIED outcomes.
 */

export interface SecurityRuleTestCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  rationale: string;
}

export const DIRTY_DOZEN_CASES: SecurityRuleTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated profile read',
    collectionPath: '/profiles/userA',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    rationale: 'Requires isSignedIn() && isVerified().',
  },
  {
    id: 2,
    name: 'Cross-user private PII read',
    collectionPath: '/users/userB',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    rationale: 'Requires request.auth.uid == userId.',
  },
  {
    id: 3,
    name: 'Underage profile creation (age 16)',
    collectionPath: '/profiles/userA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidPublicProfile enforces age >= 18 && age <= 120.',
  },
  {
    id: 4,
    name: 'Shadow field injection (isAdmin: true)',
    collectionPath: '/profiles/userA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'data.keys().hasOnly(...) rejects unknown keys.',
  },
  {
    id: 5,
    name: 'Client-forged createdAt timestamp',
    collectionPath: '/matches/userA__userB/messages/msg1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Requires incoming().createdAt == request.time.',
  },
  {
    id: 6,
    name: 'Sender spoofing in chat message',
    collectionPath: '/matches/userA__userB/messages/msg1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Requires incoming().senderId == request.auth.uid.',
  },
  {
    id: 7,
    name: 'Outsider reading match messages',
    collectionPath: '/matches/userB__userC/messages/msg1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    rationale: 'Master Gate checks request.auth.uid in parent match participantIds.',
  },
  {
    id: 8,
    name: 'Oversized document ID poisoning',
    collectionPath: '/profiles/' + 'a'.repeat(200),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidId enforces id.size() <= 128.',
  },
  {
    id: 9,
    name: 'Forged swipe on behalf of another user',
    collectionPath: '/swipes/userB__userA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'Requires fromUid == request.auth.uid and swipeId prefix match.',
  },
  {
    id: 10,
    name: 'List query scraping paused or incomplete profiles',
    collectionPath: '/profiles',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    rationale: 'allow list requires resource.data.isPaused == false && resource.data.isComplete == true.',
  },
  {
    id: 11,
    name: 'Unverified email user write',
    collectionPath: '/profiles/userA',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isVerified() requires request.auth.token.email_verified == true.',
  },
  {
    id: 12,
    name: 'Oversized media payload (>750KB)',
    collectionPath: '/matches/userA__userB/messages/msg1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    rationale: 'isValidChatMessage bounds mediaDataUrl.size() <= 750000.',
  },
];
