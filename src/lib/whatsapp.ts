import type {
  Category,
  Division,
  DivisionSummary,
  Expense,
  Participant,
  ParticipantSummary,
} from '../types';
import { formatCentsBRL, RULE_META } from './calculations';
import {
  buildPixBrCode,
  encodeShareablePixUrl,
  PIX_KEY_TYPE_LABELS,
  resolvePixKeyType,
  validateAndSanitizePixKey,
} from './pix';

function formatPixLabel(pixKey?: string, pixKeyType?: Division['pixKeyType']): string {
  if (!pixKey || !pixKey.trim() || pixKeyType === 'none') return '';
  const resolved = resolvePixKeyType(pixKey, pixKeyType);
  return resolved ? `${PIX_KEY_TYPE_LABELS[resolved]}: ${pixKey}` : pixKey;
}

export function buildDivisionPixPaymentUrl(params: {
  pixKey?: string;
  pixKeyType?: Division['pixKeyType'];
  beneficiaryName?: string;
  amountCents: number;
  txid?: string;
  description?: string;
  payerName?: string;
  divisionName?: string;
}): string {
  if (!params.pixKey || !params.pixKey.trim() || params.pixKeyType === 'none') return '';
  if (!Number.isFinite(params.amountCents) || params.amountCents <= 0) return '';

  const check = validateAndSanitizePixKey(params.pixKey, params.pixKeyType || 'auto');
  if (!check.valid) return '';

  return encodeShareablePixUrl({
    pixKey: check.sanitizedKey,
    pixKeyType: check.detectedType || params.pixKeyType || 'auto',
    beneficiaryName: params.beneficiaryName?.trim() || 'Division X',
    amountCents: params.amountCents,
    txid: params.txid,
    description: params.description,
    payerName: params.payerName,
    divisionName: params.divisionName,
  });
}

function resolvePaymentTargetForDebtor(
  division: Division,
  participantId: string,
  participantName: string,
  amountCents: number,
  summary: DivisionSummary,
  participants: Participant[] = []
): { url: string; pixKey: string; pixKeyType: Division['pixKeyType']; beneficiaryName: string } | null {
  if (amountCents <= 0) return null;

  // 1. If division has a valid default Pix key, use it
  if (division.pixKey && division.pixKey.trim() && division.pixKeyType !== 'none') {
    const beneficiary = division.pixBeneficiary || division.organizerName || 'Division X';
    const url = buildDivisionPixPaymentUrl({
      pixKey: division.pixKey,
      pixKeyType: division.pixKeyType,
      beneficiaryName: beneficiary,
      amountCents,
      txid: `DX${division.id.slice(-8)}${participantId.slice(-6)}`,
      description: division.name,
      payerName: participantName,
      divisionName: division.name,
    });
    if (url) {
      return {
        url,
        pixKey: division.pixKey,
        pixKeyType: division.pixKeyType,
        beneficiaryName: beneficiary,
      };
    }
  }

  // 2. Fallback: if this person has a direct reimbursement transfer to someone who has a Pix key
  const matchingTransfer = summary.reimbursementTransfers.find(
    (tr) => tr.fromParticipantId === participantId
  );
  if (matchingTransfer) {
    const recipient = participants.find((p) => p.id === matchingTransfer.toParticipantId);
    if (recipient?.pixKey && recipient.pixKey.trim() && recipient.pixKeyType !== 'none') {
      const url = buildDivisionPixPaymentUrl({
        pixKey: recipient.pixKey,
        pixKeyType: recipient.pixKeyType,
        beneficiaryName: matchingTransfer.toName,
        amountCents: matchingTransfer.amountCents,
        txid: `DX${division.id.slice(-6)}${participantId.slice(-6)}`,
        description: `Acerto ${participantName} para ${matchingTransfer.toName}`,
        payerName: participantName,
        divisionName: division.name,
      });
      if (url) {
        return {
          url,
          pixKey: recipient.pixKey,
          pixKeyType: recipient.pixKeyType || 'auto',
          beneficiaryName: matchingTransfer.toName,
        };
      }
    }
  }

  return null;
}

