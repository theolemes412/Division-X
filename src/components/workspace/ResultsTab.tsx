import { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileDown,
  MessageSquare,
  Printer,
  QrCode,
  Share2,
} from 'lucide-react';
import { formatCentsBRL, RULE_META } from '../../lib/calculations';
import { exportResultsCsv } from '../../lib/csvJsonPdf';
import { formatFriendlyError } from '../../lib/errorMessages';
import {
  buildPixBrCode,
  encodeShareablePixUrl,
  PIX_KEY_TYPE_LABELS,
  resolvePixKeyType,
} from '../../lib/pix';
import { buildPixChargeWhatsAppMessage, buildWhatsAppUrl } from '../../lib/whatsapp';
import type { Division, DivisionSummary, Expense, Participant } from '../../types';
import type { PixChargeRequest } from '../PixChargeModal';
import { useToast } from '../Toast';

interface ResultsTabProps {
  division: Division;
  participants: Participant[];
  expenses: Expense[];
  summary: DivisionSummary;
  onInspectParticipant: (participantId: string) => void;
  onOpenPixCharge: (request: PixChargeRequest) => void;
  onOpenShareCenter: (kind?: 'settlements' | 'debtors' | 'creditors' | 'general') => void;
  onDownloadPdf: () => void;
}

