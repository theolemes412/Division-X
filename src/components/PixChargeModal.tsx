import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  FileDown,
  Info,
  Link2,
  Printer,
  RefreshCw,
  Share2,
  X,
} from 'lucide-react';
import { formatCentsBRL, formatCentsPlain, parseBRLToCents } from '../lib/calculations';
import { formatFriendlyError } from '../lib/errorMessages';
import { downloadSinglePixChargePdf } from '../lib/pdfExport';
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
  buildIndividualWhatsAppMessage,
  buildPixChargeWhatsAppMessage,
  buildWhatsAppUrl,
} from '../lib/whatsapp';
import type { Division, Participant, ParticipantSummary, PixKeyType } from '../types';
import { useToast } from './Toast';

export interface PixChargeRequest {
  mode: 'participant' | 'settlement' | 'custom';
  payerParticipantId?: string;
  payerName?: string;
  payerPhone?: string;
  recipientParticipantId?: string;
  recipientName?: string;
  recipientPixKey?: string;
  recipientPixKeyType?: PixKeyType;
  amountCents?: number;
  description?: string;
}

interface PixChargeModalProps {
  open: boolean;
  division: Division;
  participants?: Participant[];
  participantSummary?: ParticipantSummary | null;
  chargeRequest?: PixChargeRequest | null;
  onClose: () => void;
  onGoToSettings?: () => void;
}