export function buildGeneralWhatsAppMessage(
  division: Division,
  summary: DivisionSummary,
  expenses: Expense[] = [],
  categories: Category[] = [],
  participants: Participant[] = []
): string {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const lines: string[] = [
    `*Division X — ${division.name}*`,
    division.description ? division.description.trim() : '',
    division.eventDate ? `Data: ${division.eventDate}` : '',
    `Participantes ativos: ${summary.activeParticipantsCount}`,
    `Valor total das contas: *${formatCentsBRL(summary.totalExpensesCents)}*`,
    '',
    '*Situação dos pagamentos:*',
    `- Já pago: ${formatCentsBRL(summary.totalPaidCents)} (${summary.completionPercent}%)`,
    `- Ainda falta pagar: ${formatCentsBRL(summary.totalPendingCents)}`,
  ];

  if (expenses.length > 0) {
    lines.push('', `*Lista de despesas (${expenses.length}):*`);
    for (const exp of expenses) {
      const cat = catMap.get(exp.categoryId);
      const suffix = cat ? ` [${cat}]` : '';
      lines.push(`- ${exp.name}${suffix}: ${formatCentsBRL(exp.totalAmountCents)}`);
    }
  }

  const list = Object.values(summary.participantSummaries)
    .filter((s) => s.participant.active || s.assignedCents > 0 || s.frontedCents > 0)
    .sort((a, b) => a.participant.name.localeCompare(b.participant.name));

  if (list.length > 0) {
    lines.push('', '*Resumo dos valores individuais:*');
    for (const s of list) {
      if (s.creditCents > 0) {
        lines.push(`- ${s.participant.name}: vai receber +${formatCentsBRL(s.creditCents)}`);
      } else {
        const statusText =
          s.pendingCents === 0
            ? 'Tudo pago'
            : `Falta ${formatCentsBRL(s.pendingCents)} (já pagou ${formatCentsBRL(s.paidCents)})`;
        lines.push(
          `- ${s.participant.name}: Parte ${formatCentsBRL(s.grossPayableCents)} — ${statusText}`
        );
        if (s.pendingCents > 0) {
          const target = resolvePaymentTargetForDebtor(
            division,
            s.participant.id,
            s.participant.name,
            s.pendingCents,
            summary,
            participants
          );
          if (target) {
            lines.push(`  Pagar via Pix: ${target.url}`);
          }
        }
      }
    }
  }

  const divPix = formatPixLabel(division.pixKey, division.pixKeyType);
  if (divPix || division.pixBeneficiary) {
    lines.push('', '*Informações de pagamento (Pix):*');
    if (division.pixBeneficiary || division.organizerName) {
      lines.push(`Beneficiário: ${division.pixBeneficiary || division.organizerName}`);
    }
    if (divPix) {
      lines.push(`Chave Pix (${divPix})`);
    }
  }

  lines.push('', 'Split Smart. Pay Fair.');
  return lines.filter((l) => l !== '').join('\n');
}

export interface IndividualWhatsAppOptions {
  pixCopyPaste?: string;
  pixUrl?: string;
  pixKey?: string;
  beneficiaryName?: string;
}

