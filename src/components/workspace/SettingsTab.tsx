import React, { useEffect, useState } from 'react';
import { Archive, CheckCircle2, Copy, Download, FileDown, Printer, Trash2, Upload } from 'lucide-react';
import {
  exportDivisionJsonBackup,
  exportExpensesCsv,
  exportParticipantsCsv,
  exportPaymentsCsv,
  exportResultsCsv,
  validateBackupJson,
} from '../../lib/csvJsonPdf';
import {
  restoreDivisionSnapshots,
  updateDivisionMetadata,
  updateDivisionStatus,
} from '../../services/firestoreService';
import { detectPixKeyType, PIX_KEY_OPTIONS, PIX_KEY_TYPE_LABELS } from '../../lib/pix';
import { formatFriendlyError } from '../../lib/errorMessages';
import type {
  Category,
  Division,
  DivisionSnapshot,
  DivisionSummary,
  Expense,
  Participant,
  Payment,
  PixKeyType,
} from '../../types';
import { useToast } from '../Toast';

interface SettingsTabProps {
  ownerId: string;
  division: Division;
  participants: Participant[];
  categories: Category[];
  expenses: Expense[];
  payments: Payment[];
  summary: DivisionSummary;
  onRequestDuplicate: (snapshot: DivisionSnapshot) => void;
  onRequestDelete: (division: Division) => void;
  onDownloadPdf: () => void;
}

