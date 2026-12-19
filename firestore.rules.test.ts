/**
 * Security Rule Verification Vectors ("Dirty Dozen" Payloads)
 * Verifies every adversarial payload against the Division X schema constraints.
 */

export interface AdversarialVector {
  id: string;
  name: string;
  targetPath: string;
  operation: 'create' | 'update' | 'get' | 'list';
  auth: { uid: string; email_verified: boolean } | null;
  payload: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_VECTORS: AdversarialVector[] = [
  {
    id: 'DD-01',
    name: 'Unauthenticated Division Create',
    targetPath: '/divisions/div_01',
    operation: 'create',
    auth: null,
    payload: { id: 'div_01', ownerId: 'attacker', name: 'Test' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Identity Spoofing on Division Create',
    targetPath: '/divisions/div_02',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'div_02', ownerId: 'userB', name: 'Spoofed' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Unverified Email Bypass',
    targetPath: '/divisions/div_03',
    operation: 'create',
    auth: { uid: 'userA', email_verified: false },
    payload: { id: 'div_03', ownerId: 'userA', name: 'Unverified' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Shadow / Ghost Field Injection',
    targetPath: '/divisions/div_04',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'div_04', ownerId: 'userA', name: 'Shadow', isAdmin: true },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'ID Poisoning (1.5KB Document ID)',
    targetPath: `/divisions/${'x'.repeat(1500)}`,
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'x'.repeat(1500), ownerId: 'userA', name: 'Long ID' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Cross-Tenant Subcollection Write',
    targetPath: '/divisions/div_owned_by_A/expenses/exp_1',
    operation: 'create',
    auth: { uid: 'userB', email_verified: true },
    payload: { id: 'exp_1', ownerId: 'userB', divisionId: 'div_owned_by_A', totalAmountCents: 1000 },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Immutable ownerId Tampering',
    targetPath: '/divisions/div_01',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Client Timestamp Forgery',
    targetPath: '/divisions/div_08',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'div_08', ownerId: 'userA', createdAt: '2020-01-01T00:00:00Z' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Negative Financial Amount',
    targetPath: '/divisions/div_01/expenses/exp_neg',
    operation: 'create',
    auth: { uid: 'userA', email_verified: true },
    payload: { id: 'exp_neg', ownerId: 'userA', totalAmountCents: -5000 },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'PII Scraping on /users',
    targetPath: '/users',
    operation: 'list',
    auth: { uid: 'userA', email_verified: true },
    payload: {},
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Terminal State Violation on Reversed Payment',
    targetPath: '/divisions/div_01/payments/pay_rev',
    operation: 'update',
    auth: { uid: 'userA', email_verified: true },
    payload: { status: 'confirmed' },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Unfiltered Collection List Query',
    targetPath: '/divisions',
    operation: 'list',
    auth: { uid: 'userA', email_verified: true },
    payload: {},
    expectedResult: 'PERMISSION_DENIED',
  },
];