export function buildIndividualWhatsAppMessage(
  division: Division,
  participantSummary: ParticipantSummary,
  pixOrOptions?: string | IndividualWhatsAppOptions
): string {
  const opts: IndividualWhatsAppOptions =
    typeof pixOrOptions === 'string' ? { pixCopyPaste: pixOrOptions } : pixOrOptions || {};

  const { participant, grossPayableCents, paidCents, pendingCents, creditCents, items } =
    participantSummary;

  const lines: string[] = [
    `Olá, ${participant.name}!`,
    `Segue o seu resumo na divisão *${division.name}* (Division X):`,
    '',
  ];

  if (creditCents > 0) {
    lines.push(`Total devido: ${formatCentsBRL(grossPayableCents)}`);
    lines.push(`Total já pago: ${formatCentsBRL(paidCents)}`);
    lines.push(`Saldo a receber: *+${formatCentsBRL(creditCents)}*`);
  } else {
    lines.push(`Total devido: ${formatCentsBRL(grossPayableCents)}`);
    lines.push(`Total já pago: ${formatCentsBRL(paidCents)}`);
    lines.push(`Saldo pendente: *${formatCentsBRL(pendingCents)}*`);
  }

  if (items.length > 0) {
    lines.push('', `*Suas despesas (${items.length}):*`);
    for (const item of items) {
      lines.push(`- ${item.expenseName}: ${formatCentsBRL(item.shareCents)}`);
    }
  }

  const effectivePixKey = opts.pixKey ?? division.pixKey;
  const effectiveBeneficiary =
    opts.beneficiaryName ?? (division.pixBeneficiary || division.organizerName);

  if (pendingCents > 0) {
    let effectivePixCopyPaste = opts.pixCopyPaste;
    let effectivePixUrl = opts.pixUrl;

    if (
      (!effectivePixCopyPaste || !effectivePixUrl) &&
      effectivePixKey &&
      effectivePixKey.trim() &&
      division.pixKeyType !== 'none'
    ) {
      const res = buildPixBrCode({
        pixKey: effectivePixKey,
        pixKeyType: opts.pixKey ? 'auto' : division.pixKeyType,
        beneficiaryName: effectiveBeneficiary || 'Division X',
        city: division.pixCity || 'BRASIL',
        amountCents: pendingCents,
        txid: `DX${division.id.slice(-8)}${participant.id.slice(-6)}`,
        description: division.name,
      });
      if (res.valid) {
        if (!effectivePixCopyPaste) effectivePixCopyPaste = res.payload;
        if (!effectivePixUrl) {
          effectivePixUrl = encodeShareablePixUrl({
            pixKey: res.sanitizedKey || effectivePixKey,
            pixKeyType: res.detectedType || division.pixKeyType,
            beneficiaryName: effectiveBeneficiary || 'Division X',
            amountCents: pendingCents,
            divisionName: division.name,
            payerName: participant.name,
          });
        }
      }
    }

    if (effectiveBeneficiary || (effectivePixKey && division.pixKeyType !== 'none')) {
      lines.push('', '*Dados para pagamento:*');
      if (effectiveBeneficiary) {
        lines.push(`Quem recebe: ${effectiveBeneficiary}`);
      }
      if (effectivePixKey && (opts.pixKey || division.pixKeyType !== 'none')) {
        lines.push(`Chave Pix: ${effectivePixKey}`);
      }
    }

    if (effectivePixUrl) {
      lines.push('', `Clique para pagar via Pix (QR Code): ${effectivePixUrl}`);
    }

    if (effectivePixCopyPaste) {
      lines.push('', '*Pix Copia e Cola:*', effectivePixCopyPaste);
    }
  }

  return lines.filter((l) => l !== '').join('\n');
}

export function buildPixChargeWhatsAppMessage(params: {
  divisionName?: string;
  payerName?: string;
  beneficiaryName: string;
  pixKey: string;
  amountCents: number;
  description?: string;
  pixCopyPaste?: string;
  pixUrl?: string;
}): string {
  const lines = [
    params.payerName ? `Olá, ${params.payerName}!` : 'Olá!',
    `Segue a cobrança Pix${params.divisionName ? ` de *${params.divisionName}*` : ''}:`,
    '',
    `Valor: *${formatCentsBRL(params.amountCents)}*`,
    `Quem vai receber: ${params.beneficiaryName}`,
    `Chave Pix: ${params.pixKey}`,
    params.description ? `Referente a: ${params.description}` : '',
  ];

  if (params.pixCopyPaste) {
    lines.push('', '*Pix Copia e Cola:*', params.pixCopyPaste);
  }
  if (params.pixUrl) {
    lines.push('', `Abrir QR Code Pix: ${params.pixUrl}`);
  }

  return lines.filter((l) => l !== '').join('\n');
}

// 9.3. Mensagens especializadas
export function buildFinancialSummaryMessage(division: Division, summary: DivisionSummary): string {
  const lines = [
    `*Resumo Financeiro — ${division.name}*`,
    division.description ? division.description.trim() : '',
    '',
    `Total das contas: *${formatCentsBRL(summary.totalExpensesCents)}*`,
    `Valor dividido: ${formatCentsBRL(summary.totalDistributedCents)}`,
    `Já foi pago: ${formatCentsBRL(summary.totalPaidCents)} (${summary.completionPercent}%)`,
    `Ainda falta pagar: *${formatCentsBRL(summary.totalPendingCents)}*`,
    `Pessoas no rateio: ${summary.activeParticipantsCount}`,
  ];

  if (summary.categorySummaries.length > 0) {
    lines.push('', '*Gastos por categoria:*');
    for (const cat of summary.categorySummaries) {
      lines.push(
        `- ${cat.categoryName}: ${formatCentsBRL(cat.totalCents)} (${cat.percentage.toFixed(0)}%)`
      );
    }
  }

  return lines.filter((l) => l !== '').join('\n');
}

