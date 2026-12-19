import React, { useEffect, useState } from 'react';
import { AlertCircle, Copy, X } from 'lucide-react';
import { translateAppError, type TranslatedError } from '../lib/errorMessages';
import { detectPixKeyType, PIX_KEY_OPTIONS, PIX_KEY_TYPE_LABELS } from '../lib/pix';
import type { Division, DivisionSnapshot, PixKeyType, UserProfile } from '../types';

interface DivisionModalProps {
  open: boolean;
  mode: 'create' | 'edit' | 'duplicate';
  initialDivision?: Division;
  sourceSnapshot?: DivisionSnapshot;
  userProfile?: UserProfile | null;
  onClose: () => void;
  onSubmitCreate: (payload: {
    name: string;
    description: string;
    eventDate: string;
    organizerName: string;
    mainCategory: string;
    pixKey: string;
    pixKeyType: PixKeyType;
    pixBeneficiary: string;
    pixCity: string;
    notes: string;
  }) => Promise<void>;
  onSubmitEdit: (
    divisionId: string,
    payload: {
      name: string;
      description: string;
      eventDate: string;
      organizerName: string;
      mainCategory: string;
      pixKey: string;
      pixKeyType: PixKeyType;
      pixBeneficiary: string;
      pixCity: string;
      notes: string;
    }
  ) => Promise<void>;
  onSubmitDuplicate: (
    source: DivisionSnapshot,
    options: {
      newName: string;
      copyParticipants: boolean;
      copyCategories: boolean;
      copyExpenses: boolean;
    }
  ) => Promise<void>;
}

