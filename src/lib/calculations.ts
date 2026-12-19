import type {
  Category,
  CategorySummary,
  Division,
  DivisionSummary,
  Expense,
  ExpenseCalculation,
  Participant,
  ParticipantFinancialStatus,
  ParticipantSummary,
  Payment,
  ReimbursementTransfer,
  RuleType,
} from '../types';

export const DEFAULT_CATEGORY_NAMES = [
  'Alimentação',
  'Bebidas',
  'Moradia',
  'Contas domésticas',
  'Transporte',
  'Hospedagem',
  'Compras',
  'Lazer',
  'Assinaturas',
  'Serviços',
  'Presentes',
  'Viagens',
  'Outros',
];

export const RULE_META: Record<
  RuleType,
  { label: string; shortLabel: string; description: string; example: string }
> = {
  equal: {
    label: 'Divisão igualitária',
    shortLabel: 'Igualitária',
    description: 'Divide o valor total igualmente entre todos os participantes ativos (não isentos).',
    example: 'R$ 200,00 entre 4 pessoas = R$ 50,00 para cada.',
  },
  consumption: {
    label: 'Consumo individual',
    shortLabel: 'Consumo',
    description: 'Distribui proporcionalmente à quantidade consumida por cada participante.',
    example: 'João 3 un., Pedro 2 un., Ana 1 un. = cobrança proporcional (3/6, 2/6, 1/6).',
  },
  selected: {
    label: 'Participantes selecionados',
    shortLabel: 'Selecionados',
    description: 'Divide igualmente apenas entre os participantes marcados manualmente.',
    example: 'R$ 150,00 dividido apenas entre 3 de 6 integrantes = R$ 50,00 cada.',
  },
  quantity: {
    label: 'Divisão por quantidade',
    shortLabel: 'Quantidade',
    description: 'Define cotas ou unidades individuais para cada participante.',
    example: 'Compra de 10 unidades atribuída por quantidade exata de cada pessoa.',
  },
  percentage: {
    label: 'Divisão percentual',
    shortLabel: 'Percentual (%)',
    description: 'Define a porcentagem exata (soma obrigatória de 100%) para cada participante.',
    example: '40% / 30% / 20% / 10% sobre o valor total.',
  },
  collective: {
    label: 'Despesa coletiva',
    shortLabel: 'Coletiva',
    description: 'Distribui o custo coletivo entre todo o grupo ativo ou subgrupo selecionado.',
    example: 'Taxa de limpeza ou frete dividido automaticamente pelo grupo.',
  },
  custom: {
    label: 'Valores personalizados',
    shortLabel: 'Personalizado',
    description: 'Determina manualmente o valor exato em reais que cada participante deve pagar.',
    example: 'João paga R$ 80,00 e Ana paga R$ 40,00 em uma conta de R$ 120,00.',
  },
  exempt: {
    label: 'Isenção de participantes',
    shortLabel: 'Com isenções',
    description: 'Divide entre os participantes ativos excluindo isentos (ex: presenteado não paga).',
    example: 'Presente coletivo dividido por todos, exceto a pessoa presenteada.',
  },
  weighted: {
    label: 'Cotas ponderadas (pesos)',
    shortLabel: 'Cotas / Pesos',
    description: 'Define pesos diferentes por participante (ex: casal peso 2, individual peso 1).',
    example: 'Pessoa A (2 cotas), B (1 cota), C (1 cota) = 50% / 25% / 25%.',
  },
  reimbursement: {
    label: 'Pagador e reembolso',
    shortLabel: 'Reembolso',
    description: 'Registra quem pagou a despesa na hora e calcula o reembolso proporcional devido.',
    example: 'Lucas pagou R$ 300,00; demais participantes reembolsam sua fração.',
  },
};

export function formatCentsBRL(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(safe / 100);
}

export function formatCentsPlain(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  return (safe / 100).toFixed(2).replace('.', ',');
}

export function parseBRLToCents(raw: string | number): number {
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return 0;
    return Math.max(0, Math.round(raw * 100));
  }
  const cleaned = raw.trim().replace(/[R$\s]/g, '');
  if (!cleaned) return 0;

  // Handle pt-BR "1.234,56" or "1234.56"
  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    normalized = cleaned.replace(/\./g, '').replace(',', '.');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }
  const num = Number.parseFloat(normalized);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num * 100);
}

