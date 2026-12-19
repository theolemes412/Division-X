import React, { useEffect, useState } from 'react';
import { Download, Upload, X } from 'lucide-react';
import {
  exportAllDivisionsJsonBackup,
  validateBackupJson,
  type DivisionXBackupPayload,
} from '../lib/csvJsonPdf';
import {
  fetchAllDivisionsAndSnapshots,
  restoreDivisionSnapshots,
  updateUserProfile,
} from '../services/firestoreService';
import { detectPixKeyType, PIX_KEY_OPTIONS, PIX_KEY_TYPE_LABELS } from '../lib/pix';
import { formatFriendlyError } from '../lib/errorMessages';
import type { PixKeyType, UserProfile } from '../types';
import { useToast } from './Toast';

interface GlobalSettingsModalProps {
  open: boolean;
  userProfile: UserProfile | null;
  uid: string;
  onClose: () => void;
  onProfileUpdated: (profile: UserProfile) => void;
  onDataRestored: () => void;
}

export function GlobalSettingsModal({
  open,
  userProfile,
  uid,
  onClose,
  onProfileUpdated,
  onDataRestored,
}: GlobalSettingsModalProps) {
  const { showToast } = useToast();
  const [displayName, setDisplayName] = useState('');
  const [pixKeyType, setPixKeyType] = useState<PixKeyType>('none');
  const [pixKey, setPixKey] = useState('');
  const [pixBeneficiary, setPixBeneficiary] = useState('');
  const [pixCity, setPixCity] = useState('BRASIL');
  const [saving, setSaving] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [restorePreview, setRestorePreview] = useState<DivisionXBackupPayload | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (!open || !userProfile) return;
    setDisplayName(userProfile.displayName || '');
    setPixKeyType(
      userProfile.defaultPixKeyType && userProfile.defaultPixKeyType !== 'none'
        ? userProfile.defaultPixKeyType
        : 'auto'
    );
    setPixKey(userProfile.defaultPixKey || '');
    setPixBeneficiary(userProfile.defaultPixBeneficiary || '');
    setPixCity(userProfile.defaultPixCity || 'BRASIL');
    setRestorePreview(null);
    setRestoreError(null);
  }, [open, userProfile]);

  if (!open || !userProfile) return null;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const patch = {
        displayName: displayName.trim() || userProfile.displayName,
        email: userProfile.email,
        defaultPixKey: pixKey.trim(),
        defaultPixKeyType: pixKeyType,
        defaultPixBeneficiary: pixBeneficiary.trim(),
        defaultPixCity: pixCity.trim() || 'BRASIL',
      };
      await updateUserProfile(uid, patch);
      onProfileUpdated({ ...userProfile, ...patch });
      showToast('Preferências padrão salvas.');
    } catch (err) {
      showToast(formatFriendlyError(err, 'salvar suas configurações'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleExportAll = async () => {
    setExporting(true);
    try {
      const snaps = await fetchAllDivisionsAndSnapshots(uid);
      exportAllDivisionsJsonBackup(snaps);
      showToast(`Backup completo exportado (${snaps.length} divisões).`);
    } catch (err) {
      showToast(formatFriendlyError(err, 'exportar o backup completo'), 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleBackupFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRestoreError(null);
    setRestorePreview(null);
    try {
      const text = await file.text();
      const validation = validateBackupJson(text);
      if (!validation.valid || !validation.data) {
        setRestoreError(
          validation.error ||
            'Este arquivo não é um backup válido do Division X. Selecione o arquivo .json exportado pelo app.'
        );
        return;
      }
      setRestorePreview(validation.data);
    } catch (err) {
      setRestoreError(formatFriendlyError(err, 'ler o arquivo de backup'));
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview) return;
    setRestoring(true);
    try {
      const count = await restoreDivisionSnapshots(uid, restorePreview.divisions);
      showToast(`${count} divisão(ões) restaurada(s) com sucesso.`);
      setRestorePreview(null);
      onDataRestored();
    } catch (err) {
      showToast(formatFriendlyError(err, 'restaurar o backup'), 'error');
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-2xl bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
          <div>
            <h2 className="text-base font-semibold text-white">Configurações & Backup Global</h2>
            <p className="text-xs text-zinc-400 mt-0.5">{userProfile.email}</p>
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

        <div className="p-6 overflow-y-auto space-y-6">
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Seus dados padrão para novas divisões</h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Esses dados serão preenchidos automaticamente quando você criar uma nova divisão.
              </p>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Seu nome</label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  maxLength={100}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Tipo de chave Pix padrão</label>
                <select
                  value={pixKeyType}
                  onChange={(e) => setPixKeyType(e.target.value as PixKeyType)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                >
                  {PIX_KEY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Sua chave Pix padrão</label>
                <input
                  type="text"
                  value={pixKey}
                  onChange={(e) => setPixKey(e.target.value)}
                  maxLength={140}
                  disabled={pixKeyType === 'none'}
                  placeholder={
                    pixKeyType === 'auto'
                      ? 'CPF, CNPJ, e-mail, telefone ou chave aleatória'
                      : 'Chave padrão para receber dos outros'
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 disabled:opacity-40"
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
                  className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-white text-black text-sm font-semibold hover:bg-zinc-200 transition-colors disabled:opacity-50"
              >
                {saving ? 'Salvando...' : 'Salvar preferências'}
              </button>
            </div>
          </form>

          <div className="border-t border-zinc-800 pt-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">Backup & Restauração (JSON)</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Exporte todas as suas divisões, participantes, despesas e pagamentos em um arquivo
              JSON ou restaure um backup validado para sua conta.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleExportAll}
                disabled={exporting}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-sm text-white hover:bg-zinc-800 transition-colors disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>{exporting ? 'Gerando...' : 'Exportar backup completo (.json)'}</span>
              </button>

              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-sm text-zinc-200 hover:border-zinc-600 transition-colors cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>Importar backup (.json)</span>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={handleBackupFileChange}
                  className="hidden"
                />
              </label>
            </div>

            {restoreError && (
              <p className="text-xs text-zinc-300 bg-zinc-900 border border-zinc-700 rounded-lg px-3.5 py-2.5">
                {restoreError}
              </p>
            )}

            {restorePreview && (
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-white">
                    Prévia do backup ({restorePreview.divisions.length} divisão(ões))
                  </span>
                  <span className="text-xs text-zinc-500 font-mono">
                    {restorePreview.exportedAt.slice(0, 10)}
                  </span>
                </div>
                <ul className="space-y-1 text-xs text-zinc-300 max-h-32 overflow-y-auto">
                  {restorePreview.divisions.map((snap, i) => (
                    <li key={i} className="flex items-center justify-between py-1 border-b border-zinc-900 last:border-0">
                      <span className="truncate pr-3">{snap.division.name}</span>
                      <span className="text-zinc-500 font-mono shrink-0">
                        {snap.participants.length} p · {snap.expenses.length} d
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setRestorePreview(null)}
                    className="px-3 py-1.5 rounded-md border border-zinc-800 text-xs text-zinc-400 hover:text-white"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmRestore}
                    disabled={restoring}
                    className="px-4 py-1.5 rounded-md bg-white text-black text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50"
                  >
                    {restoring ? 'Restaurando...' : 'Confirmar restauração'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
