import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { DEFAULT_CATEGORY_NAMES } from '../lib/calculations';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  Category,
  Division,
  DivisionSnapshot,
  DivisionStatus,
  Expense,
  Participant,
  Payment,
  PaymentMethod,
  PixKeyType,
  RuleType,
  UserProfile,
} from '../types';

export function generateSafeId(prefix: string): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 14)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${randomPart}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function clampStr(val: string | undefined | null, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function clampInt(val: number | undefined | null, min = 0, max = 1_000_000_000): number {
  const num = Number(val ?? 0);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, Math.round(num)));
}

function sanitizeNumberMap(
  input: Record<string, number> | undefined,
  maxKeys = 500
): Record<string, number> {
  const out: Record<string, number> = {};
  if (!input) return out;
  let count = 0;
  for (const [key, val] of Object.entries(input)) {
    if (count >= maxKeys) break;
    if (!/^[a-zA-Z0-9_-]+$/.test(key)) continue;
    const num = Number(val);
    if (Number.isFinite(num) && num >= 0) {
      out[key] = num;
      count += 1;
    }
  }
  return out;
}

function sanitizeBoolMap(
  input: Record<string, boolean> | undefined,
  maxKeys = 500
): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!input) return out;
  let count = 0;
  for (const [key, val] of Object.entries(input)) {
    if (count >= maxKeys) break;
    if (!/^[a-zA-Z0-9_-]+$/.test(key)) continue;
    if (val === true) {
      out[key] = true;
      count += 1;
    }
  }
  return out;
}