/**
 * Deterministic proportional distribution in integer cents.
 * Guarantees sum(shares) === totalCents when weights sum > 0.
 * Remainder cents are distributed using largest-remainder (Hamilton) method,
 * with participant ID lexical order as deterministic tie-breaker.
 */
export function distributeProportionalCents(
  totalCents: number,
  weightedEntries: Array<{ id: string; weight: number }>
): Record<string, number> {
  const result: Record<string, number> = {};
  const valid = weightedEntries
    .filter((e) => Number.isFinite(e.weight) && e.weight > 0)
    .sort((a, b) => a.id.localeCompare(b.id));

  if (totalCents <= 0 || valid.length === 0) {
    return result;
  }

  const totalWeight = valid.reduce((acc, item) => acc + item.weight, 0);
  if (totalWeight <= 0) return result;

  const floors = valid.map((item) => {
    const exact = (totalCents * item.weight) / totalWeight;
    const floorVal = Math.floor(exact);
    return {
      id: item.id,
      floorVal,
      remainder: exact - floorVal,
    };
  });

  const floorSum = floors.reduce((acc, f) => acc + f.floorVal, 0);
  let remainingCents = totalCents - floorSum;

  // Sort by highest fractional remainder, tie-break deterministically by id
  const ranked = [...floors].sort((a, b) => {
    const diff = b.remainder - a.remainder;
    if (Math.abs(diff) > 1e-9) return diff;
    return a.id.localeCompare(b.id);
  });

  for (const item of floors) {
    result[item.id] = item.floorVal;
  }

  let idx = 0;
  while (remainingCents > 0 && ranked.length > 0) {
    const target = ranked[idx % ranked.length];
    result[target.id] = (result[target.id] ?? 0) + 1;
    remainingCents -= 1;
    idx += 1;
  }

  return result;
}

