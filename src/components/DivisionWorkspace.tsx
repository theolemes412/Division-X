import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CreditCard,
  FileDown,
  Grid3X3,
  LayoutDashboard,
  Printer,
  Receipt,
  Settings,
  Users,
} from 'lucide-react';
import { computeDivisionSummary, formatCentsBRL } from '../lib/calculations';
import { formatFriendlyError, translateAppError, type TranslatedError } from '../lib/errorMessages';
import { downloadDivisionPdf } from '../lib/pdfExport';
import { subscribeToDivisionWorkspace } from '../services/firestoreService';
import { useToast } from './Toast';
import type {
  Category,
  Division,
  DivisionSnapshot,
  Expense,
  Participant,
  Payment,
} from '../types';
import { PixChargeModal, type PixChargeRequest } from './PixChargeModal';
import { ExpensesTab } from './workspace/ExpensesTab';
import { MatrixTab } from './workspace/MatrixTab';
import { OverviewTab } from './workspace/OverviewTab';
import { ParticipantsTab } from './workspace/ParticipantsTab';
import { PaymentsTab } from './workspace/PaymentsTab';
import { PrintableReport } from './workspace/PrintableReport';
import { ResultsTab } from './workspace/ResultsTab';
import { SettingsTab } from './workspace/SettingsTab';
import { ShareCenterModal } from './workspace/ShareCenterModal';

type WorkspaceTab =
  | 'overview'
  | 'participants'
  | 'expenses'
  | 'matrix'
  | 'results'
  | 'payments'
  | 'settings';

interface DivisionWorkspaceProps {
  ownerId: string;
  divisionId: string;
  onBackToDashboard: () => void;
  onRequestDuplicate: (snapshot: DivisionSnapshot) => void;
  onRequestDelete: (division: Division) => void;
}

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  shortLabel: string;
  subtitle: string;
  icon: typeof LayoutDashboard;
}> = [
  {
    id: 'overview',
    label: 'Visão geral',
    shortLabel: 'Início',
    subtitle: 'Resumo da conta',
    icon: LayoutDashboard,
  },
  {
    id: 'participants',
    label: 'Pessoas',
    shortLabel: 'Pessoas',
    subtitle: 'Quem participa',
    icon: Users,
  },
  {
    id: 'expenses',
    label: 'Despesas',
    shortLabel: 'Contas',
    subtitle: 'Contas e gastos',
    icon: Receipt,
  },
  {
    id: 'matrix',
    label: 'Tabela rápida',
    shortLabel: 'Tabela',
    subtitle: 'Marcar quem entra',
    icon: Grid3X3,
  },
  {
    id: 'results',
    label: 'Quem paga e recebe',
    shortLabel: 'Acertos',
    subtitle: 'Resultado final',
    icon: BarChart3,
  },
  {
    id: 'payments',
    label: 'Pagamentos',
    shortLabel: 'Pagos',
    subtitle: 'Quem já pagou',
    icon: CreditCard,
  },
  {
    id: 'settings',
    label: 'Configurações',
    shortLabel: 'Ajustes',
    subtitle: 'Pix e backups',
    icon: Settings,
  },
];

