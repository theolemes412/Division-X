import { distributeProportionalCents, formatCentsBRL } from './calculations';
import { PIX_KEY_TYPE_LABELS, resolvePixKeyType } from './pix';
import type { PixKeyType } from '../types';

export interface QuickGroup {
  id: string;
  code: string;
  name: string;
  description: string;
  count: number;
}

export interface QuickExpense {
  id: string;
  name: string;
  amountCents: number;
  groupIds: string[];
}

export interface QuickExpenseAllocation {
  expenseId: string;
  expenseName: string;
  amountCents: number;
  participatingGroupIds: string[];
  totalParticipatingPeople: number;
  approxPerPersonCents: number;
  isValid: boolean;
}

export interface QuickPersonSlot {
  slotId: string;
  groupId: string;
  groupCode: string;
  groupName: string;
  indexInGroup: number;
  defaultLabel: string;
  amountCents: number;
}

export interface QuickGroupResult {
  group: QuickGroup;
  perPersonMinCents: number;
  perPersonMaxCents: number;
  exactPerPersonCents: number;
  hasRoundingDiff: boolean;
  groupTotalCents: number;
  personSlots: QuickPersonSlot[];
  expenseBreakdown: Array<{
    expenseId: string;
    expenseName: string;
    perPersonExactCents: number;
    groupSubtotalCents: number;
  }>;
}

export interface QuickSplitResult {
  totalParticipants: number;
  totalExpensesCents: number;
  allocatedExpensesCents: number;
  unallocatedExpensesCents: number;
  sumOfPaymentsCents: number;
  reconcilesExactly: boolean;
  groupResults: QuickGroupResult[];
  expenseAllocations: QuickExpenseAllocation[];
  allPersonSlots: QuickPersonSlot[];
}

export const QUICK_SPLIT_STORAGE_KEY = 'divisionx_quick_split_v1';

export function createInitialQuickSplitPreset(): {
  title: string;
  groups: QuickGroup[];
  expenses: QuickExpense[];
} {
  return {
    title: 'Churrasco',
    groups: [
      {
        id: 'grp_x',
        code: 'X',
        name: 'Grupo X',
        description: 'Ex.: comeram e beberam',
        count: 6,
      },
      {
        id: 'grp_y',
        code: 'Y',
        name: 'Grupo Y',
        description: 'Ex.: apenas comeram',
        count: 2,
      },
    ],
    expenses: [
      {
        id: 'exp_1',
        name: 'Comida',
        amountCents: 24000,
        groupIds: ['grp_x', 'grp_y'],
      },
      {
        id: 'exp_2',
        name: 'Bebidas',
        amountCents: 18000,
        groupIds: ['grp_x'],
      },
    ],
  };
}

export function createEmptyQuickSplitState(): {
  title: string;
  groups: QuickGroup[];
  expenses: QuickExpense[];
} {
  return {
    title: '',
    groups: [
      {
        id: 'grp_x',
        code: 'X',
        name: 'Grupo X',
        description: 'Ex.: comeram e beberam',
        count: 1,
      },
      {
        id: 'grp_y',
        code: 'Y',
        name: 'Grupo Y',
        description: 'Ex.: apenas comeram',
        count: 1,
      },
    ],
    expenses: [
      {
        id: 'exp_1',
        name: 'Conta principal',
        amountCents: 0,
        groupIds: ['grp_x', 'grp_y'],
      },
    ],
  };
}

