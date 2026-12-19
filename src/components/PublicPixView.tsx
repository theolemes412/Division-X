import { useEffect, useState } from 'react';
import { ArrowLeft, Check, Copy, FileDown, Info, Printer, Share2 } from 'lucide-react';
import { formatCentsBRL } from '../lib/calculations';
import { formatFriendlyError } from '../lib/errorMessages';
import { downloadSinglePixChargePdf } from '../lib/pdfExport';
import {
  buildPixBrCode,
  generatePixQrDataUrl,
  PIX_KEY_TYPE_LABELS,
  resolvePixKeyType,
  type ShareablePixPayload,
} from '../lib/pix';
import { buildWhatsAppUrl } from '../lib/whatsapp';
import { useToast } from './Toast';

interface PublicPixViewProps {
  payload: ShareablePixPayload;
  onExit: () => void;
}

export function PublicPixView({ payload, onExit }: PublicPixViewProps) {
  const { showToast } = useToast();
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [brCode, setBrCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    const res = buildPixBrCode({
      pixKey: payload.pixKey,
      pixKeyType: payload.pixKeyType,
      beneficiaryName: payload.beneficiaryName,
      city: 'BRASIL',
      amountCents: payload.amountCents,
      txid: payload.txid,
      description: payload.description || payload.divisionName,
    });

    if (!res.valid) {
      setError(res.error || 'Link de cobrança Pix inválido ou incompleto.');
      return;
    }

    setBrCode(res.payload);
    setError(null);
    void generatePixQrDataUrl(res.payload)
      .then(setQrDataUrl)
      .catch(() => setError('Não foi possível gerar a imagem do QR Code Pix.'));
  }, [payload]);

  const resolvedType = resolvePixKeyType(payload.pixKey, payload.pixKeyType);

  const handleCopyCode = async () => {
    if (!brCode) return;
    try {
      await navigator.clipboard.writeText(brCode);
      setCopiedCode(true);
      showToast('Código Pix Copia e Cola copiado.');
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      showToast('Não foi possível copiar automaticamente. Selecione o texto e copie.', 'error');
    }
  };

  const handleCopyKey = async () => {
    try {
      await navigator.clipboard.writeText(payload.pixKey);
      setCopiedKey(true);
      showToast('Chave Pix copiada.');
      window.setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      showToast('Não foi possível copiar a chave Pix.', 'error');
    }
  };

  const handleShareWhatsApp = () => {
    const lines = [
      `*Cobrança Pix — ${payload.divisionName || 'Division X'}*`,
      payload.payerName ? `Para: ${payload.payerName}` : '',
      `Valor: *${payload.amountCents > 0 ? formatCentsBRL(payload.amountCents) : 'A definir no app'}*`,
      `Quem recebe: ${payload.beneficiaryName}`,
      `Chave Pix: ${payload.pixKey}`,
      payload.description ? `Motivo: ${payload.description}` : '',
      '',
      'Pix Copia e Cola:',
      brCode,
      '',
      `Link com QR Code: ${window.location.href}`,
    ].filter(Boolean);

    const url = buildWhatsAppUrl(lines.join('\n'));
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  const handleDownloadPdf = async () => {
    if (!brCode) return;
    setDownloadingPdf(true);
    try {
      await downloadSinglePixChargePdf({
        title: payload.payerName ? `Pagamento de ${payload.payerName}` : 'Cobrança Pix',
        divisionName: payload.divisionName || 'Division X',
        payerName: payload.payerName,
        beneficiaryName: payload.beneficiaryName,
        pixKey: payload.pixKey,
        pixTypeLabel: resolvedType ? PIX_KEY_TYPE_LABELS[resolvedType] : 'Chave Pix',
        amountCents: payload.amountCents,
        description: payload.description,
        brCode,
        qrDataUrl: qrDataUrl || undefined,
        shareUrl: window.location.href,
      });
      showToast('PDF da cobrança Pix baixado com sucesso.');
    } catch (err) {
      showToast(formatFriendlyError(err, 'Erro ao gerar o PDF da cobrança.'), 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#050505] text-zinc-100 flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-between no-print">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/aistudio/favicon_69101728.png"
              alt="Division X"
              className="w-7 h-7 rounded-md object-contain bg-black border border-zinc-800"
              referrerPolicy="no-referrer"
            />
            <span className="font-display text-sm font-bold text-white tracking-tight">
              Division X · Cobrança Pix
            </span>
          </div>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 text-xs text-zinc-300 hover:text-white hover:border-zinc-700"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Ir para o app</span>
          </button>
        </div>

        <div className="bg-[#111113] border border-zinc-800 rounded-xl p-6 space-y-5 shadow-2xl print:bg-white print:text-black print:border-zinc-300 print:shadow-none">
          <div className="space-y-1 border-b border-zinc-800 pb-4">
            <p className="text-xs text-zinc-400">
              {payload.divisionName || 'Cobrança compartilhada'}
            </p>
            <h1 className="text-lg font-bold text-white">
              {payload.payerName ? `Pagamento de ${payload.payerName}` : 'Pagamento via Pix'}
            </h1>
            {payload.description && (
              <p className="text-xs text-zinc-400">{payload.description}</p>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 bg-zinc-950 border border-zinc-800 rounded-lg px-4 py-3">
            <div>
              <p className="text-xs text-zinc-400">Valor a pagar</p>
              <p className="text-2xl font-bold font-mono text-white tabular-nums mt-0.5">
                {payload.amountCents > 0
                  ? formatCentsBRL(payload.amountCents)
                  : 'Definir no banco'}
              </p>
            </div>
            <div className="text-right min-w-0">
              <p className="text-xs text-zinc-400">Quem vai receber</p>
              <p className="text-xs font-medium text-white truncate max-w-[170px] mt-0.5">
                {payload.beneficiaryName}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {resolvedType ? PIX_KEY_TYPE_LABELS[resolvedType] : 'Chave Pix'}
              </p>
            </div>
          </div>

          {error ? (
            <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-4 text-sm text-zinc-300">
              {error}
            </div>
          ) : (
            <>
              <div className="flex flex-col items-center justify-center bg-white rounded-xl p-4">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="QR Code Pix"
                    className="w-56 h-56 object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-56 h-56 flex items-center justify-center text-xs text-zinc-600">
                    Gerando QR Code...
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs text-zinc-400">Pix Copia e Cola</label>
                  <button
                    type="button"
                    onClick={handleCopyKey}
                    className="text-[11px] text-zinc-400 hover:text-white underline no-print"
                  >
                    {copiedKey ? 'Chave copiada' : `Copiar só a chave (${payload.pixKey})`}
                  </button>
                </div>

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
                    <span>{copiedCode ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>

                <p className="hidden print:block text-[10px] font-mono break-all border border-zinc-300 p-2 rounded">
                  {brCode}
                </p>
              </div>

              <div className="flex items-start gap-2.5 bg-zinc-950 border border-zinc-800/80 rounded-lg p-3 text-xs text-zinc-400">
                <Info className="w-4 h-4 text-zinc-300 shrink-0 mt-0.5" />
                <span>
                  O QR Code serve para pagar no aplicativo do seu banco, mas não dá baixa automática.
                  Após pagar, envie o comprovante para {payload.beneficiaryName}.
                </span>
              </div>

              <div className="space-y-2.5 no-print">
                <button
                  type="button"
                  onClick={handleShareWhatsApp}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white text-black text-xs font-semibold hover:bg-zinc-200 transition-colors"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Compartilhar no WhatsApp</span>
                </button>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={handleDownloadPdf}
                    disabled={downloadingPdf || !brCode}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-700 bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 transition-colors"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>{downloadingPdf ? 'Gerando PDF...' : 'Baixar PDF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-zinc-800 bg-zinc-950 text-xs font-medium text-zinc-200 hover:border-zinc-600 transition-colors"
                  >
                    <Printer className="w-4 h-4" />
                    <span>Imprimir</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