export function calculateExpenseShares(
  expense: Expense,
  participants: Participant[]
): ExpenseCalculation {
  const totalCents = Math.max(0, Math.round(expense.totalAmountCents));
  const activeParticipants = participants.filter((p) => p.active);
  const activeMap = new Map(participants.map((p) => [p.id, p]));
  const allocations = expense.allocations || {};
  const exemptMap = expense.exemptMap || {};

  let sharesCents: Record<string, number> = {};
  let isValid = true;
  let validationMessage = '';
  let explanation = '';

  const nonExemptActive = activeParticipants.filter((p) => !exemptMap[p.id]);

  switch (expense.ruleType) {
    case 'equal':
    case 'exempt': {
      const eligible = nonExemptActive;
      if (eligible.length === 0) {
        isValid = false;
        validationMessage = 'Nenhum participante ativo elegível (todos isentos ou sem participantes).';
      } else {
        sharesCents = distributeProportionalCents(
          totalCents,
          eligible.map((p) => ({ id: p.id, weight: 1 }))
        );
        const exemptCount = activeParticipants.length - eligible.length;
        explanation =
          exemptCount > 0
            ? `Divisão igualitária entre ${eligible.length} participante(s) (${exemptCount} isento(s)).`
            : `Divisão igualitária entre ${eligible.length} participante(s).`;
      }
      break;
    }

    case 'collective': {
      // Collective uses selected if any explicitly marked > 0, else all non-exempt active
      const explicitlySelected = nonExemptActive.filter((p) => (allocations[p.id] ?? 0) > 0);
      const hasCustomSelection = Object.keys(allocations).length > 0;
      const eligible = hasCustomSelection ? explicitlySelected : nonExemptActive;
      if (eligible.length === 0) {
        isValid = false;
        validationMessage = 'Selecione ao menos um participante para a despesa coletiva.';
      } else {
        sharesCents = distributeProportionalCents(
          totalCents,
          eligible.map((p) => ({ id: p.id, weight: 1 }))
        );
        explanation = `Despesa coletiva distribuída igualmente entre ${eligible.length} participante(s).`;
      }
      break;
    }

    case 'selected': {
      const selected = nonExemptActive.filter((p) => (allocations[p.id] ?? 0) > 0);
      if (selected.length === 0) {
        isValid = false;
        validationMessage = 'Nenhum participante selecionado para esta despesa.';
      } else {
        sharesCents = distributeProportionalCents(
          totalCents,
          selected.map((p) => ({ id: p.id, weight: 1 }))
        );
        explanation = `Divisão igualitária restrita a ${selected.length} participante(s) selecionado(s).`;
      }
      break;
    }

    case 'consumption':
    case 'quantity':
    case 'weighted': {
      const entries = nonExemptActive
        .map((p) => ({ id: p.id, weight: Number(allocations[p.id] ?? 0) }))
        .filter((e) => Number.isFinite(e.weight) && e.weight > 0);

      const sumWeights = entries.reduce((acc, e) => acc + e.weight, 0);
      if (sumWeights <= 0) {
        isValid = false;
        validationMessage =
          expense.ruleType === 'weighted'
            ? 'Defina ao menos 1 cota/peso maior que zero.'
            : 'Informe quantidades maiores que zero para distribuir a despesa.';
      } else {
        sharesCents = distributeProportionalCents(totalCents, entries);
        const label =
          expense.ruleType === 'weighted'
            ? 'cotas ponderadas'
            : expense.ruleType === 'quantity'
              ? 'quantidades atribuídas'
              : 'consumo individual';
        explanation = `Proporcional por ${label} (total de ${Number(sumWeights.toFixed(2))} unidades/cotas entre ${entries.length} pessoa(s)).`;
      }
      break;
    }

    case 'percentage': {
      const entries = nonExemptActive
        .map((p) => ({ id: p.id, weight: Number(allocations[p.id] ?? 0) }))
        .filter((e) => Number.isFinite(e.weight) && e.weight > 0);

      const sumPct = entries.reduce((acc, e) => acc + e.weight, 0);
      if (Math.abs(sumPct - 100) > 0.01) {
        isValid = false;
        validationMessage = `A soma dos percentuais está em ${sumPct.toFixed(2)}% (precisa totalizar 100%).`;
        if (sumPct > 0) {
          // Calculate partial preview proportionally to 100%
          for (const entry of entries) {
            sharesCents[entry.id] = Math.round((totalCents * entry.weight) / 100);
          }
        }
      } else {
        sharesCents = distributeProportionalCents(totalCents, entries);
        explanation = `Divisão percentual validada (100% distribuídos entre ${entries.length} pessoa(s)).`;
      }
      break;
    }

    case 'custom': {
      let sumCustom = 0;
      for (const p of nonExemptActive) {
        const valCents = Math.max(0, Math.round(Number(allocations[p.id] ?? 0)));
        if (valCents > 0) {
          sharesCents[p.id] = valCents;
          sumCustom += valCents;
        }
      }
      if (sumCustom !== totalCents) {
        isValid = false;
        if (sumCustom < totalCents) {
          validationMessage = `Faltam ${formatCentsBRL(totalCents - sumCustom)} para completar o total da despesa.`;
        } else {
          validationMessage = `Os valores personalizados excedem o total em ${formatCentsBRL(sumCustom - totalCents)}.`;
        }
      }
      explanation = `Valores personalizados definidos manualmente (${Object.keys(sharesCents).length} participante(s)).`;
      break;
    }

    case 'reimbursement': {
      // Supports either weights/quantities in allocations OR equal across non-exempt active if none set
      const explicitEntries = nonExemptActive
        .map((p) => ({ id: p.id, weight: Number(allocations[p.id] ?? 0) }))
        .filter((e) => Number.isFinite(e.weight) && e.weight > 0);
      const eligible =
        explicitEntries.length > 0
          ? explicitEntries
          : nonExemptActive.map((p) => ({ id: p.id, weight: 1 }));

      if (eligible.length === 0) {
        isValid = false;
        validationMessage = 'Nenhum participante elegível para cálculo de reembolso.';
      } else {
        sharesCents = distributeProportionalCents(totalCents, eligible);
        const payerName = expense.payerParticipantId
          ? activeMap.get(expense.payerParticipantId)?.name || 'Pagador definido'
          : 'Organizador';
        explanation = `Pago originalmente por ${payerName}; rateado entre ${eligible.length} participante(s) para reembolso.`;
      }
      break;
    }
  }

  const distributedCents = Object.values(sharesCents).reduce((acc, v) => acc + v, 0);
  const unallocatedCents = Math.max(0, totalCents - distributedCents);
  const overallocatedCents = Math.max(0, distributedCents - totalCents);

  if (unallocatedCents > 0 && isValid) {
    isValid = false;
    validationMessage = `Há ${formatCentsBRL(unallocatedCents)} não distribuídos.`;
  }

  return {
    expenseId: expense.id,
    sharesCents,
    distributedCents,
    unallocatedCents,
    overallocatedCents,
    isValid,
    validationMessage,
    explanation,
    involvedParticipantIds: Object.keys(sharesCents).filter((id) => (sharesCents[id] ?? 0) > 0),
  };
}