export function ResultsTab({
  division,
  participants,
  expenses,
  summary,
  onInspectParticipant,
  onOpenPixCharge,
  onOpenShareCenter,
  onDownloadPdf,
}: ResultsTabProps) {
  const { showToast } = useToast();
  const [expandedExpenseIds, setExpandedExpenseIds] = useState<Record<string, boolean>>({});

  const participantMap = new Map(participants.map((p) => [p.id, p]));

  const toggleExpand = (id: string) => {
    setExpandedExpenseIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const participantRows = Object.values(summary.participantSummaries).sort(
    (a, b) => b.assignedCents - a.assignedCents
  );

  const unallocatedExpenses = expenses.filter((e) => {
    const calc = summary.expenseCalculations[e.id];
    return !calc || !calc.isValid || calc.unallocatedCents > 0;
  });

  const unpaidParticipants = participantRows.filter((s) => s.pendingCents > 0);

  const handleCopyPix = async (pixKey: string, recipientName: string) => {
    try {
      await navigator.clipboard.writeText(pixKey);
      showToast(`Chave Pix de ${recipientName} copiada.`);
    } catch (err) {
      showToast(formatFriendlyError(err, 'copiar a chave Pix'), 'error');
    }
  };

  const handleShareSettlementWhatsApp = (tr: DivisionSummary['reimbursementTransfers'][number]) => {
    const payer = participantMap.get(tr.fromParticipantId);
    const recipient = participantMap.get(tr.toParticipantId);
    const key = recipient?.pixKey?.trim() || '';
    const type = recipient?.pixKeyType || 'auto';

    let pixCopyPaste: string | undefined;
    let pixUrl: string | undefined;
    let cleanKey = key;

    if (key && type !== 'none') {
      const res = buildPixBrCode({
        pixKey: key,
        pixKeyType: type,
        beneficiaryName: tr.toName,
        city: 'BRASIL',
        amountCents: tr.amountCents,
        description: `Acerto ${tr.fromName}`,
      });
      if (res.valid) {
        pixCopyPaste = res.payload;
        cleanKey = res.sanitizedKey || key;
        pixUrl = encodeShareablePixUrl({
          pixKey: cleanKey,
          pixKeyType: res.detectedType || type,
          beneficiaryName: tr.toName,
          amountCents: tr.amountCents,
          divisionName: division.name,
          payerName: tr.fromName,
          description: `Acerto direto para ${tr.toName}`,
        });
      }
    }

    const msg = buildPixChargeWhatsAppMessage({
      divisionName: division.name,
      payerName: tr.fromName,
      beneficiaryName: tr.toName,
      pixKey: cleanKey || 'Chave Pix não informada ainda',
      amountCents: tr.amountCents,
      description: `Acerto entre ${tr.fromName} e ${tr.toName}`,
      pixCopyPaste,
      pixUrl,
    });
    const url = buildWhatsAppUrl(msg, payer?.phone);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  return (
    <div className="space-y-6">
      {/* Header & Exports */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Quem paga, quem recebe e resumo final</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Veja o total de cada pessoa, quem precisa devolver dinheiro para quem e quanto entrou em cada conta.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenShareCenter('settlements')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Mensagens WhatsApp</span>
          </button>
          <button
            type="button"
            onClick={() => {
              exportResultsCsv(division.name, summary);
              showToast('Resultados exportados em CSV.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-[#111113] text-xs text-zinc-200 hover:border-zinc-600"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-[#111113] text-xs text-zinc-200 hover:border-zinc-600"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir</span>
          </button>
          <button
            type="button"
            onClick={onDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Baixar PDF</span>
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Total das contas</p>
          <p className="text-lg font-bold font-mono text-white tabular-nums mt-1">
            {formatCentsBRL(summary.totalExpensesCents)}
          </p>
        </div>
        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Valor já dividido</p>
          <p className="text-lg font-bold font-mono text-white tabular-nums mt-1">
            {formatCentsBRL(summary.totalDistributedCents)}
          </p>
        </div>
        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Já foi pago</p>
          <p className="text-lg font-bold font-mono text-white tabular-nums mt-1">
            {formatCentsBRL(summary.totalPaidCents)}
          </p>
        </div>
        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Ainda falta pagar</p>
          <p className="text-lg font-bold font-mono text-zinc-200 tabular-nums mt-1">
            {formatCentsBRL(summary.totalPendingCents)}
          </p>
        </div>
        <div className="col-span-2 lg:col-span-1 bg-[#111113] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Falta configurar</p>
          <p className="text-lg font-bold font-mono text-white tabular-nums mt-1">
            {unallocatedExpenses.length} conta(s)
          </p>
        </div>
      </section>

      {/* Reimbursement Suggestions if any */}
      {summary.reimbursementTransfers.length > 0 && (
        <section className="bg-[#111113] border border-zinc-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">
            Quem vai receber dinheiro dos outros (acertos diretos)
          </h3>
          <p className="text-xs text-zinc-400">
            Como algumas pessoas pagaram contas do bolso, estas transferências acertam tudo direto entre elas:
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {summary.reimbursementTransfers.map((tr, idx) => {
              const payer = participantMap.get(tr.fromParticipantId);
              const recipient = participantMap.get(tr.toParticipantId);
              const resolvedPix =
                recipient?.pixKey && recipient.pixKeyType !== 'none'
                  ? resolvePixKeyType(recipient.pixKey, recipient.pixKeyType)
                  : null;
              return (
                <div
                  key={idx}
                  className="bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-3 space-y-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-medium text-white truncate">{tr.fromName}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                      <span className="font-medium text-zinc-300 truncate">{tr.toName}</span>
                    </div>
                    <span className="font-mono font-semibold text-white tabular-nums shrink-0">
                      {formatCentsBRL(tr.amountCents)}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    {tr.fromName} paga para {tr.toName}
                  </p>
                  {recipient?.pixKey && recipient.pixKeyType !== 'none' && (
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] text-zinc-400 font-mono truncate">
                        Pix ({resolvedPix ? PIX_KEY_TYPE_LABELS[resolvedPix] : 'Chave'}):{' '}
                        {recipient.pixKey}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleCopyPix(recipient.pixKey, tr.toName)}
                        title="Copiar chave Pix"
                        className="text-zinc-400 hover:text-white shrink-0 p-1"
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                  <div className="flex items-center gap-2 pt-1 border-t border-zinc-900">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenPixCharge({
                          mode: 'settlement',
                          payerParticipantId: tr.fromParticipantId,
                          payerName: tr.fromName,
                          payerPhone: payer?.phone,
                          recipientParticipantId: tr.toParticipantId,
                          recipientName: tr.toName,
                          recipientPixKey: recipient?.pixKey,
                          recipientPixKeyType: recipient?.pixKeyType,
                          amountCents: tr.amountCents,
                          description: `Acerto ${tr.fromName} para ${tr.toName}`,
                        })
                      }
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded bg-white text-black text-[11px] font-semibold hover:bg-zinc-200"
                    >
                      <QrCode className="w-3 h-3" />
                      <span>Gerar Pix</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShareSettlementWhatsApp(tr)}
                      className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded border border-zinc-800 text-[11px] text-zinc-200 hover:border-zinc-600"
                    >
                      <Share2 className="w-3 h-3" />
                      <span>WhatsApp</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Results by Participant & Category */}
      <div className="grid lg:grid-cols-12 gap-4">
        <section className="lg:col-span-7 bg-[#111113] border border-zinc-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Resumo por pessoa</h3>
              <p className="text-[11px] text-zinc-400">Clique no nome para abrir as contas dela</p>
            </div>
            <span className="text-xs text-zinc-400">{unpaidParticipants.length} falta(m) pagar</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="py-2.5 px-4 font-medium">Pessoa</th>
                  <th className="py-2.5 px-3 font-medium text-right">Parte nas contas</th>
                  <th className="py-2.5 px-3 font-medium text-right">Já pagou</th>
                  <th className="py-2.5 px-4 font-medium text-right">Resultado final</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {participantRows.map((row) => (
                  <tr
                    key={row.participant.id}
                    onClick={() => onInspectParticipant(row.participant.id)}
                    className="hover:bg-zinc-900/50 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 font-medium text-white">{row.participant.name}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-zinc-300 tabular-nums">
                      {formatCentsBRL(row.assignedCents)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-zinc-400 tabular-nums">
                      {formatCentsBRL(row.paidCents)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-white tabular-nums">
                      {row.creditCents > 0
                        ? `Vai receber +${formatCentsBRL(row.creditCents)}`
                        : row.pendingCents > 0
                          ? `Falta ${formatCentsBRL(row.pendingCents)}`
                          : row.assignedCents > 0
                            ? 'Tudo pago'
                            : formatCentsBRL(0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="lg:col-span-5 bg-[#111113] border border-zinc-800 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-white">Total por categoria</h3>
          {summary.categorySummaries.length === 0 ? (
            <p className="text-xs text-zinc-500">Sem despesas categorizadas.</p>
          ) : (
            <div className="space-y-3">
              {summary.categorySummaries.map((cat) => (
                <div key={cat.categoryId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-200">
                      {cat.categoryName} ({cat.expenseCount})
                    </span>
                    <span className="font-mono text-white tabular-nums">
                      {formatCentsBRL(cat.totalCents)} · {cat.percentage.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2 bg-zinc-900 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-white rounded-full"
                      style={{ width: `${Math.min(100, Math.max(2, cat.percentage))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Transparent Calculation Audit per Expense */}
      <section className="bg-[#111113] border border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800">
          <h3 className="text-sm font-semibold text-white">
            Detalhamento transparente dos cálculos por despesa
          </h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Clique em qualquer despesa para conferir a regra aplicada e o rateio exato em centavos.
          </p>
        </div>

        {expenses.length === 0 ? (
          <p className="p-6 text-xs text-zinc-500 text-center">Nenhuma despesa cadastrada.</p>
        ) : (
          <div className="divide-y divide-zinc-800/80">
            {expenses.map((exp) => {
              const calc = summary.expenseCalculations[exp.id];
              const isOpen = Boolean(expandedExpenseIds[exp.id]);
              return (
                <div key={exp.id}>
                  <button
                    type="button"
                    onClick={() => toggleExpand(exp.id)}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-zinc-900/40 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-zinc-400 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{exp.name}</p>
                        <p className="text-xs text-zinc-400">
                          Regra: {RULE_META[exp.ruleType]?.label} ·{' '}
                          {calc?.involvedParticipantIds.length ?? 0} participante(s)
                        </p>
                      </div>
                    </div>
                    <span className="font-mono font-semibold text-sm text-white tabular-nums shrink-0">
                      {formatCentsBRL(exp.totalAmountCents)}
                    </span>
                  </button>

                  {isOpen && calc && (
                    <div className="px-12 pb-4 pt-1 space-y-3 bg-zinc-950/60">
                      <p className="text-xs text-zinc-300">
                        {calc.isValid ? calc.explanation : calc.validationMessage}
                      </p>
                      <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-2">
                        {Object.entries(calc.sharesCents).map(([pid, cents]) => (
                          <div
                            key={pid}
                            className="px-3 py-2 rounded-lg bg-[#111113] border border-zinc-800 flex items-center justify-between text-xs"
                          >
                            <span className="text-zinc-200 truncate pr-2">
                              {participantMap.get(pid)?.name || pid}
                            </span>
                            <span className="font-mono font-semibold text-white tabular-nums">
                              {formatCentsBRL(cents)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
