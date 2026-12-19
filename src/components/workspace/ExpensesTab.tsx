import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Download,
  Edit3,
  FolderCog,
  Plus,
  Search,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  calculateExpenseShares,
  formatCentsBRL,
  formatCentsPlain,
  parseBRLToCents,
  RULE_META,
} from '../../lib/calculations';
import { formatFriendlyError } from '../../lib/errorMessages';
import {
  exportExpensesCsv,
  parseExpensesCsvPreview,
  type ParsedCsvExpense,
} from '../../lib/csvJsonPdf';
import {
  createCategory,
  createExpense,
  createExpensesBatch,
  createParticipant,
  deleteCategory,
  deleteExpense,
  reorderCategoriesBatch,
  updateCategory,
  updateExpense,
  type SaveExpenseInput,
} from '../../services/firestoreService';
import type {
  Category,
  Division,
  DivisionSummary,
  Expense,
  Participant,
  RuleType,
} from '../../types';
import { ConfirmModal } from '../ConfirmModal';
import { useToast } from '../Toast';

interface ExpensesTabProps {
  ownerId: string;
  division: Division;
  participants: Participant[];
  categories: Category[];
  expenses: Expense[];
  summary: DivisionSummary;
  externalCreateTrigger?: number;
}

const RULE_OPTIONS = Object.keys(RULE_META) as RuleType[];