export function computeDivisionSummary(
  division: Division,
  participants: Participant[],
  categories: Category[],
  expenses: Expense[],
  payments: Payment[]
): DivisionSummary {
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));
  const participantMap = new Map(participants.map((p) => [p.id, p]));

  const expenseCalculations: Record<string, ExpenseCalculation> = {};
  const participantItemsMap: Record<string, ParticipantSummary['items']> = {};
  const assignedMap: Record<string, number> = {};
  const frontedMap: Record<string, number> = {};

  for (const p of participants) {
    participantItemsMap[p.id] = [];
    assignedMap[p.id] = 0;
    frontedMap[p.id] = 0;
  }

  let totalExpensesCents = 0;
  let totalDistributedCents = 0;
  let totalUnallocatedCents = 0;
  let unallocatedExpenseCount = 0;

  const categoryTotals: Record<string, { totalCents: number; count: number }> = {};

  for (const exp of expenses) {
    const expTotal = Math.max(0, Math.round(exp.totalAmountCents));
    totalExpensesCents += expTotal;

    const catKey = exp.categoryId || 'uncategorized';
    if (!categoryTotals[catKey]) {
      categoryTotals[catKey] = { totalCents: 0, count: 0 };
    }
    categoryTotals[catKey].totalCents += expTotal;
    categoryTotals[catKey].count += 1;

    const calc = calculateExpenseShares(exp, participants);
    expenseCalculations[exp.id] = calc;
    totalDistributedCents += calc.distributedCents;
    totalUnallocatedCents += calc.unallocatedCents;
    if (!calc.isValid || calc.unallocatedCents > 0) {
      unallocatedExpenseCount += 1;
    }

    if (exp.payerParticipantId && participantMap.has(exp.payerParticipantId)) {
      frontedMap[exp.payerParticipantId] = (frontedMap[exp.payerParticipantId] ?? 0) + expTotal;
    }

    const payerName = exp.payerParticipantId
      ? participantMap.get(exp.payerParticipantId)?.name || 'Pagador externo'
      : division.organizerName || 'Organizador';

    for (const [pid, shareCents] of Object.entries(calc.sharesCents)) {
      if (shareCents <= 0) continue;
      assignedMap[pid] = (assignedMap[pid] ?? 0) + shareCents;
      if (!participantItemsMap[pid]) participantItemsMap[pid] = [];
      participantItemsMap[pid].push({
        expenseId: exp.id,
        expenseName: exp.name,
        categoryName: categoryMap.get(exp.categoryId) || 'Geral',
        ruleType: exp.ruleType,
        allocationValue: exp.allocations?.[pid] ?? 1,
        shareCents,
        expenseTotalCents: expTotal,
        payerName,
        isPayer: exp.payerParticipantId === pid,
      });
    }
  }

  // Confirmed payments per participant
  const paidMap: Record<string, number> = {};
  for (const pay of payments) {
    if (pay.status !== 'confirmed') continue;
    paidMap[pay.participantId] = (paidMap[pay.participantId] ?? 0) + Math.max(0, pay.amountCents);
  }

  const todayISO = new Date().toISOString().slice(0, 10);
  const isPastEvent = Boolean(division.eventDate && division.eventDate < todayISO);

  const participantSummaries: Record<string, ParticipantSummary> = {};
  let totalExpectedReceivableCents = 0;
  let totalPaidCents = 0;
  let totalPendingCents = 0;

  for (const p of participants) {
    const assignedCents = assignedMap[p.id] ?? 0;
    const frontedCents = frontedMap[p.id] ?? 0;
    const paidCents = paidMap[p.id] ?? 0;

    // Net payable before manual payments: assigned - fronted
    const netBeforePayments = assignedCents - frontedCents;
    const grossPayableCents = Math.max(0, netBeforePayments);
    const creditCents = Math.max(0, -netBeforePayments);

    const pendingCents = Math.max(0, grossPayableCents - paidCents);

    let status: ParticipantFinancialStatus = 'pending';
    if (creditCents > 0 && grossPayableCents === 0) {
      status = 'credit';
    } else if (grossPayableCents === 0 && assignedCents === 0) {
      status = 'paid';
    } else if (pendingCents === 0) {
      status = 'paid';
    } else if (paidCents > 0) {
      status = 'partial';
    } else if (isPastEvent && division.status === 'active') {
      status = 'overdue';
    } else {
      status = 'pending';
    }

    totalExpectedReceivableCents += grossPayableCents;
    totalPaidCents += Math.min(paidCents, grossPayableCents > 0 ? grossPayableCents : paidCents);
    totalPendingCents += pendingCents;

    participantSummaries[p.id] = {
      participant: p,
      assignedCents,
      frontedCents,
      grossPayableCents,
      paidCents,
      pendingCents,
      creditCents,
      status,
      items: participantItemsMap[p.id] ?? [],
    };
  }

  // Greedy settlement suggestions between debtors (pending > 0) and creditors (credit > 0)
  const debtors = Object.values(participantSummaries)
    .filter((s) => s.pendingCents > 0)
    .map((s) => ({ id: s.participant.id, name: s.participant.name, amount: s.pendingCents }))
    .sort((a, b) => b.amount - a.amount);

  const creditors = Object.values(participantSummaries)
    .filter((s) => s.creditCents > 0)
    .map((s) => ({ id: s.participant.id, name: s.participant.name, amount: s.creditCents }))
    .sort((a, b) => b.amount - a.amount);

  const reimbursementTransfers: ReimbursementTransfer[] = [];
  let di = 0;
  let ci = 0;
  while (di < debtors.length && ci < creditors.length) {
    const transfer = Math.min(debtors[di].amount, creditors[ci].amount);
    if (transfer > 0) {
      reimbursementTransfers.push({
        fromParticipantId: debtors[di].id,
        fromName: debtors[di].name,
        toParticipantId: creditors[ci].id,
        toName: creditors[ci].name,
        amountCents: transfer,
      });
    }
    debtors[di].amount -= transfer;
    creditors[ci].amount -= transfer;
    if (debtors[di].amount === 0) di += 1;
    if (creditors[ci].amount === 0) ci += 1;
  }

  const categorySummaries: CategorySummary[] = Object.entries(categoryTotals)
    .map(([categoryId, data]) => ({
      categoryId,
      categoryName: categoryMap.get(categoryId) || 'Geral',
      totalCents: data.totalCents,
      expenseCount: data.count,
      percentage: totalExpensesCents > 0 ? (data.totalCents / totalExpensesCents) * 100 : 0,
    }))
    .sort((a, b) => b.totalCents - a.totalCents);

  const completionPercent =
    totalExpectedReceivableCents > 0
      ? Math.min(100, Math.round((totalPaidCents / totalExpectedReceivableCents) * 100))
      : expenses.length > 0 && totalPendingCents === 0
        ? 100
        : 0;

  return {
    totalExpensesCents,
    totalDistributedCents,
    totalUnallocatedCents,
    totalExpectedReceivableCents,
    totalPaidCents,
    totalPendingCents,
    completionPercent,
    activeParticipantsCount: participants.filter((p) => p.active).length,
    unallocatedExpenseCount,
    expenseCalculations,
    participantSummaries,
    categorySummaries,
    reimbursementTransfers,
  };
}
