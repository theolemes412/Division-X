import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Info, RotateCcw, Share2, X } from 'lucide-react';
import { buildPixBrCode, encodeShareablePixUrl } from '../../lib/pix';
import {
  buildCreditorsMessage,
  buildDebtorsMessage,
  buildExpensesListMessage,
  buildFinancialSummaryMessage,
  buildGeneralWhatsAppMessage,
  buildIndividualWhatsAppMessage,
  buildParticipantsListMessage,
  buildSettlementsMessage,
  buildWhatsAppUrl,
} from '../../lib/whatsapp';
import type { Category, Division, DivisionSummary, Expense, Participant } from '../../types';
import { useToast } from '../Toast';

type ShareMessageKind =
  | 'general'
  | 'individual'
  | 'financial'
  | 'participants'
  | 'expenses'
  | 'debtors'
  | 'creditors'
  | 'settlements';

const MESSAGE_OPTIONS: Array<{ id: ShareMessageKind; label: string; hint: string }> = [
  { id: 'general', label: 'Mensagem geral da divisão', hint: 'Resumo, valores e link Pix de cada pessoa' },
  { id: 'individual', label: 'Mensagem individual', hint: 'Extrato por pessoa + link Pix e Copia e Cola' },
  { id: 'financial', label: 'Resumo financeiro', hint: 'Totais pagos, pendentes e categorias' },
  { id: 'participants', label: 'Lista de participantes', hint: 'Pessoas, situação e link Pix de quem deve' },
  { id: 'expenses', label: 'Lista de despesas', hint: 'Todas as contas, valores e regras' },
  { id: 'debtors', label: 'Quem deve pagar', hint: 'Quem falta pagar + link direto do Pix de cada um' },
  { id: 'creditors', label: 'Quem deve receber', hint: 'Quem adiantou contas e suas chaves Pix' },
  { id: 'settlements', label: 'Acertos pendentes', hint: 'Transferências diretas + link Pix de cada acerto' },
];

interface ShareCenterModalProps {
  open: boolean;
  division: Division;
  participants: Participant[];
  categories: Category[];
  expenses: Expense[];
  summary: DivisionSummary;
  initialKind?: ShareMessageKind;
  initialParticipantId?: string;
  onClose: () => void;
}

