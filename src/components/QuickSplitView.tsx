import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  FileDown,
  Info,
  Link2,
  Minus,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { formatCentsBRL, formatCentsPlain, parseBRLToCents } from '../lib/calculations';
import { formatFriendlyError } from '../lib/errorMessages';
import { downloadQuickSplitPdf } from '../lib/pdfExport';
import {
  buildPixBrCode,
  detectPixKeyType,
  encodeShareablePixUrl,
  generatePixQrDataUrl,
  PIX_KEY_OPTIONS,
  PIX_KEY_TYPE_LABELS,
  resolvePixKeyType,
} from '../lib/pix';
import {
  buildQuickSplitGeneralWhatsAppMessage,
  buildQuickSplitIndividualWhatsAppMessage,
  calculateQuickSplit,
  createEmptyQuickSplitState,
  createInitialQuickSplitPreset,
  getNextGroupCode,
  QUICK_SPLIT_STORAGE_KEY,
  type QuickExpense,
  type QuickGroup,
} from '../lib/quickSplit';
import { buildWhatsAppUrl } from '../lib/whatsapp';
import type { PixKeyType, UserProfile } from '../types';
import { useToast } from './Toast';

interface QuickSplitViewProps {
  userProfile?: UserProfile | null;
  isAuthenticated: boolean;
  onBack?: () => void;
  onRequestSignIn?: () => void;
}

interface GeneratedQrItem {
  id: string;
  title: string;
  subtitle: string;
  groupId: string;
  groupName: string;
  amountCents: number;
  brCode: string;
  qrDataUrl: string;
  shareUrl: string;
  expensesForGroup: Array<{ expenseName: string; perPersonExactCents: number }>;
}

const QUICK_PIX_STORAGE_KEY = 'divisionx_quick_split_pix_v1';