export function ExpensesTab({
  ownerId,
  division,
  participants,
  categories,
  expenses,
  summary,
  externalCreateTrigger,
}: ExpensesTabProps) {
  const { showToast } = useToast();

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [ruleFilter, setRuleFilter] = useState<string>('all');

  // Category Manager Modal
  const [catManagerOpen, setCatManagerOpen] = useState(false);
  const [catSearch, setCatSearch] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');

  // Expense Form Modal
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expName, setExpName] = useState('');
  const [expDesc, setExpDesc] = useState('');
  const [expCategoryId, setExpCategoryId] = useState('');
  const [expUnitStr, setExpUnitStr] = useState('0,00');
  const [expQtyStr, setExpQtyStr] = useState('1');
  const [expDate, setExpDate] = useState('');
  const [expPayerId, setExpPayerId] = useState('');
  const [expNotes, setExpNotes] = useState('');
  const [expRule, setExpRule] = useState<RuleType>('equal');
  const [expAllocations, setExpAllocations] = useState<Record<string, number>>({});
  const [expExemptMap, setExpExemptMap] = useState<Record<string, boolean>>({});
  const [savingExp, setSavingExp] = useState(false);

  // Inline quick add participant inside expense modal
  const [inlinePartName, setInlinePartName] = useState('');
  const [addingInlinePart, setAddingInlinePart] = useState(false);

  // CSV Import Expenses
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvRows, setCsvRows] = useState<ParsedCsvExpense[]>([]);
  const [importingCsv, setImportingCsv] = useState(false);

  // Delete confirmation
  const [deleteTargetExpense, setDeleteTargetExpense] = useState<Expense | null>(null);
  const [deletingExp, setDeletingExp] = useState(false);

  const openCreateExpenseModal = () => {
    setEditingExpense(null);
    setExpName('');
    setExpDesc('');
    setExpCategoryId(categories[0]?.id || '');
    setExpUnitStr('0,00');
    setExpQtyStr('1');
    setExpDate(division.eventDate || new Date().toISOString().slice(0, 10));
    setExpPayerId('');
    setExpNotes('');
    setExpRule('equal');
    const initAllocs: Record<string, number> = {};
    for (const p of participants.filter((pt) => pt.active)) {
      initAllocs[p.id] = 1;
    }
    setExpAllocations(initAllocs);
    setExpExemptMap({});
    setExpenseModalOpen(true);
  };

  React.useEffect(() => {
    if (externalCreateTrigger && externalCreateTrigger > 0) {
      openCreateExpenseModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCreateTrigger]);

  const openEditExpenseModal = (exp: Expense) => {
    setEditingExpense(exp);
    setExpName(exp.name);
    setExpDesc(exp.description);
    setExpCategoryId(exp.categoryId || categories[0]?.id || '');
    setExpUnitStr(formatCentsPlain(exp.unitAmountCents));
    setExpQtyStr(String(exp.quantity || 1));
    setExpDate(exp.expenseDate || division.eventDate || '');
    setExpPayerId(exp.payerParticipantId || '');
    setExpNotes(exp.notes);
    setExpRule(exp.ruleType);
    setExpAllocations({ ...(exp.allocations || {}) });
    setExpExemptMap({ ...(exp.exemptMap || {}) });
    setExpenseModalOpen(true);
  };

  const unitCents = parseBRLToCents(expUnitStr);
  const qtyNum = Math.max(0.01, Number.parseFloat(expQtyStr.replace(',', '.')) || 1);
  const computedTotalCents = Math.round(unitCents * qtyNum);

  const livePreviewCalc = useMemo(() => {
    const draftExpense: Expense = {
      id: editingExpense?.id || 'preview_exp',
      ownerId,
      divisionId: division.id,
      name: expName || 'Prévia',
      description: expDesc,
      categoryId: expCategoryId,
      unitAmountCents: unitCents,
      quantity: qtyNum,
      totalAmountCents: computedTotalCents,
      expenseDate: expDate,
      payerParticipantId: expPayerId,
      notes: expNotes,
      ruleType: expRule,
      allocations: expAllocations,
      exemptMap: expExemptMap,
    };
    return calculateExpenseShares(draftExpense, participants);
  }, [
    editingExpense,
    ownerId,
    division.id,
    expName,
    expDesc,
    expCategoryId,
    unitCents,
    qtyNum,
    computedTotalCents,
    expDate,
    expPayerId,
    expNotes,
    expRule,
    expAllocations,
    expExemptMap,
    participants,
  ]);

  const handleRuleChange = (nextRule: RuleType) => {
    setExpRule(nextRule);
    const active = participants.filter((p) => p.active);
    if (nextRule === 'percentage' && active.length > 0) {
      const equalPct = Number((100 / active.length).toFixed(2));
      const map: Record<string, number> = {};
      let sum = 0;
      active.forEach((p, idx) => {
        if (idx === active.length - 1) {
          map[p.id] = Number((100 - sum).toFixed(2));
        } else {
          map[p.id] = equalPct;
          sum += equalPct;
        }
      });
      setExpAllocations(map);
    } else if (nextRule === 'custom' && active.length > 0) {
      const equalCents = Math.floor(computedTotalCents / active.length);
      const map: Record<string, number> = {};
      active.forEach((p, idx) => {
        map[p.id] =
          idx === 0 ? equalCents + (computedTotalCents - equalCents * active.length) : equalCents;
      });
      setExpAllocations(map);
    } else if (
      nextRule === 'equal' ||
      nextRule === 'selected' ||
      nextRule === 'collective' ||
      nextRule === 'consumption' ||
      nextRule === 'quantity' ||
      nextRule === 'weighted' ||
      nextRule === 'reimbursement'
    ) {
      const map: Record<string, number> = {};
      for (const p of active) {
        map[p.id] = expAllocations[p.id] ?? 1;
      }
      setExpAllocations(map);
    }
  };

  const handleInlineAddParticipant = async () => {
    const trimmed = inlinePartName.trim();
    if (!trimmed) return;
    setAddingInlinePart(true);
    try {
      const created = await createParticipant(ownerId, division.id, {
        name: trimmed,
        active: true,
      });
      setExpAllocations((prev) => ({ ...prev, [created.id]: expRule === 'percentage' ? 0 : 1 }));
      setInlinePartName('');
      showToast(`"${created.name}" adicionado à divisão.`);
    } catch (err) {
      showToast(formatFriendlyError(err, 'adicionar esta pessoa'), 'error');
    } finally {
      setAddingInlinePart(false);
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expName.trim()) {
      showToast('Digite o nome da conta ou compra antes de salvar.', 'error');
      return;
    }
    setSavingExp(true);
    try {
      const payload: SaveExpenseInput = {
        name: expName.trim(),
        description: expDesc,
        categoryId: expCategoryId,
        unitAmountCents: unitCents,
        quantity: qtyNum,
        totalAmountCents: computedTotalCents,
        expenseDate: expDate,
        payerParticipantId: expPayerId,
        notes: expNotes,
        ruleType: expRule,
        allocations: expAllocations,
        exemptMap: expExemptMap,
      };
      if (editingExpense) {
        await updateExpense(division.id, editingExpense.id, payload);
        showToast('Conta atualizada.');
      } else {
        await createExpense(ownerId, division.id, payload);
        showToast('Conta cadastrada.');
      }
      setExpenseModalOpen(false);
    } catch (err) {
      showToast(formatFriendlyError(err, 'salvar esta despesa'), 'error');
    } finally {
      setSavingExp(false);
    }
  };

  const handleConfirmDeleteExpense = async () => {
    if (!deleteTargetExpense) return;
    setDeletingExp(true);
    try {
      await deleteExpense(division.id, deleteTargetExpense.id);
      showToast('Conta excluída.');
      setDeleteTargetExpense(null);
    } catch (err) {
      showToast(formatFriendlyError(err, 'excluir esta despesa'), 'error');
    } finally {
      setDeletingExp(false);
    }
  };

  // Categories Handlers
  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    try {
      await createCategory(ownerId, division.id, trimmed, categories.length);
      setNewCatName('');
      showToast('Categoria criada.');
    } catch (err) {
      showToast(formatFriendlyError(err, 'criar a categoria'), 'error');
    }
  };

  const handleRenameCategory = async (cat: Category) => {
    const trimmed = editingCatName.trim();
    if (!trimmed) return;
    try {
      await updateCategory(division.id, cat.id, trimmed, cat.sortOrder);
      setEditingCatId(null);
      showToast('Categoria renomeada.');
    } catch (err) {
      showToast(formatFriendlyError(err, 'renomear a categoria'), 'error');
    }
  };

  const handleMoveCategory = async (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= categories.length) return;
    const copy = [...categories];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    try {
      await reorderCategoriesBatch(
        division.id,
        copy.map((c, idx) => ({ id: c.id, name: c.name, sortOrder: idx }))
      );
    } catch (err) {
      showToast(formatFriendlyError(err, 'reordenar as categorias'), 'error');
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    try {
      await deleteCategory(division.id, catId);
      showToast('Categoria removida.');
    } catch (err) {
      showToast(formatFriendlyError(err, 'excluir a categoria'), 'error');
    }
  };

  // CSV Import Expenses
  const handleExpensesCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setCsvRows(parseExpensesCsvPreview(text));
      setCsvModalOpen(true);
    } catch (err) {
      showToast(formatFriendlyError(err, 'ler o arquivo CSV'), 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmExpensesCsv = async () => {
    const valid = csvRows.filter((r) => r.valid);
    if (valid.length === 0) return;
    setImportingCsv(true);
    try {
      const catByName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
      const activeAllocs: Record<string, number> = {};
      for (const p of participants.filter((pt) => pt.active)) {
        activeAllocs[p.id] = 1;
      }

      const inputs: SaveExpenseInput[] = valid.map((row) => ({
        name: row.name,
        description: row.description,
        categoryId: catByName.get(row.categoryName.toLowerCase()) || categories[0]?.id || '',
        unitAmountCents: row.unitAmountCents,
        quantity: row.quantity,
        totalAmountCents: row.totalAmountCents,
        expenseDate: row.expenseDate,
        payerParticipantId: '',
        notes: '',
        ruleType: 'equal',
        allocations: activeAllocs,
        exemptMap: {},
      }));

      const count = await createExpensesBatch(ownerId, division.id, inputs);
      showToast(`${count} despesa(s) importada(s).`);
      setCsvModalOpen(false);
      setCsvRows([]);
    } catch (err) {
      showToast(formatFriendlyError(err, 'importar as despesas do CSV'), 'error');
    } finally {
      setImportingCsv(false);
    }
  };

  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const participantMap = useMemo(
    () => new Map(participants.map((p) => [p.id, p.name])),
    [participants]
  );

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return expenses.filter((exp) => {
      if (categoryFilter !== 'all' && exp.categoryId !== categoryFilter) return false;
      if (ruleFilter !== 'all' && exp.ruleType !== ruleFilter) return false;
      if (q) {
        return (
          exp.name.toLowerCase().includes(q) ||
          exp.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [expenses, search, categoryFilter, ruleFilter]);

  const activeParticipants = participants.filter((p) => p.active);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-sm font-semibold text-white">Contas e despesas da divisão</h2>
        <p className="text-xs text-zinc-400 mt-0.5">
          Cadastre cada compra ou conta, escolha quem pagou na hora (se foi o organizador ou alguém do grupo) e como o valor será dividido.
        </p>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-60">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar despesa..."
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#111113] border border-zinc-800 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#111113] border border-zinc-800 text-xs text-zinc-200 focus:outline-none"
          >
            <option value="all">Todas categorias</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={ruleFilter}
            onChange={(e) => setRuleFilter(e.target.value)}
            className="px-3 py-2 rounded-lg bg-[#111113] border border-zinc-800 text-xs text-zinc-200 focus:outline-none"
          >
            <option value="all">Todas as regras</option>
            {RULE_OPTIONS.map((r) => (
              <option key={r} value={r}>
                {RULE_META[r].shortLabel}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setCatManagerOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-[#111113] text-xs text-zinc-200 hover:border-zinc-600"
          >
            <FolderCog className="w-3.5 h-3.5" />
            <span>Categorias</span>
          </button>

          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-[#111113] text-xs text-zinc-200 hover:border-zinc-600 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Importar CSV</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleExpensesCsvFile}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => {
              exportExpensesCsv(division.name, expenses, categories);
              showToast('CSV de despesas exportado.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-[#111113] text-xs text-zinc-200 hover:border-zinc-600"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar CSV</span>
          </button>

          <button
            type="button"
            onClick={openCreateExpenseModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nova conta</span>
          </button>
        </div>
      </div>

      {/* Expenses List */}
      {filteredExpenses.length === 0 ? (
        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-white">Nenhuma despesa cadastrada</p>
          <p className="text-xs text-zinc-400">
            Cadastre despesas com valor unitário, quantidade e escolha qualquer uma das 10 regras de
            divisão.
          </p>
          <button
            type="button"
            onClick={openCreateExpenseModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Cadastrar primeira despesa</span>
          </button>
        </div>
      ) : (
        <div className="grid gap-3">
          {filteredExpenses.map((exp) => {
            const calc = summary.expenseCalculations[exp.id];
            const payerLabel = exp.payerParticipantId
              ? participantMap.get(exp.payerParticipantId) || 'Pagador definido'
              : division.organizerName || 'Organizador';

            return (
              <div
                key={exp.id}
                className="bg-[#111113] border border-zinc-800 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-white">{exp.name}</h3>
                    <span className="text-xs text-zinc-400">
                      · {catMap.get(exp.categoryId) || 'Geral'}
                    </span>
                    <span className="text-xs text-zinc-400">
                      · {RULE_META[exp.ruleType]?.label || exp.ruleType}
                    </span>
                  </div>

                  <p className="text-xs text-zinc-400">
                    {exp.quantity}x {formatCentsBRL(exp.unitAmountCents)} · Pago por {payerLabel}
                    {exp.expenseDate ? ` · ${exp.expenseDate}` : ''}
                  </p>

                  {calc && !calc.isValid && (
                    <p className="inline-flex items-center gap-1.5 text-xs text-zinc-200 bg-zinc-900 border border-zinc-700 rounded px-2.5 py-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{calc.validationMessage}</span>
                    </p>
                  )}

                  {calc && calc.isValid && (
                    <p className="text-xs text-zinc-500">{calc.explanation}</p>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <div className="sm:text-right">
                    <p className="text-base font-bold font-mono text-white tabular-nums">
                      {formatCentsBRL(exp.totalAmountCents)}
                    </p>
                    <p className="text-xs text-zinc-500">
                      {calc?.involvedParticipantIds.length ?? 0} pessoa(s)
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditExpenseModal(exp)}
                      title="Editar despesa"
                      className="p-2 rounded-lg border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTargetExpense(exp)}
                      title="Excluir despesa"
                      className="p-2 rounded-lg border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Expense Create / Edit Modal with 10 Rules + Live Preview */}
      {expenseModalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl max-h-[92vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
              <div>
                <h2 className="text-base font-semibold text-white">
                  {editingExpense ? 'Editar despesa' : 'Cadastrar despesa'}
                </h2>
                <p className="text-xs text-zinc-400">
                  Cálculo em centavos inteiros com prévia em tempo real antes de confirmar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpenseModalOpen(false)}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} noValidate className="p-6 overflow-y-auto space-y-6">
              {/* Basic Fields */}
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    O que foi comprado ou pago? *
                  </label>
                  <input
                    type="text"
                    value={expName}
                    onChange={(e) => setExpName(e.target.value)}
                    maxLength={120}
                    required
                    placeholder="Ex: Conta de internet, Supermercado, Hospedagem, Combustível..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                  />
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Categoria</label>
                  <select
                    value={expCategoryId}
                    onChange={(e) => setExpCategoryId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                  >
                    <option value="">Sem categoria</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Data da conta</label>
                  <input
                    type="date"
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                  />
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Valor unitário (R$)</label>
                  <input
                    type="text"
                    value={expUnitStr}
                    onChange={(e) => setExpUnitStr(e.target.value)}
                    placeholder="0,00"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm font-mono text-white focus:outline-none focus:border-zinc-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">Quantidade</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={expQtyStr}
                      onChange={(e) => setExpQtyStr(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm font-mono text-white focus:outline-none focus:border-zinc-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">Valor total</label>
                    <div className="px-3 py-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-sm font-mono font-semibold text-white tabular-nums">
                      {formatCentsBRL(computedTotalCents)}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">
                    Quem pagou esta conta na hora?
                  </label>
                  <select
                    value={expPayerId}
                    onChange={(e) => setExpPayerId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                  >
                    <option value="">
                      {division.organizerName || 'Organizador / Caixa do grupo'} (todos pagam para a divisão)
                    </option>
                    {participants.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} pagou do bolso (vai receber dos outros)
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Detalhes (opcional)</label>
                  <input
                    type="text"
                    value={expDesc}
                    onChange={(e) => setExpDesc(e.target.value)}
                    maxLength={500}
                    placeholder="Ex: Mercado da sexta à noite"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                  />
                </div>
              </div>

              {/* Rule Selection */}
              <div className="border-t border-zinc-800 pt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-white mb-1.5">
                    Como dividir este valor entre as pessoas?
                  </label>
                  <select
                    value={expRule}
                    onChange={(e) => handleRuleChange(e.target.value as RuleType)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-700 text-sm text-white focus:outline-none"
                  >
                    {RULE_OPTIONS.map((r) => (
                      <option key={r} value={r}>
                        {RULE_META[r].label}
                      </option>
                    ))}
                  </select>
                  <p className="text-xs text-zinc-400 mt-2">{RULE_META[expRule].description}</p>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Exemplo: {RULE_META[expRule].example}
                  </p>
                </div>

                {/* Inline Add Participant */}
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={inlinePartName}
                    onChange={(e) => setInlinePartName(e.target.value)}
                    placeholder="Adicionar participante rápido sem sair da despesa..."
                    className="flex-1 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white placeholder:text-zinc-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleInlineAddParticipant}
                    disabled={addingInlinePart || !inlinePartName.trim()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs text-white hover:bg-zinc-800 disabled:opacity-40"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Adicionar</span>
                  </button>
                </div>

                {/* Dynamic Rule Controls per Participant */}
                {activeParticipants.length === 0 ? (
                  <p className="text-xs text-zinc-400 bg-zinc-950 border border-zinc-800 rounded-lg p-3">
                    Nenhum participante ativo nesta divisão ainda. Use o campo acima para cadastrar.
                  </p>
                ) : (
                  <div className="bg-zinc-950 border border-zinc-800 rounded-lg divide-y divide-zinc-800/70 max-h-64 overflow-y-auto">
                    {activeParticipants.map((p) => {
                      const isExempt = Boolean(expExemptMap[p.id]);
                      const allocVal = expAllocations[p.id] ?? 0;
                      const previewShare = livePreviewCalc.sharesCents[p.id] ?? 0;

                      return (
                        <div
                          key={p.id}
                          className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {(expRule === 'selected' || expRule === 'collective') && (
                              <input
                                type="checkbox"
                                checked={allocVal > 0 && !isExempt}
                                onChange={(e) =>
                                  setExpAllocations((prev) => ({
                                    ...prev,
                                    [p.id]: e.target.checked ? 1 : 0,
                                  }))
                                }
                                className="w-4 h-4 accent-white"
                              />
                            )}
                            <span
                              className={`truncate font-medium ${
                                isExempt ? 'line-through text-zinc-500' : 'text-zinc-100'
                              }`}
                            >
                              {p.name}
                            </span>
                          </div>

                          <div className="flex items-center gap-3 shrink-0">
                            {(expRule === 'consumption' ||
                              expRule === 'quantity' ||
                              expRule === 'weighted') && (
                              <input
                                type="number"
                                min="0"
                                step="1"
                                disabled={isExempt}
                                value={allocVal}
                                onChange={(e) =>
                                  setExpAllocations((prev) => ({
                                    ...prev,
                                    [p.id]: Math.max(0, Number(e.target.value) || 0),
                                  }))
                                }
                                className="w-20 px-2 py-1 rounded bg-[#111113] border border-zinc-700 text-right font-mono text-white disabled:opacity-40"
                              />
                            )}

                            {expRule === 'percentage' && (
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="1"
                                  disabled={isExempt}
                                  value={allocVal}
                                  onChange={(e) =>
                                    setExpAllocations((prev) => ({
                                      ...prev,
                                      [p.id]: Math.max(0, Number(e.target.value) || 0),
                                    }))
                                  }
                                  className="w-20 px-2 py-1 rounded bg-[#111113] border border-zinc-700 text-right font-mono text-white disabled:opacity-40"
                                />
                                <span className="text-zinc-500">%</span>
                              </div>
                            )}

                            {expRule === 'custom' && (
                              <div className="flex items-center gap-1">
                                <span className="text-zinc-500">R$</span>
                                <input
                                  type="text"
                                  disabled={isExempt}
                                  value={(allocVal / 100).toFixed(2).replace('.', ',')}
                                  onChange={(e) =>
                                    setExpAllocations((prev) => ({
                                      ...prev,
                                      [p.id]: parseBRLToCents(e.target.value),
                                    }))
                                  }
                                  className="w-24 px-2 py-1 rounded bg-[#111113] border border-zinc-700 text-right font-mono text-white disabled:opacity-40"
                                />
                              </div>
                            )}

                            <button
                              type="button"
                              onClick={() =>
                                setExpExemptMap((prev) => ({
                                  ...prev,
                                  [p.id]: !prev[p.id],
                                }))
                              }
                              className={`px-2 py-1 rounded border text-[11px] transition-colors ${
                                isExempt
                                  ? 'border-zinc-500 bg-zinc-800 text-white'
                                  : 'border-zinc-800 text-zinc-400 hover:text-white'
                              }`}
                            >
                              {isExempt ? 'Isento' : 'Isentar'}
                            </button>

                            <span className="w-20 text-right font-mono text-white tabular-nums">
                              {formatCentsBRL(previewShare)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Live Calculation Preview Status */}
                <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    {livePreviewCalc.isValid ? (
                      <p className="text-zinc-200">{livePreviewCalc.explanation}</p>
                    ) : (
                      <p className="text-zinc-200 flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>{livePreviewCalc.validationMessage}</span>
                      </p>
                    )}
                  </div>
                  <div className="font-mono text-zinc-300 tabular-nums shrink-0">
                    Distribuído: {formatCentsBRL(livePreviewCalc.distributedCents)} /{' '}
                    {formatCentsBRL(computedTotalCents)}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Observações</label>
                <textarea
                  value={expNotes}
                  onChange={(e) => setExpNotes(e.target.value)}
                  maxLength={500}
                  rows={2}
                  className="w-full px-3.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white resize-none focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setExpenseModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-zinc-800 text-xs text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingExp}
                  className="px-5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50"
                >
                  {savingExp
                    ? 'Salvando...'
                    : editingExpense
                      ? 'Salvar alterações'
                      : 'Confirmar despesa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Category Manager Modal */}
      {catManagerOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
              <h3 className="text-base font-semibold text-white">Gerenciar categorias</h3>
              <button
                type="button"
                onClick={() => setCatManagerOpen(false)}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 overflow-y-auto">
              <form onSubmit={handleAddCategory} className="flex gap-2">
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  maxLength={60}
                  placeholder="Nova categoria personalizada..."
                  className="flex-1 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200"
                >
                  Criar
                </button>
              </form>

              <input
                type="text"
                value={catSearch}
                onChange={(e) => setCatSearch(e.target.value)}
                placeholder="Pesquisar categorias..."
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none"
              />

              <div className="divide-y divide-zinc-800/70 border border-zinc-800 rounded-lg">
                {categories
                  .filter((c) => c.name.toLowerCase().includes(catSearch.trim().toLowerCase()))
                  .map((cat, idx) => (
                    <div key={cat.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                      {editingCatId === cat.id ? (
                        <div className="flex-1 flex gap-2">
                          <input
                            type="text"
                            value={editingCatName}
                            onChange={(e) => setEditingCatName(e.target.value)}
                            maxLength={60}
                            className="flex-1 px-2.5 py-1 rounded bg-zinc-950 border border-zinc-700 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleRenameCategory(cat)}
                            className="px-2.5 py-1 rounded bg-white text-black text-xs font-semibold"
                          >
                            Salvar
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs font-medium text-zinc-200">{cat.name}</span>
                      )}

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveCategory(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 text-zinc-400 hover:text-white disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveCategory(idx, 1)}
                          disabled={idx === categories.length - 1}
                          className="p-1 text-zinc-400 hover:text-white disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingCatId(cat.id);
                            setEditingCatName(cat.name);
                          }}
                          className="p-1 text-zinc-400 hover:text-white"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(cat.id)}
                          className="p-1 text-zinc-400 hover:text-white"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CSV Import Expenses Modal */}
      {csvModalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
              <div>
                <h3 className="text-base font-semibold text-white">Prévia da importação de despesas</h3>
                <p className="text-xs text-zinc-400">
                  Colunas esperadas: Nome, Categoria, ValorUnitario, Quantidade, Total, Data, Descricao
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400">
                    <th className="py-2 pr-3">Despesa</th>
                    <th className="py-2 pr-3">Categoria</th>
                    <th className="py-2 pr-3 text-right">Total</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {csvRows.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2 pr-3 text-white">{row.name || '—'}</td>
                      <td className="py-2 pr-3 text-zinc-400">{row.categoryName}</td>
                      <td className="py-2 pr-3 text-right font-mono text-zinc-200 tabular-nums">
                        {formatCentsBRL(row.totalAmountCents)}
                      </td>
                      <td className="py-2 text-zinc-300">{row.valid ? 'Pronto' : row.error}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-6 py-4 border-t border-zinc-800 flex items-center justify-between">
              <span className="text-xs text-zinc-400">
                {csvRows.filter((r) => r.valid).length} despesa(s) válida(s)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCsvModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-zinc-800 text-xs text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmExpensesCsv}
                  disabled={importingCsv || csvRows.filter((r) => r.valid).length === 0}
                  className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50"
                >
                  {importingCsv ? 'Importando...' : 'Confirmar importação'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTargetExpense)}
        title="Excluir despesa"
        description={`Tem certeza que deseja excluir a despesa "${deleteTargetExpense?.name}"? Os valores individuais serão recalculados automaticamente.`}
        confirmLabel="Excluir despesa"
        destructive
        loading={deletingExp}
        onCancel={() => setDeleteTargetExpense(null)}
        onConfirm={handleConfirmDeleteExpense}
      />
    </div>
  );
}