export function SettingsTab({
  ownerId,
  division,
  participants,
  categories,
  expenses,
  payments,
  summary,
  onRequestDuplicate,
  onRequestDelete,
  onDownloadPdf,
}: SettingsTabProps) {
  const { showToast } = useToast();
  const [name, setName] = useState(division.name);
  const [description, setDescription] = useState(division.description);
  const [eventDate, setEventDate] = useState(division.eventDate);
  const [organizerName, setOrganizerName] = useState(division.organizerName);
  const [mainCategory, setMainCategory] = useState(division.mainCategory);
  const [pixKeyType, setPixKeyType] = useState<PixKeyType>(division.pixKeyType);
  const [pixKey, setPixKey] = useState(division.pixKey);
  const [pixBeneficiary, setPixBeneficiary] = useState(division.pixBeneficiary);
  const [pixCity, setPixCity] = useState(division.pixCity || 'BRASIL');
  const [notes, setNotes] = useState(division.notes);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setName(division.name);
    setDescription(division.description);
    setEventDate(division.eventDate);
    setOrganizerName(division.organizerName);
    setMainCategory(division.mainCategory);
    setPixKeyType(division.pixKeyType);
    setPixKey(division.pixKey);
    setPixBeneficiary(division.pixBeneficiary);
    setPixCity(division.pixCity || 'BRASIL');
    setNotes(division.notes);
  }, [division]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      await updateDivisionMetadata(division.id, {
        name: name.trim(),
        description,
        eventDate,
        organizerName,
        mainCategory,
        pixKey,
        pixKeyType,
        pixBeneficiary,
        pixCity,
        notes,
      });
      showToast('Configurações da divisão atualizadas.');
    } catch (err) {
      showToast(formatFriendlyError(err, 'salvar as alterações da divisão'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (nextStatus: Division['status']) => {
    try {
      await updateDivisionStatus(division.id, nextStatus);
      showToast(
        nextStatus === 'completed'
          ? 'Divisão marcada como tudo pago.'
          : nextStatus === 'archived'
            ? 'Divisão arquivada.'
            : 'Divisão reaberta como ativa.'
      );
    } catch (err) {
      showToast(formatFriendlyError(err, 'atualizar o status da divisão'), 'error');
    }
  };

  const handleRestoreJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const validation = validateBackupJson(text);
      if (!validation.valid || !validation.data) {
        showToast(
          validation.error ||
            'Este arquivo não é um backup válido do Division X. Selecione um arquivo .json exportado pelo app.',
          'error'
        );
        return;
      }
      const count = await restoreDivisionSnapshots(ownerId, validation.data.divisions);
      showToast(`${count} divisão(ões) importada(s) do backup.`);
    } catch (err) {
      showToast(formatFriendlyError(err, 'importar o arquivo de backup JSON'), 'error');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Metadata & Pix Form */}
      <form
        onSubmit={handleSave}
        className="bg-[#111113] border border-zinc-800 rounded-xl p-6 space-y-5"
      >
        <div>
          <h2 className="text-sm font-semibold text-white">Dados e configuração Pix da divisão</h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Alterações na chave Pix refletem imediatamente nos QR Codes gerados.
          </p>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs text-zinc-300 mb-1.5">Nome da divisão *</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              required
              className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Data</label>
            <input
              type="date"
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Organizador</label>
            <input
              type="text"
              value={organizerName}
              onChange={(e) => setOrganizerName(e.target.value)}
              maxLength={100}
              className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Categoria principal</label>
            <input
              type="text"
              value={mainCategory}
              onChange={(e) => setMainCategory(e.target.value)}
              maxLength={80}
              className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Descrição</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={500}
              className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white"
            />
          </div>

          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Tipo de chave Pix</label>
            <select
              value={pixKeyType}
              onChange={(e) => setPixKeyType(e.target.value as PixKeyType)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white"
            >
              {PIX_KEY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Chave Pix de quem recebe</label>
            <input
              type="text"
              value={pixKey}
              onChange={(e) => setPixKey(e.target.value)}
              maxLength={140}
              disabled={pixKeyType === 'none'}
              placeholder={
                pixKeyType === 'auto'
                  ? 'CPF, CNPJ, e-mail, telefone ou chave aleatória'
                  : 'Informe a chave Pix de quem vai receber'
              }
              className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 disabled:opacity-40"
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
          <div className="sm:col-span-2">
            <label className="block text-xs text-zinc-400 mb-1.5">
              Nome de quem recebe o Pix (opcional)
            </label>
            <input
              type="text"
              value={pixBeneficiary}
              onChange={(e) => setPixBeneficiary(e.target.value)}
              maxLength={100}
              placeholder="Nome exibido no QR Code Pix"
              className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs text-zinc-400 mb-1.5">Observações</label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={1000}
              rows={2}
              className="w-full px-3.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white resize-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50"
          >
            {saving ? 'Salvando...' : 'Salvar configurações'}
          </button>
        </div>
      </form>

      {/* Export & Reports */}
      <section className="bg-[#111113] border border-zinc-800 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-white">Exportação, Backups e Relatório PDF</h3>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>Baixar PDF</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs text-white hover:bg-zinc-800"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportDivisionJsonBackup({ division, participants, categories, expenses, payments })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs text-white hover:bg-zinc-800"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Backup JSON da divisão</span>
          </button>
          <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-200 hover:border-zinc-600 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Importar JSON</span>
            <input type="file" accept=".json,application/json" onChange={handleRestoreJson} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() => exportParticipantsCsv(division.name, participants, summary)}
            className="px-3 py-2 rounded-lg border border-zinc-800 text-xs text-zinc-300 hover:text-white"
          >
            CSV Participantes
          </button>
          <button
            type="button"
            onClick={() => exportExpensesCsv(division.name, expenses, categories)}
            className="px-3 py-2 rounded-lg border border-zinc-800 text-xs text-zinc-300 hover:text-white"
          >
            CSV Despesas
          </button>
          <button
            type="button"
            onClick={() => exportResultsCsv(division.name, summary)}
            className="px-3 py-2 rounded-lg border border-zinc-800 text-xs text-zinc-300 hover:text-white"
          >
            CSV Resultados
          </button>
          <button
            type="button"
            onClick={() => exportPaymentsCsv(division.name, payments, participants)}
            className="px-3 py-2 rounded-lg border border-zinc-800 text-xs text-zinc-300 hover:text-white"
          >
            CSV Pagamentos
          </button>
        </div>
      </section>

      {/* Lifecycle Actions */}
      <section className="bg-[#111113] border border-zinc-800 rounded-xl p-6 space-y-4">
        <h3 className="text-sm font-semibold text-white">Gerenciamento da divisão</h3>
        <div className="flex flex-wrap gap-2.5">
          {division.status !== 'completed' ? (
            <button
              type="button"
              onClick={() => handleStatusChange('completed')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs text-white hover:bg-zinc-800"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Marcar como concluída</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => handleStatusChange('active')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs text-white hover:bg-zinc-800"
            >
              <span>Reabrir como ativa</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              onRequestDuplicate({ division, participants, categories, expenses, payments })
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-200 hover:border-zinc-600"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Duplicar divisão</span>
          </button>

          <button
            type="button"
            onClick={() =>
              handleStatusChange(division.status === 'archived' ? 'active' : 'archived')
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs text-zinc-200 hover:border-zinc-600"
          >
            <Archive className="w-3.5 h-3.5" />
            <span>{division.status === 'archived' ? 'Desarquivar' : 'Arquivar'}</span>
          </button>

          <button
            type="button"
            onClick={() => onRequestDelete(division)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 text-xs text-zinc-200 hover:bg-white hover:text-black transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Excluir divisão</span>
          </button>
        </div>
      </section>
    </div>
  );
}
