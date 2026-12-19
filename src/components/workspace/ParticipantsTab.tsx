import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckSquare,
  Copy,
  Download,
  Edit3,
  Eye,
  Plus,
  QrCode,
  Search,
  Share2,
  Square,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { formatCentsBRL, RULE_META } from '../../lib/calculations';
import { formatFriendlyError } from '../../lib/errorMessages';
import {
  exportParticipantsCsv,
  parseParticipantsCsvPreview,
  type ParsedCsvParticipant,
} from '../../lib/csvJsonPdf';
import {
  buildPixBrCode,
  detectPixKeyType,
  encodeShareablePixUrl,
  PIX_KEY_OPTIONS,
  PIX_KEY_TYPE_LABELS,
  resolvePixKeyType,
} from '../../lib/pix';
import { buildIndividualWhatsAppMessage, buildWhatsAppUrl } from '../../lib/whatsapp';
import {
  bulkSetParticipantsActive,
  createParticipant,
  createParticipantsBatch,
  deleteParticipantsBatch,
  updateParticipant,
} from '../../services/firestoreService';
import type { Division, DivisionSummary, Expense, Participant, Payment, PixKeyType } from '../../types';
import { ConfirmModal } from '../ConfirmModal';
import { useToast } from '../Toast';

interface ParticipantsTabProps {
  ownerId: string;
  division: Division;
  participants: Participant[];
  expenses: Expense[];
  payments: Payment[];
  summary: DivisionSummary;
  inspectedParticipantId: string | null;
  onSetInspectedParticipantId: (id: string | null) => void;
  onOpenPixModal: (participantId: string) => void;
  onQuickRecordPayment: (participantId: string) => void;
  externalCreateTrigger?: number;
}

