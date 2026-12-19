import { useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Minus, Plus, UserPlus } from 'lucide-react';
import {
  calculateExpenseShares,
  formatCentsBRL,
  parseBRLToCents,
  RULE_META,
} from '../../lib/calculations';
import { formatFriendlyError } from '../../lib/errorMessages';
import { updateExpenseMatrixAllocations } from '../../services/firestoreService';
import type { Division, Expense, Participant } from '../../types';
import { useToast } from '../Toast';

interface MatrixTabProps {
  division: Division;
  participants: Participant[];
  expenses: Expense[];
  onQuickAddParticipant: () => void;
  onQuickAddExpense: () => void;
}

interface DraftCellState {
  allocations: Record<string, number>;
  exemptMap: Record<string, boolean>;
}

export function MatrixTab({
  division,
  participants,
  expenses,
  onQuickAddParticipant,
  onQuickAddExpense,
}: MatrixTabProps) {
  const { showToast } = useToast();
  const [drafts, setDrafts] = useState<Record<string, DraftCellState>>({});
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});
  const timersRef = useRef<Record<string, number>>({});

  // Sync incoming Firestore expenses into local draft state when not actively pending save
  useEffect(() => {
    setDrafts((prev) => {
      const next: Record<string, DraftCellState> = {};
      for (const exp of expenses) {
        if (timersRef.current[exp.id]) {
          next[exp.id] = prev[exp.id] ?? {
            allocations: { ...(exp.allocations || {}) },
            exemptMap: { ...(exp.exemptMap || {}) },
          };
        } else {
          next[exp.id] = {
            allocations: { ...(exp.allocations || {}) },
            exemptMap: { ...(exp.exemptMap || {}) },
          };
        }
      }
      return next;
    });
  }, [expenses]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timerId of Object.values(timers)) {
        window.clearTimeout(timerId);
      }
    };
  }, []);

  const scheduleSave = (expenseId: string, state: DraftCellState) => {
    if (timersRef.current[expenseId]) {
      window.clearTimeout(timersRef.current[expenseId]);
    }
    setSavingIds((prev) => ({ ...prev, [expenseId]: true }));
    timersRef.current[expenseId] = window.setTimeout(async () => {
      delete timersRef.current[expenseId];
      try {
        await updateExpenseMatrixAllocations(
          division.id,
          expenseId,
          state.allocations,
          state.exemptMap
        );
      } catch (err) {
        showToast(formatFriendlyError(err, 'salvar a alteração na tabela'), 'error');
      } finally {
        setSavingIds((prev) => ({ ...prev, [expenseId]: false }));
      }
    }, 1000);
  };

  const updateCell = (
    expense: Expense,
    participantId: string,
    updater: (current: DraftCellState) => DraftCellState
  ) => {
    setDrafts((prev) => {
      const current = prev[expense.id] ?? {
        allocations: { ...(expense.allocations || {}) },
        exemptMap: { ...(expense.exemptMap || {}) },
      };
      const updated = updater(current);
      scheduleSave(expense.id, updated);
      return { ...prev, [expense.id]: updated };
    });
  };

  const activeParticipants = useMemo(
    () =>
      participants
        .filter((p) => p.active)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [participants]
  );

  // Compute live matrix calculations from drafts
  const { rowCalcs, columnTotalsCents, grandTotalCents } = useMemo(() => {
    const calcs: Record<string, ReturnType<typeof calculateExpenseShares>> = {};
    const colTotals: Record<string, number> = {};
    for (const p of activeParticipants) {
      colTotals[p.id] = 0;
    }
    let grand = 0;

    for (const exp of expenses) {
      const d = drafts[exp.id];
      const mergedExp: Expense = d
        ? { ...exp, allocations: d.allocations, exemptMap: d.exemptMap }
        : exp;
      const calc = calculateExpenseShares(mergedExp, participants);
      calcs[exp.id] = calc;
      grand += exp.totalAmountCents;
      for (const [pid, share] of Object.entries(calc.sharesCents)) {
        if (colTotals[pid] !== undefined) {
          colTotals[pid] += share;
        }
      }
    }

    return { rowCalcs: calcs, columnTotalsCents: colTotals, grandTotalCents: grand };
  }, [expenses, drafts, participants, activeParticipants]);

  const anySaving = Object.values(savingIds).some(Boolean);

  if (expenses.length === 0 || activeParticipants.length === 0) {
    return (
      <div className="bg-[#111113] border border-zinc-800 rounded-xl p-10 text-center space-y-4">
        <p className="text-base font-medium text-white">Matriz de Divisão pronta para uso</p>
        <p className="text-xs text-zinc-400 max-w-md mx-auto">
          Para editar participações e quantidades em grade, adicione ao menos um participante ativo e
          uma despesa.
        </p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onQuickAddParticipant}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Adicionar participante</span>
          </button>
          <button
            type="button"
            onClick={onQuickAddExpense}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nova despesa</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-white">Tabela rápida de divisão</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Clique nos botões de cada pessoa para marcar quem participa, quantas unidades pegou ou isentar. Tudo é salvo automaticamente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-zinc-500 mr-2">
            {anySaving ? 'Salvando...' : 'Salvo automaticamente'}
          </span>
          <button
            type="button"
            onClick={onQuickAddParticipant}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-[#111113] text-xs text-zinc-200 hover:border-zinc-600"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>+ Pessoa</span>
          </button>
          <button
            type="button"
            onClick={onQuickAddExpense}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>+ Conta</span>
          </button>
        </div>
      </div>

      {/* Scrollable Matrix with Sticky Headers */}
      <div className="bg-[#111113] border border-zinc-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto max-h-[70vh]">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-20 bg-[#141417] border-b border-zinc-800">
              <tr>
                <th className="sticky left-0 z-30 bg-[#141417] py-3 px-4 font-semibold text-white min-w-[200px] border-r border-zinc-800">
                  Conta / Como divide
                </th>
                <th className="py-3 px-3 font-medium text-zinc-400 text-right min-w-[110px] border-r border-zinc-800">
                  Valor total
                </th>
                {activeParticipants.map((p) => (
                  <th
                    key={p.id}
                    className="py-3 px-3 font-semibold text-zinc-200 text-center min-w-[136px] border-r border-zinc-800/60"
                  >
                    <div className="truncate max-w-[120px] mx-auto" title={p.name}>
                      {p.name}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody className="divide-y divide-zinc-800/80">
              {expenses.map((exp) => {
                const draft = drafts[exp.id] ?? {
                  allocations: exp.allocations || {},
                  exemptMap: exp.exemptMap || {},
                };
                const calc = rowCalcs[exp.id];
                const isQuantityMode =
                  exp.ruleType === 'consumption' ||
                  exp.ruleType === 'quantity' ||
                  exp.ruleType === 'weighted';

                return (
                  <tr key={exp.id} className="hover:bg-zinc-900/30">
                    <td className="sticky left-0 z-10 bg-[#111113] py-3 px-4 border-r border-zinc-800">
                      <p className="font-medium text-white truncate max-w-[190px]" title={exp.name}>
                        {exp.name}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {RULE_META[exp.ruleType]?.shortLabel}
                        {!calc?.isValid ? ' · Falta ajustar' : ''}
                      </p>
                    </td>

                    <td className="py-3 px-3 text-right font-mono text-zinc-200 tabular-nums border-r border-zinc-800">
                      <div>{formatCentsBRL(exp.totalAmountCents)}</div>
                      {calc && calc.unallocatedCents > 0 && (
                        <div className="text-[10px] text-zinc-400">
                          Falta dividir {formatCentsBRL(calc.unallocatedCents)}
                        </div>
                      )}
                    </td>

                    {activeParticipants.map((p) => {
                      const isExempt = Boolean(draft.exemptMap[p.id]);
                      const val = draft.allocations[p.id] ?? 0;
                      const shareCents = calc?.sharesCents[p.id] ?? 0;

                      return (
                        <td
                          key={p.id}
                          className="py-2.5 px-2.5 text-center border-r border-zinc-800/50 align-middle"
                        >
                          <div className="flex flex-col items-center gap-1.5">
                            {isQuantityMode && (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isExempt || val <= 0}
                                  onClick={() =>
                                    updateCell(exp, p.id, (cur) => ({
                                      ...cur,
                                      allocations: {
                                        ...cur.allocations,
                                        [p.id]: Math.max(0, (cur.allocations[p.id] ?? 0) - 1),
                                      },
                                    }))
                                  }
                                  className="w-6 h-6 rounded border border-zinc-700 bg-zinc-950 flex items-center justify-center text-zinc-300 hover:text-white disabled:opacity-30"
                                  aria-label="Diminuir"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  disabled={isExempt}
                                  value={val}
                                  onChange={(e) => {
                                    const num = Math.max(0, Number(e.target.value) || 0);
                                    updateCell(exp, p.id, (cur) => ({
                                      ...cur,
                                      allocations: { ...cur.allocations, [p.id]: num },
                                    }));
                                  }}
                                  className="w-11 py-1 text-center rounded bg-zinc-950 border border-zinc-800 font-mono text-white disabled:opacity-40"
                                />
                                <button
                                  type="button"
                                  disabled={isExempt}
                                  onClick={() =>
                                    updateCell(exp, p.id, (cur) => ({
                                      ...cur,
                                      allocations: {
                                        ...cur.allocations,
                                        [p.id]: (cur.allocations[p.id] ?? 0) + 1,
                                      },
                                    }))
                                  }
                                  className="w-6 h-6 rounded border border-zinc-700 bg-zinc-950 flex items-center justify-center text-zinc-300 hover:text-white disabled:opacity-30"
                                  aria-label="Aumentar"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                            )}

                            {exp.ruleType === 'percentage' && (
                              <div className="inline-flex items-center gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="1"
                                  disabled={isExempt}
                                  value={val}
                                  onChange={(e) => {
                                    const num = Math.max(0, Number(e.target.value) || 0);
                                    updateCell(exp, p.id, (cur) => ({
                                      ...cur,
                                      allocations: { ...cur.allocations, [p.id]: num },
                                    }));
                                  }}
                                  className="w-14 py-1 px-1.5 text-right rounded bg-zinc-950 border border-zinc-800 font-mono text-white disabled:opacity-40"
                                />
                                <span className="text-zinc-500">%</span>
                              </div>
                            )}

                            {exp.ruleType === 'custom' && (
                              <input
                                type="text"
                                disabled={isExempt}
                                value={(val / 100).toFixed(2).replace('.', ',')}
                                onChange={(e) => {
                                  const cents = parseBRLToCents(e.target.value);
                                  updateCell(exp, p.id, (cur) => ({
                                    ...cur,
                                    allocations: { ...cur.allocations, [p.id]: cents },
                                  }));
                                }}
                                className="w-20 py-1 px-1.5 text-right rounded bg-zinc-950 border border-zinc-800 font-mono text-white disabled:opacity-40"
                              />
                            )}

                            {(exp.ruleType === 'selected' || exp.ruleType === 'collective') && (
                              <button
                                type="button"
                                disabled={isExempt}
                                onClick={() =>
                                  updateCell(exp, p.id, (cur) => ({
                                    ...cur,
                                    allocations: {
                                      ...cur.allocations,
                                      [p.id]: (cur.allocations[p.id] ?? 0) > 0 ? 0 : 1,
                                    },
                                  }))
                                }
                                className={`px-2.5 py-1 rounded border text-[11px] transition-colors ${
                                  val > 0 && !isExempt
                                    ? 'bg-white text-black border-white font-semibold'
                                    : 'bg-zinc-950 text-zinc-400 border-zinc-800'
                                }`}
                              >
                                {val > 0 && !isExempt ? 'Participa' : 'Não entra'}
                              </button>
                            )}

                            {(exp.ruleType === 'equal' ||
                              exp.ruleType === 'exempt' ||
                              exp.ruleType === 'reimbursement') && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateCell(exp, p.id, (cur) => ({
                                    ...cur,
                                    exemptMap: {
                                      ...cur.exemptMap,
                                      [p.id]: !cur.exemptMap[p.id],
                                    },
                                  }))
                                }
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] transition-colors ${
                                  isExempt
                                    ? 'bg-zinc-900 border-zinc-600 text-zinc-400'
                                    : 'bg-zinc-950 border-zinc-800 text-zinc-200 hover:border-zinc-600'
                                }`}
                              >
                                <Ban className="w-2.5 h-2.5" />
                                <span>{isExempt ? 'Isento' : 'Paga'}</span>
                              </button>
                            )}

                            <div className="flex items-center gap-1.5">
                              <span
                                className={`font-mono tabular-nums text-[11px] ${
                                  shareCents > 0 ? 'text-white font-medium' : 'text-zinc-500'
                                }`}
                              >
                                {formatCentsBRL(shareCents)}
                              </span>
                              {(isQuantityMode ||
                                exp.ruleType === 'percentage' ||
                                exp.ruleType === 'custom') && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateCell(exp, p.id, (cur) => ({
                                      ...cur,
                                      exemptMap: {
                                        ...cur.exemptMap,
                                        [p.id]: !cur.exemptMap[p.id],
                                      },
                                    }))
                                  }
                                  title={isExempt ? 'Remover isenção' : 'Isentar participante'}
                                  className={`text-[10px] px-1 rounded ${
                                    isExempt
                                      ? 'bg-zinc-800 text-white'
                                      : 'text-zinc-500 hover:text-zinc-200'
                                  }`}
                                >
                                  {isExempt ? 'Isento' : '×'}
                                </button>
                              )}
                            </div>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>

            <tfoot className="sticky bottom-0 z-20 bg-[#141417] border-t border-zinc-700">
              <tr>
                <td className="sticky left-0 z-30 bg-[#141417] py-3 px-4 font-semibold text-white border-r border-zinc-800">
                  Total de cada pessoa
                </td>
                <td className="py-3 px-3 text-right font-mono font-bold text-white tabular-nums border-r border-zinc-800">
                  {formatCentsBRL(grandTotalCents)}
                </td>
                {activeParticipants.map((p) => (
                  <td
                    key={p.id}
                    className="py-3 px-3 text-center font-mono font-bold text-white tabular-nums border-r border-zinc-800/60"
                  >
                    {formatCentsBRL(columnTotalsCents[p.id] ?? 0)}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