export function DivisionWorkspace({
  ownerId,
  divisionId,
  onBackToDashboard,
  onRequestDuplicate,
  onRequestDelete,
}: DivisionWorkspaceProps) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [division, setDivision] = useState<Division | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<TranslatedError | null>(null);

  const [inspectedParticipantId, setInspectedParticipantId] = useState<string | null>(null);
  const [pixChargeRequest, setPixChargeRequest] = useState<PixChargeRequest | null>(null);
  const [payModalParticipantId, setPayModalParticipantId] = useState<string | null>(null);
  const [shareModalState, setShareModalState] = useState<{
    open: boolean;
    kind:
      | 'general'
      | 'individual'
      | 'financial'
      | 'participants'
      | 'expenses'
      | 'debtors'
      | 'creditors'
      | 'settlements';
    participantId?: string;
  }>({ open: false, kind: 'general' });

  const [triggerAddParticipant, setTriggerAddParticipant] = useState(0);
  const [triggerAddExpense, setTriggerAddExpense] = useState(0);

  useEffect(() => {
    setLoading(true);
    setWorkspaceError(null);
    const unsubscribe = subscribeToDivisionWorkspace(ownerId, divisionId, {
      onDivision: (d) => {
        setDivision(d);
        setLoading(false);
      },
      onParticipants: setParticipants,
      onCategories: setCategories,
      onExpenses: setExpenses,
      onPayments: setPayments,
      onError: (err) => {
        setWorkspaceError(translateAppError(err, 'carregar os dados desta divisão'));
        setLoading(false);
      },
    });
    return unsubscribe;
  }, [ownerId, divisionId]);

  const summary = useMemo(() => {
    if (!division) return null;
    return computeDivisionSummary(division, participants, categories, expenses, payments);
  }, [division, participants, categories, expenses, payments]);

  if (workspaceError) {
    return (
      <div className="min-h-screen bg-[#050505] text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#111113] border border-zinc-800 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">{workspaceError.title}</h2>
              <p className="text-xs text-zinc-400">Não foi possível abrir esta divisão</p>
            </div>
          </div>
          <p className="text-sm text-zinc-300 leading-relaxed">{workspaceError.description}</p>
          <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3 text-xs text-zinc-300 leading-relaxed">
            <span className="font-semibold text-white">O que fazer: </span>
            {workspaceError.actionHint}
          </div>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onBackToDashboard}
              className="flex-1 px-4 py-2 rounded-lg border border-zinc-700 text-xs font-medium text-zinc-200 hover:bg-zinc-900"
            >
              Voltar para minhas divisões
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex-1 px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200"
            >
              Recarregar página
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#050505] text-zinc-100 flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-8 h-8 rounded-full border-2 border-zinc-700 border-t-white animate-spin mx-auto" />
          <p className="text-xs text-zinc-400">Carregando divisão...</p>
        </div>
      </div>
    );
  }

  if (!division || !summary) {
    return (
      <div className="min-h-screen bg-[#050505] text-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#111113] border border-zinc-800 rounded-xl p-6 text-center space-y-4">
          <h2 className="text-base font-semibold text-white">Divisão não encontrada</h2>
          <p className="text-sm text-zinc-400">
            Esta divisão pode ter sido excluída ou não pertence à sua conta atual.
          </p>
          <button
            type="button"
            onClick={onBackToDashboard}
            className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200"
          >
            Voltar para minhas divisões
          </button>
        </div>
      </div>
    );
  }

  const handleQuickAddParticipant = () => {
    setActiveTab('participants');
    setTriggerAddParticipant((n) => n + 1);
  };

  const handleQuickAddExpense = () => {
    setActiveTab('expenses');
    setTriggerAddExpense((n) => n + 1);
  };

  const handleInspectParticipant = (pid: string) => {
    setInspectedParticipantId(pid);
    setActiveTab('participants');
  };

  const handleQuickRecordPayment = (pid: string) => {
    setInspectedParticipantId(null);
    setPayModalParticipantId(pid);
    setActiveTab('payments');
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      await downloadDivisionPdf({
        division,
        participants,
        categories,
        expenses,
        payments,
        summary,
      });
      showToast('PDF baixado com sucesso.');
    } catch (err) {
      showToast(formatFriendlyError(err, 'gerar o arquivo PDF'), 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const pixTargetSummary = pixChargeRequest?.payerParticipantId
    ? summary.participantSummaries[pixChargeRequest.payerParticipantId] || null
    : null;

  return (
    <div className="min-h-screen bg-[#050505] text-zinc-100 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#09090b] border-r border-zinc-900 no-print">
        <div className="h-16 px-5 flex items-center gap-3 border-b border-zinc-900">
          <img
            src="/assets/aistudio/favicon_69101728.png"
            alt="Division X"
            className="w-7 h-7 rounded-md object-contain bg-black border border-zinc-800"
            referrerPolicy="no-referrer"
          />
          <span className="font-display text-base font-bold text-white tracking-tight">
            Division X
          </span>
        </div>

        <div className="p-4 border-b border-zinc-900 space-y-2">
          <button
            type="button"
            onClick={onBackToDashboard}
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Todas as divisões</span>
          </button>
          <div>
            <h2 className="text-sm font-semibold text-white truncate" title={division.name}>
              {division.name}
            </h2>
            <p className="text-xs font-mono text-zinc-400 tabular-nums mt-0.5">
              {formatCentsBRL(summary.totalExpensesCents)} · {summary.completionPercent}% pago
            </p>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-left transition-colors ${
                  active
                    ? 'bg-white text-black'
                    : 'text-zinc-400 hover:text-white hover:bg-zinc-900/60'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <div className="min-w-0">
                  <p className={`text-sm leading-tight truncate ${active ? 'font-semibold' : 'font-medium'}`}>
                    {item.label}
                  </p>
                  <p
                    className={`text-[11px] leading-tight truncate mt-0.5 ${
                      active ? 'text-zinc-700' : 'text-zinc-500'
                    }`}
                  >
                    {item.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-zinc-900 space-y-2">
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>{downloadingPdf ? 'Gerando PDF...' : 'Baixar PDF'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-zinc-800 text-xs text-zinc-300 hover:text-white hover:border-zinc-700"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen pb-16 lg:pb-0">
        {/* Top Context Header (Noir 3-zone) */}
        <header className="sticky top-0 z-20 h-14 sm:h-16 bg-[#050505]/95 backdrop-blur-xs border-b border-zinc-900 px-4 sm:px-6 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToDashboard}
              className="lg:hidden p-1.5 rounded-lg border border-zinc-800 text-zinc-300 hover:text-white shrink-0"
              aria-label="Voltar ao painel"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="hidden sm:inline text-zinc-500 whitespace-nowrap">Divisões</span>
              <span className="hidden sm:inline text-zinc-700">/</span>
              <span className="font-semibold text-white truncate max-w-[160px] sm:max-w-xs">
                {division.name}
              </span>
              <span className="text-zinc-700">/</span>
              <span className="text-zinc-300 whitespace-nowrap">
                {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs font-mono text-zinc-400 tabular-nums">
              Falta pagar: {formatCentsBRL(summary.totalPendingCents)}
            </span>
            <button
              type="button"
              onClick={handleQuickAddExpense}
              className="px-3.5 py-1.5 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 whitespace-nowrap shrink-0"
            >
              + Nova conta
            </button>
          </div>
        </header>

        {/* Active Tab Viewport */}
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 no-print">
          {activeTab === 'overview' && (
            <OverviewTab
              division={division}
              participants={participants}
              categories={categories}
              expenses={expenses}
              payments={payments}
              summary={summary}
              onNavigateTab={setActiveTab}
              onQuickAddParticipant={handleQuickAddParticipant}
              onQuickAddExpense={handleQuickAddExpense}
              onInspectParticipant={handleInspectParticipant}
              onOpenPixCharge={setPixChargeRequest}
              onOpenShareCenter={(kind, participantId) =>
                setShareModalState({ open: true, kind: kind || 'general', participantId })
              }
              onDownloadPdf={handleDownloadPdf}
            />
          )}

          {activeTab === 'participants' && (
            <ParticipantsTab
              ownerId={ownerId}
              division={division}
              participants={participants}
              expenses={expenses}
              payments={payments}
              summary={summary}
              inspectedParticipantId={inspectedParticipantId}
              onSetInspectedParticipantId={setInspectedParticipantId}
              onOpenPixModal={(pid) =>
                setPixChargeRequest({ mode: 'participant', payerParticipantId: pid })
              }
              onQuickRecordPayment={handleQuickRecordPayment}
              externalCreateTrigger={triggerAddParticipant}
            />
          )}

          {activeTab === 'expenses' && (
            <ExpensesTab
              ownerId={ownerId}
              division={division}
              participants={participants}
              categories={categories}
              expenses={expenses}
              summary={summary}
              externalCreateTrigger={triggerAddExpense}
            />
          )}

          {activeTab === 'matrix' && (
            <MatrixTab
              division={division}
              participants={participants}
              expenses={expenses}
              onQuickAddParticipant={handleQuickAddParticipant}
              onQuickAddExpense={handleQuickAddExpense}
            />
          )}

          {activeTab === 'results' && (
            <ResultsTab
              division={division}
              participants={participants}
              expenses={expenses}
              summary={summary}
              onInspectParticipant={handleInspectParticipant}
              onOpenPixCharge={setPixChargeRequest}
              onOpenShareCenter={(kind) =>
                setShareModalState({ open: true, kind: kind || 'settlements' })
              }
              onDownloadPdf={handleDownloadPdf}
            />
          )}

          {activeTab === 'payments' && (
            <PaymentsTab
              ownerId={ownerId}
              division={division}
              participants={participants}
              payments={payments}
              summary={summary}
              onOpenPixModal={(pid) =>
                setPixChargeRequest({ mode: 'participant', payerParticipantId: pid })
              }
              onOpenCustomPixModal={() => setPixChargeRequest({ mode: 'custom' })}
              onOpenShareCenter={(kind) =>
                setShareModalState({ open: true, kind: kind || 'debtors' })
              }
              externalPayParticipantId={payModalParticipantId}
              onClearExternalPayParticipant={() => setPayModalParticipantId(null)}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsTab
              ownerId={ownerId}
              division={division}
              participants={participants}
              categories={categories}
              expenses={expenses}
              payments={payments}
              summary={summary}
              onRequestDuplicate={onRequestDuplicate}
              onRequestDelete={onRequestDelete}
              onDownloadPdf={handleDownloadPdf}
            />
          )}
        </main>

        {/* Printable PDF Version */}
        <PrintableReport
          division={division}
          participants={participants}
          categories={categories}
          expenses={expenses}
          payments={payments}
          summary={summary}
        />
      </div>

      {/* Mobile Bottom Navigation (Compact <= 56px, respects 15% sticky cap) */}
      <nav
        aria-label="Navegação da divisão"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-[#09090b]/95 backdrop-blur-xs border-t border-zinc-800 flex items-center justify-around px-1 no-print"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 px-1.5 rounded-md min-w-[44px] transition-colors ${
                active ? 'text-white' : 'text-zinc-500'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] leading-none">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Pix QR Charge Modal */}
      <PixChargeModal
        open={Boolean(pixChargeRequest)}
        division={division}
        participants={participants}
        participantSummary={pixTargetSummary}
        chargeRequest={pixChargeRequest}
        onClose={() => setPixChargeRequest(null)}
        onGoToSettings={() => setActiveTab('settings')}
      />

      {/* Central de Mensagens / WhatsApp */}
      <ShareCenterModal
        key={`${shareModalState.open}-${shareModalState.kind}-${shareModalState.participantId || ''}`}
        open={shareModalState.open}
        division={division}
        participants={participants}
        categories={categories}
        expenses={expenses}
        summary={summary}
        initialKind={shareModalState.kind}
        initialParticipantId={shareModalState.participantId}
        onClose={() => setShareModalState((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
