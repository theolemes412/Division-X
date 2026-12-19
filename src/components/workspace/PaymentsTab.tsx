import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  MessageSquare,
  Plus,
  QrCode,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import { formatCentsBRL, formatCentsPlain, parseBRLToCents } from '../../lib/calculations';
import { exportPaymentsCsv } from '../../lib/csvJsonPdf';
import { formatFriendlyError } from '../../lib/errorMessages';
import { buildPixBrCode, encodeShareablePixUrl } from '../../lib/pix';
import { buildIndividualWhatsAppMessage, buildWhatsAppUrl } from '../../lib/whatsapp';
import {
  createPayment,
  reversePayment,
  updatePayment,
} from '../../services/firestoreService';
import type {
  Division,
  DivisionSummary,
  Participant,
  ParticipantFinancialStatus,
  Payment,
  PaymentMethod,
} from '../../types';
import { ConfirmModal } from '../ConfirmModal';
import { useToast } from '../Toast';

interface PaymentsTabProps {
  ownerId: string;
  division: Division;
  participants: Participant[];
  payments: Payment[];
  summary: DivisionSummary;
  onOpenPixModal: (participantId: string) => void;
  onOpenCustomPixModal: () => void;
  onOpenShareCenter: (kind?: 'debtors' | 'creditors' | 'settlements' | 'general') => void;
  externalPayParticipantId?: string | null;
  onClearExternalPayParticipant?: () => void;
}

const STATUS_LABELS: Record<ParticipantFinancialStatus, string> = {
  paid: 'Já pagou tudo',
  partial: 'Pagou uma parte',
  pending: 'Ainda falta pagar',
  overdue: 'Em atraso',
  credit: 'Vai receber dinheiro',
};

const METHOD_LABELS: Record<PaymentMethod, string> = {
  pix: 'Pix',
  cash: 'Dinheiro',
  transfer: 'Transferência',
  card: 'Cartão',
  other: 'Outro',
};