export function DivisionModal({
  open,
  mode,
  initialDivision,
  sourceSnapshot,
  userProfile,
  onClose,
  onSubmitCreate,
  onSubmitEdit,
  onSubmitDuplicate,
}: DivisionModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [organizerName, setOrganizerName] = useState('');
  const [mainCategory, setMainCategory] = useState('');
  const [pixKeyType, setPixKeyType] = useState<PixKeyType>('none');
  const [pixKey, setPixKey] = useState('');
  const [pixBeneficiary, setPixBeneficiary] = useState('');
  const [pixCity, setPixCity] = useState('BRASIL');
  const [notes, setNotes] = useState('');

  // Duplicate toggles
  const [copyParticipants, setCopyParticipants] = useState(true);
  const [copyCategories, setCopyCategories] = useState(true);
  const [copyExpenses, setCopyExpenses] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<TranslatedError | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (mode === 'edit' && initialDivision) {
      setName(initialDivision.name);
      setDescription(initialDivision.description);
      setEventDate(initialDivision.eventDate);
      setOrganizerName(initialDivision.organizerName);
      setMainCategory(initialDivision.mainCategory);
      setPixKeyType(initialDivision.pixKeyType || 'auto');
      setPixKey(initialDivision.pixKey);
      setPixBeneficiary(initialDivision.pixBeneficiary);
      setPixCity(initialDivision.pixCity || 'BRASIL');
      setNotes(initialDivision.notes);
    } else if (mode === 'duplicate' && sourceSnapshot) {
      setName(`${sourceSnapshot.division.name} (Cópia)`);
      setCopyParticipants(true);
      setCopyCategories(true);
      setCopyExpenses(false);
    } else {
      setName('');
      setDescription('');
      setEventDate(new Date().toISOString().slice(0, 10));
      setOrganizerName(userProfile?.displayName || '');
      setMainCategory('');
      setPixKeyType(
        userProfile?.defaultPixKeyType && userProfile.defaultPixKeyType !== 'none'
          ? userProfile.defaultPixKeyType
          : 'auto'
      );
      setPixKey(userProfile?.defaultPixKey || '');
      setPixBeneficiary(userProfile?.defaultPixBeneficiary || userProfile?.displayName || '');
      setPixCity(userProfile?.defaultPixCity || 'BRASIL');
      setNotes('');
    }
  }, [open, mode, initialDivision, sourceSnapshot, userProfile]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError({
        title: 'Falta o nome da divisão',
        description: 'Você precisa dar um nome para identificar esta divisão.',
        actionHint: 'Digite um nome (ex: Viagem na Praia ou Contas da Casa) e tente salvar.',
        fullMessage: 'Digite um nome para identificar esta divisão.',
      });
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (mode === 'duplicate' && sourceSnapshot) {
        await onSubmitDuplicate(sourceSnapshot, {
          newName: trimmedName,
          copyParticipants,
          copyCategories,
          copyExpenses,
        });
      } else if (mode === 'edit' && initialDivision) {
        await onSubmitEdit(initialDivision.id, {
          name: trimmedName,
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
      } else {
        await onSubmitCreate({
          name: trimmedName,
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
      }
      onClose();
    } catch (err) {
      setError(
        translateAppError(
          err,
          mode === 'duplicate'
            ? 'duplicar a divisão'
            : mode === 'edit'
              ? 'atualizar a divisão'
              : 'criar a divisão'
        )
      );
    } finally {
      setSubmitting(false);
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
            <h2 className="text-base font-semibold text-white">
              {mode === 'create' && 'Nova divisão'}
              {mode === 'edit' && 'Editar divisão'}
              {mode === 'duplicate' && 'Duplicar divisão'}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {mode === 'duplicate'
                ? 'Reaproveite a estrutura sem copiar pagamentos já realizados.'
                : 'Apenas o nome é obrigatório; os demais campos podem ser ajustados depois.'}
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

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
          {mode === 'duplicate' && sourceSnapshot ? (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Nome da nova divisão *
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={120}
                  placeholder="Ex: Viagem de Fim de Ano"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                  required
                />
              </div>

              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-4 space-y-3">
                <p className="text-xs font-medium text-zinc-300">
                  O que deseja reaproveitar de “{sourceSnapshot.division.name}”?
                </p>

                <label className="flex items-center gap-3 text-sm text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={copyParticipants}
                    onChange={(e) => setCopyParticipants(e.target.checked)}
                    className="w-4 h-4 accent-white rounded"
                  />
                  <span>
                    Participantes ({sourceSnapshot.participants.length} cadastrado(s))
                  </span>
                </label>

                <label className="flex items-center gap-3 text-sm text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={copyCategories}
                    onChange={(e) => setCopyCategories(e.target.checked)}
                    className="w-4 h-4 accent-white rounded"
                  />
                  <span>
                    Categorias ({sourceSnapshot.categories.length} configurada(s))
                  </span>
                </label>

                <label className="flex items-center gap-3 text-sm text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={copyExpenses}
                    onChange={(e) => setCopyExpenses(e.target.checked)}
                    className="w-4 h-4 accent-white rounded"
                  />
                  <span>
                    Despesas e regras ({sourceSnapshot.expenses.length} item(ns))
                  </span>
                </label>

                <p className="text-xs text-zinc-500 pt-1 border-t border-zinc-900">
                  Por segurança financeira, pagamentos registrados nunca são copiados automaticamente.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Nome da divisão *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={120}
                    placeholder="Ex: Despesas da República, Viagem Ubatuba, Jantar Sexta..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Data do evento ou referência
                  </label>
                  <input
                    type="date"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Organizador / Responsável
                  </label>
                  <input
                    type="text"
                    value={organizerName}
                    onChange={(e) => setOrganizerName(e.target.value)}
                    maxLength={100}
                    placeholder="Nome do responsável"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Finalidade / Categoria principal (opcional)
                  </label>
                  <input
                    type="text"
                    value={mainCategory}
                    onChange={(e) => setMainCategory(e.target.value)}
                    maxLength={80}
                    placeholder="Ex: Moradia, Viagem, Trabalho, Restaurante..."
                    className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Descrição curta
                  </label>
                  <input
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={500}
                    placeholder="Contexto breve da divisão"
                    className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                  />
                </div>
              </div>

              <div className="border-t border-zinc-800 pt-4 space-y-4">
                <div>
                  <p className="text-xs font-medium text-zinc-200">
                    Chave Pix de quem vai receber o dinheiro (opcional)
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Preencha se você quiser gerar QR Code e código Pix Copia e Cola para cobrar o pessoal.
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1.5">Tipo de chave Pix</label>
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
                    <label className="block text-xs text-zinc-400 mb-1.5">Chave Pix</label>
                    <input
                      type="text"
                      value={pixKey}
                      onChange={(e) => setPixKey(e.target.value)}
                      maxLength={140}
                      disabled={pixKeyType === 'none'}
                      placeholder={
                        pixKeyType === 'none'
                          ? 'Selecione um tipo ao lado'
                          : pixKeyType === 'auto'
                            ? 'CPF, CNPJ, e-mail, telefone ou chave aleatória'
                            : 'Informe a chave Pix de quem vai receber'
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
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">Observações</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={1000}
                  rows={2}
                  placeholder="Regras combinadas, prazos de pagamento ou notas gerais..."
                  className="w-full px-3.5 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500 resize-none"
                />
              </div>
            </>
          )}

          {error && (
            <div className="bg-zinc-900 border border-zinc-700 rounded-lg p-3.5 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <AlertCircle className="w-4 h-4 text-zinc-200 shrink-0" />
                <span>{error.title}</span>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">{error.description}</p>
              <p className="text-xs text-zinc-400 leading-relaxed">
                <span className="font-medium text-zinc-200">O que fazer: </span>
                {error.actionHint}
              </p>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-zinc-800 text-sm text-zinc-300 hover:text-white hover:border-zinc-700 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-white text-black text-sm font-semibold hover:bg-zinc-200 transition-colors disabled:opacity-50"
            >
              {mode === 'duplicate' && <Copy className="w-4 h-4" />}
              <span>
                {submitting
                  ? 'Salvando...'
                  : mode === 'create'
                    ? 'Criar divisão'
                    : mode === 'edit'
                      ? 'Salvar alterações'
                      : 'Duplicar agora'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
