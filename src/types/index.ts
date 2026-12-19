export type PixKeyType = 'auto' | 'none' | 'cpf' | 'cnpj' | 'email' | 'phone' | 'random';

export type DivisionStatus = 'active' | 'completed' | 'archived';

export type RuleType =
  | 'equal'
  | 'consumption'
  | 'selected'
  | 'quantity'
  | 'percentage'
  | 'collective'
  | 'custom'
  | 'exempt'
  | 'weighted'
  | 'reimbursement';

export type PaymentMethod = 'pix' | 'cash' | 'transfer' | 'card' | 'other';
export type PaymentRecordStatus = 'confirmed' | 'reversed';
export type ParticipantFinancialStatus = 'paid' | 'partial' | 'pending' | 'overdue' | 'credit';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  defaultPixKey: string;
  defaultPixKeyType: PixKeyType;
  defaultPixBeneficiary: string;
  defaultPixCity: string;
  updatedAt?: unknown;
}

export interface Division {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  eventDate: string;
  organizerName: string;
  mainCategory: string;
  pixKey: string;
  pixKeyType: PixKeyType;
  pixBeneficiary: string;
  pixCity: string;
  notes: string;
  status: DivisionStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Participant {
  id: string;
  ownerId: string;
  divisionId: string;
  name: string;
  internalCode: string;
  phone: string;
  pixKey: string;
  pixKeyType?: PixKeyType;
  notes: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Category {
  id: string;
  ownerId: string;
  divisionId: string;
  name: string;
  sortOrder: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Expense {
  id: string;
  ownerId: string;
  divisionId: string;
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
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Payment {
  id: string;
  ownerId: string;
  divisionId: string;
  participantId: string;
  amountCents: number;
  paymentDate: string;
  method: PaymentMethod;
  notes: string;
  status: PaymentRecordStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseCalculation {
  expenseId: string;
  sharesCents: Record<string, number>;
  distributedCents: number;
  unallocatedCents: number;
  overallocatedCents: number;
  isValid: boolean;
  validationMessage: string;
  explanation: string;
  involvedParticipantIds: string[];
}

export interface ParticipantExpenseItem {
  expenseId: string;
  expenseName: string;
  categoryName: string;
  ruleType: RuleType;
  allocationValue: number;
  shareCents: number;
  expenseTotalCents: number;
  payerName: string;
  isPayer: boolean;
}

export interface ParticipantSummary {
  participant: Participant;
  assignedCents: number;
  frontedCents: number;
  grossPayableCents: number;
  paidCents: number;
  pendingCents: number;
  creditCents: number;
  status: ParticipantFinancialStatus;
  items: ParticipantExpenseItem[];
}

export interface ReimbursementTransfer {
  fromParticipantId: string;
  fromName: string;
  toParticipantId: string;
  toName: string;
  amountCents: number;
}

export interface CategorySummary {
  categoryId: string;
  categoryName: string;
  totalCents: number;
  expenseCount: number;
  percentage: number;
}

export interface DivisionSummary {
  totalExpensesCents: number;
  totalDistributedCents: number;
  totalUnallocatedCents: number;
  totalExpectedReceivableCents: number;
  totalPaidCents: number;
  totalPendingCents: number;
  completionPercent: number;
  activeParticipantsCount: number;
  unallocatedExpenseCount: number;
  expenseCalculations: Record<string, ExpenseCalculation>;
  participantSummaries: Record<string, ParticipantSummary>;
  categorySummaries: CategorySummary[];
  reimbursementTransfers: ReimbursementTransfer[];
}

export interface DivisionSnapshot {
  division: Division;
  participants: Participant[];
  categories: Category[];
  expenses: Expense[];
  payments: Payment[];
}
