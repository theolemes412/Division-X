import { jsPDF } from 'jspdf';
import type {
  Category,
  Division,
  DivisionSummary,
  Expense,
  Participant,
  Payment,
  PixKeyType,
} from '../types';
import { formatCentsBRL, RULE_META } from './calculations';
import {
  buildPixBrCode,
  generatePixQrDataUrl,
  PIX_KEY_TYPE_LABELS,
  resolvePixKeyType,
} from './pix';
import type { QuickExpense, QuickGroup, QuickSplitResult } from './quickSplit';

function slugifyFilename(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'relatorio'
  );
}

function safePdfText(text: string): string {
  return text.replace(/→/g, '->').replace(/–|—/g, '-');
}

function ensurePageSpace(doc: jsPDF, currentY: number, neededHeight: number): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (currentY + neededHeight > pageHeight - 14) {
    doc.addPage();
    return 16;
  }
  return currentY;
}

function drawSectionHeading(doc: jsPDF, title: string, y: number): number {
  const nextY = ensurePageSpace(doc, y, 12);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 20, 22);
  doc.text(safePdfText(title), 14, nextY);
  doc.setDrawColor(200, 200, 205);
  doc.line(14, nextY + 2, 196, nextY + 2);
  return nextY + 7;
}

export async function downloadDivisionPdf(params: {
  division: Division;
  participants: Participant[];
  categories: Category[];
  expenses: Expense[];
  payments: Payment[];
  summary: DivisionSummary;
}): Promise<void> {
  const { division, participants, categories, expenses, payments, summary } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const partMap = new Map(participants.map((p) => [p.id, p]));

  let y = 16;

  // Header
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 100, 110);
  doc.text('DIVISION X - RELATORIO FINANCEIRO', 14, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(10, 10, 12);
  const titleLines = doc.splitTextToSize(safePdfText(division.name), 120) as string[];
  doc.text(titleLines, 14, y);

  // Totals right block
  doc.setFont('courier', 'normal');
  doc.setFontSize(9);
  doc.text(`Total: ${formatCentsBRL(summary.totalExpensesCents)}`, 196, 20, { align: 'right' });
  doc.text(`Pago: ${formatCentsBRL(summary.totalPaidCents)}`, 196, 25, { align: 'right' });
  doc.setFont('courier', 'bold');
  doc.text(`Pendente: ${formatCentsBRL(summary.totalPendingCents)}`, 196, 30, {
    align: 'right',
  });

  y += titleLines.length * 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(80, 80, 90);
  if (division.description) {
    const descLines = doc.splitTextToSize(safePdfText(division.description), 125) as string[];
    doc.text(descLines, 14, y);
    y += descLines.length * 4;
  }
  doc.text(
    safePdfText(
      `Data: ${division.eventDate || 'Não informada'} · Organizador: ${
        division.organizerName || 'Não informado'
      }`
    ),
    14,
    y + 1
  );
  y += 6;
  doc.setDrawColor(20, 20, 22);
  doc.setLineWidth(0.5);
  doc.line(14, y, 196, y);
  doc.setLineWidth(0.2);
  y += 6;

  // Default Pix Box
  if (division.pixKey && division.pixKey.trim() && division.pixKeyType !== 'none') {
    const divRes = buildPixBrCode({
      pixKey: division.pixKey,
      pixKeyType: division.pixKeyType,
      beneficiaryName: division.pixBeneficiary || division.organizerName || 'Division X',
      city: division.pixCity || 'BRASIL',
      amountCents: 0,
      txid: `DX${division.id.slice(-8)}`,
      description: division.name,
    });

    const divQrUrl = divRes.valid ? await generatePixQrDataUrl(divRes.payload).catch(() => '') : '';
    const boxHeight = divQrUrl ? 36 : 20;
    y = ensurePageSpace(doc, y, boxHeight + 4);

    doc.setDrawColor(210, 210, 215);
    doc.rect(14, y, 182, boxHeight);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 15, 18);
    doc.text('Dados Pix Padrão para Pagamento', 18, y + 6);

    const resolved = resolvePixKeyType(division.pixKey, division.pixKeyType);
    const keyLabel = resolved ? PIX_KEY_TYPE_LABELS[resolved] : 'Pix';
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(60, 60, 70);
    doc.text(
      safePdfText(
        `Recebedor: ${division.pixBeneficiary || division.organizerName || 'Organizador'}`
      ),
      18,
      y + 11
    );
    doc.text(safePdfText(`Chave (${keyLabel}): ${division.pixKey}`), 18, y + 16);

    if (divRes.valid) {
      doc.setFont('courier', 'normal');
      doc.setFontSize(7);
      const codeLines = doc.splitTextToSize(divRes.payload, divQrUrl ? 136 : 172) as string[];
      doc.text(codeLines.slice(0, 3), 18, y + 22);
    }

    if (divQrUrl) {
      doc.addImage(divQrUrl, 'PNG', 162, y + 3, 30, 30);
    }

    y += boxHeight + 7;
  }

  // 1. Participants summary
  y = drawSectionHeading(doc, `1. Resumo por Participante (${participants.length})`, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 80, 90);
  doc.text('Participante', 14, y);
  doc.text('Sua parte', 120, y, { align: 'right' });
  doc.text('Já pagou', 155, y, { align: 'right' });
  doc.text('Falta / Receber', 196, y, { align: 'right' });
  y += 2;
  doc.setDrawColor(220, 220, 225);
  doc.line(14, y, 196, y);
  y += 5;

  const participantRows = Object.values(summary.participantSummaries);
  for (const s of participantRows) {
    y = ensurePageSpace(doc, y, 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(20, 20, 22);
    doc.text(safePdfText(s.participant.name.slice(0, 42)), 14, y);
    doc.setFont('courier', 'normal');
    doc.text(formatCentsBRL(s.assignedCents), 120, y, { align: 'right' });
    doc.text(formatCentsBRL(s.paidCents), 155, y, { align: 'right' });
    doc.setFont('courier', 'bold');
    const bal =
      s.creditCents > 0
        ? `+${formatCentsBRL(s.creditCents)} (receber)`
        : formatCentsBRL(s.pendingCents);
    doc.text(bal, 196, y, { align: 'right' });
    y += 5.5;
  }
  y += 4;

  // 2. Expenses
  y = drawSectionHeading(doc, `2. Despesas (${expenses.length})`, y);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 80, 90);
  doc.text('Despesa', 14, y);
  doc.text('Categoria', 102, y);
  doc.text('Regra', 142, y);
  doc.text('Valor', 196, y, { align: 'right' });
  y += 2;
  doc.line(14, y, 196, y);
  y += 5;

  for (const exp of expenses) {
    y = ensurePageSpace(doc, y, 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(20, 20, 22);
    doc.text(safePdfText(exp.name.slice(0, 38)), 14, y);
    doc.text(safePdfText((catMap.get(exp.categoryId) || 'Geral').slice(0, 18)), 102, y);
    doc.text(
      safePdfText((RULE_META[exp.ruleType]?.shortLabel || exp.ruleType).slice(0, 18)),
      142,
      y
    );
    doc.setFont('courier', 'bold');
    doc.text(formatCentsBRL(exp.totalAmountCents), 196, y, { align: 'right' });
    y += 5.5;
  }
  y += 4;

  // 3. Payments
  y = drawSectionHeading(doc, `3. Pagamentos Registrados (${payments.length})`, y);
  if (payments.length === 0) {
    y = ensurePageSpace(doc, y, 6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 100, 110);
    doc.text('Nenhum pagamento registrado ainda.', 14, y);
    y += 7;
  } else {
    for (const pay of payments) {
      y = ensurePageSpace(doc, y, 6);
      doc.setFont('courier', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(40, 40, 45);
      doc.text(pay.paymentDate, 14, y);
      doc.setFont('helvetica', 'normal');
      doc.text(safePdfText((partMap.get(pay.participantId)?.name || '-').slice(0, 34)), 40, y);
      doc.text(
        `${pay.method.toUpperCase()} (${pay.status === 'confirmed' ? 'Confirmado' : 'Estornado'})`,
        125,
        y
      );
      doc.setFont('courier', 'bold');
      doc.text(formatCentsBRL(pay.amountCents), 196, y, { align: 'right' });
      y += 5.5;
    }
    y += 4;
  }

  // 4. Individual & Settlement QR Codes
  const qrCandidates: Array<{
    title: string;
    beneficiary: string;
    amountCents: number;
    brCode: string;
    qrDataUrl: string;
  }> = [];

  for (let i = 0; i < summary.reimbursementTransfers.length; i += 1) {
    const tr = summary.reimbursementTransfers[i];
    const recipient = partMap.get(tr.toParticipantId);
    const key = recipient?.pixKey?.trim() || '';
    const type = recipient?.pixKeyType || 'auto';
    if (!key || type === 'none') continue;
    const res = buildPixBrCode({
      pixKey: key,
      pixKeyType: type,
      beneficiaryName: tr.toName,
      city: 'BRASIL',
      amountCents: tr.amountCents,
      txid: `DXAC${division.id.slice(-4)}${i + 1}`,
      description: `Acerto ${tr.fromName}`,
    });
    if (res.valid) {
      const qrDataUrl = await generatePixQrDataUrl(res.payload).catch(() => '');
      if (qrDataUrl) {
        qrCandidates.push({
          title: `${tr.fromName} paga para ${tr.toName}`,
          beneficiary: tr.toName,
          amountCents: tr.amountCents,
          brCode: res.payload,
          qrDataUrl,
        });
      }
    }
  }

  if (division.pixKey && division.pixKey.trim() && division.pixKeyType !== 'none') {
    const pendingList = Object.values(summary.participantSummaries)
      .filter((s) => s.pendingCents > 0)
      .sort((a, b) => b.pendingCents - a.pendingCents)
      .slice(0, 16);

    for (const s of pendingList) {
      const beneficiary = division.pixBeneficiary || division.organizerName || 'Organizador';
      const res = buildPixBrCode({
        pixKey: division.pixKey,
        pixKeyType: division.pixKeyType,
        beneficiaryName: beneficiary,
        city: division.pixCity || 'BRASIL',
        amountCents: s.pendingCents,
        txid: `DX${division.id.slice(-6)}${s.participant.id.slice(-6)}`,
        description: division.name,
      });
      if (res.valid) {
        const qrDataUrl = await generatePixQrDataUrl(res.payload).catch(() => '');
        if (qrDataUrl) {
          qrCandidates.push({
            title: `Cobrança: ${s.participant.name}`,
            beneficiary,
            amountCents: s.pendingCents,
            brCode: res.payload,
            qrDataUrl,
          });
        }
      }
    }
  }

  if (qrCandidates.length > 0) {
    y = drawSectionHeading(doc, '4. QR Codes e Pix Copia e Cola', y);
    const cardW = 88;
    const cardH = 38;

    for (let i = 0; i < qrCandidates.length; i += 2) {
      y = ensurePageSpace(doc, y, cardH + 4);
      const pair = qrCandidates.slice(i, i + 2);
      pair.forEach((item, colIdx) => {
        const x = colIdx === 0 ? 14 : 108;
        doc.setDrawColor(210, 210, 215);
        doc.rect(x, y, cardW, cardH);
        doc.addImage(item.qrDataUrl, 'PNG', x + 2.5, y + 3, 25, 25);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(15, 15, 18);
        doc.text(safePdfText(item.title.slice(0, 30)), x + 30, y + 7);

        doc.setFont('courier', 'bold');
        doc.setFontSize(9.5);
        doc.text(formatCentsBRL(item.amountCents), x + 30, y + 12);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(80, 80, 90);
        doc.text(safePdfText(`Recebedor: ${item.beneficiary.slice(0, 24)}`), x + 30, y + 17);

        doc.setFont('courier', 'normal');
        doc.setFontSize(6.2);
        const brLines = doc.splitTextToSize(item.brCode, 54) as string[];
        doc.text(brLines.slice(0, 4), x + 30, y + 22);
      });
      y += cardH + 4;
    }
  }

  y = ensurePageSpace(doc, y, 10);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(110, 110, 120);
  doc.text(
    'Aviso: a geração do QR Code facilita o pagamento, mas não confirma automaticamente o recebimento.',
    14,
    y + 3
  );

  doc.save(`divisionx-${slugifyFilename(division.name)}.pdf`);
}

export async function downloadSinglePixChargePdf(params: {
  title: string;
  divisionName?: string;
  payerName?: string;
  beneficiaryName: string;
  pixKey: string;
  pixTypeLabel: string;
  amountCents: number;
  description?: string;
  brCode: string;
  qrDataUrl?: string;
  shareUrl?: string;
}): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const qrUrl = params.qrDataUrl || (await generatePixQrDataUrl(params.brCode));

  let y = 20;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 100, 110);
  doc.text(
    safePdfText(`DIVISION X - ${params.divisionName || 'COBRANCA PIX'}`.toUpperCase()),
    14,
    y
  );
  y += 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(15, 15, 18);
  doc.text(safePdfText(params.title), 14, y);
  y += 7;

  if (params.payerName) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(60, 60, 70);
    doc.text(safePdfText(`Pagador: ${params.payerName}`), 14, y);
    y += 5;
  }
  if (params.description) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(90, 90, 100);
    doc.text(safePdfText(`Referente a: ${params.description}`), 14, y);
    y += 5;
  }

  y += 4;
  doc.setDrawColor(200, 200, 208);
  doc.rect(14, y, 182, 26);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(90, 90, 100);
  doc.text('Valor da cobrança', 20, y + 8);
  doc.text('Quem vai receber', 105, y + 8);

  doc.setFont('courier', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(10, 10, 12);
  doc.text(
    params.amountCents > 0 ? formatCentsBRL(params.amountCents) : 'Definir no banco',
    20,
    y + 18
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(safePdfText(params.beneficiaryName.slice(0, 34)), 105, y + 15);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 80, 90);
  doc.text(safePdfText(`${params.pixTypeLabel}: ${params.pixKey}`).slice(0, 48), 105, y + 21);

  y += 38;
  doc.addImage(qrUrl, 'PNG', 75, y, 60, 60);
  y += 68;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(20, 20, 22);
  doc.text('Pix Copia e Cola (BR Code):', 14, y);
  y += 5;

  doc.setDrawColor(215, 215, 220);
  doc.setFont('courier', 'normal');
  doc.setFontSize(8.5);
  const brLines = doc.splitTextToSize(params.brCode, 174) as string[];
  const boxH = brLines.length * 4.5 + 6;
  doc.rect(14, y, 182, boxH);
  doc.text(brLines, 18, y + 5.5);
  y += boxH + 7;

  if (params.shareUrl) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(60, 60, 70);
    doc.text('Link direto com QR Code:', 14, y);
    y += 4;
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    const linkLines = doc.splitTextToSize(params.shareUrl, 182) as string[];
    doc.text(linkLines, 14, y);
    y += linkLines.length * 4 + 4;
  }

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(100, 100, 110);
  doc.text(
    'A geração do QR Code facilita o pagamento, mas não confirma automaticamente o recebimento.',
    14,
    y + 4
  );

  const fileBase = params.payerName || params.divisionName || 'cobranca';
  doc.save(`cobranca-pix-${slugifyFilename(fileBase)}.pdf`);
}