// --- User Profile ---
export async function getOrCreateUserProfile(
  uid: string,
  displayName: string,
  email: string
): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const initial: UserProfile = {
      uid,
      displayName: clampStr(displayName || 'Usuário', 100),
      email: clampStr(email, 150),
      defaultPixKey: '',
      defaultPixKeyType: 'none',
      defaultPixBeneficiary: clampStr(displayName, 100),
      defaultPixCity: 'BRASIL',
    };
    await setDoc(ref, {
      ...initial,
      updatedAt: serverTimestamp(),
    });
    return initial;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateUserProfile(
  uid: string,
  patch: Pick<
    UserProfile,
    'displayName' | 'email' | 'defaultPixKey' | 'defaultPixKeyType' | 'defaultPixBeneficiary' | 'defaultPixCity'
  >
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clampStr(patch.displayName, 100),
      email: clampStr(patch.email, 150),
      defaultPixKey: clampStr(patch.defaultPixKey, 140),
      defaultPixKeyType: patch.defaultPixKeyType,
      defaultPixBeneficiary: clampStr(patch.defaultPixBeneficiary, 100),
      defaultPixCity: clampStr(patch.defaultPixCity || 'BRASIL', 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Divisions ---
export interface CreateDivisionInput {
  name: string;
  description?: string;
  eventDate?: string;
  organizerName?: string;
  mainCategory?: string;
  pixKey?: string;
  pixKeyType?: PixKeyType;
  pixBeneficiary?: string;
  pixCity?: string;
  notes?: string;
  seedDefaultCategories?: boolean;
}

export async function createDivision(
  ownerId: string,
  input: CreateDivisionInput
): Promise<Division> {
  const divisionId = generateSafeId('div');
  const path = `divisions/${divisionId}`;
  try {
    const batch = writeBatch(db);
    const divisionData: Division = {
      id: divisionId,
      ownerId,
      name: clampStr(input.name, 120),
      description: clampStr(input.description, 500),
      eventDate: clampStr(input.eventDate || new Date().toISOString().slice(0, 10), 32),
      organizerName: clampStr(input.organizerName, 100),
      mainCategory: clampStr(input.mainCategory, 80),
      pixKey: clampStr(input.pixKey, 140),
      pixKeyType: input.pixKeyType || 'none',
      pixBeneficiary: clampStr(input.pixBeneficiary, 100),
      pixCity: clampStr(input.pixCity || 'BRASIL', 40),
      notes: clampStr(input.notes, 1000),
      status: 'active',
    };

    batch.set(doc(db, 'divisions', divisionId), {
      ...divisionData,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (input.seedDefaultCategories !== false) {
      DEFAULT_CATEGORY_NAMES.forEach((catName, idx) => {
        const categoryId = generateSafeId('cat');
        batch.set(doc(db, 'divisions', divisionId, 'categories', categoryId), {
          id: categoryId,
          ownerId,
          divisionId,
          name: clampStr(catName, 60),
          sortOrder: idx,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });
    }

    await batch.commit();
    return divisionData;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDivisionMetadata(
  divisionId: string,
  patch: Omit<CreateDivisionInput, 'seedDefaultCategories'>
): Promise<void> {
  const path = `divisions/${divisionId}`;
  try {
    await updateDoc(doc(db, 'divisions', divisionId), {
      name: clampStr(patch.name, 120),
      description: clampStr(patch.description, 500),
      eventDate: clampStr(patch.eventDate, 32),
      organizerName: clampStr(patch.organizerName, 100),
      mainCategory: clampStr(patch.mainCategory, 80),
      pixKey: clampStr(patch.pixKey, 140),
      pixKeyType: patch.pixKeyType || 'none',
      pixBeneficiary: clampStr(patch.pixBeneficiary, 100),
      pixCity: clampStr(patch.pixCity || 'BRASIL', 40),
      notes: clampStr(patch.notes, 1000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateDivisionStatus(
  divisionId: string,
  status: DivisionStatus
): Promise<void> {
  const path = `divisions/${divisionId}`;
  try {
    await updateDoc(doc(db, 'divisions', divisionId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchDivisionSnapshot(
  ownerId: string,
  divisionId: string
): Promise<DivisionSnapshot | null> {
  const path = `divisions/${divisionId}`;
  try {
    const divSnap = await getDoc(doc(db, 'divisions', divisionId));
    if (!divSnap.exists()) return null;
    const division = divSnap.data() as Division;

    const [pSnap, cSnap, eSnap, paySnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'divisions', divisionId, 'participants'),
          where('ownerId', '==', ownerId),
          limit(500)
        )
      ),
      getDocs(
        query(
          collection(db, 'divisions', divisionId, 'categories'),
          where('ownerId', '==', ownerId),
          limit(200)
        )
      ),
      getDocs(
        query(
          collection(db, 'divisions', divisionId, 'expenses'),
          where('ownerId', '==', ownerId),
          limit(500)
        )
      ),
      getDocs(
        query(
          collection(db, 'divisions', divisionId, 'payments'),
          where('ownerId', '==', ownerId),
          limit(500)
        )
      ),
    ]);

    return {
      division,
      participants: pSnap.docs.map((d) => d.data() as Participant),
      categories: cSnap.docs
        .map((d) => d.data() as Category)
        .sort((a, b) => a.sortOrder - b.sortOrder),
      expenses: eSnap.docs.map((d) => d.data() as Expense),
      payments: paySnap.docs.map((d) => d.data() as Payment),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchAllDivisionsAndSnapshots(
  ownerId: string
): Promise<DivisionSnapshot[]> {
  const path = 'divisions';
  try {
    const divQuery = query(
      collection(db, 'divisions'),
      where('ownerId', '==', ownerId),
      limit(100)
    );
    const divSnap = await getDocs(divQuery);
    const divisions = divSnap.docs.map((d) => d.data() as Division);

    const snapshots = await Promise.all(
      divisions.map(async (division) => {
        const [pSnap, cSnap, eSnap, paySnap] = await Promise.all([
          getDocs(
            query(
              collection(db, 'divisions', division.id, 'participants'),
              where('ownerId', '==', ownerId),
              limit(500)
            )
          ),
          getDocs(
            query(
              collection(db, 'divisions', division.id, 'categories'),
              where('ownerId', '==', ownerId),
              limit(200)
            )
          ),
          getDocs(
            query(
              collection(db, 'divisions', division.id, 'expenses'),
              where('ownerId', '==', ownerId),
              limit(500)
            )
          ),
          getDocs(
            query(
              collection(db, 'divisions', division.id, 'payments'),
              where('ownerId', '==', ownerId),
              limit(500)
            )
          ),
        ]);

        return {
          division,
          participants: pSnap.docs.map((d) => d.data() as Participant),
          categories: cSnap.docs
            .map((d) => d.data() as Category)
            .sort((a, b) => a.sortOrder - b.sortOrder),
          expenses: eSnap.docs.map((d) => d.data() as Expense),
          payments: paySnap.docs.map((d) => d.data() as Payment),
        };
      })
    );

    return snapshots;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface DuplicateDivisionOptions {
  newName: string;
  copyParticipants: boolean;
  copyCategories: boolean;
  copyExpenses: boolean;
}

export async function duplicateDivision(
  ownerId: string,
  source: DivisionSnapshot,
  options: DuplicateDivisionOptions
): Promise<Division> {
  const newDivisionId = generateSafeId('div');
  const path = `divisions/${newDivisionId}`;

  try {
    const newDivision: Division = {
      id: newDivisionId,
      ownerId,
      name: clampStr(options.newName || `${source.division.name} (Cópia)`, 120),
      description: clampStr(source.division.description, 500),
      eventDate: new Date().toISOString().slice(0, 10),
      organizerName: clampStr(source.division.organizerName, 100),
      mainCategory: clampStr(source.division.mainCategory, 80),
      pixKey: clampStr(source.division.pixKey, 140),
      pixKeyType: source.division.pixKeyType || 'none',
      pixBeneficiary: clampStr(source.division.pixBeneficiary, 100),
      pixCity: clampStr(source.division.pixCity || 'BRASIL', 40),
      notes: clampStr(source.division.notes, 1000),
      status: 'active',
    };

    const ops: Array<{ type: 'set'; ref: ReturnType<typeof doc>; data: Record<string, unknown> }> =
      [];

    ops.push({
      type: 'set',
      ref: doc(db, 'divisions', newDivisionId),
      data: {
        ...newDivision,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    });

    const participantIdMap = new Map<string, string>();
    if (options.copyParticipants) {
      for (const p of source.participants) {
        const newPid = generateSafeId('part');
        participantIdMap.set(p.id, newPid);
        ops.push({
          type: 'set',
          ref: doc(db, 'divisions', newDivisionId, 'participants', newPid),
          data: {
            id: newPid,
            ownerId,
            divisionId: newDivisionId,
            name: clampStr(p.name, 100),
            internalCode: clampStr(p.internalCode, 40),
            phone: clampStr(p.phone, 30),
            pixKey: clampStr(p.pixKey, 140),
            pixKeyType: p.pixKeyType || 'auto',
            notes: clampStr(p.notes, 500),
            active: p.active,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    const categoryIdMap = new Map<string, string>();
    if (options.copyCategories) {
      for (const c of source.categories) {
        const newCid = generateSafeId('cat');
        categoryIdMap.set(c.id, newCid);
        ops.push({
          type: 'set',
          ref: doc(db, 'divisions', newDivisionId, 'categories', newCid),
          data: {
            id: newCid,
            ownerId,
            divisionId: newDivisionId,
            name: clampStr(c.name, 60),
            sortOrder: clampInt(c.sortOrder, 0, 10000),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
    } else {
      DEFAULT_CATEGORY_NAMES.forEach((name, idx) => {
        const newCid = generateSafeId('cat');
        ops.push({
          type: 'set',
          ref: doc(db, 'divisions', newDivisionId, 'categories', newCid),
          data: {
            id: newCid,
            ownerId,
            divisionId: newDivisionId,
            name: clampStr(name, 60),
            sortOrder: idx,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      });
    }

    if (options.copyExpenses) {
      for (const exp of source.expenses) {
        const newEid = generateSafeId('exp');
        const mappedAllocations: Record<string, number> = {};
        if (options.copyParticipants) {
          for (const [oldPid, val] of Object.entries(exp.allocations || {})) {
            const newPid = participantIdMap.get(oldPid);
            if (newPid) mappedAllocations[newPid] = val;
          }
        }
        const mappedExempt: Record<string, boolean> = {};
        if (options.copyParticipants) {
          for (const [oldPid, val] of Object.entries(exp.exemptMap || {})) {
            const newPid = participantIdMap.get(oldPid);
            if (newPid && val) mappedExempt[newPid] = true;
          }
        }
        const mappedPayer = options.copyParticipants
          ? participantIdMap.get(exp.payerParticipantId) || ''
          : '';

        ops.push({
          type: 'set',
          ref: doc(db, 'divisions', newDivisionId, 'expenses', newEid),
          data: {
            id: newEid,
            ownerId,
            divisionId: newDivisionId,
            name: clampStr(exp.name, 120),
            description: clampStr(exp.description, 500),
            categoryId: categoryIdMap.get(exp.categoryId) || '',
            unitAmountCents: clampInt(exp.unitAmountCents),
            quantity: Math.max(0.01, Number(exp.quantity) || 1),
            totalAmountCents: clampInt(exp.totalAmountCents),
            expenseDate: clampStr(exp.expenseDate, 32),
            payerParticipantId: mappedPayer,
            notes: clampStr(exp.notes, 500),
            ruleType: exp.ruleType,
            allocations: mappedAllocations,
            exemptMap: mappedExempt,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    // Commit in chunks of 400
    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + 400)) {
        batch.set(op.ref, op.data);
      }
      await batch.commit();
    }

    return newDivision;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteDivisionCascade(ownerId: string, divisionId: string): Promise<void> {
  const path = `divisions/${divisionId}`;
  try {
    const subNames = ['participants', 'categories', 'expenses', 'payments'] as const;
    const refsToDelete: Array<ReturnType<typeof doc>> = [];

    for (const sub of subNames) {
      const snap = await getDocs(
        query(
          collection(db, 'divisions', divisionId, sub),
          where('ownerId', '==', ownerId),
          limit(500)
        )
      );
      for (const d of snap.docs) {
        refsToDelete.push(d.ref);
      }
    }

    for (let i = 0; i < refsToDelete.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of refsToDelete.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }

    await deleteDoc(doc(db, 'divisions', divisionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Live Subscriptions for Active Division Workspace ---
export function subscribeToDivisionWorkspace(
  ownerId: string,
  divisionId: string,
  callbacks: {
    onDivision: (d: Division | null) => void;
    onParticipants: (p: Participant[]) => void;
    onCategories: (c: Category[]) => void;
    onExpenses: (e: Expense[]) => void;
    onPayments: (pay: Payment[]) => void;
    onError?: (err: unknown) => void;
  }
): () => void {
  const unsubs: Unsubscribe[] = [];
  const reportListenerError = (err: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      if (callbacks.onError) {
        callbacks.onError(wrapped);
      } else {
        throw wrapped;
      }
    }
  };

  unsubs.push(
    onSnapshot(
      doc(db, 'divisions', divisionId),
      (snap) => {
        callbacks.onDivision(snap.exists() ? (snap.data() as Division) : null);
      },
      (err) => reportListenerError(err, OperationType.GET, `divisions/${divisionId}`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'divisions', divisionId, 'participants'),
        where('ownerId', '==', ownerId),
        limit(500)
      ),
      (snap) => {
        callbacks.onParticipants(snap.docs.map((d) => d.data() as Participant));
      },
      (err) =>
        reportListenerError(
          err,
          OperationType.LIST,
          `divisions/${divisionId}/participants`
        )
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'divisions', divisionId, 'categories'),
        where('ownerId', '==', ownerId),
        limit(200)
      ),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as Category)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        callbacks.onCategories(list);
      },
      (err) =>
        reportListenerError(err, OperationType.LIST, `divisions/${divisionId}/categories`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'divisions', divisionId, 'expenses'),
        where('ownerId', '==', ownerId),
        limit(500)
      ),
      (snap) => {
        callbacks.onExpenses(snap.docs.map((d) => d.data() as Expense));
      },
      (err) =>
        reportListenerError(err, OperationType.LIST, `divisions/${divisionId}/expenses`)
    )
  );

  unsubs.push(
    onSnapshot(
      query(
        collection(db, 'divisions', divisionId, 'payments'),
        where('ownerId', '==', ownerId),
        limit(500)
      ),
      (snap) => {
        callbacks.onPayments(snap.docs.map((d) => d.data() as Payment));
      },
      (err) =>
        reportListenerError(err, OperationType.LIST, `divisions/${divisionId}/payments`)
    )
  );

  return () => {
    for (const u of unsubs) u();
  };
}

// --- Participants CRUD ---
export async function createParticipant(
  ownerId: string,
  divisionId: string,
  input: {
    name: string;
    internalCode?: string;
    phone?: string;
    pixKey?: string;
    pixKeyType?: PixKeyType;
    notes?: string;
    active?: boolean;
  }
): Promise<Participant> {
  const id = generateSafeId('part');
  const path = `divisions/${divisionId}/participants/${id}`;
  try {
    const data: Participant = {
      id,
      ownerId,
      divisionId,
      name: clampStr(input.name, 100),
      internalCode: clampStr(input.internalCode, 40),
      phone: clampStr(input.phone, 30),
      pixKey: clampStr(input.pixKey, 140),
      pixKeyType: input.pixKeyType || 'auto',
      notes: clampStr(input.notes, 500),
      active: input.active !== false,
    };
    await setDoc(doc(db, 'divisions', divisionId, 'participants', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return data;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createParticipantsBatch(
  ownerId: string,
  divisionId: string,
  items: Array<{
    name: string;
    internalCode?: string;
    phone?: string;
    pixKey?: string;
    pixKeyType?: PixKeyType;
    notes?: string;
  }>
): Promise<number> {
  const path = `divisions/${divisionId}/participants`;
  try {
    let created = 0;
    for (let i = 0; i < items.length; i += 400) {
      const batch = writeBatch(db);
      for (const item of items.slice(i, i + 400)) {
        const name = clampStr(item.name, 100);
        if (!name) continue;
        const id = generateSafeId('part');
        batch.set(doc(db, 'divisions', divisionId, 'participants', id), {
          id,
          ownerId,
          divisionId,
          name,
          internalCode: clampStr(item.internalCode, 40),
          phone: clampStr(item.phone, 30),
          pixKey: clampStr(item.pixKey, 140),
          pixKeyType: item.pixKeyType || 'auto',
          notes: clampStr(item.notes, 500),
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created += 1;
      }
      await batch.commit();
    }
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateParticipant(
  divisionId: string,
  participantId: string,
  patch: {
    name: string;
    internalCode: string;
    phone: string;
    pixKey: string;
    pixKeyType?: PixKeyType;
    notes: string;
    active: boolean;
  }
): Promise<void> {
  const path = `divisions/${divisionId}/participants/${participantId}`;
  try {
    await updateDoc(doc(db, 'divisions', divisionId, 'participants', participantId), {
      name: clampStr(patch.name, 100),
      internalCode: clampStr(patch.internalCode, 40),
      phone: clampStr(patch.phone, 30),
      pixKey: clampStr(patch.pixKey, 140),
      pixKeyType: patch.pixKeyType || 'auto',
      notes: clampStr(patch.notes, 500),
      active: Boolean(patch.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function bulkSetParticipantsActive(
  divisionId: string,
  participantIds: string[],
  active: boolean
): Promise<void> {
  const path = `divisions/${divisionId}/participants`;
  try {
    for (let i = 0; i < participantIds.length; i += 400) {
      const batch = writeBatch(db);
      for (const pid of participantIds.slice(i, i + 400)) {
        batch.update(doc(db, 'divisions', divisionId, 'participants', pid), {
          active,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteParticipantsBatch(
  divisionId: string,
  participantIds: string[]
): Promise<void> {
  const path = `divisions/${divisionId}/participants`;
  try {
    for (let i = 0; i < participantIds.length; i += 400) {
      const batch = writeBatch(db);
      for (const pid of participantIds.slice(i, i + 400)) {
        batch.delete(doc(db, 'divisions', divisionId, 'participants', pid));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Categories CRUD ---
export async function createCategory(
  ownerId: string,
  divisionId: string,
  name: string,
  sortOrder: number
): Promise<Category> {
  const id = generateSafeId('cat');
  const path = `divisions/${divisionId}/categories/${id}`;
  try {
    const data: Category = {
      id,
      ownerId,
      divisionId,
      name: clampStr(name, 60),
      sortOrder: clampInt(sortOrder, 0, 10000),
    };
    await setDoc(doc(db, 'divisions', divisionId, 'categories', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return data;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCategory(
  divisionId: string,
  categoryId: string,
  name: string,
  sortOrder: number
): Promise<void> {
  const path = `divisions/${divisionId}/categories/${categoryId}`;
  try {
    await updateDoc(doc(db, 'divisions', divisionId, 'categories', categoryId), {
      name: clampStr(name, 60),
      sortOrder: clampInt(sortOrder, 0, 10000),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reorderCategoriesBatch(
  divisionId: string,
  ordered: Array<{ id: string; name: string; sortOrder: number }>
): Promise<void> {
  const path = `divisions/${divisionId}/categories`;
  try {
    const batch = writeBatch(db);
    for (const item of ordered) {
      batch.update(doc(db, 'divisions', divisionId, 'categories', item.id), {
        name: clampStr(item.name, 60),
        sortOrder: clampInt(item.sortOrder, 0, 10000),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCategory(divisionId: string, categoryId: string): Promise<void> {
  const path = `divisions/${divisionId}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'divisions', divisionId, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Expenses CRUD ---
export interface SaveExpenseInput {
  name: string;
  description: string;
  categoryId: string;
  unitAmountCents: number;
  quantity: number;
  totalAmountCents: number;
  expenseDate: string;
  payerParticipantId: string;
  notes: string;
  ruleType: RuleType;
  allocations: Record<string, number>;
  exemptMap: Record<string, boolean>;
}

export async function createExpense(
  ownerId: string,
  divisionId: string,
  input: SaveExpenseInput
): Promise<Expense> {
  const id = generateSafeId('exp');
  const path = `divisions/${divisionId}/expenses/${id}`;
  try {
    const data: Expense = {
      id,
      ownerId,
      divisionId,
      name: clampStr(input.name, 120),
      description: clampStr(input.description, 500),
      categoryId: clampStr(input.categoryId, 128),
      unitAmountCents: clampInt(input.unitAmountCents),
      quantity: Math.min(1_000_000, Math.max(0.01, Number(input.quantity) || 1)),
      totalAmountCents: clampInt(input.totalAmountCents),
      expenseDate: clampStr(input.expenseDate, 32),
      payerParticipantId: clampStr(input.payerParticipantId, 128),
      notes: clampStr(input.notes, 500),
      ruleType: input.ruleType,
      allocations: sanitizeNumberMap(input.allocations),
      exemptMap: sanitizeBoolMap(input.exemptMap),
    };
    await setDoc(doc(db, 'divisions', divisionId, 'expenses', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return data;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createExpensesBatch(
  ownerId: string,
  divisionId: string,
  items: SaveExpenseInput[]
): Promise<number> {
  const path = `divisions/${divisionId}/expenses`;
  try {
    let created = 0;
    for (let i = 0; i < items.length; i += 400) {
      const batch = writeBatch(db);
      for (const input of items.slice(i, i + 400)) {
        const name = clampStr(input.name, 120);
        if (!name) continue;
        const id = generateSafeId('exp');
        batch.set(doc(db, 'divisions', divisionId, 'expenses', id), {
          id,
          ownerId,
          divisionId,
          name,
          description: clampStr(input.description, 500),
          categoryId: clampStr(input.categoryId, 128),
          unitAmountCents: clampInt(input.unitAmountCents),
          quantity: Math.min(1_000_000, Math.max(0.01, Number(input.quantity) || 1)),
          totalAmountCents: clampInt(input.totalAmountCents),
          expenseDate: clampStr(input.expenseDate, 32),
          payerParticipantId: clampStr(input.payerParticipantId, 128),
          notes: clampStr(input.notes, 500),
          ruleType: input.ruleType,
          allocations: sanitizeNumberMap(input.allocations),
          exemptMap: sanitizeBoolMap(input.exemptMap),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        created += 1;
      }
      await batch.commit();
    }
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExpense(
  divisionId: string,
  expenseId: string,
  input: SaveExpenseInput
): Promise<void> {
  const path = `divisions/${divisionId}/expenses/${expenseId}`;
  try {
    await updateDoc(doc(db, 'divisions', divisionId, 'expenses', expenseId), {
      name: clampStr(input.name, 120),
      description: clampStr(input.description, 500),
      categoryId: clampStr(input.categoryId, 128),
      unitAmountCents: clampInt(input.unitAmountCents),
      quantity: Math.min(1_000_000, Math.max(0.01, Number(input.quantity) || 1)),
      totalAmountCents: clampInt(input.totalAmountCents),
      expenseDate: clampStr(input.expenseDate, 32),
      payerParticipantId: clampStr(input.payerParticipantId, 128),
      notes: clampStr(input.notes, 500),
      ruleType: input.ruleType,
      allocations: sanitizeNumberMap(input.allocations),
      exemptMap: sanitizeBoolMap(input.exemptMap),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateExpenseMatrixAllocations(
  divisionId: string,
  expenseId: string,
  allocations: Record<string, number>,
  exemptMap: Record<string, boolean>
): Promise<void> {
  const path = `divisions/${divisionId}/expenses/${expenseId}`;
  try {
    await updateDoc(doc(db, 'divisions', divisionId, 'expenses', expenseId), {
      allocations: sanitizeNumberMap(allocations),
      exemptMap: sanitizeBoolMap(exemptMap),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExpense(divisionId: string, expenseId: string): Promise<void> {
  const path = `divisions/${divisionId}/expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'divisions', divisionId, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Payments CRUD ---
export async function createPayment(
  ownerId: string,
  divisionId: string,
  input: {
    participantId: string;
    amountCents: number;
    paymentDate: string;
    method: PaymentMethod;
    notes: string;
  }
): Promise<Payment> {
  const id = generateSafeId('pay');
  const path = `divisions/${divisionId}/payments/${id}`;
  try {
    const data: Payment = {
      id,
      ownerId,
      divisionId,
      participantId: clampStr(input.participantId, 128),
      amountCents: clampInt(input.amountCents, 1),
      paymentDate: clampStr(input.paymentDate, 32),
      method: input.method,
      notes: clampStr(input.notes, 500),
      status: 'confirmed',
    };
    await setDoc(doc(db, 'divisions', divisionId, 'payments', id), {
      ...data,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return data;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePayment(
  divisionId: string,
  paymentId: string,
  input: {
    amountCents: number;
    paymentDate: string;
    method: PaymentMethod;
    notes: string;
  }
): Promise<void> {
  const path = `divisions/${divisionId}/payments/${paymentId}`;
  try {
    await updateDoc(doc(db, 'divisions', divisionId, 'payments', paymentId), {
      amountCents: clampInt(input.amountCents, 1),
      paymentDate: clampStr(input.paymentDate, 32),
      method: input.method,
      notes: clampStr(input.notes, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reversePayment(
  divisionId: string,
  paymentId: string,
  reasonNote: string
): Promise<void> {
  const path = `divisions/${divisionId}/payments/${paymentId}`;
  try {
    await updateDoc(doc(db, 'divisions', divisionId, 'payments', paymentId), {
      status: 'reversed',
      notes: clampStr(reasonNote, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- JSON Backup Restore ---
export async function restoreDivisionSnapshots(
  ownerId: string,
  snapshots: DivisionSnapshot[]
): Promise<number> {
  let restoredCount = 0;
  for (const snap of snapshots) {
    const divId = generateSafeId('div');
    const path = `divisions/${divId}`;
    try {
      const ops: Array<{ ref: ReturnType<typeof doc>; data: Record<string, unknown> }> = [];
      ops.push({
        ref: doc(db, 'divisions', divId),
        data: {
          id: divId,
          ownerId,
          name: clampStr(snap.division.name, 120),
          description: clampStr(snap.division.description, 500),
          eventDate: clampStr(snap.division.eventDate, 32),
          organizerName: clampStr(snap.division.organizerName, 100),
          mainCategory: clampStr(snap.division.mainCategory, 80),
          pixKey: clampStr(snap.division.pixKey, 140),
          pixKeyType: snap.division.pixKeyType || 'none',
          pixBeneficiary: clampStr(snap.division.pixBeneficiary, 100),
          pixCity: clampStr(snap.division.pixCity || 'BRASIL', 40),
          notes: clampStr(snap.division.notes, 1000),
          status: snap.division.status || 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });

      const pMap = new Map<string, string>();
      for (const p of snap.participants || []) {
        const newPid = generateSafeId('part');
        pMap.set(p.id, newPid);
        ops.push({
          ref: doc(db, 'divisions', divId, 'participants', newPid),
          data: {
            id: newPid,
            ownerId,
            divisionId: divId,
            name: clampStr(p.name, 100),
            internalCode: clampStr(p.internalCode, 40),
            phone: clampStr(p.phone, 30),
            pixKey: clampStr(p.pixKey, 140),
            pixKeyType: p.pixKeyType || 'auto',
            notes: clampStr(p.notes, 500),
            active: p.active !== false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }

      const cMap = new Map<string, string>();
      const cats = snap.categories?.length
        ? snap.categories
        : DEFAULT_CATEGORY_NAMES.map((name, i) => ({ id: `def_${i}`, name, sortOrder: i }));
      for (const c of cats) {
        const newCid = generateSafeId('cat');
        cMap.set(c.id, newCid);
        ops.push({
          ref: doc(db, 'divisions', divId, 'categories', newCid),
          data: {
            id: newCid,
            ownerId,
            divisionId: divId,
            name: clampStr(c.name, 60),
            sortOrder: clampInt(c.sortOrder, 0, 10000),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }

      for (const e of snap.expenses || []) {
        const newEid = generateSafeId('exp');
        const allocs: Record<string, number> = {};
        for (const [oldPid, v] of Object.entries(e.allocations || {})) {
          const mapped = pMap.get(oldPid);
          if (mapped && Number.isFinite(v) && v >= 0) allocs[mapped] = v;
        }
        const exMap: Record<string, boolean> = {};
        for (const [oldPid, v] of Object.entries(e.exemptMap || {})) {
          const mapped = pMap.get(oldPid);
          if (mapped && v) exMap[mapped] = true;
        }
        ops.push({
          ref: doc(db, 'divisions', divId, 'expenses', newEid),
          data: {
            id: newEid,
            ownerId,
            divisionId: divId,
            name: clampStr(e.name, 120),
            description: clampStr(e.description, 500),
            categoryId: cMap.get(e.categoryId) || '',
            unitAmountCents: clampInt(e.unitAmountCents),
            quantity: Math.max(0.01, Number(e.quantity) || 1),
            totalAmountCents: clampInt(e.totalAmountCents),
            expenseDate: clampStr(e.expenseDate, 32),
            payerParticipantId: pMap.get(e.payerParticipantId) || '',
            notes: clampStr(e.notes, 500),
            ruleType: e.ruleType || 'equal',
            allocations: allocs,
            exemptMap: exMap,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }

      for (const pay of snap.payments || []) {
        const mappedPid = pMap.get(pay.participantId);
        if (!mappedPid || pay.amountCents <= 0) continue;
        const newPayId = generateSafeId('pay');
        ops.push({
          ref: doc(db, 'divisions', divId, 'payments', newPayId),
          data: {
            id: newPayId,
            ownerId,
            divisionId: divId,
            participantId: mappedPid,
            amountCents: clampInt(pay.amountCents, 1),
            paymentDate: clampStr(pay.paymentDate, 32),
            method: pay.method || 'pix',
            notes: clampStr(pay.notes, 500),
            status: pay.status === 'reversed' ? 'reversed' : 'confirmed',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }

      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(db);
        for (const op of ops.slice(i, i + 400)) {
          batch.set(op.ref, op.data);
        }
        await batch.commit();
      }
      restoredCount += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  }
  return restoredCount;
}