export function QuickSplitView({
  userProfile,
  isAuthenticated,
  onBack,
  onRequestSignIn,
}: QuickSplitViewProps) {
  const { showToast } = useToast();

  // Load saved quick split state or default Churrasco example
  const [title, setTitle] = useState<string>(() => {
    try {
      const raw = localStorage.getItem(QUICK_SPLIT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { title?: string };
        if (typeof parsed.title === 'string') return parsed.title;
      }
    } catch {
      // ignore storage failure
    }
    return createInitialQuickSplitPreset().title;
  });

  const [groups, setGroups] = useState<QuickGroup[]>(() => {
    try {
      const raw = localStorage.getItem(QUICK_SPLIT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { groups?: QuickGroup[] };
        if (Array.isArray(parsed.groups) && parsed.groups.length > 0) return parsed.groups;
      }
    } catch {
      // ignore
    }
    return createInitialQuickSplitPreset().groups;
  });

  const [expenses, setExpenses] = useState<QuickExpense[]>(() => {
    try {
      const raw = localStorage.getItem(QUICK_SPLIT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { expenses?: QuickExpense[] };
        if (Array.isArray(parsed.expenses) && parsed.expenses.length > 0) return parsed.expenses;
      }
    } catch {
      // ignore
    }
    return createInitialQuickSplitPreset().expenses;
  });

  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const exp of expenses) {
      map[exp.id] = formatCentsPlain(exp.amountCents);
    }
    return map;
  });

  // Pix configuration (simple: key + auto/type + beneficiary name)
  const [pixKeyType, setPixKeyType] = useState<PixKeyType>(() => {
    if (userProfile?.defaultPixKeyType && userProfile.defaultPixKeyType !== 'none') {
      return userProfile.defaultPixKeyType;
    }
    try {
      const raw = localStorage.getItem(QUICK_PIX_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { pixKeyType?: PixKeyType };
        if (parsed.pixKeyType && parsed.pixKeyType !== 'none') return parsed.pixKeyType;
      }
    } catch {
      // ignore
    }
    return 'auto';
  });

  const [pixKey, setPixKey] = useState<string>(() => {
    if (userProfile?.defaultPixKey) return userProfile.defaultPixKey;
    try {
      const raw = localStorage.getItem(QUICK_PIX_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { pixKey?: string };
        if (typeof parsed.pixKey === 'string') return parsed.pixKey;
      }
    } catch {
      // ignore
    }
    return '';
  });

  const [beneficiaryName, setBeneficiaryName] = useState<string>(() => {
    if (userProfile?.defaultPixBeneficiary || userProfile?.displayName) {
      return userProfile.defaultPixBeneficiary || userProfile.displayName;
    }
    try {
      const raw = localStorage.getItem(QUICK_PIX_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { beneficiaryName?: string };
        if (typeof parsed.beneficiaryName === 'string') return parsed.beneficiaryName;
      }
    } catch {
      // ignore
    }
    return '';
  });

  // Sync userProfile Pix defaults if profile arrives async and local key is empty
  useEffect(() => {
    if (!userProfile) return;
    setPixKey((prev) => prev || userProfile.defaultPixKey || '');
    setBeneficiaryName(
      (prev) => prev || userProfile.defaultPixBeneficiary || userProfile.displayName || ''
    );
    if (userProfile.defaultPixKeyType && userProfile.defaultPixKeyType !== 'none') {
      setPixKeyType((prev) => (prev === 'auto' ? userProfile.defaultPixKeyType : prev));
    }
  }, [userProfile]);

  // Persist quick split state in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(QUICK_SPLIT_STORAGE_KEY, JSON.stringify({ title, groups, expenses }));
    } catch {
      // ignore
    }
  }, [title, groups, expenses]);

  useEffect(() => {
    try {
      localStorage.setItem(
        QUICK_PIX_STORAGE_KEY,
        JSON.stringify({ pixKey, pixKeyType, beneficiaryName })
      );
    } catch {
      // ignore
    }
  }, [pixKey, pixKeyType, beneficiaryName]);

  // Multi-QR state
  const [qrMode, setQrMode] = useState<'group' | 'individual'>('group');
  const [personNames, setPersonNames] = useState<Record<string, string>>({});
  const [paidSlots, setPaidSlots] = useState<Record<string, boolean>>({});
  const [generatedQrs, setGeneratedQrs] = useState<GeneratedQrItem[]>([]);
  const [pixError, setPixError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedGeneral, setCopiedGeneral] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const result = useMemo(() => calculateQuickSplit(groups, expenses), [groups, expenses]);

  // Real-time QR regeneration whenever Pix data, mode, groups, expenses, or custom names change
  useEffect(() => {
    let cancelled = false;
    const trimmedKey = pixKey.trim();
    const effectiveBeneficiary = beneficiaryName.trim() || 'Recebedor Division X';

    if (!trimmedKey || pixKeyType === 'none') {
      setGeneratedQrs([]);
      setPixError(null);
      return;
    }

    const targets: Array<{
      id: string;
      title: string;
      subtitle: string;
      groupId: string;
      groupName: string;
      amountCents: number;
      txid: string;
      payerName?: string;
      expensesForGroup: Array<{ expenseName: string; perPersonExactCents: number }>;
    }> = [];

    if (qrMode === 'group') {
      result.groupResults.forEach((gr, idx) => {
        if (gr.group.count <= 0 || gr.perPersonMaxCents <= 0) return;
        const chargeAmount = gr.hasRoundingDiff ? gr.perPersonMaxCents : gr.perPersonMaxCents;
        targets.push({
          id: `grp-${gr.group.id}`,
          title: gr.group.name,
          subtitle: `${gr.group.count} ${gr.group.count === 1 ? 'pessoa' : 'pessoas'} · Valor por pessoa`,
          groupId: gr.group.id,
          groupName: gr.group.name,
          amountCents: chargeAmount,
          txid: `DXRG${idx + 1}${gr.group.code}`,
          payerName: gr.group.name,
          expensesForGroup: gr.expenseBreakdown,
        });
      });
    } else {
      const groupBreakMap = new Map(
        result.groupResults.map((gr) => [gr.group.id, gr.expenseBreakdown])
      );
      result.allPersonSlots.forEach((slot, idx) => {
        if (slot.amountCents <= 0) return;
        const customName = personNames[slot.slotId]?.trim() || slot.defaultLabel;
        targets.push({
          id: slot.slotId,
          title: customName,
          subtitle: `${slot.groupName} · Cobrança individual`,
          groupId: slot.groupId,
          groupName: slot.groupName,
          amountCents: slot.amountCents,
          txid: `DXRP${idx + 1}`,
          payerName: customName,
          expensesForGroup: groupBreakMap.get(slot.groupId) || [],
        });
      });
    }

    if (targets.length === 0) {
      setGeneratedQrs([]);
      setPixError(null);
      return;
    }

    const run = async () => {
      const built: GeneratedQrItem[] = [];
      let firstError: string | null = null;

      for (const target of targets) {
        const res = buildPixBrCode({
          pixKey: trimmedKey,
          pixKeyType,
          beneficiaryName: effectiveBeneficiary,
          city: 'BRASIL',
          amountCents: target.amountCents,
          txid: target.txid,
          description: title.trim() ? `${title.trim()} - ${target.title}` : target.title,
        });

        if (!res.valid) {
          if (!firstError) firstError = res.error || 'Chave Pix inválida.';
          continue;
        }

        const shareUrl = encodeShareablePixUrl({
          pixKey: res.sanitizedKey || trimmedKey,
          pixKeyType: res.detectedType || pixKeyType,
          beneficiaryName: effectiveBeneficiary,
          amountCents: target.amountCents,
          txid: target.txid,
          description: target.subtitle,
          payerName: target.payerName,
          divisionName: title.trim() || 'Divisão Rápida',
        });

        try {
          const qrDataUrl = await generatePixQrDataUrl(res.payload);
          built.push({
            id: target.id,
            title: target.title,
            subtitle: target.subtitle,
            groupId: target.groupId,
            groupName: target.groupName,
            amountCents: target.amountCents,
            brCode: res.payload,
            qrDataUrl,
            shareUrl,
            expensesForGroup: target.expensesForGroup,
          });
        } catch {
          if (!firstError) firstError = 'Não foi possível gerar a imagem do QR Code.';
        }
      }

      if (!cancelled) {
        setPixError(built.length === 0 ? firstError : null);
        setGeneratedQrs(built);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [pixKey, pixKeyType, beneficiaryName, qrMode, result, personNames, title]);

  // Group mutations
  const updateGroupCount = (groupId: string, delta: number) => {
    setGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, count: Math.max(0, g.count + delta) } : g))
    );
  };

  const setGroupCountDirect = (groupId: string, rawVal: string) => {
    const num = Number.parseInt(rawVal.replace(/\D/g, ''), 10);
    setGroups((prev) =>
      prev.map((g) => (g.id === groupId ? { ...g, count: Number.isFinite(num) ? num : 0 } : g))
    );
  };

  const updateGroupField = (groupId: string, patch: Partial<QuickGroup>) => {
    setGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, ...patch } : g)));
  };

  const addGroup = () => {
    const code = getNextGroupCode(groups);
    const newId = `grp_${Date.now().toString(36)}_${code.toLowerCase()}`;
    const newGroup: QuickGroup = {
      id: newId,
      code,
      name: `Grupo ${code}`,
      description: 'Ex.: participação personalizada',
      count: 1,
    };
    setGroups((prev) => [...prev, newGroup]);
  };

  const removeGroup = (groupId: string) => {
    if (groups.length <= 1) return;
    setGroups((prev) => prev.filter((g) => g.id !== groupId));
    setExpenses((prev) =>
      prev.map((e) => ({ ...e, groupIds: e.groupIds.filter((id) => id !== groupId) }))
    );
  };

  // Expense mutations
  const addExpense = () => {
    const newId = `exp_${Date.now().toString(36)}`;
    const newExp: QuickExpense = {
      id: newId,
      name: `Despesa ${expenses.length + 1}`,
      amountCents: 0,
      groupIds: groups.map((g) => g.id),
    };
    setExpenses((prev) => [...prev, newExp]);
    setAmountDrafts((prev) => ({ ...prev, [newId]: '0,00' }));
  };

  const removeExpense = (expenseId: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
    setAmountDrafts((prev) => {
      const next = { ...prev };
      delete next[expenseId];
      return next;
    });
  };

  const updateExpenseName = (expenseId: string, name: string) => {
    setExpenses((prev) => prev.map((e) => (e.id === expenseId ? { ...e, name } : e)));
  };

  const handleAmountDraftChange = (expenseId: string, raw: string) => {
    setAmountDrafts((prev) => ({ ...prev, [expenseId]: raw }));
    const cents = parseBRLToCents(raw);
    setExpenses((prev) =>
      prev.map((e) => (e.id === expenseId ? { ...e, amountCents: cents } : e))
    );
  };

  const handleAmountDraftBlur = (expenseId: string) => {
    const exp = expenses.find((e) => e.id === expenseId);
    if (!exp) return;
    setAmountDrafts((prev) => ({ ...prev, [expenseId]: formatCentsPlain(exp.amountCents) }));
  };

  const toggleExpenseGroup = (expenseId: string, groupId: string) => {
    setExpenses((prev) =>
      prev.map((e) => {
        if (e.id !== expenseId) return e;
        const exists = e.groupIds.includes(groupId);
        return {
          ...e,
          groupIds: exists ? e.groupIds.filter((id) => id !== groupId) : [...e.groupIds, groupId],
        };
      })
    );
  };

  const loadPresetChurrasco = () => {
    const preset = createInitialQuickSplitPreset();
    setTitle(preset.title);
    setGroups(preset.groups);
    setExpenses(preset.expenses);
    const map: Record<string, string> = {};
    for (const exp of preset.expenses) map[exp.id] = formatCentsPlain(exp.amountCents);
    setAmountDrafts(map);
    setPaidSlots({});
    showToast('Exemplo de churrasco carregado.');
  };

  const clearAll = () => {
    const empty = createEmptyQuickSplitState();
    setTitle(empty.title);
    setGroups(empty.groups);
    setExpenses(empty.expenses);
    const map: Record<string, string> = {};
    for (const exp of empty.expenses) map[exp.id] = formatCentsPlain(exp.amountCents);
    setAmountDrafts(map);
    setPaidSlots({});
    setPersonNames({});
    showToast('Divisão Rápida zerada.');
  };

  const handleCopyText = async (text: string, id: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      showToast(successMessage);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      showToast('Não foi possível copiar automaticamente.', 'error');
    }
  };

  const handleCopyGeneralWhatsApp = async () => {
    const msg = buildQuickSplitGeneralWhatsAppMessage({
      title,
      groups,
      expenses,
      result,
      pixKey,
      pixKeyType,
      beneficiaryName,
      qrItems: generatedQrs.map((qr) => ({
        title: qr.title,
        groupName: qr.groupName,
        amountCents: qr.amountCents,
        shareUrl: qr.shareUrl,
      })),
    });
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedGeneral(true);
      showToast('Resumo geral copiado para enviar no WhatsApp.');
      window.setTimeout(() => setCopiedGeneral(false), 2000);
    } catch {
      showToast('Não foi possível copiar o resumo.', 'error');
    }
  };

  const handleOpenGeneralWhatsApp = () => {
    const msg = buildQuickSplitGeneralWhatsAppMessage({
      title,
      groups,
      expenses,
      result,
      pixKey,
      pixKeyType,
      beneficiaryName,
      qrItems: generatedQrs.map((qr) => ({
        title: qr.title,
        groupName: qr.groupName,
        amountCents: qr.amountCents,
        shareUrl: qr.shareUrl,
      })),
    });
    const url = buildWhatsAppUrl(msg);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  const handleShareIndividualQrWhatsApp = (qr: GeneratedQrItem) => {
    const msg = buildQuickSplitIndividualWhatsAppMessage({
      title,
      personName: qr.title,
      groupName: qr.groupName,
      amountCents: qr.amountCents,
      expensesForGroup: qr.expensesForGroup,
      pixKey,
      beneficiaryName: beneficiaryName.trim() || 'Recebedor Division X',
      pixCopyPaste: qr.brCode,
      pixUrl: qr.shareUrl,
    });
    const url = buildWhatsAppUrl(msg);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  const scrollToPixSection = () => {
    document.getElementById('quick-split-pix-section')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      await downloadQuickSplitPdf({
        title,
        groups,
        expenses,
        result,
        pixKey,
        pixKeyType,
        beneficiaryName,
        qrItems: generatedQrs.map((qr) => ({
          title: qr.title,
          subtitle: qr.subtitle,
          amountCents: qr.amountCents,
          brCode: qr.brCode,
          qrDataUrl: qr.qrDataUrl,
        })),
      });
      showToast('PDF da Divisão Rápida baixado com sucesso.');
    } catch (err) {
      showToast(formatFriendlyError(err, 'Erro ao gerar o PDF da divisão.'), 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const groupMap = new Map(groups.map((g) => [g.id, g]));

  return (
    <div className="min-h-screen bg-[#050505] text-zinc-100 quick-split-printable">
      {/* Top Bar Contract: 3 zones */}
      <header className="sticky top-0 z-30 bg-[#050505]/95 backdrop-blur-xs border-b border-zinc-900 no-print">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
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

          <nav className="hidden sm:flex items-center gap-6 text-sm text-zinc-400">
            <button
              type="button"
              onClick={loadPresetChurrasco}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Exemplo churrasco
            </button>
            <button
              type="button"
              onClick={clearAll}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Limpar valores
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              className="hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              {downloadingPdf ? 'Gerando PDF...' : 'Baixar PDF'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Imprimir
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-800 text-xs font-medium text-zinc-200 hover:border-zinc-600 transition-colors whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{isAuthenticated ? 'Voltar ao painel' : 'Voltar'}</span>
              </button>
            )}
            {!isAuthenticated && onRequestSignIn && (
              <button
                type="button"
                onClick={onRequestSignIn}
                className="px-4 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors whitespace-nowrap shrink-0"
              >
                Entrar com Google
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Heading & Title Input */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-zinc-900 pb-6">
          <div className="space-y-1.5">
            <p className="text-xs text-zinc-400">
              Modo instantâneo · Sem cadastro prévio de participantes
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
              Divisão Rápida
            </h1>
            <p className="text-sm text-zinc-400 max-w-xl">
              Informe quantas pessoas entraram em cada grupo, digite os valores da conta e veja na
              hora quanto cada um paga com opção de múltiplos QR Codes Pix.
            </p>
          </div>

          <div className="w-full md:w-72 no-print">
            <label className="block text-xs text-zinc-400 mb-1.5">
              Nome da divisão (opcional)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              placeholder="Ex: Churrasco, Jantar, Viagem..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#111113] border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
            />
          </div>
        </section>

        {/* Mobile Quick Actions */}
        <div className="flex sm:hidden flex-wrap items-center gap-2 no-print">
          <button
            type="button"
            onClick={loadPresetChurrasco}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-[#111113] text-xs text-zinc-200"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Exemplo churrasco</span>
          </button>
          <button
            type="button"
            onClick={clearAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-[#111113] text-xs text-zinc-200"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Limpar</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={downloadingPdf}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-[#111113] text-xs text-zinc-200 disabled:opacity-50"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>{downloadingPdf ? 'Gerando...' : 'Baixar PDF'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-[#111113] text-xs text-zinc-200"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir</span>
          </button>
        </div>

        {/* Two-Column Calculator: Left (Groups + Expenses), Right (Live Results) */}
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Left Column (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            {/* 1. Quantidade de pessoas (Grupos) */}
            <section className="bg-[#111113] border border-zinc-800 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">Quantidade de pessoas</h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Separe por grupos conforme o que cada turma consumiu ou participou.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addGroup}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0 no-print"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Adicionar grupo</span>
                </button>
              </div>

              <div className="divide-y divide-zinc-800/80">
                {groups.map((grp) => (
                  <div
                    key={grp.id}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-mono font-semibold text-zinc-400 w-5 shrink-0">
                          {grp.code}
                        </span>
                        <input
                          type="text"
                          value={grp.name}
                          onChange={(e) => updateGroupField(grp.id, { name: e.target.value })}
                          maxLength={40}
                          aria-label={`Nome do grupo ${grp.code}`}
                          className="w-full max-w-[220px] bg-transparent border-b border-transparent hover:border-zinc-700 focus:border-zinc-500 text-sm font-semibold text-white focus:outline-none py-0.5"
                        />
                        {groups.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeGroup(grp.id)}
                            title={`Remover ${grp.name}`}
                            aria-label={`Remover ${grp.name}`}
                            className="p-1 text-zinc-500 hover:text-white transition-colors no-print"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        value={grp.description}
                        onChange={(e) => updateGroupField(grp.id, { description: e.target.value })}
                        maxLength={80}
                        placeholder="Ex.: comeram e beberam"
                        aria-label={`Descrição do grupo ${grp.name}`}
                        className="w-full pl-7 bg-transparent text-xs text-zinc-400 placeholder:text-zinc-600 focus:text-zinc-200 focus:outline-none"
                      />
                    </div>

                    <div className="flex items-center gap-3 self-end sm:self-center shrink-0">
                      <button
                        type="button"
                        onClick={() => updateGroupCount(grp.id, -1)}
                        disabled={grp.count <= 0}
                        aria-label={`Diminuir pessoas em ${grp.name}`}
                        className="w-10 h-10 rounded-full border border-zinc-700 bg-zinc-950 flex items-center justify-center text-white hover:bg-zinc-800 disabled:opacity-30 transition-colors no-print"
                      >
                        <Minus className="w-4 h-4" />
                      </button>

                      <input
                        type="text"
                        inputMode="numeric"
                        value={String(grp.count)}
                        onChange={(e) => setGroupCountDirect(grp.id, e.target.value)}
                        aria-label={`Quantidade de pessoas em ${grp.name}`}
                        className="w-14 text-center text-xl font-bold font-mono text-white tabular-nums bg-transparent border-b border-transparent focus:border-zinc-600 focus:outline-none"
                      />

                      <button
                        type="button"
                        onClick={() => updateGroupCount(grp.id, 1)}
                        aria-label={`Aumentar pessoas em ${grp.name}`}
                        className="w-10 h-10 rounded-full border border-zinc-700 bg-zinc-950 flex items-center justify-center text-white hover:bg-zinc-800 transition-colors no-print"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="px-5 py-3.5 bg-zinc-950/70 border-t border-zinc-800 flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-sm font-medium text-zinc-200">
                  <Users className="w-4 h-4 text-zinc-400" />
                  <span>Total de participantes</span>
                </span>
                <span className="text-xl font-bold font-mono text-white tabular-nums">
                  {result.totalParticipants}
                </span>
              </div>
            </section>

            {/* 2. Valores da conta (Despesas) */}
            <section className="bg-[#111113] border border-zinc-800 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-zinc-800">
                <h2 className="text-sm font-semibold text-white">Valores da conta</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Digite cada despesa e clique nos grupos que entram na divisão daquele valor.
                </p>
              </div>

              <div className="divide-y divide-zinc-800/80">
                {expenses.map((exp) => {
                  const selectedNames = exp.groupIds
                    .map((gid) => groupMap.get(gid))
                    .filter((g): g is QuickGroup => Boolean(g));
                  const activeSelectedCount = selectedNames.reduce(
                    (acc, g) => acc + Math.max(0, g.count),
                    0
                  );

                  const participationSummary =
                    selectedNames.length === 0
                      ? 'Nenhum grupo selecionado'
                      : selectedNames.length === 1
                        ? `Dividida somente entre ${selectedNames[0].code}`
                        : `Dividida entre ${selectedNames.map((g) => g.code).join(' + ')}`;

                  return (
                    <div key={exp.id} className="px-5 py-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                        <div className="flex-1 min-w-0">
                          <input
                            type="text"
                            value={exp.name}
                            onChange={(e) => updateExpenseName(exp.id, e.target.value)}
                            maxLength={80}
                            placeholder="Nome da despesa (ex: Comida)"
                            aria-label="Nome da despesa"
                            className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm font-medium text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                          />
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="relative w-36">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-zinc-400">
                              R$
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={amountDrafts[exp.id] ?? formatCentsPlain(exp.amountCents)}
                              onChange={(e) => handleAmountDraftChange(exp.id, e.target.value)}
                              onBlur={() => handleAmountDraftBlur(exp.id)}
                              aria-label={`Valor de ${exp.name}`}
                              className="w-full pl-9 pr-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm font-mono font-semibold text-white text-right tabular-nums focus:outline-none focus:border-zinc-500"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={() => removeExpense(exp.id)}
                            title={`Remover ${exp.name}`}
                            aria-label={`Remover ${exp.name}`}
                            className="p-2 rounded-lg border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 transition-colors no-print"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 no-print">
                          {groups.map((grp) => {
                            const active = exp.groupIds.includes(grp.id);
                            return (
                              <button
                                key={grp.id}
                                type="button"
                                onClick={() => toggleExpenseGroup(exp.id, grp.id)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                                  active
                                    ? 'bg-white text-black border-white'
                                    : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white hover:border-zinc-600'
                                }`}
                              >
                                {active && <Check className="w-3 h-3" />}
                                <span>
                                  {grp.code} · {grp.name}
                                </span>
                              </button>
                            );
                          })}
                        </div>

                        <p
                          className={`text-xs ${
                            exp.amountCents > 0 && activeSelectedCount === 0
                              ? 'text-amber-400'
                              : 'text-zinc-400'
                          }`}
                        >
                          {exp.amountCents > 0 && activeSelectedCount === 0
                            ? 'Selecione um grupo com participantes para dividir este valor'
                            : participationSummary}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="p-4 border-t border-zinc-800 bg-zinc-950/40 no-print">
                <button
                  type="button"
                  onClick={addExpense}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-dashed border-zinc-700 text-xs font-medium text-zinc-200 hover:border-zinc-500 hover:text-white transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Adicionar outro valor</span>
                </button>
              </div>
            </section>
          </div>

          {/* Right Column: Live Calculation Results (5 cols) */}
          <aside className="lg:col-span-5 bg-[#111113] border border-zinc-800 rounded-xl overflow-hidden lg:sticky lg:top-24">
            <div className="px-5 py-4 border-b border-zinc-800">
              <h2 className="text-sm font-semibold text-white">Resultado da divisão</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Atualizado automaticamente a cada alteração em centavos exatos.
              </p>
            </div>

            <div className="p-5 space-y-5">
              <div className="divide-y divide-zinc-800/80">
                {result.groupResults.map((gr) => (
                  <div key={gr.group.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex items-baseline justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm text-zinc-200 font-medium truncate">
                          Cada pessoa do {gr.group.name}
                        </p>
                        <p className="text-xs text-zinc-500">
                          {gr.group.count} {gr.group.count === 1 ? 'pessoa' : 'pessoas'} · Subtotal{' '}
                          <span className="font-mono tabular-nums">
                            {formatCentsBRL(gr.groupTotalCents)}
                          </span>
                        </p>
                      </div>
                      <p className="text-xl sm:text-2xl font-bold font-mono text-white tabular-nums shrink-0">
                        {gr.group.count === 0
                          ? formatCentsBRL(0)
                          : gr.hasRoundingDiff
                            ? `${formatCentsBRL(gr.perPersonMinCents)}–${formatCentsBRL(gr.perPersonMaxCents)}`
                            : formatCentsBRL(gr.perPersonMaxCents)}
                      </p>
                    </div>

                    {gr.group.count > 0 && gr.expenseBreakdown.length > 0 && (
                      <p className="text-[11px] text-zinc-500 leading-relaxed">
                        Composição:{' '}
                        {gr.expenseBreakdown
                          .map(
                            (b) =>
                              `${b.expenseName} (${formatCentsBRL(Math.round(b.perPersonExactCents))})`
                          )
                          .join(' + ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>

              <div className="border-t border-zinc-800 pt-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-zinc-300">Total da conta</span>
                  <span className="text-lg font-bold font-mono text-white tabular-nums">
                    {formatCentsBRL(result.totalExpensesCents)}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>Soma dos pagamentos calculados</span>
                  <span className="font-mono tabular-nums text-zinc-200">
                    {formatCentsBRL(result.sumOfPaymentsCents)}
                  </span>
                </div>

                {result.unallocatedExpensesCents > 0 ? (
                  <div className="flex items-start gap-2 text-xs text-amber-300 bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 mt-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      Há {formatCentsBRL(result.unallocatedExpensesCents)} sem grupo com
                      participantes selecionado.
                    </span>
                  </div>
                ) : result.totalExpensesCents > 0 ? (
                  <div className="flex items-center gap-2 text-xs text-zinc-400 pt-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-zinc-200 shrink-0" />
                    <span>Conferido: a soma das partes bate exatamente com o total da conta.</span>
                  </div>
                ) : null}
              </div>

              <div className="space-y-2.5 pt-1 no-print">
                <button
                  type="button"
                  onClick={scrollToPixSection}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white text-black text-xs sm:text-sm font-semibold hover:bg-zinc-200 transition-colors"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Gerar QR Code Pix</span>
                </button>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleOpenGeneralWhatsApp}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800 transition-colors"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Enviar WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyGeneralWhatsApp}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-200 hover:border-zinc-600 transition-colors"
                  >
                    {copiedGeneral ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedGeneral ? 'Copiado' : 'Copiar resumo'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    disabled={downloadingPdf}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>{downloadingPdf ? 'Gerando PDF...' : 'Baixar PDF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-200 hover:border-zinc-600 transition-colors"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Imprimir</span>
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>

        {/* Section 3: Multi-QR Code Pix & Individual Charges */}
        <section
          id="quick-split-pix-section"
          className="bg-[#111113] border border-zinc-800 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white">
                Gerar QR Codes Pix e Cobranças
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Informe sua chave Pix para gerar automaticamente um QR Code por grupo ou um QR Code
                individual para cada participante.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 bg-zinc-950 border border-zinc-800 rounded-lg self-start sm:self-center no-print">
              <button
                type="button"
                onClick={() => setQrMode('group')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  qrMode === 'group' ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Por grupo ({result.groupResults.filter((g) => g.group.count > 0 && g.perPersonMaxCents > 0).length})
              </button>
              <button
                type="button"
                onClick={() => setQrMode('individual')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  qrMode === 'individual'
                    ? 'bg-white text-black'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                Por pessoa ({result.allPersonSlots.filter((s) => s.amountCents > 0).length})
              </button>
            </div>
          </div>

          <div className="p-5 space-y-5">
            {/* Simple Pix Receiver Form (No complicated bank fields) */}
            <div className="grid sm:grid-cols-3 gap-3 no-print">
              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Tipo de chave Pix</label>
                <select
                  value={pixKeyType}
                  onChange={(e) => setPixKeyType(e.target.value as PixKeyType)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                >
                  {PIX_KEY_OPTIONS.filter((o) => o.value !== 'none').map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">Chave Pix de quem recebe *</label>
                <input
                  type="text"
                  value={pixKey}
                  onChange={(e) => setPixKey(e.target.value)}
                  maxLength={140}
                  placeholder="CPF, CNPJ, e-mail, celular ou aleatória"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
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

              <div>
                <label className="block text-xs text-zinc-400 mb-1.5">
                  Nome de quem recebe (opcional)
                </label>
                <input
                  type="text"
                  value={beneficiaryName}
                  onChange={(e) => setBeneficiaryName(e.target.value)}
                  maxLength={100}
                  placeholder="Ex: João Silva"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                />
              </div>
            </div>

            {!pixKey.trim() ? (
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-6 text-center space-y-1.5 no-print">
                <p className="text-sm font-medium text-white">
                  Digite a chave Pix acima para gerar os QR Codes
                </p>
                <p className="text-xs text-zinc-400">
                  Assim que você informar a chave Pix, o Division X gera automaticamente um QR Code
                  com o valor preenchido para cada grupo ou cada pessoa.
                </p>
              </div>
            ) : pixError ? (
              <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-4 flex items-center gap-2.5 text-sm text-zinc-200">
                <AlertCircle className="w-4 h-4 text-zinc-300 shrink-0" />
                <span>{pixError}</span>
              </div>
            ) : generatedQrs.length === 0 ? (
              <p className="text-xs text-zinc-400 py-4 text-center">
                Adicione participantes e valores maiores que R$ 0,00 para gerar os QR Codes Pix.
              </p>
            ) : (
              <>
                <div className="flex items-start gap-2.5 bg-zinc-950 border border-zinc-800/80 rounded-lg p-3 text-xs text-zinc-400">
                  <Info className="w-4 h-4 text-zinc-300 shrink-0 mt-0.5" />
                  <span>
                    A geração do QR Code facilita o pagamento, mas não significa que o pagamento foi
                    realizado. Confira o recebimento na sua conta bancária.
                  </span>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {generatedQrs.map((qr) => {
                    const isPaid = Boolean(paidSlots[qr.id]);
                    return (
                      <article
                        key={qr.id}
                        className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 flex flex-col justify-between gap-4 break-inside-avoid"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              {qrMode === 'individual' ? (
                                <input
                                  type="text"
                                  value={personNames[qr.id] ?? qr.title}
                                  onChange={(e) =>
                                    setPersonNames((prev) => ({
                                      ...prev,
                                      [qr.id]: e.target.value,
                                    }))
                                  }
                                  maxLength={40}
                                  aria-label={`Nome para ${qr.title}`}
                                  className="w-full bg-transparent border-b border-zinc-800 focus:border-zinc-500 text-sm font-semibold text-white pb-0.5 focus:outline-none"
                                />
                              ) : (
                                <h3 className="text-sm font-semibold text-white truncate">
                                  {qr.title}
                                </h3>
                              )}
                              <p className="text-[11px] text-zinc-400 mt-0.5">{qr.subtitle}</p>
                            </div>
                            <p className="text-base font-bold font-mono text-white tabular-nums shrink-0">
                              {formatCentsBRL(qr.amountCents)}
                            </p>
                          </div>

                          <div className="flex flex-col items-center justify-center bg-white rounded-lg p-3">
                            <img
                              src={qr.qrDataUrl}
                              alt={`QR Code Pix — ${qr.title}`}
                              className="w-40 h-40 object-contain"
                              referrerPolicy="no-referrer"
                            />
                          </div>

                          <div className="space-y-1">
                            <p className="text-[11px] text-zinc-500">
                              Recebedor: {beneficiaryName.trim() || 'Recebedor Division X'}
                            </p>
                            <p className="text-[10px] font-mono text-zinc-400 truncate select-all">
                              {qr.brCode}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-2 no-print">
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyText(
                                  qr.brCode,
                                  `code-${qr.id}`,
                                  `Código Pix de ${qr.title} copiado.`
                                )
                              }
                              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors"
                            >
                              {copiedId === `code-${qr.id}` ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {copiedId === `code-${qr.id}` ? 'Copiado' : 'Copiar Pix'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleShareIndividualQrWhatsApp(qr)}
                              className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800 transition-colors"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </button>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                handleCopyText(
                                  qr.shareUrl,
                                  `link-${qr.id}`,
                                  `Link do QR Code de ${qr.title} copiado.`
                                )
                              }
                              className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white transition-colors"
                            >
                              <Link2 className="w-3 h-3" />
                              <span>
                                {copiedId === `link-${qr.id}` ? 'Link copiado' : 'Copiar link QR'}
                              </span>
                            </button>

                            {qrMode === 'individual' && (
                              <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={isPaid}
                                  onChange={() =>
                                    setPaidSlots((prev) => ({ ...prev, [qr.id]: !isPaid }))
                                  }
                                  className="w-3.5 h-3.5 accent-white"
                                />
                                <span>{isPaid ? 'Pago (manual)' : 'Marcar pago'}</span>
                              </label>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