export function PixChargeModal({
  open,
  division,
  participants = [],
  participantSummary = null,
  chargeRequest = null,
  onClose,
  onGoToSettings,
}: PixChargeModalProps) {
  const { showToast } = useToast();

  // Editable charge form state
  const [amountStr, setAmountStr] = useState('0,00');
  const [pixKeyType, setPixKeyType] = useState<PixKeyType>('auto');
  const [pixKey, setPixKey] = useState('');
  const [beneficiaryName, setBeneficiaryName] = useState('');
  const [description, setDescription] = useState('');
  const [payerName, setPayerName] = useState('');
  const [selectedReceiverId, setSelectedReceiverId] = useState<string>('division');

  // Generated Pix output
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [brCode, setBrCode] = useState('');
  const [shareUrl, setShareUrl] = useState('');
  const [generatedAmountCents, setGeneratedAmountCents] = useState(0);
  const [generatedBeneficiary, setGeneratedBeneficiary] = useState('');
  const [generatedPixKey, setGeneratedPixKey] = useState('');
  const [generatedTypeLabel, setGeneratedTypeLabel] = useState('Pix');
  const [error, setError] = useState<string | null>(null);
  const [regenNonce, setRegenNonce] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const mode = chargeRequest?.mode || (participantSummary ? 'participant' : 'custom');

  const generateCharge = useCallback(
    (params: {
      key: string;
      keyType: PixKeyType;
      beneficiary: string;
      amountCents: number;
      desc: string;
      payer: string;
      nonce: number;
    }) => {
      setError(null);
      setQrDataUrl('');
      setBrCode('');
      setShareUrl('');

      if (!Number.isFinite(params.amountCents) || params.amountCents <= 0) {
        setError('Informe um valor maior que R$ 0,00 para gerar a cobrança Pix.');
        return;
      }

      const trimmedBeneficiary = params.beneficiary.trim();
      if (!trimmedBeneficiary) {
        setError('Informe o nome de quem vai receber o Pix.');
        return;
      }

      if (!params.key.trim() || params.keyType === 'none') {
        setError('Informe uma chave Pix válida para gerar o QR Code e o código Copia e Cola.');
        return;
      }

      const txSuffix = `${(Date.now() % 10000).toString().padStart(4, '0')}${params.nonce}`;
      const txid = `DX${division.id.slice(-6)}${txSuffix}`.slice(0, 25);

      const res = buildPixBrCode({
        pixKey: params.key,
        pixKeyType: params.keyType,
        beneficiaryName: trimmedBeneficiary,
        city: 'BRASIL',
        amountCents: params.amountCents,
        txid,
        description: params.desc || division.name,
      });

      if (!res.valid) {
        setError(res.error || 'Dados Pix inválidos. Revise a chave e tente novamente.');
        return;
      }

      const resolved = res.detectedType || resolvePixKeyType(params.key, params.keyType);
      setBrCode(res.payload);
      setGeneratedAmountCents(params.amountCents);
      setGeneratedBeneficiary(trimmedBeneficiary);
      setGeneratedPixKey(res.sanitizedKey || params.key.trim());
      setGeneratedTypeLabel(resolved ? PIX_KEY_TYPE_LABELS[resolved] : 'Pix');

      const link = encodeShareablePixUrl({
        pixKey: res.sanitizedKey || params.key.trim(),
        pixKeyType: resolved || params.keyType,
        beneficiaryName: trimmedBeneficiary,
        amountCents: params.amountCents,
        txid,
        description: params.desc || undefined,
        payerName: params.payer || undefined,
        divisionName: division.name,
      });
      setShareUrl(link);

      void generatePixQrDataUrl(res.payload)
        .then(setQrDataUrl)
        .catch(() => setError('Não foi possível renderizar a imagem do QR Code.'));
    },
    [division.id, division.name]
  );

  // Initialize fields whenever modal opens or target changes
  useEffect(() => {
    if (!open) return;
    setCopiedCode(false);
    setCopiedLink(false);

    let initialKey = division.pixKey || '';
    let initialType: PixKeyType =
      division.pixKeyType && division.pixKeyType !== 'none'
        ? division.pixKeyType
        : initialKey
          ? 'auto'
          : 'auto';
    let initialBeneficiary = division.pixBeneficiary || division.organizerName || '';
    let initialAmount = 0;
    let initialDesc = division.name;
    let initialPayer = '';
    let initialReceiverId = 'division';

    if (chargeRequest?.mode === 'settlement') {
      initialPayer = chargeRequest.payerName || '';
      initialAmount = chargeRequest.amountCents ?? 0;
      initialDesc =
        chargeRequest.description ||
        `Acerto ${chargeRequest.payerName || ''} -> ${chargeRequest.recipientName || ''}`;
      initialReceiverId = chargeRequest.recipientParticipantId || 'custom';

      const recipientObj = participants.find((p) => p.id === chargeRequest.recipientParticipantId);
      const recKey = chargeRequest.recipientPixKey ?? recipientObj?.pixKey ?? '';
      const recType = chargeRequest.recipientPixKeyType ?? recipientObj?.pixKeyType ?? 'auto';
      initialBeneficiary = chargeRequest.recipientName || recipientObj?.name || initialBeneficiary;

      if (recKey && recType !== 'none') {
        initialKey = recKey;
        initialType = recType;
      } else {
        // Recipient hasn't set their own Pix key yet — leave clear so user can type or pick
        initialKey = '';
        initialType = 'auto';
      }
    } else if (participantSummary) {
      initialPayer = participantSummary.participant.name;
      initialAmount = chargeRequest?.amountCents ?? participantSummary.pendingCents;
      initialDesc = chargeRequest?.description || division.name;
      initialReceiverId = 'division';
    } else if (chargeRequest) {
      initialPayer = chargeRequest.payerName || '';
      initialAmount = chargeRequest.amountCents ?? 0;
      initialDesc = chargeRequest.description || division.name;
      if (chargeRequest.recipientPixKey) {
        initialKey = chargeRequest.recipientPixKey;
        initialType = chargeRequest.recipientPixKeyType || 'auto';
      }
      if (chargeRequest.recipientName) {
        initialBeneficiary = chargeRequest.recipientName;
      }
      if (chargeRequest.recipientParticipantId) {
        initialReceiverId = chargeRequest.recipientParticipantId;
      }
    }

    setPixKey(initialKey);
    setPixKeyType(initialType);
    setBeneficiaryName(initialBeneficiary);
    setAmountStr(formatCentsPlain(initialAmount));
    setDescription(initialDesc);
    setPayerName(initialPayer);
    setSelectedReceiverId(initialReceiverId);

    const nextNonce = 1;
    setRegenNonce(nextNonce);

    if (initialAmount > 0 && initialKey.trim() && initialType !== 'none' && initialBeneficiary.trim()) {
      generateCharge({
        key: initialKey,
        keyType: initialType,
        beneficiary: initialBeneficiary,
        amountCents: initialAmount,
        desc: initialDesc,
        payer: initialPayer,
        nonce: nextNonce,
      });
    } else {
      setQrDataUrl('');
      setBrCode('');
      setShareUrl('');
      if (initialAmount <= 0 && mode === 'participant') {
        setError('Este participante não possui saldo pendente. Você pode digitar outro valor acima se quiser cobrar manualmente.');
      } else if (!initialKey.trim()) {
        setError(
          chargeRequest?.mode === 'settlement'
            ? `${initialBeneficiary || 'Quem vai receber'} ainda não tem chave Pix cadastrada. Digite a chave Pix abaixo ou selecione outro recebedor.`
            : 'Informe a chave Pix e o valor para gerar a cobrança.'
        );
      } else {
        setError(null);
      }
    }
  }, [open, division, participants, participantSummary, chargeRequest, generateCharge, mode]);

  if (!open) return null;

  const participantsWithPix = participants.filter(
    (p) => p.pixKey && p.pixKey.trim() && p.pixKeyType !== 'none'
  );

  const handleSelectReceiverPreset = (value: string) => {
    setSelectedReceiverId(value);
    if (value === 'division') {
      setPixKey(division.pixKey || '');
      setPixKeyType(
        division.pixKeyType && division.pixKeyType !== 'none' ? division.pixKeyType : 'auto'
      );
      setBeneficiaryName(division.pixBeneficiary || division.organizerName || '');
    } else if (value === 'custom') {
      // keep current editable fields
    } else {
      const p = participants.find((item) => item.id === value);
      if (p) {
        setPixKey(p.pixKey || '');
        setPixKeyType(p.pixKeyType && p.pixKeyType !== 'none' ? p.pixKeyType : 'auto');
        setBeneficiaryName(p.name);
      }
    }
  };

  const handleGenerateOrRegenerate = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const amountCents = parseBRLToCents(amountStr);
    const nextNonce = regenNonce + 1;
    setRegenNonce(nextNonce);
    generateCharge({
      key: pixKey,
      keyType: pixKeyType,
      beneficiary: beneficiaryName,
      amountCents,
      desc: description,
      payer: payerName,
      nonce: nextNonce,
    });
  };

  const handleCopyCode = async () => {
    if (!brCode) return;
    try {
      await navigator.clipboard.writeText(brCode);
      setCopiedCode(true);
      showToast('Código Pix Copia e Cola copiado.');
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      showToast('Não foi possível copiar automaticamente.', 'error');
    }
  };

  const handleCopyLink = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      showToast('Link da cobrança Pix copiado.');
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      showToast('Não foi possível copiar o link.', 'error');
    }
  };

  const handleWhatsAppShare = () => {
    const targetPhone =
      chargeRequest?.payerPhone || participantSummary?.participant.phone || undefined;

    const msg =
      mode === 'participant' && participantSummary && generatedAmountCents === participantSummary.pendingCents
        ? buildIndividualWhatsAppMessage(division, participantSummary, {
            pixCopyPaste: brCode,
            pixUrl: shareUrl,
            pixKey: generatedPixKey,
            beneficiaryName: generatedBeneficiary,
          })
        : buildPixChargeWhatsAppMessage({
            divisionName: division.name,
            payerName: payerName.trim() || undefined,
            beneficiaryName: generatedBeneficiary || beneficiaryName,
            pixKey: generatedPixKey || pixKey,
            amountCents: generatedAmountCents || parseBRLToCents(amountStr),
            description: description.trim() || undefined,
            pixCopyPaste: brCode,
            pixUrl: shareUrl,
          });

    const url = buildWhatsAppUrl(msg, targetPhone);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.click();
  };

  const handlePrint = () => {
    document.body.classList.add('printing-pix-modal');
    const cleanup = () => {
      document.body.classList.remove('printing-pix-modal');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    // Fallback cleanup in case afterprint doesn't fire in an iframe
    window.setTimeout(cleanup, 1500);
  };

  const handleDownloadPdf = async () => {
    if (!brCode) return;
    setDownloadingPdf(true);
    try {
      await downloadSinglePixChargePdf({
        title: modalTitle,
        divisionName: division.name,
        payerName: payerName.trim() || undefined,
        beneficiaryName: generatedBeneficiary || beneficiaryName,
        pixKey: generatedPixKey || pixKey,
        pixTypeLabel: generatedTypeLabel,
        amountCents: generatedAmountCents,
        description: description.trim() || undefined,
        brCode,
        qrDataUrl: qrDataUrl || undefined,
        shareUrl: shareUrl || undefined,
      });
      showToast('PDF da cobrança Pix baixado com sucesso.');
    } catch (err) {
      showToast(formatFriendlyError(err, 'Erro ao gerar o PDF da cobrança.'), 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const modalTitle =
    mode === 'settlement'
      ? 'Cobrança Pix do Acerto'
      : mode === 'custom'
        ? 'Gerar Cobrança Pix'
        : 'Cobrança Pix Individual';

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 backdrop-blur-xs p-4 print-pix-overlay"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg bg-[#111113] border border-zinc-800 rounded-xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden print-pix-card">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
          <div>
            <h2 className="text-base font-semibold text-white">{modalTitle}</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {payerName ? `${payerName} · ` : ''}
              {division.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-500 hover:text-white transition-colors p-1 no-print"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Form to customize amount / receiver / Pix key and regenerate */}
          <form onSubmit={handleGenerateOrRegenerate} className="space-y-3 no-print">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Valor da cobrança (R$) *</label>
                <input
                  type="text"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  placeholder="0,00"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm font-mono text-white focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Quem vai receber</label>
                <select
                  value={selectedReceiverId}
                  onChange={(e) => handleSelectReceiverPreset(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                >
                  <option value="division">
                    Pix padrão da divisão ({division.pixBeneficiary || division.organizerName || 'Organizador'})
                  </option>
                  {participantsWithPix.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.pixKey})
                    </option>
                  ))}
                  <option value="custom">Outro recebedor / digitar chave</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Nome do beneficiário *</label>
                <input
                  type="text"
                  value={beneficiaryName}
                  onChange={(e) => {
                    setBeneficiaryName(e.target.value);
                    setSelectedReceiverId('custom');
                  }}
                  maxLength={100}
                  placeholder="Nome de quem recebe"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Tipo da chave Pix</label>
                <select
                  value={pixKeyType}
                  onChange={(e) => {
                    setPixKeyType(e.target.value as PixKeyType);
                    setSelectedReceiverId('custom');
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                >
                  {PIX_KEY_OPTIONS.filter((opt) => opt.value !== 'none').map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Chave Pix *</label>
                <input
                  type="text"
                  value={pixKey}
                  onChange={(e) => {
                    setPixKey(e.target.value);
                    setSelectedReceiverId('custom');
                  }}
                  maxLength={140}
                  placeholder="CPF, CNPJ, e-mail, telefone ou aleatória"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                />
                {pixKeyType === 'auto' && pixKey.trim() && (
                  <p className="text-[11px] text-zinc-400 mt-1">
                    {(() => {
                      const detected = detectPixKeyType(pixKey);
                      return detected
                        ? `Detectado: ${PIX_KEY_TYPE_LABELS[detected]}`
                        : 'Formato ainda não reconhecido';
                    })()}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">Descrição / Motivo</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  maxLength={60}
                  placeholder="Ex: Churrasco, Acerto..."
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm text-white focus:outline-none focus:border-zinc-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {mode === 'custom' && (
                <input
                  type="text"
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                  maxLength={60}
                  placeholder="Quem vai pagar (opcional)"
                  className="flex-1 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-zinc-500"
                />
              )}
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-semibold text-white hover:bg-zinc-800 transition-colors ml-auto whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{brCode ? 'Gerar novamente' : 'Gerar cobrança Pix'}</span>
              </button>
            </div>
          </form>

          {error ? (
            <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-4 space-y-3">
              <div className="flex items-start gap-2.5 text-sm text-zinc-200">
                <AlertCircle className="w-4 h-4 text-zinc-300 shrink-0 mt-0.5" />
                <p>{error}</p>
              </div>
              {onGoToSettings && (division.pixKeyType === 'none' || !division.pixKey.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToSettings();
                  }}
                  className="px-3.5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors"
                >
                  Salvar chave Pix padrão da divisão
                </button>
              )}
            </div>
          ) : brCode ? (
            <>
              {/* Active Charge Header Card (Also appears cleanly in print) */}
              <div className="flex items-center justify-between bg-zinc-950 border border-zinc-800 rounded-lg px-4 py-3">
                <div>
                  <p className="text-xs text-zinc-400">Valor da cobrança</p>
                  <p className="text-2xl font-bold font-mono text-white tabular-nums mt-0.5">
                    {formatCentsBRL(generatedAmountCents)}
                  </p>
                  {payerName && (
                    <p className="text-[11px] text-zinc-400 mt-0.5">Pagador: {payerName}</p>
                  )}
                </div>
                <div className="text-right min-w-0">
                  <p className="text-xs text-zinc-400">Beneficiário</p>
                  <p className="text-xs font-medium text-white mt-0.5 max-w-[180px] truncate">
                    {generatedBeneficiary}
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-0.5 truncate max-w-[180px]">
                    {generatedTypeLabel}: {generatedPixKey}
                  </p>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center bg-white rounded-xl p-4">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`QR Code Pix para ${generatedBeneficiary}`}
                    className="w-48 h-48 object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-48 h-48 flex items-center justify-center text-xs text-zinc-600">
                    Gerando QR Code...
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-xs text-zinc-400">Pix Copia e Cola (BR Code)</label>
                <div className="flex gap-2 no-print">
                  <input
                    type="text"
                    readOnly
                    value={brCode}
                    className="flex-1 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-300 select-all focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors shrink-0"
                  >
                    {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCode ? 'Copiado' : 'Copiar código'}</span>
                  </button>
                </div>
                <p className="hidden print:block text-[10px] font-mono break-all border border-zinc-300 p-2 rounded">
                  {brCode}
                </p>
              </div>

              {shareUrl && (
                <div className="space-y-1.5 no-print">
                  <label className="block text-xs text-zinc-400">Link direto com QR Code</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      readOnly
                      value={shareUrl}
                      className="flex-1 px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-400 select-all focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800 transition-colors shrink-0"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                      <span>{copiedLink ? 'Copiado' : 'Copiar link'}</span>
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-start gap-2.5 bg-zinc-950 border border-zinc-800/80 rounded-lg p-3 text-xs text-zinc-400">
                <Info className="w-4 h-4 text-zinc-300 shrink-0 mt-0.5" />
                <span>
                  A geração do QR Code não significa que o pagamento foi realizado. Quando receber o Pix,
                  registre a confirmação manualmente na aba Pagamentos.
                </span>
              </div>

              <div className="space-y-2.5 pt-1 no-print">
                <button
                  type="button"
                  onClick={handleWhatsAppShare}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Compartilhar WhatsApp</span>
                </button>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    disabled={downloadingPdf}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>{downloadingPdf ? 'Gerando PDF...' : 'Baixar PDF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-200 hover:border-zinc-600 transition-colors"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Imprimir</span>
                  </button>
                </div>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