export function PaymentsTab({
  ownerId,
  division,
  participants,
  payments,
  summary,
  onOpenPixModal,
  onOpenCustomPixModal,
  onOpenShareCenter,
  externalPayParticipantId,
  onClearExternalPayParticipant,
}: PaymentsTabProps) {
  const { showToast } = useToast();

  // Register / Edit Payment Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [selectedParticipantId, setSelectedParticipantId] = useState('');
  const [amountStr, setAmountStr] = useState('0,00');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState<PaymentMethod>('pix');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Reverse Payment Confirm
  const [reverseTarget, setReverseTarget] = useState<Payment | null>(null);
  const [reversing, setReversing] = useState(false);

  const openNewPaymentModal = (participantId?: string) => {
    const targetPid = participantId || participants[0]?.id || '';
    const pSummary = targetPid ? summary.participantSummaries[targetPid] : undefined;
    setEditingPayment(null);
    setSelectedParticipantId(targetPid);
    setAmountStr(formatCentsPlain(pSummary?.pendingCents ?? 0));
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setMethod('pix');
    setNotes('');
    setModalOpen(true);
  };

  React.useEffect(() => {
    if (externalPayParticipantId) {
      openNewPaymentModal(externalPayParticipantId);
      onClearExternalPayParticipant?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalPayParticipantId]);

  const openEditPaymentModal = (pay: Payment) => {
    setEditingPayment(pay);
    setSelectedParticipantId(pay.participantId);
    setAmountStr(formatCentsPlain(pay.amountCents));
    setPaymentDate(pay.paymentDate);
    setMethod(pay.method);
    setNotes(pay.notes);
    setModalOpen(true);
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const amountCents = parseBRLToCents(amountStr);
    if (!selectedParticipantId || amountCents <= 0) {
      showToast('Informe um participante e um valor maior que zero.', 'error');
      return;
    }

    setSaving(true);
    try {
      if (editingPayment) {
        await updatePayment(division.id, editingPayment.id, {
          amountCents,
          paymentDate,
          method,
          notes,
        });
        showToast('Lançamento atualizado.');
      } else {
        await createPayment(ownerId, division.id, {
          participantId: selectedParticipantId,
          amountCents,
          paymentDate,
          method,
          notes,
        });
        showToast('Pagamento registrado com sucesso.');
      }
      setModalOpen(false);
    } catch (err) {
      showToast(formatFriendlyError(err, 'registrar o pagamento'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReverse = async () => {
    if (!reverseTarget) return;
    setReversing(true);
    try {
      const reason = reverseTarget.notes
        ? `${reverseTarget.notes} · Estornado em ${new Date().toISOString().slice(0, 10)}`
        : `Estornado em ${new Date().toISOString().slice(0, 10)}`;
      await reversePayment(division.id, reverseTarget.id, reason);
      showToast('Pagamento cancelado e saldo atualizado.');
      setReverseTarget(null);
    } catch (err) {
      showToast(formatFriendlyError(err, 'estornar o pagamento'), 'error');
    } finally {
      setReversing(false);
    }
  };

  const handleShareWhatsApp = (participantId: string) => {
    const pSummary = summary.participantSummaries[participantId];
    if (!pSummary) return;

    const hasDivisionPix = Boolean(division.pixKey?.trim() && division.pixKeyType !== 'none');
    const directTransfer = !hasDivisionPix
      ? summary.reimbursementTransfers.find(
          (tr) => tr.fromParticipantId === pSummary.participant.id
        )
      : undefined;
    const transferRecipient = directTransfer
      ? participants.find((p) => p.id === directTransfer.toParticipantId)
      : undefined;

    const targetKey = hasDivisionPix ? division.pixKey : transferRecipient?.pixKey || '';
    const targetType = hasDivisionPix
      ? division.pixKeyType
      : transferRecipient?.pixKeyType || 'auto';
    const beneficiary = hasDivisionPix
      ? division.pixBeneficiary || division.organizerName || 'Division X'
      : directTransfer?.toName || 'Division X';
    const targetAmount = hasDivisionPix
      ? pSummary.pendingCents
      : directTransfer?.amountCents || pSummary.pendingCents;

    const pixRes =
      pSummary.pendingCents > 0 && targetKey.trim() && targetType !== 'none'
        ? buildPixBrCode({
            pixKey: targetKey,
            pixKeyType: targetType,
            beneficiaryName: beneficiary,
            city: division.pixCity || 'BRASIL',
            amountCents: targetAmount,
            txid: `DX${division.id.slice(-8)}${pSummary.participant.id.slice(-6)}`,
            description: division.name,
          })
        : { valid: false, payload: '' };
    const pixUrl = pixRes.valid
      ? encodeShareablePixUrl({
          pixKey: pixRes.sanitizedKey || targetKey,
          pixKeyType: pixRes.detectedType || targetType,
          beneficiaryName: beneficiary,
          amountCents: targetAmount,
          divisionName: division.name,
          payerName: pSummary.participant.name,
        })
      : undefined;
    const msg = buildIndividualWhatsAppMessage(division, pSummary, {
      pixCopyPaste: pixRes.valid ? pixRes.payload : undefined,
      pixUrl,
      pixKey: pixRes.valid ? pixRes.sanitizedKey || targetKey : undefined,
      beneficiaryName: pixRes.valid ? beneficiary : undefined,
    });
    const url = buildWhatsAppUrl(msg, pSummary.participant.phone);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  const participantMap = new Map(participants.map((p) => [p.id, p]));
  const participantRows = Object.values(summary.participantSummaries).sort(
    (a, b) => b.pendingCents - a.pendingCents
  );

  const selectedSummary = selectedParticipantId
    ? summary.participantSummaries[selectedParticipantId]
    : undefined;

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Total a receber de quem deve</p>
          <p className="text-xl font-bold font-mono text-white tabular-nums mt-1">
            {formatCentsBRL(summary.totalExpectedReceivableCents)}
          </p>
        </div>
        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Já foi pago</p>
          <p className="text-xl font-bold font-mono text-white tabular-nums mt-1">
            {formatCentsBRL(summary.totalPaidCents)}
          </p>
        </div>
        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Ainda falta pagar</p>
          <p className="text-xl font-bold font-mono text-zinc-200 tabular-nums mt-1">
            {formatCentsBRL(summary.totalPendingCents)}
          </p>
        </div>
        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
          <p className="text-xs text-zinc-400">Quanto já entrou</p>
          <p className="text-xl font-bold font-mono text-white tabular-nums mt-1">
            {summary.completionPercent}%
          </p>
        </div>
      </section>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Quem já pagou e quem falta pagar</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Quando alguém te pagar (mesmo que seja só uma parte), clique em “Registrar pagamento” para abater da conta dela.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenCustomPixModal}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Cobrança Pix avulsa</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenShareCenter('debtors')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-[#111113] text-xs text-zinc-200 hover:border-zinc-600"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Cobrar grupo</span>
          </button>
          <button
            type="button"
            onClick={() => {
              exportPaymentsCsv(division.name, payments, participants);
              showToast('Histórico de pagamentos exportado em CSV.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-[#111113] text-xs text-zinc-200 hover:border-zinc-600"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar CSV</span>
          </button>
          <button
            type="button"
            disabled={participants.length === 0}
            onClick={() => openNewPaymentModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Registrar pagamento</span>
          </button>
        </div>
      </div>

      {/* Participant Balances Table */}
      <section className="bg-[#111113] border border-zinc-800 rounded-xl overflow-hidden">
        {participantRows.length === 0 ? (
          <p className="p-8 text-center text-xs text-zinc-500">
            Adicione participantes para acompanhar pagamentos.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="py-3 px-4 font-medium">Pessoa</th>
                  <th className="py-3 px-3 font-medium">Situação</th>
                  <th className="py-3 px-3 font-medium text-right">Sua parte</th>
                  <th className="py-3 px-3 font-medium text-right">Já pagou</th>
                  <th className="py-3 px-3 font-medium text-right">Falta pagar / Receber</th>
                  <th className="py-3 px-4 font-medium text-right">O que fazer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {participantRows.map((row) => (
                  <tr key={row.participant.id} className="hover:bg-zinc-900/40">
                    <td className="py-3 px-4 font-medium text-white">{row.participant.name}</td>
                    <td className="py-3 px-3 text-zinc-300">
                      <span className="inline-flex items-center gap-1.5">
                        {row.status === 'paid' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-white" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-zinc-400" />
                        )}
                        <span>{STATUS_LABELS[row.status]}</span>
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-zinc-300 tabular-nums">
                      {formatCentsBRL(row.grossPayableCents)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-zinc-300 tabular-nums">
                      {formatCentsBRL(row.paidCents)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono font-semibold text-white tabular-nums">
                      {row.creditCents > 0
                        ? `Vai receber +${formatCentsBRL(row.creditCents)}`
                        : row.pendingCents > 0
                          ? `Falta ${formatCentsBRL(row.pendingCents)}`
                          : 'Tudo pago'}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center justify-end gap-1.5">
                        {row.pendingCents > 0 && (
                          <>
                            <button
                              type="button"
                              onClick={() => openNewPaymentModal(row.participant.id)}
                              className="px-2.5 py-1 rounded bg-white text-black text-[11px] font-semibold hover:bg-zinc-200 whitespace-nowrap"
                            >
                              Registrar pagamento
                            </button>
                            <button
                              type="button"
                              onClick={() => onOpenPixModal(row.participant.id)}
                              title="Gerar QR Code Pix"
                              className="p-1.5 rounded border border-zinc-700 text-zinc-200 hover:bg-zinc-800"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleShareWhatsApp(row.participant.id)}
                          title="Enviar cobrança / resumo no WhatsApp"
                          className="p-1.5 rounded border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Payment Ledger History */}
      <section className="bg-[#111113] border border-zinc-800 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800">
          <h3 className="text-sm font-semibold text-white">Histórico de lançamentos</h3>
        </div>
        {payments.length === 0 ? (
          <p className="p-6 text-center text-xs text-zinc-500">
            Nenhum pagamento registrado nesta divisão.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="py-2.5 px-4 font-medium">Data</th>
                  <th className="py-2.5 px-3 font-medium">Participante</th>
                  <th className="py-2.5 px-3 font-medium">Método</th>
                  <th className="py-2.5 px-3 font-medium">Observação</th>
                  <th className="py-2.5 px-3 font-medium text-right">Valor</th>
                  <th className="py-2.5 px-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70">
                {payments.map((pay) => {
                  const isReversed = pay.status === 'reversed';
                  return (
                    <tr key={pay.id} className={isReversed ? 'opacity-50' : ''}>
                      <td className="py-2.5 px-4 font-mono text-zinc-300">{pay.paymentDate}</td>
                      <td className="py-2.5 px-3 font-medium text-white">
                        {participantMap.get(pay.participantId)?.name || 'Participante removido'}
                      </td>
                      <td className="py-2.5 px-3 text-zinc-300">
                        {METHOD_LABELS[pay.method] || pay.method}
                        {isReversed ? ' · Estornado' : ''}
                      </td>
                      <td className="py-2.5 px-3 text-zinc-400 max-w-xs truncate">
                        {pay.notes || '—'}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums ${
                          isReversed ? 'line-through text-zinc-500' : 'text-white font-semibold'
                        }`}
                      >
                        {formatCentsBRL(pay.amountCents)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {!isReversed && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditPaymentModal(pay)}
                              title="Editar lançamento"
                              className="p-1.5 rounded border border-zinc-800 text-zinc-400 hover:text-white"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setReverseTarget(pay)}
                              title="Estornar lançamento"
                              className="p-1.5 rounded border border-zinc-800 text-zinc-400 hover:text-white"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Register / Edit Payment Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
              <h3 className="text-base font-semibold text-white">
                {editingPayment ? 'Editar pagamento' : 'Registrar pagamento'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePayment} className="p-6 space-y-4">
              <div>
                <label className="block text-xs text-zinc-300 mb-1.5">Participante *</label>
                <select
                  value={selectedParticipantId}
                  disabled={Boolean(editingPayment)}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setSelectedParticipantId(pid);
                    const s = summary.participantSummaries[pid];
                    if (s) setAmountStr(formatCentsPlain(s.pendingCents));
                  }}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white disabled:opacity-60"
                >
                  {participants.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              {selectedSummary && !editingPayment && (
                <div className="bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Saldo pendente atual:</span>
                  <span className="font-mono font-semibold text-white tabular-nums">
                    {formatCentsBRL(selectedSummary.pendingCents)}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-300 mb-1.5">Valor recebido (R$) *</label>
                  <input
                    type="text"
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    required
                    className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-300 mb-1.5">Data</label>
                  <input
                    type="date"
                    value={paymentDate}
                    onChange={(e) => setPaymentDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-300 mb-1.5">Forma de pagamento</label>
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white"
                >
                  <option value="pix">Pix</option>
                  <option value="cash">Dinheiro</option>
                  <option value="transfer">Transferência</option>
                  <option value="card">Cartão</option>
                  <option value="other">Outro</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Observação</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={500}
                  rows={2}
                  placeholder="Comprovante, referência ou pagamento parcial..."
                  className="w-full px-3.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white resize-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-zinc-800 text-xs text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50"
                >
                  {saving ? 'Salvando...' : 'Confirmar pagamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(reverseTarget)}
        title="Estornar pagamento"
        description={`Deseja estornar o pagamento de ${formatCentsBRL(
          reverseTarget?.amountCents ?? 0
        )}? O saldo pendente do participante será recalculado imediatamente.`}
        confirmLabel="Confirmar estorno"
        destructive
        loading={reversing}
        onCancel={() => setReverseTarget(null)}
        onConfirm={handleConfirmReverse}
      />
    </div>
  );
}
