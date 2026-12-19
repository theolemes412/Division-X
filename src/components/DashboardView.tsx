import { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  FolderKanban,
  FolderOpen,
  LogOut,
  Plus,
  Receipt,
  Search,
  Settings,
  Trash2,
  Users,
  Zap,
} from 'lucide-react';
import { computeDivisionSummary, formatCentsBRL } from '../lib/calculations';
import type { Division, DivisionSnapshot, DivisionSummary } from '../types';

type DashboardFilter = 'all' | 'active' | 'completed' | 'pending_payments' | 'archived';
type SortOption = 'date_desc' | 'date_asc' | 'value_desc' | 'value_asc';

interface DashboardViewProps {
  snapshots: DivisionSnapshot[];
  loading: boolean;
  userEmail: string;
  userName: string;
  onCreateDivision: () => void;
  onOpenQuickSplit: () => void;
  onOpenDivision: (divisionId: string) => void;
  onEditDivision: (division: Division) => void;
  onDuplicateDivision: (snapshot: DivisionSnapshot) => void;
  onToggleArchiveDivision: (division: Division) => void;
  onDeleteDivision: (division: Division) => void;
  onOpenGlobalSettings: () => void;
  onSignOut: () => void;
}

export function DashboardView({
  snapshots,
  loading,
  userEmail,
  userName,
  onCreateDivision,
  onOpenQuickSplit,
  onOpenDivision,
  onEditDivision,
  onDuplicateDivision,
  onToggleArchiveDivision,
  onDeleteDivision,
  onOpenGlobalSettings,
  onSignOut,
}: DashboardViewProps) {
  const [filter, setFilter] = useState<DashboardFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('date_desc');

  const computedList = useMemo(() => {
    return snapshots.map((snap) => ({
      snapshot: snap,
      summary: computeDivisionSummary(
        snap.division,
        snap.participants,
        snap.categories,
        snap.expenses,
        snap.payments
      ),
    }));
  }, [snapshots]);

  const kpis = useMemo(() => {
    let totalExpensesCents = 0;
    let totalPaidCents = 0;
    let totalPendingCents = 0;
    let totalParticipants = 0;

    for (const item of computedList) {
      if (item.snapshot.division.status === 'archived') continue;
      totalExpensesCents += item.summary.totalExpensesCents;
      totalPaidCents += item.summary.totalPaidCents;
      totalPendingCents += item.summary.totalPendingCents;
      totalParticipants += item.snapshot.participants.length;
    }

    return {
      divisionsCount: snapshots.length,
      totalExpensesCents,
      totalPaidCents,
      totalPendingCents,
      totalParticipants,
    };
  }, [computedList, snapshots.length]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return computedList
      .filter(({ snapshot, summary }) => {
        const div = snapshot.division;
        if (filter === 'active' && div.status !== 'active') return false;
        if (filter === 'completed') {
          const isConcluded =
            div.status === 'completed' ||
            (div.status === 'active' &&
              summary.totalExpensesCents > 0 &&
              summary.totalPendingCents === 0);
          if (!isConcluded) return false;
        }
        if (filter === 'pending_payments') {
          if (div.status === 'archived' || summary.totalPendingCents <= 0) return false;
        }
        if (filter === 'archived' && div.status !== 'archived') return false;
        if (filter === 'all' && div.status === 'archived') return false;

        if (q) {
          const matchName = div.name.toLowerCase().includes(q);
          const matchDesc = div.description.toLowerCase().includes(q);
          const matchCat = div.mainCategory.toLowerCase().includes(q);
          if (!matchName && !matchDesc && !matchCat) return false;
        }

        if (dateFrom && div.eventDate && div.eventDate < dateFrom) return false;
        if (dateTo && div.eventDate && div.eventDate > dateTo) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'date_desc') {
          return (b.snapshot.division.eventDate || '').localeCompare(
            a.snapshot.division.eventDate || ''
          );
        }
        if (sortBy === 'date_asc') {
          return (a.snapshot.division.eventDate || '').localeCompare(
            b.snapshot.division.eventDate || ''
          );
        }
        if (sortBy === 'value_desc') {
          return b.summary.totalExpensesCents - a.summary.totalExpensesCents;
        }
        return a.summary.totalExpensesCents - b.summary.totalExpensesCents;
      });
  }, [computedList, filter, searchTerm, dateFrom, dateTo, sortBy]);

  const getPaymentBadgeLabel = (div: Division, summary: DivisionSummary): string => {
    if (div.status === 'archived') return 'Arquivada';
    if (summary.totalExpensesCents === 0) return 'Sem contas ainda';
    if (summary.totalPendingCents === 0) return 'Tudo pago';
    if (summary.totalPaidCents > 0) return `${summary.completionPercent}% já pago`;
    return 'Falta pagar';
  };

  return (
    <div className="min-h-screen bg-[#050505] text-zinc-100">
      {/* Top Bar Contract: 3 zones */}
      <header className="sticky top-0 z-30 bg-[#050505]/95 backdrop-blur-xs border-b border-zinc-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <div className="flex items-center gap-3 shrink-0">
            <img
              src="/assets/aistudio/favicon_69101728.png"
              alt="Division X"
              className="w-7 h-7 rounded-md object-contain bg-black border border-zinc-800"
              referrerPolicy="no-referrer"
            />
            <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              Division X
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-6 text-sm text-zinc-400">
            <button
              type="button"
              onClick={() => setFilter('all')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                filter !== 'archived' && filter !== 'pending_payments' ? 'text-white font-medium' : ''
              }`}
            >
              Divisões
            </button>
            <button
              type="button"
              onClick={onOpenQuickSplit}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Divisão Rápida
            </button>
            <button
              type="button"
              onClick={() => setFilter('pending_payments')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                filter === 'pending_payments' ? 'text-white font-medium' : ''
              }`}
            >
              Falta pagar
            </button>
            <button
              type="button"
              onClick={() => setFilter('archived')}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                filter === 'archived' ? 'text-white font-medium' : ''
              }`}
            >
              Arquivadas
            </button>
            <button
              type="button"
              onClick={onOpenGlobalSettings}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Configurações
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenGlobalSettings}
              className="md:hidden p-2 rounded-lg border border-zinc-800 text-zinc-300 hover:text-white"
              aria-label="Configurações"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onSignOut}
              title={`Sair (${userEmail})`}
              className="p-2 rounded-lg border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 transition-colors"
              aria-label="Sair da conta"
            >
              <LogOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onCreateDivision}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white text-black text-xs sm:text-sm font-semibold hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Nova divisão</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Heading & User context */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs text-zinc-400">
              {userName} · {userEmail}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight mt-1">
              Suas divisões de contas
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1">
              Crie uma divisão para viagem, casa, churrasco ou rolê, lance as contas e veja quem paga e quem recebe.
            </p>
          </div>
        </div>

        {/* Quick Split Instant Mode Entry */}
        <section className="bg-[#111113] border border-zinc-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-white">
                Divisão Rápida
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5 max-w-2xl">
                Divida uma conta em segundos informando apenas quantas pessoas entraram em cada
                grupo (X, Y, Z...), gere múltiplos QR Codes Pix e envie no WhatsApp sem cadastrar ninguém.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenQuickSplit}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white text-black text-xs sm:text-sm font-semibold hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0"
          >
            <Zap className="w-4 h-4" />
            <span>Abrir Divisão Rápida</span>
          </button>
        </section>

        {/* KPI Strip with icons and clear descriptions */}
        <section className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-xs text-zinc-400">
              <FolderKanban className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
              <span>Divisões</span>
            </div>
            <p className="text-xl font-bold font-mono text-white tabular-nums mt-1.5">
              {kpis.divisionsCount}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">Grupos cadastrados</p>
          </div>

          <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-xs text-zinc-400">
              <Receipt className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
              <span>Total das contas</span>
            </div>
            <p className="text-xl font-bold font-mono text-white tabular-nums mt-1.5">
              {formatCentsBRL(kpis.totalExpensesCents)}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">Soma das divisões ativas</p>
          </div>

          <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-xs text-zinc-400">
              <CheckCircle2 className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
              <span>Já foi pago</span>
            </div>
            <p className="text-xl font-bold font-mono text-white tabular-nums mt-1.5">
              {formatCentsBRL(kpis.totalPaidCents)}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">Pagamentos confirmados</p>
          </div>

          <div className="bg-[#111113] border border-zinc-800 rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-xs text-zinc-400">
              <Clock className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
              <span>Ainda falta pagar</span>
            </div>
            <p className="text-xl font-bold font-mono text-zinc-200 tabular-nums mt-1.5">
              {formatCentsBRL(kpis.totalPendingCents)}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">Valores em aberto</p>
          </div>

          <div className="col-span-2 lg:col-span-1 bg-[#111113] border border-zinc-800 rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-xs text-zinc-400">
              <Users className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
              <span>Pessoas</span>
            </div>
            <p className="text-xl font-bold font-mono text-white tabular-nums mt-1.5">
              {kpis.totalParticipants}
            </p>
            <p className="text-[11px] text-zinc-500 mt-0.5">Participando dos rateios</p>
          </div>
        </section>

        {/* Filters & Search Toolbar */}
        <section className="space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#111113] border border-zinc-800 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'Todas' },
                  { id: 'active', label: 'Em andamento' },
                  { id: 'completed', label: 'Tudo pago' },
                  { id: 'pending_payments', label: 'Falta pagar' },
                  { id: 'archived', label: 'Arquivadas' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    filter === tab.id
                      ? 'bg-white text-black'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-none sm:w-60">
                <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar divisão..."
                  className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#111113] border border-zinc-800 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600"
                />
              </div>

              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                title="Data inicial"
                className="px-2.5 py-2 rounded-lg bg-[#111113] border border-zinc-800 text-xs text-zinc-300 focus:outline-none focus:border-zinc-600"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                title="Data final"
                className="px-2.5 py-2 rounded-lg bg-[#111113] border border-zinc-800 text-xs text-zinc-300 focus:outline-none focus:border-zinc-600"
              />

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Ordenar divisões"
                className="px-3 py-2 rounded-lg bg-[#111113] border border-zinc-800 text-xs text-zinc-200 focus:outline-none focus:border-zinc-600"
              >
                <option value="date_desc">Mais recentes</option>
                <option value="date_asc">Mais antigas</option>
                <option value="value_desc">Maior valor</option>
                <option value="value_asc">Menor valor</option>
              </select>
            </div>
          </div>
        </section>

        {/* Divisions Grid */}
        {loading ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-52 rounded-xl bg-[#111113] border border-zinc-800 animate-pulse p-5"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-[#111113] border border-zinc-800 rounded-xl p-8 sm:p-10 text-center space-y-5">
            <div className="space-y-2">
              <p className="text-base font-semibold text-white">
                {snapshots.length === 0
                  ? 'Comece criando sua primeira divisão'
                  : 'Nenhuma divisão encontrada neste filtro'}
              </p>
              <p className="text-sm text-zinc-400 max-w-lg mx-auto">
                {snapshots.length === 0
                  ? 'É simples: crie um grupo, adicione as pessoas e lance o que cada um gastou. O aplicativo calcula quem paga e quem recebe.'
                  : 'Altere o filtro, limpe a busca ou crie uma nova divisão.'}
              </p>
            </div>
            {snapshots.length === 0 && (
              <div className="grid sm:grid-cols-3 gap-3 max-w-2xl mx-auto text-left">
                <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3.5">
                  <p className="text-xs font-semibold text-white">1. Crie a divisão</p>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    Dê um nome (ex: Churrasco ou Casa) e informe sua chave Pix se quiser cobrar depois.
                  </p>
                </div>
                <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3.5">
                  <p className="text-xs font-semibold text-white">2. Adicione pessoas e contas</p>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    Cadastre quem participa e marque quem entrou em cada gasto ou pagou do bolso.
                  </p>
                </div>
                <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3.5">
                  <p className="text-xs font-semibold text-white">3. Acerte e dê baixa</p>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    Veja quem falta pagar, quem vai receber dos outros e envie o Pix pelo WhatsApp.
                  </p>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={onCreateDivision}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white text-black text-sm font-semibold hover:bg-zinc-200 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{snapshots.length === 0 ? 'Criar primeira divisão' : 'Nova divisão'}</span>
            </button>
          </div>
        ) : (
          <section className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map(({ snapshot, summary }) => {
              const div = snapshot.division;
              const statusLabel = getPaymentBadgeLabel(div, summary);

              return (
                <article
                  key={div.id}
                  className="bg-[#111113] border border-zinc-800 hover:border-zinc-600 transition-colors rounded-xl p-5 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <h2 className="font-display text-base font-semibold text-white leading-snug line-clamp-2">
                        {div.name}
                      </h2>
                      <span className="text-xs font-mono text-zinc-300 whitespace-nowrap shrink-0">
                        {statusLabel}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                      <span>{div.eventDate || 'Sem data'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{snapshot.participants.length} pessoa(s)</span>
                      {div.mainCategory && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{div.mainCategory}</span>
                        </>
                      )}
                    </div>

                    {div.description && (
                      <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                        {div.description}
                      </p>
                    )}
                  </div>

                  <div className="space-y-4">
                    <div className="pt-3 border-t border-zinc-800/80 flex items-end justify-between">
                      <div>
                        <p className="text-xs text-zinc-500">Total das contas</p>
                        <p className="text-lg font-bold font-mono text-white tabular-nums">
                          {formatCentsBRL(summary.totalExpensesCents)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-zinc-500">Falta pagar</p>
                        <p className="text-sm font-mono text-zinc-300 tabular-nums">
                          {formatCentsBRL(summary.totalPendingCents)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onOpenDivision(div.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Abrir divisão</span>
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditDivision(div)}
                          title="Editar"
                          aria-label="Editar divisão"
                          className="p-2 rounded-lg border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 transition-colors"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateDivision(snapshot)}
                          title="Duplicar"
                          aria-label="Duplicar divisão"
                          className="p-2 rounded-lg border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 transition-colors"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleArchiveDivision(div)}
                          title={div.status === 'archived' ? 'Desarquivar' : 'Arquivar'}
                          aria-label={div.status === 'archived' ? 'Desarquivar' : 'Arquivar'}
                          className="p-2 rounded-lg border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 transition-colors"
                        >
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteDivision(div)}
                          title="Excluir"
                          aria-label="Excluir divisão"
                          className="p-2 rounded-lg border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}
      </main>
    </div>
  );
}