export async function downloadQuickSplitPdf(params: {
  title: string;
  groups: QuickGroup[];
  expenses: QuickExpense[];
  result: QuickSplitResult;
  pixKey: string;
  pixKeyType: PixKeyType;
  beneficiaryName: string;
  qrItems: Array<{
    title: string;
    subtitle: string;
    amountCents: number;
    brCode: string;
    qrDataUrl: string;
  }>;
}): Promise<void> {
  const { title, groups, expenses, result, pixKey, pixKeyType, beneficiaryName, qrItems } = params;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const groupMap = new Map(groups.map((g) => [g.id, g]));

  let y = 16;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 100, 110);
  doc.text('DIVISION X - DIVISAO RAPIDA', 14, y);
  y += 6;

  const heading = title.trim() || 'Divisão Rápida';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(10, 10, 12);
  doc.text(safePdfText(heading), 14, y);

  doc.setFont('courier', 'bold');
  doc.setFontSize(11);
  doc.text(`Total: ${formatCentsBRL(result.totalExpensesCents)}`, 196, y, { align: 'right' });
  y += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(80, 80, 90);
  doc.text(
    `Total de participantes: ${result.totalParticipants} · Soma calculada: ${formatCentsBRL(
      result.sumOfPaymentsCents
    )}`,
    14,
    y
  );
  y += 4;
  doc.setDrawColor(20, 20, 22);
  doc.line(14, y, 196, y);
  y += 7;

  // 1. Groups Result
  y = drawSectionHeading(doc, '1. Resultado por Grupo', y);
  for (const gr of result.groupResults) {
    y = ensurePageSpace(doc, y, 10);
    const valStr =
      gr.group.count === 0
        ? formatCentsBRL(0)
        : gr.hasRoundingDiff
          ? `${formatCentsBRL(gr.perPersonMinCents)} a ${formatCentsBRL(gr.perPersonMaxCents)}`
          : formatCentsBRL(gr.perPersonMaxCents);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(20, 20, 22);
    doc.text(
      safePdfText(`${gr.group.name} (${gr.group.count} pessoa(s))`),
      14,
      y
    );

    doc.setFont('courier', 'bold');
    doc.text(`${valStr} / pessoa`, 196, y, { align: 'right' });
    y += 4.5;

    if (gr.group.description) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(95, 95, 105);
      doc.text(safePdfText(gr.group.description), 16, y);
      y += 4;
    }
    y += 1.5;
  }
  y += 3;

  // 2. Expenses
  y = drawSectionHeading(doc, `2. Valores da Conta (${expenses.length})`, y);
  for (const exp of expenses) {
    y = ensurePageSpace(doc, y, 8);
    const participating = exp.groupIds
      .map((gid) => groupMap.get(gid)?.code)
      .filter(Boolean)
      .join(' + ');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(20, 20, 22);
    doc.text(
      safePdfText(`${exp.name || 'Despesa'} (${participating || 'sem grupo'})`),
      14,
      y
    );
    doc.setFont('courier', 'bold');
    doc.text(formatCentsBRL(exp.amountCents), 196, y, { align: 'right' });
    y += 5.5;
  }
  y += 4;

  // 3. Pix Info + Generated QR Codes
  if (qrItems.length > 0) {
    y = drawSectionHeading(doc, `3. QR Codes Pix (${qrItems.length})`, y);
    if (pixKey.trim()) {
      const resolved = resolvePixKeyType(pixKey, pixKeyType);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(60, 60, 70);
      doc.text(
        safePdfText(
          `Recebedor: ${beneficiaryName.trim() || 'Recebedor Division X'} · Chave (${
            resolved ? PIX_KEY_TYPE_LABELS[resolved] : 'Pix'
          }): ${pixKey}`
        ),
        14,
        y
      );
      y += 6;
    }

    const cardW = 88;
    const cardH = 40;
    for (let i = 0; i < qrItems.length; i += 2) {
      y = ensurePageSpace(doc, y, cardH + 4);
      const pair = qrItems.slice(i, i + 2);
      pair.forEach((qr, colIdx) => {
        const x = colIdx === 0 ? 14 : 108;
        doc.setDrawColor(210, 210, 215);
        doc.rect(x, y, cardW, cardH);
        doc.addImage(qr.qrDataUrl, 'PNG', x + 2.5, y + 3, 26, 26);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(15, 15, 18);
        doc.text(safePdfText(qr.title.slice(0, 28)), x + 31, y + 7);

        doc.setFont('courier', 'bold');
        doc.setFontSize(9.5);
        doc.text(formatCentsBRL(qr.amountCents), x + 31, y + 12.5);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.2);
        doc.setTextColor(90, 90, 100);
        doc.text(safePdfText(qr.subtitle.slice(0, 32)), x + 31, y + 17);

        doc.setFont('courier', 'normal');
        doc.setFontSize(6.2);
        const brLines = doc.splitTextToSize(qr.brCode, 53) as string[];
        doc.text(brLines.slice(0, 4), x + 31, y + 22);
      });
      y += cardH + 4;
    }
  }

  y = ensurePageSpace(doc, y, 8);
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 100, 110);
  doc.text(
    'A geração do QR Code facilita o pagamento, mas não confirma automaticamente o recebimento.',
    14,
    y + 3
  );

  doc.save(`divisao-rapida-${slugifyFilename(heading)}.pdf`);
}