export function ParticipantsTab({
  ownerId,
  division,
  participants,
  expenses,
  payments,
  summary,
  inspectedParticipantId,
  onSetInspectedParticipantId,
  onOpenPixModal,
  onQuickRecordPayment,
  externalCreateTrigger,
}: ParticipantsTabProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [sortAsc, setSortAsc] = useState(true);
  const [activeFilter, setActiveFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [visibleLimit, setVisibleLimit] = useState(30);

  // Add/Edit Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingParticipant, setEditingParticipant] = useState<Participant | null>(null);
  const [name, setName] = useState('');
  const [internalCode, setInternalCode] = useState('');
  const [phone, setPhone] = useState('');
  const [pixKeyType, setPixKeyType] = useState<PixKeyType>('auto');
  const [pixKey, setPixKey] = useState('');
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  // CSV Import Modal
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvRows, setCsvRows] = useState<ParsedCsvParticipant[]>([]);
  const [importingCsv, setImportingCsv] = useState(false);

  // Delete Confirmation
  const [deleteTargetIds, setDeleteTargetIds] = useState<string[] | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Sync external "+ Adicionar participante" trigger
  React.useEffect(() => {
    if (externalCreateTrigger && externalCreateTrigger > 0) {
      openCreateModal();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalCreateTrigger]);

  const openCreateModal = () => {
    setEditingParticipant(null);
    setName('');
    setInternalCode('');
    setPhone('');
    setPixKeyType('auto');
    setPixKey('');
    setNotes('');
    setActive(true);
    setFormOpen(true);
  };

  const openEditModal = (p: Participant) => {
    setEditingParticipant(p);
    setName(p.name);
    setInternalCode(p.internalCode);
    setPhone(p.phone);
    setPixKeyType(p.pixKeyType || 'auto');
    setPixKey(p.pixKey);
    setNotes(p.notes);
    setActive(p.active);
    setFormOpen(true);
  };

  const handleDuplicateParticipant = async (p: Participant) => {
    try {
      await createParticipant(ownerId, division.id, {
        name: `${p.name} (Cópia)`,
        internalCode: p.internalCode ? `${p.internalCode}-2` : '',
        phone: p.phone,
        pixKey: p.pixKey,
        pixKeyType: p.pixKeyType || 'auto',
        notes: p.notes,
        active: p.active,
      });
      showToast('Pessoa duplicada na lista.');
    } catch (err) {
      showToast(formatFriendlyError(err, 'duplicar esta pessoa'), 'error');
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      showToast('Digite o nome da pessoa antes de salvar.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingParticipant) {
        await updateParticipant(division.id, editingParticipant.id, {
          name: trimmed,
          internalCode,
          phone,
          pixKey: pixKeyType === 'none' ? '' : pixKey,
          pixKeyType,
          notes,
          active,
        });
        showToast('Dados da pessoa atualizados.');
      } else {
        await createParticipant(ownerId, division.id, {
          name: trimmed,
          internalCode,
          phone,
          pixKey: pixKeyType === 'none' ? '' : pixKey,
          pixKeyType,
          notes,
          active,
        });
        showToast('Pessoa adicionada à divisão.');
      }
      setFormOpen(false);
    } catch (err) {
      showToast(formatFriendlyError(err, 'salvar os dados desta pessoa'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return participants
      .filter((p) => {
        if (activeFilter === 'active' && !p.active) return false;
        if (activeFilter === 'inactive' && p.active) return false;
        if (q) {
          return (
            p.name.toLowerCase().includes(q) ||
            p.internalCode.toLowerCase().includes(q) ||
            p.phone.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .sort((a, b) =>
        sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)
      );
  }, [participants, search, activeFilter, sortAsc]);

  const visibleList = filtered.slice(0, visibleLimit);
  const selectedList = Object.keys(selectedIds).filter((id) => selectedIds[id]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleSelectAllVisible = () => {
    const allSelected = visibleList.length > 0 && visibleList.every((p) => selectedIds[p.id]);
    const next = { ...selectedIds };
    for (const p of visibleList) {
      next[p.id] = !allSelected;
    }
    setSelectedIds(next);
  };

  const handleBulkActive = async (targetActive: boolean) => {
    if (selectedList.length === 0) return;
    try {
      await bulkSetParticipantsActive(division.id, selectedList, targetActive);
      showToast(
        `${selectedList.length} pessoa(s) marcada(s) como ${
          targetActive ? 'participando' : 'pausada(s)'
        }.`
      );
      setSelectedIds({});
    } catch (err) {
      showToast(formatFriendlyError(err, 'atualizar as pessoas selecionadas'), 'error');
    }
  };

  const getDeleteConsequences = (ids: string[]): string[] => {
    const idSet = new Set(ids);
    const affectedExpenses = expenses.filter(
      (e) =>
        idSet.has(e.payerParticipantId) ||
        Object.keys(e.allocations || {}).some((pid) => idSet.has(pid))
    ).length;
    const affectedPayments = payments.filter(
      (pay) => idSet.has(pay.participantId) && pay.status === 'confirmed'
    ).length;
    const consequences: string[] = [];
    if (affectedExpenses > 0) {
      consequences.push(
        `${affectedExpenses} despesa(s) possuem associação com este(s) participante(s) e serão recalculadas.`
      );
    }
    if (affectedPayments > 0) {
      consequences.push(
        `${affectedPayments} pagamento(s) confirmado(s) ficarão sem vínculo ativo com o participante.`
      );
    }
    if (consequences.length === 0) {
      consequences.push('Nenhuma despesa ou pagamento associado será impactado.');
    }
    return consequences;
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetIds || deleteTargetIds.length === 0) return;
    setDeleting(true);
    try {
      await deleteParticipantsBatch(division.id, deleteTargetIds);
      showToast(`${deleteTargetIds.length} pessoa(s) removida(s).`);
      setDeleteTargetIds(null);
      setSelectedIds({});
      if (inspectedParticipantId && deleteTargetIds.includes(inspectedParticipantId)) {
        onSetInspectedParticipantId(null);
      }
    } catch (err) {
      showToast(formatFriendlyError(err, 'excluir as pessoas selecionadas'), 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const preview = parseParticipantsCsvPreview(text);
      setCsvRows(preview);
      setCsvModalOpen(true);
    } catch (err) {
      showToast(formatFriendlyError(err, 'ler o arquivo CSV'), 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleImportCsv = async () => {
    const validRows = csvRows.filter((r) => r.valid);
    if (validRows.length === 0) return;
    setImportingCsv(true);
    try {
      const count = await createParticipantsBatch(ownerId, division.id, validRows);
      showToast(`${count} pessoa(s) importada(s) do CSV.`);
      setCsvModalOpen(false);
      setCsvRows([]);
    } catch (err) {
      showToast(formatFriendlyError(err, 'importar as pessoas do CSV'), 'error');
    } finally {
      setImportingCsv(false);
    }
  };

  const inspectedSummary = inspectedParticipantId
    ? summary.participantSummaries[inspectedParticipantId] || null
    : null;
  const inspectedPayments = inspectedParticipantId
    ? payments.filter((p) => p.participantId === inspectedParticipantId)
    : [];

  const handleShareIndividualWhatsApp = (pSummary: NonNullable<typeof inspectedSummary>) => {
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

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-white">Pessoas nesta divisão</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Adicione quem participa do rateio. Clique no nome de qualquer pessoa para ver o resumo do que ela gastou, pagou ou vai receber.
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome ou telefone..."
              className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#111113] border border-zinc-800 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-zinc-600"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#111113] border border-zinc-800 rounded-lg">
            {(
              [
                { id: 'all', label: 'Todas' },
                { id: 'active', label: 'Participando' },
                { id: 'inactive', label: 'Pausadas' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveFilter(tab.id)}
                className={`px-2.5 py-1 rounded text-xs transition-colors ${
                  activeFilter === tab.id ? 'bg-white text-black font-medium' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSortAsc((s) => !s)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#111113] border border-zinc-800 text-xs text-zinc-300 hover:text-white transition-colors"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>{sortAsc ? 'A–Z' : 'Z–A'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-[#111113] text-xs text-zinc-200 hover:border-zinc-600 transition-colors cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Importar lista (CSV)</span>
            <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="hidden" />
          </label>

          <button
            type="button"
            onClick={() => {
              exportParticipantsCsv(division.name, participants, summary);
              showToast('CSV de pessoas exportado.');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-[#111113] text-xs text-zinc-200 hover:border-zinc-600 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar CSV</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Adicionar pessoa</span>
          </button>
        </div>
      </div>

      {/* Multi-select Bulk Actions */}
      {selectedList.length > 0 && (
        <div className="bg-[#141417] border border-zinc-700 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-white font-medium">
            {selectedList.length} participante(s) selecionado(s)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleBulkActive(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-zinc-700 text-xs text-zinc-200 hover:bg-zinc-800"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Ativar</span>
            </button>
            <button
              type="button"
              onClick={() => handleBulkActive(false)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-zinc-700 text-xs text-zinc-200 hover:bg-zinc-800"
            >
              <UserX className="w-3.5 h-3.5" />
              <span>Inativar</span>
            </button>
            <button
              type="button"
              onClick={() => setDeleteTargetIds(selectedList)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-white text-black text-xs font-semibold hover:bg-zinc-200"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Excluir selecionados</span>
            </button>
          </div>
        </div>
      )}

      {/* Participants Table */}
      {filtered.length === 0 ? (
        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-white">Nenhum participante encontrado</p>
          <p className="text-xs text-zinc-400">
            Cadastre participantes individualmente ou importe uma lista em CSV (suporta 100+
            integrantes).
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Adicionar participante</span>
          </button>
        </div>
      ) : (
        <div className="bg-[#111113] border border-zinc-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-800 text-xs text-zinc-400">
                  <th className="py-3 pl-4 pr-2 w-10">
                    <button
                      type="button"
                      onClick={toggleSelectAllVisible}
                      aria-label="Selecionar todos visíveis"
                      className="text-zinc-400 hover:text-white"
                    >
                      {visibleList.length > 0 && visibleList.every((p) => selectedIds[p.id]) ? (
                        <CheckSquare className="w-4 h-4 text-white" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </th>
                  <th className="py-3 px-3 font-medium">Pessoa</th>
                  <th className="py-3 px-3 font-medium hidden sm:table-cell">Situação</th>
                  <th className="py-3 px-3 font-medium text-right">Parte nas contas</th>
                  <th className="py-3 px-3 font-medium text-right hidden md:table-cell">Já pagou</th>
                  <th className="py-3 px-3 font-medium text-right">Falta pagar / Receber</th>
                  <th className="py-3 pl-3 pr-4 font-medium text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70 text-sm">
                {visibleList.map((p) => {
                  const s = summary.participantSummaries[p.id];
                  return (
                    <tr key={p.id} className="hover:bg-zinc-900/40 transition-colors">
                      <td className="py-3 pl-4 pr-2">
                        <button
                          type="button"
                          onClick={() => toggleSelect(p.id)}
                          aria-label={`Selecionar ${p.name}`}
                          className="text-zinc-400 hover:text-white"
                        >
                          {selectedIds[p.id] ? (
                            <CheckSquare className="w-4 h-4 text-white" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-3">
                        <button
                          type="button"
                          onClick={() => onSetInspectedParticipantId(p.id)}
                          className="text-left group"
                        >
                          <p className="font-medium text-white group-hover:underline">
                            {p.name}
                          </p>
                          <p className="text-xs text-zinc-500">
                            {(() => {
                              const resolvedPix = p.pixKey
                                ? resolvePixKeyType(p.pixKey, p.pixKeyType)
                                : null;
                              const pixInfo = p.pixKey
                                ? resolvedPix
                                  ? `Pix (${PIX_KEY_TYPE_LABELS[resolvedPix]})`
                                  : 'Pix'
                                : '';
                              return (
                                [p.internalCode, p.phone, pixInfo].filter(Boolean).join(' · ') ||
                                'Clique para ver o extrato'
                              );
                            })()}
                          </p>
                        </button>
                      </td>
                      <td className="py-3 px-3 hidden sm:table-cell text-xs text-zinc-400">
                        {p.active ? 'Participa' : 'Pausado'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-zinc-200 tabular-nums">
                        {formatCentsBRL(s?.assignedCents ?? 0)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-zinc-400 tabular-nums hidden md:table-cell">
                        {formatCentsBRL(s?.paidCents ?? 0)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-white tabular-nums">
                        {s && s.creditCents > 0
                          ? `Vai receber +${formatCentsBRL(s.creditCents)}`
                          : (s?.pendingCents ?? 0) > 0
                            ? `Falta ${formatCentsBRL(s?.pendingCents ?? 0)}`
                            : (s?.assignedCents ?? 0) > 0
                              ? 'Tudo pago'
                              : formatCentsBRL(0)}
                      </td>
                      <td className="py-3 pl-3 pr-4">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => onSetInspectedParticipantId(p.id)}
                            title="Ver detalhamento"
                            className="p-1.5 rounded border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            title="Editar"
                            className="p-1.5 rounded border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDuplicateParticipant(p)}
                            title="Duplicar"
                            className="p-1.5 rounded border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTargetIds([p.id])}
                            title="Excluir"
                            className="p-1.5 rounded border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {filtered.length > visibleLimit && (
            <div className="p-3 border-t border-zinc-800 text-center">
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 50)}
                className="text-xs text-zinc-300 hover:text-white px-4 py-1.5 rounded-lg border border-zinc-800"
              >
                Carregar mais ({filtered.length - visibleLimit} restantes)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Add / Edit Participant Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
              <h3 className="text-base font-semibold text-white">
                {editingParticipant ? 'Editar participante' : 'Novo participante'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Nome *</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={100}
                  required
                  placeholder="Nome completo"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Código interno</label>
                  <input
                    type="text"
                    value={internalCode}
                    onChange={(e) => setInternalCode(e.target.value)}
                    maxLength={40}
                    placeholder="Opcional"
                    className="w-full px-3.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Telefone / WhatsApp</label>
                  <input
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    maxLength={30}
                    placeholder="(11) 99999-9999"
                    className="w-full px-3.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">Tipo de chave Pix</label>
                  <select
                    value={pixKeyType}
                    onChange={(e) => setPixKeyType(e.target.value as PixKeyType)}
                    className="w-full px-3.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                  >
                    {PIX_KEY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1.5">
                    Chave Pix desta pessoa (opcional)
                  </label>
                  <input
                    type="text"
                    value={pixKey}
                    onChange={(e) => setPixKey(e.target.value)}
                    maxLength={140}
                    disabled={pixKeyType === 'none'}
                    placeholder={
                      pixKeyType === 'none'
                        ? 'Sem chave Pix'
                        : pixKeyType === 'auto'
                          ? 'CPF, CNPJ, e-mail, telefone ou chave aleatória'
                          : 'Para pagar de volta se ela adiantar algo'
                    }
                    className="w-full px-3.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 disabled:opacity-40"
                  />
                  {pixKeyType === 'auto' && pixKey.trim() && (
                    <p className="text-[11px] text-zinc-400 mt-1">
                      {(() => {
                        const detected = detectPixKeyType(pixKey);
                        return detected
                          ? `Tipo detectado: ${PIX_KEY_TYPE_LABELS[detected]}`
                          : 'Formato ainda não reconhecido';
                      })()}
                    </p>
                  )}
                </div>
              </div>
              <p className="text-[11px] text-zinc-500 -mt-2">
                Preencha a chave Pix se esta pessoa puder pagar contas do bolso para receber dos outros depois.
              </p>

              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Observações</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={500}
                  rows={2}
                  placeholder="Ex: casal, divide tudo, não bebe..."
                  className="w-full px-3.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 resize-none focus:outline-none focus:border-zinc-500"
                />
              </div>

              <label className="flex items-center gap-2.5 text-sm text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="w-4 h-4 accent-white"
                />
                <span>Participa normalmente das próximas contas</span>
              </label>

              <div className="flex justify-end gap-3 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 rounded-lg border border-zinc-800 text-xs text-zinc-300"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50"
                >
                  {saving ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CSV Preview Modal */}
      {csvModalOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
              <div>
                <h3 className="text-base font-semibold text-white">Prévia da importação CSV</h3>
                <p className="text-xs text-zinc-400">
                  Colunas esperadas: Nome, Codigo, Telefone, ChavePix, Observacoes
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
              {csvRows.length === 0 ? (
                <p className="text-sm text-zinc-400">Nenhuma linha encontrada no arquivo.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-800 text-zinc-400">
                      <th className="py-2 pr-3">Nome</th>
                      <th className="py-2 pr-3">Código</th>
                      <th className="py-2 pr-3">Telefone</th>
                      <th className="py-2">Validação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/70">
                    {csvRows.map((row, idx) => (
                      <tr key={idx}>
                        <td className="py-2 pr-3 text-white">{row.name || '—'}</td>
                        <td className="py-2 pr-3 text-zinc-400">{row.internalCode || '—'}</td>
                        <td className="py-2 pr-3 text-zinc-400">{row.phone || '—'}</td>
                        <td className="py-2 text-zinc-300">
                          {row.valid ? 'Pronto' : row.error || 'Inválido'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="px-6 py-4 border-t border-zinc-800 flex items-center justify-between">
              <span className="text-xs text-zinc-400">
                {csvRows.filter((r) => r.valid).length} registro(s) válido(s)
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
                  onClick={handleImportCsv}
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

      {/* Individual Participant Inspection Modal */}
      {inspectedSummary && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
              <div>
                <h3 className="text-base font-semibold text-white">
                  {inspectedSummary.participant.name}
                </h3>
                <p className="text-xs text-zinc-400">
                  Extrato individual · {division.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSetInspectedParticipantId(null)}
                className="text-zinc-500 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {/* Visual Summary */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3.5">
                  <p className="text-xs text-zinc-400">Sua parte nas contas</p>
                  <p className="text-base sm:text-lg font-bold font-mono text-white tabular-nums mt-0.5">
                    {formatCentsBRL(inspectedSummary.grossPayableCents)}
                  </p>
                </div>
                <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3.5">
                  <p className="text-xs text-zinc-400">Quanto já pagou</p>
                  <p className="text-base sm:text-lg font-bold font-mono text-white tabular-nums mt-0.5">
                    {formatCentsBRL(inspectedSummary.paidCents)}
                  </p>
                </div>
                <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-3.5">
                  <p className="text-xs text-zinc-400">
                    {inspectedSummary.creditCents > 0 ? 'Vai receber dos outros' : 'Ainda falta pagar'}
                  </p>
                  <p className="text-base sm:text-lg font-bold font-mono text-white tabular-nums mt-0.5">
                    {inspectedSummary.creditCents > 0
                      ? `+${formatCentsBRL(inspectedSummary.creditCents)}`
                      : formatCentsBRL(inspectedSummary.pendingCents)}
                  </p>
                </div>
              </div>

              {inspectedSummary.frontedCents > 0 && (
                <p className="text-xs text-zinc-300 bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-2.5">
                  Parte dela nas compras: {formatCentsBRL(inspectedSummary.assignedCents)} · Valor que
                  ela pagou do bolso na hora: {formatCentsBRL(inspectedSummary.frontedCents)}.
                </p>
              )}

              {inspectedSummary.participant.pixKey &&
                inspectedSummary.participant.pixKeyType !== 'none' && (
                  <div className="flex items-center justify-between gap-3 text-xs bg-zinc-950 border border-zinc-800 rounded-lg px-3.5 py-2.5">
                    <div className="min-w-0">
                      <span className="text-zinc-400">
                        Chave Pix (
                        {(() => {
                          const resolved = resolvePixKeyType(
                            inspectedSummary.participant.pixKey,
                            inspectedSummary.participant.pixKeyType
                          );
                          return resolved ? PIX_KEY_TYPE_LABELS[resolved] : 'Pix';
                        })()}
                        ):{' '}
                      </span>
                      <span className="font-mono text-zinc-200 break-all">
                        {inspectedSummary.participant.pixKey}
                      </span>
                    </div>
                  </div>
                )}

              {/* Actions */}
              <div className="flex flex-wrap gap-2">
                {inspectedSummary.pendingCents > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenPixModal(inspectedSummary.participant.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      <span>Cobrar via Pix</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickRecordPayment(inspectedSummary.participant.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800"
                    >
                      <span>Registrar pagamento</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => handleShareIndividualWhatsApp(inspectedSummary)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-200 hover:border-zinc-600"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Enviar WhatsApp</span>
                </button>
              </div>

              {/* Itemized Expense Breakdown */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-zinc-300">
                  Despesas atribuídas ({inspectedSummary.items.length})
                </h4>
                {inspectedSummary.items.length === 0 ? (
                  <p className="text-xs text-zinc-500">Nenhuma despesa atribuída.</p>
                ) : (
                  <div className="border border-zinc-800 rounded-lg divide-y divide-zinc-800/80">
                    {inspectedSummary.items.map((item) => (
                      <div
                        key={item.expenseId}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-medium text-white">{item.expenseName}</p>
                          <p className="text-zinc-500">
                            {item.categoryName} · {RULE_META[item.ruleType]?.shortLabel} · Pagador:{' '}
                            {item.payerName}
                          </p>
                        </div>
                        <span className="font-mono font-semibold text-white tabular-nums shrink-0">
                          {formatCentsBRL(item.shareCents)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Payment History */}
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-zinc-300">
                  Histórico de pagamentos ({inspectedPayments.length})
                </h4>
                {inspectedPayments.length === 0 ? (
                  <p className="text-xs text-zinc-500">Nenhum pagamento registrado ainda.</p>
                ) : (
                  <div className="border border-zinc-800 rounded-lg divide-y divide-zinc-800/80">
                    {inspectedPayments.map((pay) => (
                      <div
                        key={pay.id}
                        className="px-3.5 py-2.5 flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="text-zinc-200">
                            {pay.paymentDate} · {pay.method.toUpperCase()}
                            {pay.status === 'reversed' && ' (Estornado)'}
                          </p>
                          {pay.notes && <p className="text-zinc-500">{pay.notes}</p>}
                        </div>
                        <span
                          className={`font-mono tabular-nums ${
                            pay.status === 'reversed' ? 'line-through text-zinc-500' : 'text-white'
                          }`}
                        >
                          {formatCentsBRL(pay.amountCents)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete */}
      <ConfirmModal
        open={Boolean(deleteTargetIds)}
        title="Excluir participante(s)"
        description={`Tem certeza que deseja excluir ${deleteTargetIds?.length ?? 0} participante(s)?`}
        consequences={deleteTargetIds ? getDeleteConsequences(deleteTargetIds) : undefined}
        confirmLabel="Confirmar exclusão"
        destructive
        loading={deleting}
        onCancel={() => setDeleteTargetIds(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