export function getNextGroupCode(existingGroups: QuickGroup[]): string {
  const preferred = ['X', 'Y', 'Z', 'W', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const used = new Set(existingGroups.map((g) => g.code.toUpperCase()));
  for (const letter of preferred) {
    if (!used.has(letter)) return letter;
  }
  return `G${existingGroups.length + 1}`;
}

/**
 * Deterministic integer-cent quick split calculation.
 * Expands each group into individual person slots and applies largest-remainder (Hamilton)
 * per expense so sum(allPersonSlots.amountCents) === allocatedExpensesCents with zero rounding drift.
 */
export function calculateQuickSplit(
  groups: QuickGroup[],
  expenses: QuickExpense[]
): QuickSplitResult {
  const totalParticipants = groups.reduce((acc, g) => acc + Math.max(0, Math.floor(g.count)), 0);

  // Build deterministic person slots ordered by group order and index
  const allSlots: QuickPersonSlot[] = [];
  const slotsByGroup = new Map<string, QuickPersonSlot[]>();

  for (const g of groups) {
    const safeCount = Math.max(0, Math.floor(g.count));
    const list: QuickPersonSlot[] = [];
    for (let i = 0; i < safeCount; i += 1) {
      const slot: QuickPersonSlot = {
        slotId: `${g.id}__${String(i + 1).padStart(4, '0')}`,
        groupId: g.id,
        groupCode: g.code,
        groupName: g.name,
        indexInGroup: i + 1,
        defaultLabel: `${g.name} — Pessoa ${i + 1}`,
        amountCents: 0,
      };
      list.push(slot);
      allSlots.push(slot);
    }
    slotsByGroup.set(g.id, list);
  }

  let totalExpensesCents = 0;
  let allocatedExpensesCents = 0;
  let unallocatedExpensesCents = 0;

  const groupExactPerPerson = new Map<string, number>();
  const groupBreakdowns = new Map<
    string,
    Array<{
      expenseId: string;
      expenseName: string;
      perPersonExactCents: number;
      groupSubtotalCents: number;
    }>
  >();

  for (const g of groups) {
    groupExactPerPerson.set(g.id, 0);
    groupBreakdowns.set(g.id, []);
  }

  const expenseAllocations: QuickExpenseAllocation[] = [];

  for (const exp of expenses) {
    const safeAmount = Math.max(0, Math.round(exp.amountCents));
    totalExpensesCents += safeAmount;

    const activeSelectedGroups = groups.filter(
      (g) => exp.groupIds.includes(g.id) && Math.floor(g.count) > 0
    );
    const totalPeopleForExpense = activeSelectedGroups.reduce(
      (acc, g) => acc + Math.floor(g.count),
      0
    );

    if (totalPeopleForExpense <= 0) {
      unallocatedExpensesCents += safeAmount;
      expenseAllocations.push({
        expenseId: exp.id,
        expenseName: exp.name || 'Despesa sem nome',
        amountCents: safeAmount,
        participatingGroupIds: exp.groupIds,
        totalParticipatingPeople: 0,
        approxPerPersonCents: 0,
        isValid: safeAmount === 0,
      });
      continue;
    }

    allocatedExpensesCents += safeAmount;
    const approxPerPerson = safeAmount / totalPeopleForExpense;

    const eligibleSlots: QuickPersonSlot[] = [];
    for (const g of activeSelectedGroups) {
      const gSlots = slotsByGroup.get(g.id) || [];
      eligibleSlots.push(...gSlots);
    }

    const distributed = distributeProportionalCents(
      safeAmount,
      eligibleSlots.map((s) => ({ id: s.slotId, weight: 1 }))
    );

    for (const slot of eligibleSlots) {
      slot.amountCents += distributed[slot.slotId] ?? 0;
    }

    for (const g of activeSelectedGroups) {
      const gSlots = slotsByGroup.get(g.id) || [];
      const groupSubtotalForExp = gSlots.reduce(
        (acc, s) => acc + (distributed[s.slotId] ?? 0),
        0
      );
      groupExactPerPerson.set(g.id, (groupExactPerPerson.get(g.id) ?? 0) + approxPerPerson);
      groupBreakdowns.get(g.id)?.push({
        expenseId: exp.id,
        expenseName: exp.name || 'Despesa',
        perPersonExactCents: approxPerPerson,
        groupSubtotalCents: groupSubtotalForExp,
      });
    }

    expenseAllocations.push({
      expenseId: exp.id,
      expenseName: exp.name || 'Despesa',
      amountCents: safeAmount,
      participatingGroupIds: activeSelectedGroups.map((g) => g.id),
      totalParticipatingPeople: totalPeopleForExpense,
      approxPerPersonCents: approxPerPerson,
      isValid: true,
    });
  }

  const groupResults: QuickGroupResult[] = groups.map((g) => {
    const gSlots = slotsByGroup.get(g.id) || [];
    const amounts = gSlots.map((s) => s.amountCents);
    const minCents = amounts.length > 0 ? Math.min(...amounts) : 0;
    const maxCents = amounts.length > 0 ? Math.max(...amounts) : 0;
    const groupTotalCents = amounts.reduce((acc, v) => acc + v, 0);

    return {
      group: g,
      perPersonMinCents: minCents,
      perPersonMaxCents: maxCents,
      exactPerPersonCents: groupExactPerPerson.get(g.id) ?? 0,
      hasRoundingDiff: minCents !== maxCents,
      groupTotalCents,
      personSlots: gSlots,
      expenseBreakdown: groupBreakdowns.get(g.id) || [],
    };
  });

  const sumOfPaymentsCents = allSlots.reduce((acc, s) => acc + s.amountCents, 0);

  return {
    totalParticipants,
    totalExpensesCents,
    allocatedExpensesCents,
    unallocatedExpensesCents,
    sumOfPaymentsCents,
    reconcilesExactly:
      unallocatedExpensesCents === 0 && sumOfPaymentsCents === totalExpensesCents,
    groupResults,
    expenseAllocations,
    allPersonSlots: allSlots,
  };
}

export function buildQuickSplitGeneralWhatsAppMessage(params: {
  title: string;
  groups: QuickGroup[];
  expenses: QuickExpense[];
  result: QuickSplitResult;
  pixKey?: string;
  pixKeyType?: PixKeyType;
  beneficiaryName?: string;
  qrItems?: Array<{
    title: string;
    groupName: string;
    amountCents: number;
    shareUrl: string;
  }>;
}): string {
  const titleText = params.title.trim() || 'Divisão Rápida';
  const lines: string[] = [
    `*Divisão Rápida — ${titleText}*`,
    `Participantes: ${params.result.totalParticipants}`,
    `Total da conta: *${formatCentsBRL(params.result.totalExpensesCents)}*`,
    '',
  ];

  if (params.expenses.length > 0) {
    const groupMap = new Map(params.groups.map((g) => [g.id, g]));
    lines.push('*Valores da conta:*');
    for (const exp of params.expenses) {
      const participating = exp.groupIds
        .map((gid) => groupMap.get(gid)?.code || groupMap.get(gid)?.name)
        .filter(Boolean)
        .join(' + ');
      lines.push(
        `- ${exp.name || 'Despesa'}: ${formatCentsBRL(exp.amountCents)}${
          participating ? ` (${participating})` : ''
        }`
      );
    }
    lines.push('');
  }

  lines.push('*Resultado por grupo:*');
  for (const gr of params.result.groupResults) {
    const count = Math.max(0, Math.floor(gr.group.count));
    if (count === 0) {
      lines.push(`- ${gr.group.name} (0 pessoas): sem participantes`);
      continue;
    }
    const perPersonLabel = gr.hasRoundingDiff
      ? `${formatCentsBRL(gr.perPersonMinCents)} a ${formatCentsBRL(gr.perPersonMaxCents)}`
      : formatCentsBRL(gr.perPersonMaxCents);
    lines.push(
      `- ${gr.group.name} (${count} ${count === 1 ? 'pessoa' : 'pessoas'}): *${perPersonLabel}* por pessoa`
    );
  }

  const trimmedKey = params.pixKey?.trim() || '';
  if (trimmedKey && params.pixKeyType !== 'none') {
    const resolved = resolvePixKeyType(trimmedKey, params.pixKeyType);
    lines.push('', '*Dados para pagamento via Pix:*');
    if (params.beneficiaryName?.trim()) {
      lines.push(`Quem recebe: ${params.beneficiaryName.trim()}`);
    }
    lines.push(
      `Chave Pix (${resolved ? PIX_KEY_TYPE_LABELS[resolved] : 'Pix'}): ${trimmedKey}`
    );
  }

  if (params.qrItems && params.qrItems.length > 0) {
    lines.push('', '*Links para pagar via Pix (clique no seu):*');
    for (const qr of params.qrItems) {
      const label =
        qr.title === qr.groupName
          ? `${qr.title} (${formatCentsBRL(qr.amountCents)})`
          : `${qr.title} · ${qr.groupName} (${formatCentsBRL(qr.amountCents)})`;
      lines.push(`- ${label}: ${qr.shareUrl}`);
    }
  }

  lines.push('', 'Cada participante deve realizar o pagamento do valor correspondente.');
  return lines.join('\n');
}

export function buildQuickSplitIndividualWhatsAppMessage(params: {
  title: string;
  personName: string;
  groupName: string;
  amountCents: number;
  expensesForGroup: Array<{ expenseName: string; perPersonExactCents: number }>;
  pixKey?: string;
  beneficiaryName?: string;
  pixCopyPaste?: string;
  pixUrl?: string;
}): string {
  const titleText = params.title.trim() || 'Divisão Rápida';
  const lines: string[] = [
    `Olá, ${params.personName}!`,
    `Segue a sua parte na *Divisão Rápida — ${titleText}* (${params.groupName}):`,
    '',
    `Valor a pagar: *${formatCentsBRL(params.amountCents)}*`,
  ];

  if (params.expensesForGroup.length > 0) {
    lines.push('', '*Itens incluídos:*');
    for (const item of params.expensesForGroup) {
      lines.push(
        `- ${item.expenseName}: ~${formatCentsBRL(Math.round(item.perPersonExactCents))} por pessoa`
      );
    }
  }

  if (params.pixKey?.trim()) {
    lines.push('', '*Dados Pix:*');
    if (params.beneficiaryName?.trim()) {
      lines.push(`Quem recebe: ${params.beneficiaryName.trim()}`);
    }
    lines.push(`Chave Pix: ${params.pixKey.trim()}`);
  }

  if (params.pixUrl) {
    lines.push('', `Clique para pagar via Pix (QR Code): ${params.pixUrl}`);
  }

  if (params.pixCopyPaste) {
    lines.push('', '*Pix Copia e Cola:*', params.pixCopyPaste);
  }

  return lines.join('\n');
}