export function ShareCenterModal({
  open,
  division,
  participants,
  categories,
  expenses,
  summary,
  initialKind = 'general',
  initialParticipantId,
  onClose,
}: ShareCenterModalProps) {
  const { showToast } = useToast();
  const [kind, setKind] = useState<ShareMessageKind>(initialKind);
  const [selectedParticipantId, setSelectedParticipantId] = useState<string>(
    initialParticipantId || participants[0]?.id || ''
  );
  const [copied, setCopied] = useState(false);

  const selectedParticipantSummary = useMemo(() => {
    const fallbackId = selectedParticipantId || participants[0]?.id || '';
    return fallbackId ? summary.participantSummaries[fallbackId] || null : null;
  }, [participants, selectedParticipantId, summary.participantSummaries]);

  const generatedMessage = useMemo(() => {
    switch (kind) {
      case 'general':
        return buildGeneralWhatsAppMessage(division, summary, expenses, categories, participants);
      case 'financial':
        return buildFinancialSummaryMessage(division, summary);
      case 'participants':
        return buildParticipantsListMessage(division, participants, summary);
      case 'expenses':
        return buildExpensesListMessage(division, expenses, categories, participants);
      case 'debtors':
        return buildDebtorsMessage(division, summary, participants);
      case 'creditors':
        return buildCreditorsMessage(division, summary);
      case 'settlements':
        return buildSettlementsMessage(division, participants, summary);
      case 'individual': {
        if (!selectedParticipantSummary) {
          return 'Adicione ao menos uma pessoa na divisão para gerar uma mensagem individual.';
        }
        let pixCopyPaste: string | undefined;
        let pixUrl: string | undefined;
        let resolvedPixKey: string | undefined;
        let resolvedBeneficiary: string | undefined;

        if (selectedParticipantSummary.pendingCents > 0) {
          const hasDivisionPix = Boolean(division.pixKey?.trim() && division.pixKeyType !== 'none');
          const directTransfer = !hasDivisionPix
            ? summary.reimbursementTransfers.find(
                (tr) => tr.fromParticipantId === selectedParticipantSummary.participant.id
              )
            : undefined;
          const transferRecipient = directTransfer
            ? participants.find((p) => p.id === directTransfer.toParticipantId)
            : undefined;

          const targetKey = hasDivisionPix ? division.pixKey : transferRecipient?.pixKey || '';
          const targetKeyType = hasDivisionPix
            ? division.pixKeyType
            : transferRecipient?.pixKeyType || 'auto';
          const targetBeneficiary = hasDivisionPix
            ? division.pixBeneficiary || division.organizerName || 'Division X'
            : directTransfer?.toName || 'Division X';
          const targetAmount = hasDivisionPix
            ? selectedParticipantSummary.pendingCents
            : directTransfer?.amountCents || selectedParticipantSummary.pendingCents;

          if (targetKey.trim() && targetKeyType !== 'none') {
            const res = buildPixBrCode({
              pixKey: targetKey,
              pixKeyType: targetKeyType,
              beneficiaryName: targetBeneficiary,
              city: division.pixCity || 'BRASIL',
              amountCents: targetAmount,
              txid: `DX${division.id.slice(-8)}${selectedParticipantSummary.participant.id.slice(-6)}`,
              description: division.name,
            });
            if (res.valid) {
              pixCopyPaste = res.payload;
              resolvedPixKey = res.sanitizedKey || targetKey;
              resolvedBeneficiary = targetBeneficiary;
              pixUrl = encodeShareablePixUrl({
                pixKey: resolvedPixKey,
                pixKeyType: res.detectedType || targetKeyType,
                beneficiaryName: targetBeneficiary,
                amountCents: targetAmount,
                divisionName: division.name,
                payerName: selectedParticipantSummary.participant.name,
              });
            }
          }
        }
        return buildIndividualWhatsAppMessage(division, selectedParticipantSummary, {
          pixCopyPaste,
          pixUrl,
          pixKey: resolvedPixKey,
          beneficiaryName: resolvedBeneficiary,
        });
      }
      default:
        return '';
    }
  }, [kind, division, summary, expenses, categories, participants, selectedParticipantSummary]);

  const [messageDraft, setMessageDraft] = useState(generatedMessage);
  const [isEdited, setIsEdited] = useState(false);

  useEffect(() => {
    setMessageDraft(generatedMessage);
    setIsEdited(false);
  }, [generatedMessage]);

  if (!open) return null;

  const hasDivisionPix = Boolean(division.pixKey?.trim() && division.pixKeyType !== 'none');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(messageDraft);
      setCopied(true);
      showToast('Mensagem copiada para a área de transferência.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Não foi possível copiar automaticamente.', 'error');
    }
  };

  const handleOpenWhatsApp = () => {
    const targetPhone =
      kind === 'individual' ? selectedParticipantSummary?.participant.phone : undefined;
    const url = buildWhatsAppUrl(messageDraft, targetPhone);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 no-print"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
          <div>
            <h2 className="text-base font-semibold text-white">Central de Mensagens e WhatsApp</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              A mensagem já inclui o link Pix direto de cada pessoa para clicar e pagar. Você pode editar antes de enviar.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-500 hover:text-white transition-colors p-1"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {MESSAGE_OPTIONS.map((opt) => {
              const active = kind === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setKind(opt.id);
                    setCopied(false);
                  }}
                  title={opt.hint}
                  className={`px-3 py-2 rounded-lg border text-left text-xs transition-colors ${
                    active
                      ? 'bg-white text-black border-white font-semibold'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-600 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {kind === 'individual' && participants.length > 0 && (
            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">
                Escolha a pessoa para enviar a mensagem individual
              </label>
              <select
                value={selectedParticipantId || participants[0]?.id || ''}
                onChange={(e) => setSelectedParticipantId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
              >
                {participants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {!hasDivisionPix &&
            (kind === 'general' ||
              kind === 'debtors' ||
              kind === 'participants' ||
              kind === 'individual') && (
              <div className="flex items-start gap-2 bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-2.5 text-xs text-zinc-400">
                <Info className="w-4 h-4 text-zinc-300 shrink-0 mt-0.5" />
                <span>
                  Cadastre a chave Pix da divisão em Configurações (ou do recebedor em Pessoas) para que o link de pagamento Pix de cada pessoa seja incluído automaticamente na mensagem.
                </span>
              </div>
            )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="text-xs text-zinc-400">Mensagem para enviar (editável)</label>
              <div className="flex items-center gap-3">
                {isEdited && (
                  <button
                    type="button"
                    onClick={() => {
                      setMessageDraft(generatedMessage);
                      setIsEdited(false);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-zinc-300 hover:text-white underline"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Restaurar padrão</span>
                  </button>
                )}
                <span className="text-[11px] text-zinc-500 hidden sm:inline">
                  {MESSAGE_OPTIONS.find((m) => m.id === kind)?.hint}
                </span>
              </div>
            </div>
            <textarea
              value={messageDraft}
              onChange={(e) => {
                setMessageDraft(e.target.value);
                setIsEdited(true);
              }}
              rows={11}
              className="w-full px-3.5 py-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-200 leading-relaxed focus:outline-none focus:border-zinc-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800 transition-colors"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copiado!' : 'Copiar mensagem'}</span>
            </button>
            <button
              type="button"
              onClick={handleOpenWhatsApp}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors"
            >
              <Share2 className="w-4 h-4" />
              <span>Abrir no WhatsApp</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