export function buildParticipantsListMessage(
  division: Division,
  participants: Participant[],
  summary: DivisionSummary
): string {
  const activeList = participants.filter((p) => p.active);
  const lines = [
    `*Participantes — ${division.name}* (${activeList.length} ativos / ${participants.length} total)`,
    '',
  ];

  const sorted = [...participants].sort((a, b) => a.name.localeCompare(b.name));
  for (const p of sorted) {
    const s = summary.participantSummaries[p.id];
    const pixHint =
      p.pixKey && p.pixKeyType !== 'none' ? ` · Pix: ${p.pixKey}` : '';
    const statusHint = !p.active
      ? ' (Pausado)'
      : s && s.creditCents > 0
        ? ` — Recebe +${formatCentsBRL(s.creditCents)}`
        : s && s.pendingCents > 0
          ? ` — Falta ${formatCentsBRL(s.pendingCents)}`
          : ' — Em dia';
    lines.push(`- ${p.name}${statusHint}${pixHint}`);
    if (p.active && s && s.pendingCents > 0) {
      const target = resolvePaymentTargetForDebtor(
        division,
        p.id,
        p.name,
        s.pendingCents,
        summary,
        participants
      );
      if (target) {
        lines.push(`  Pagar via Pix: ${target.url}`);
      }
    }
  }

  return lines.join('\n');
}

export function buildExpensesListMessage(
  division: Division,
  expenses: Expense[],
  categories: Category[],
  participants: Participant[]
): string {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const partMap = new Map(participants.map((p) => [p.id, p.name]));
  const totalCents = expenses.reduce((acc, e) => acc + e.totalAmountCents, 0);

  const lines = [
    `*Lista de Despesas — ${division.name}*`,
    `Total: *${formatCentsBRL(totalCents)}* em ${expenses.length} conta(s)`,
    '',
  ];

  if (expenses.length === 0) {
    lines.push('Nenhuma despesa cadastrada até o momento.');
    return lines.join('\n');
  }

  for (const exp of expenses) {
    const cat = catMap.get(exp.categoryId) || 'Geral';
    const rule = RULE_META[exp.ruleType]?.shortLabel || exp.ruleType;
    const payer = exp.payerParticipantId ? partMap.get(exp.payerParticipantId) : '';
    const payerText = payer ? ` · Pago por: ${payer}` : '';
    lines.push(`- ${exp.name}: *${formatCentsBRL(exp.totalAmountCents)}* (${cat} · ${rule}${payerText})`);
    if (exp.description) {
      lines.push(`  _${exp.description}_`);
    }
  }

  return lines.join('\n');
}

export function buildDebtorsMessage(
  division: Division,
  summary: DivisionSummary,
  participants: Participant[] = []
): string {
  const debtors = Object.values(summary.participantSummaries)
    .filter((s) => s.pendingCents > 0)
    .sort((a, b) => b.pendingCents - a.pendingCents);

  const lines = [
    `*Quem ainda falta pagar — ${division.name}*`,
    `Total em aberto: *${formatCentsBRL(summary.totalPendingCents)}*`,
    '',
  ];

  if (debtors.length === 0) {
    lines.push('Todo mundo já acertou sua parte!');
  } else {
    for (const d of debtors) {
      lines.push(
        `- ${d.participant.name}: falta *${formatCentsBRL(d.pendingCents)}* (total ${formatCentsBRL(d.grossPayableCents)}, já pagou ${formatCentsBRL(d.paidCents)})`
      );
      const target = resolvePaymentTargetForDebtor(
        division,
        d.participant.id,
        d.participant.name,
        d.pendingCents,
        summary,
        participants
      );
      if (target) {
        lines.push(`  Link para pagar (${d.participant.name}): ${target.url}`);
      }
    }
  }

  const divPix = formatPixLabel(division.pixKey, division.pixKeyType);
  if (divPix) {
    lines.push(
      '',
      `Pix padrão da divisão (${divPix})${division.pixBeneficiary ? ` — ${division.pixBeneficiary}` : ''}`
    );
  }

  return lines.join('\n');
}

