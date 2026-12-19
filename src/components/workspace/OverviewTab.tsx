import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileDown,
  Grid3X3,
  MessageSquare,
  Plus,
  Printer,
  QrCode,
  Receipt,
  Share2,
  UserPlus,
  Users,
} from 'lucide-react';
import { formatCentsBRL } from '../../lib/calculations';
import { exportDivisionJsonBackup } from '../../lib/csvJsonPdf';
import { formatFriendlyError } from '../../lib/errorMessages';
import { buildGeneralWhatsAppMessage, buildWhatsAppUrl } from '../../lib/whatsapp';
import type {
  Category,
  Division,
  DivisionSummary,
  Expense,
  Participant,
  Payment,
} from '../../types';
import type { PixChargeRequest } from '../PixChargeModal';
import { useToast } from '../Toast';

interface OverviewTabProps {
  division: Division;
  participants: Participant[];
  categories: Category[];
  expenses: Expense[];
  payments: Payment[];
  summary: DivisionSummary;
  onNavigateTab: (
    tab: 'overview' | 'participants' | 'expenses' | 'matrix' | 'results' | 'payments' | 'settings'
  ) => void;
  onQuickAddParticipant: () => void;
  onQuickAddExpense: () => void;
  onInspectParticipant: (participantId: string) => void;
  onOpenPixCharge: (request: PixChargeRequest) => void;
  onOpenShareCenter: (
    kind?:
      | 'general'
      | 'individual'
      | 'financial'
      | 'participants'
      | 'expenses'
      | 'debtors'
      | 'creditors'
      | 'settlements',
    participantId?: string
  ) => void;
  onDownloadPdf: () => void;
}