export function buildCreditorsMessage(division: Division, summary: DivisionSummary): string {
  const creditors = Object.values(summary.participantSummaries)
    .filter((s) => s.creditCents > 0)
    .sort((a, b) => b.creditCents - a.creditCents);

  const lines = [`*Quem deve receber — ${division.name}*`, ''];

  if (creditors.length === 0) {
    lines.push('Nenhum participante possui saldo a receber nesta divisão.');
    const divPix = formatPixLabel(division.pixKey, division.pixKeyType);
    if (divPix) {
      lines.push(
        `Recebedor principal: ${division.pixBeneficiary || division.organizerName || 'Organizador'} (${divPix})`
      );
    }
  } else {
    for (const c of creditors) {
      const pix = formatPixLabel(c.participant.pixKey, c.participant.pixKeyType);
      lines.push(
        `- ${c.participant.name}: deve receber *+${formatCentsBRL(c.creditCents)}* (pagou ${formatCentsBRL(c.frontedCents)} e sua parte foi ${formatCentsBRL(c.assignedCents)})`
      );
      if (pix) {
        lines.push(`  Pix (${pix})`);
      }
    }
  }

  return lines.join('\n');
}

export function buildSettlementsMessage(
  division: Division,
  participants: Participant[],
  summary: DivisionSummary
): string {
  const partMap = new Map(participants.map((p) => [p.id, p]));
  const lines = [`*Acertos Pendentes — ${division.name}*`, ''];

  if (summary.reimbursementTransfers.length > 0) {
    lines.push('*Acertos diretos entre participantes:*');
    for (const tr of summary.reimbursementTransfers) {
      const recipient = partMap.get(tr.toParticipantId);
      const pix = formatPixLabel(recipient?.pixKey, recipient?.pixKeyType);
      lines.push(
        `- ${tr.fromName} paga *${formatCentsBRL(tr.amountCents)}* para ${tr.toName}${pix ? ` (Pix ${pix})` : ''}`
      );
      const pixUrl = buildDivisionPixPaymentUrl({
        pixKey: recipient?.pixKey,
        pixKeyType: recipient?.pixKeyType,
        beneficiaryName: tr.toName,
        amountCents: tr.amountCents,
        txid: `DX${division.id.slice(-6)}${tr.fromParticipantId.slice(-4)}`,
        description: `Acerto ${tr.fromName} para ${tr.toName}`,
        payerName: tr.fromName,
        divisionName: division.name,
      });
      if (pixUrl) {
        lines.push(`  Link para pagar (${tr.fromName} -> ${tr.toName}): ${pixUrl}`);
      }
    }
  }

  const debtors = Object.values(summary.participantSummaries)
    .filter((s) => s.pendingCents > 0)
    .sort((a, b) => b.pendingCents - a.pendingCents);

  if (summary.reimbursementTransfers.length === 0) {
    if (debtors.length === 0) {
      lines.push('Todos os pagamentos já foram acertados!');
    } else {
      lines.push('*Pagamentos pendentes para a divisão:*');
      for (const d of debtors) {
        lines.push(`- ${d.participant.name}: *${formatCentsBRL(d.pendingCents)}*`);
        const target = resolvePaymentTargetForDebtor(
          division,
          d.participant.id,
          d.participant.name,
          d.pendingCents,
          summary,
          participants
        );
        if (target) {
          lines.push(`  Link para pagar (${d.participant.name}): ${target.url}`);
        }
      }
      const divPix = formatPixLabel(division.pixKey, division.pixKeyType);
      if (divPix) {
        lines.push(
          '',
          `Pix para receber (${divPix})${division.pixBeneficiary ? ` — ${division.pixBeneficiary}` : ''}`
        );
      }
    }
  }

  return lines.join('\n');
}

export function buildWhatsAppUrl(message: string, rawPhone?: string): string {
  const encoded = encodeURIComponent(message);
  if (rawPhone) {
    const digits = rawPhone.replace(/\D/g, '');
    if (digits.length >= 10) {
      const withCountry = digits.startsWith('55') ? digits : `55${digits}`;
      return `https://wa.me/${withCountry}?text=${encoded}`;
    }
  }
  return `https://wa.me/?text=${encoded}`;
}