export function OverviewTab({
  division,
  participants,
  categories,
  expenses,
  payments,
  summary,
  onNavigateTab,
  onQuickAddParticipant,
  onQuickAddExpense,
  onInspectParticipant,
  onOpenPixCharge,
  onOpenShareCenter,
  onDownloadPdf,
}: OverviewTabProps) {
  const { showToast } = useToast();
  const [copiedMsg, setCopiedMsg] = useState(false);

  const handleCopyWhatsAppSummary = async () => {
    const msg = buildGeneralWhatsAppMessage(division, summary, expenses, categories, participants);
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedMsg(true);
      showToast('Resumo geral copiado para a área de transferência.');
      window.setTimeout(() => setCopiedMsg(false), 2000);
    } catch (err) {
      showToast(formatFriendlyError(err, 'copiar o resumo'), 'error');
    }
  };

  const handleOpenWhatsAppGeneral = () => {
    const msg = buildGeneralWhatsAppMessage(division, summary, expenses, categories, participants);
    const url = buildWhatsAppUrl(msg);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  const handleBackupSingle = () => {
    exportDivisionJsonBackup({
      division,
      participants,
      categories,
      expenses,
      payments,
    });
    showToast('Backup JSON da divisão exportado.');
  };

  const pendingParticipants = Object.values(summary.participantSummaries)
    .filter((s) => s.pendingCents > 0)
    .sort((a, b) => b.pendingCents - a.pendingCents)
    .slice(0, 6);

  const creditParticipants = Object.values(summary.participantSummaries)
    .filter((s) => s.creditCents > 0)
    .sort((a, b) => b.creditCents - a.creditCents);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <Receipt className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
            <span>Total das contas</span>
          </div>
          <p className="text-xl sm:text-2xl font-bold font-mono text-white tabular-nums mt-1.5">
            {formatCentsBRL(summary.totalExpensesCents)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">{expenses.length} conta(s) registrada(s)</p>
        </div>

        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <CheckCircle2 className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
            <span>Já foi pago</span>
          </div>
          <p className="text-xl sm:text-2xl font-bold font-mono text-white tabular-nums mt-1.5">
            {formatCentsBRL(summary.totalPaidCents)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">{summary.completionPercent}% do total recebido</p>
        </div>

        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <Clock className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
            <span>Ainda falta pagar</span>
          </div>
          <p className="text-xl sm:text-2xl font-bold font-mono text-zinc-200 tabular-nums mt-1.5">
            {formatCentsBRL(summary.totalPendingCents)}
          </p>
          <p className="text-xs text-zinc-500 mt-1">
            {pendingParticipants.length} pessoa(s) ainda devem
          </p>
        </div>

        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
          <div className="flex items-center gap-1.5 text-xs text-zinc-400">
            <Users className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
            <span>Pessoas no rateio</span>
          </div>
          <p className="text-xl sm:text-2xl font-bold font-mono text-white tabular-nums mt-1.5">
            {summary.activeParticipantsCount}
          </p>
          <p className="text-xs text-zinc-500 mt-1">{participants.length} pessoa(s) cadastrada(s)</p>
        </div>
      </section>

      {/* Distribution Warning Banner */}
      {summary.unallocatedExpenseCount > 0 && (
        <div className="bg-[#111113] border border-zinc-700 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-zinc-200 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-white">
                {summary.unallocatedExpenseCount} despesa(s) com distribuição pendente ou incompleta
              </p>
              <p className="text-xs text-zinc-400 mt-0.5">
                Valor não distribuído no momento: {formatCentsBRL(summary.totalUnallocatedCents)}.
                Revise as regras ou adicione participantes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('expenses')}
            className="px-3.5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0"
          >
            Revisar despesas
          </button>
        </div>
      )}

      {/* Quick Action Bar */}
      <section className="bg-[#111113] border border-zinc-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">Passo a passo rápido</h2>
            <p className="text-xs text-zinc-400">
              1. Cadastre as pessoas · 2. Lance as contas · 3. Marque na tabela rápida · 4. Envie a cobrança
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onQuickAddParticipant}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>1. Adicionar pessoa</span>
          </button>

          <button
            type="button"
            onClick={onQuickAddExpense}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>2. Cadastrar conta</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('matrix')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800 transition-colors"
          >
            <Grid3X3 className="w-3.5 h-3.5" />
            <span>3. Marcar na tabela rápida</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenPixCharge({ mode: 'custom' })}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800 transition-colors"
          >
            <QrCode className="w-3.5 h-3.5" />
            <span>Gerar cobrança Pix</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenShareCenter('general')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800 transition-colors"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>Mensagens prontas</span>
          </button>

          <button
            type="button"
            onClick={handleOpenWhatsAppGeneral}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-200 hover:border-zinc-600 transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>Enviar no WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={handleCopyWhatsAppSummary}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-200 hover:border-zinc-600 transition-colors"
          >
            {copiedMsg ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copiedMsg ? 'Copiado' : 'Copiar resumo'}</span>
          </button>

          <button
            type="button"
            onClick={onDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-200 hover:border-zinc-600 transition-colors"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Baixar PDF</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-200 hover:border-zinc-600 transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir</span>
          </button>

          <button
            type="button"
            onClick={handleBackupSingle}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-200 hover:border-zinc-600 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Backup (.json)</span>
          </button>
        </div>
      </section>

      {/* Quem vai receber dinheiro dos outros (when anyone fronted expenses) */}
      {creditParticipants.length > 0 && (
        <section className="bg-[#111113] border border-zinc-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <ArrowDownLeft className="w-4 h-4 text-white shrink-0" />
                <span>Quem vai receber o dinheiro dos outros</span>
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Pessoas que pagaram contas do próprio bolso e têm dinheiro a receber de volta.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('results')}
              className="text-xs text-zinc-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Ver acertos
            </button>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {creditParticipants.map((item) => (
              <button
                key={item.participant.id}
                type="button"
                onClick={() => onInspectParticipant(item.participant.id)}
                className="bg-zinc-950 border border-zinc-800 hover:border-zinc-600 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">{item.participant.name}</p>
                  <p className="text-[11px] text-zinc-400">
                    Pagou {formatCentsBRL(item.frontedCents)} · Parte dele {formatCentsBRL(item.assignedCents)}
                  </p>
                </div>
                <span className="text-sm font-mono font-semibold text-white tabular-nums shrink-0">
                  +{formatCentsBRL(item.creditCents)}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Two-Column Overview */}
      <div className="grid lg:grid-cols-2 gap-4">
        <section className="bg-[#111113] border border-zinc-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Quem ainda falta pagar</h2>
              <p className="text-[11px] text-zinc-400">Clique no nome para ver as contas ou cobrar</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('payments')}
              className="text-xs text-zinc-400 hover:text-white transition-colors"
            >
              Dar baixa nos pagos
            </button>
          </div>

          {pendingParticipants.length === 0 ? (
            <p className="text-xs text-zinc-500 py-6 text-center">
              {participants.length === 0
                ? 'Adicione as pessoas na aba Pessoas para começar.'
                : 'Todo mundo já pagou sua parte.'}
            </p>
          ) : (
            <div className="divide-y divide-zinc-800/80">
              {pendingParticipants.map((item) => (
                <button
                  key={item.participant.id}
                  type="button"
                  onClick={() => onInspectParticipant(item.participant.id)}
                  className="w-full py-2.5 flex items-center justify-between text-left hover:bg-zinc-900/50 px-2 rounded-md transition-colors"
                >
                  <div>
                    <p className="text-sm font-medium text-zinc-100">{item.participant.name}</p>
                    <p className="text-xs text-zinc-500">
                      Sua parte {formatCentsBRL(item.grossPayableCents)} · Já pagou{' '}
                      {formatCentsBRL(item.paidCents)}
                    </p>
                  </div>
                  <span className="text-sm font-mono font-semibold text-white tabular-nums">
                    {formatCentsBRL(item.pendingCents)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="bg-[#111113] border border-zinc-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Gastos por categoria</h2>
              <p className="text-[11px] text-zinc-400">Onde o dinheiro do grupo foi gasto</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('results')}
              className="text-xs text-zinc-400 hover:text-white transition-colors"
            >
              Ver acertos completos
            </button>
          </div>

          {summary.categorySummaries.length === 0 ? (
            <p className="text-xs text-zinc-500 py-6 text-center">
              Nenhuma despesa cadastrada nesta divisão.
            </p>
          ) : (
            <div className="space-y-3">
              {summary.categorySummaries.slice(0, 6).map((cat) => (
                <div key={cat.categoryId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-200">{cat.categoryName}</span>
                    <span className="font-mono text-zinc-300 tabular-nums">
                      {formatCentsBRL(cat.totalCents)} ({cat.percentage.toFixed(0)}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-zinc-900 rounded-full overflow-hidden">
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
    </div>
  );
}
