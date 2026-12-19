import { useEffect, useState } from 'react';
import { formatCentsBRL, RULE_META } from '../../lib/calculations';
import {
  buildPixBrCode,
  generatePixQrDataUrl,
  PIX_KEY_TYPE_LABELS,
  resolvePixKeyType,
} from '../../lib/pix';
import type {
  Category,
  Division,
  DivisionSummary,
  Expense,
  Participant,
  Payment,
} from '../../types';

interface PrintableReportProps {
  division: Division;
  participants: Participant[];
  categories: Category[];
  expenses: Expense[];
  payments: Payment[];
  summary: DivisionSummary;
}

interface PrintablePixEntry {
  id: string;
  title: string;
  subtitle: string;
  amountCents: number;
  beneficiary: string;
  pixKey: string;
  brCode: string;
  qrDataUrl: string;
}

export function PrintableReport({
  division,
  participants,
  categories,
  expenses,
  payments,
  summary,
}: PrintableReportProps) {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const partMap = new Map(participants.map((p) => [p.id, p.name]));
  const participantObjMap = new Map(participants.map((p) => [p.id, p]));

  const [divisionPixQr, setDivisionPixQr] = useState<{ brCode: string; qrDataUrl: string } | null>(
    null
  );
  const [individualPixEntries, setIndividualPixEntries] = useState<PrintablePixEntry[]>([]);

  useEffect(() => {
    let cancelled = false;

    const buildAllQrCodes = async () => {
      // 1. Division-level general Pix QR Code (open amount so anyone can pay)
      if (division.pixKey && division.pixKey.trim() && division.pixKeyType !== 'none') {
        const divRes = buildPixBrCode({
          pixKey: division.pixKey,
          pixKeyType: division.pixKeyType,
          beneficiaryName: division.pixBeneficiary || division.organizerName || 'Division X',
          city: division.pixCity || 'BRASIL',
          amountCents: 0,
          txid: `DX${division.id.slice(-8)}`,
          description: division.name,
        });
        if (divRes.valid) {
          try {
            const url = await generatePixQrDataUrl(divRes.payload);
            if (!cancelled) {
              setDivisionPixQr({ brCode: divRes.payload, qrDataUrl: url });
            }
          } catch {
            if (!cancelled) setDivisionPixQr(null);
          }
        } else if (!cancelled) {
          setDivisionPixQr(null);
        }
      } else if (!cancelled) {
        setDivisionPixQr(null);
      }

      // 2. Pending charges & direct settlements (up to 16 entries for clean PDF size)
      const candidates: Array<Omit<PrintablePixEntry, 'qrDataUrl'>> = [];

      if (summary.reimbursementTransfers.length > 0) {
        summary.reimbursementTransfers.forEach((tr, idx) => {
          const recipient = participantObjMap.get(tr.toParticipantId);
          const key = recipient?.pixKey?.trim() || '';
          const type = recipient?.pixKeyType || 'auto';
          if (!key || type === 'none') return;

          const res = buildPixBrCode({
            pixKey: key,
            pixKeyType: type,
            beneficiaryName: tr.toName,
            city: 'BRASIL',
            amountCents: tr.amountCents,
            txid: `DXAC${division.id.slice(-4)}${idx + 1}`,
            description: `Acerto ${tr.fromName}`,
          });

          if (res.valid) {
            candidates.push({
              id: `tr-${idx}`,
              title: `${tr.fromName} paga para ${tr.toName}`,
              subtitle: 'Acerto direto entre pessoas',
              amountCents: tr.amountCents,
              beneficiary: tr.toName,
              pixKey: res.sanitizedKey || key,
              brCode: res.payload,
            });
          }
        });
      }

      if (division.pixKey && division.pixKey.trim() && division.pixKeyType !== 'none') {
        const pendingList = Object.values(summary.participantSummaries)
          .filter((s) => s.pendingCents > 0)
          .sort((a, b) => b.pendingCents - a.pendingCents)
          .slice(0, 12);

        for (const s of pendingList) {
          const res = buildPixBrCode({
            pixKey: division.pixKey,
            pixKeyType: division.pixKeyType,
            beneficiaryName: division.pixBeneficiary || division.organizerName || 'Division X',
            city: division.pixCity || 'BRASIL',
            amountCents: s.pendingCents,
            txid: `DX${division.id.slice(-6)}${s.participant.id.slice(-6)}`,
            description: division.name,
          });
          if (res.valid) {
            candidates.push({
              id: `part-${s.participant.id}`,
              title: `Cobrança: ${s.participant.name}`,
              subtitle: 'Saldo pendente da divisão',
              amountCents: s.pendingCents,
              beneficiary: division.pixBeneficiary || division.organizerName || 'Organizador',
              pixKey: res.sanitizedKey || division.pixKey,
              brCode: res.payload,
            });
          }
        }
      }

      const built: PrintablePixEntry[] = [];
      for (const item of candidates.slice(0, 16)) {
        try {
          const url = await generatePixQrDataUrl(item.brCode);
          built.push({ ...item, qrDataUrl: url });
        } catch {
          // Skip failed QR image
        }
      }

      if (!cancelled) {
        setIndividualPixEntries(built);
      }
    };

    void buildAllQrCodes();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [division, participants, summary]);

  const resolvedDivisionType =
    division.pixKey && division.pixKeyType !== 'none'
      ? resolvePixKeyType(division.pixKey, division.pixKeyType)
      : null;

  return (
    <div className="print-only text-black bg-white space-y-6 text-xs">
      <header className="border-b-2 border-black pb-3 flex items-end justify-between">
        <div>
          <p className="text-[10px] uppercase tracking-widest text-zinc-600">
            Division X · Relatório Financeiro
          </p>
          <h1 className="text-xl font-bold text-black">{division.name}</h1>
          {division.description && <p className="text-zinc-700 mt-0.5">{division.description}</p>}
          <p className="text-zinc-700">
            Data: {division.eventDate || 'Não informada'} · Organizador:{' '}
            {division.organizerName || 'Não informado'}
          </p>
        </div>
        <div className="text-right font-mono">
          <p>Total Geral: {formatCentsBRL(summary.totalExpensesCents)}</p>
          <p>Pago: {formatCentsBRL(summary.totalPaidCents)}</p>
          <p className="font-bold">Pendente: {formatCentsBRL(summary.totalPendingCents)}</p>
        </div>
      </header>

      {division.pixKey && division.pixKeyType !== 'none' && (
        <section className="border border-zinc-300 p-3 rounded flex items-start justify-between gap-4">
          <div className="space-y-1.5 min-w-0 flex-1">
            <p className="font-bold text-sm">Dados Pix Padrão para Pagamento</p>
            <p>
              <strong>Recebedor:</strong> {division.pixBeneficiary || division.organizerName}
            </p>
            <p>
              <strong>
                Chave Pix ({resolvedDivisionType ? PIX_KEY_TYPE_LABELS[resolvedDivisionType] : 'PIX'}):
              </strong>{' '}
              <span className="font-mono">{division.pixKey}</span>
            </p>
            {divisionPixQr?.brCode && (
              <div className="pt-1">
                <p className="text-[10px] font-semibold uppercase text-zinc-600">
                  Pix Copia e Cola (valor aberto):
                </p>
                <p className="text-[10px] font-mono break-all bg-zinc-50 border border-zinc-200 p-1.5 rounded mt-0.5">
                  {divisionPixQr.brCode}
                </p>
              </div>
            )}
          </div>
          {divisionPixQr?.qrDataUrl && (
            <div className="shrink-0 text-center">
              <img
                src={divisionPixQr.qrDataUrl}
                alt="QR Code Pix da Divisão"
                className="w-24 h-24 object-contain border border-zinc-200 p-1"
              />
              <p className="text-[9px] text-zinc-600 mt-0.5">QR Code Pix</p>
            </div>
          )}
        </section>
      )}

      <section>
        <h2 className="font-bold text-sm border-b border-zinc-400 pb-1 mb-2">
          1. Resumo por Participante ({participants.length})
        </h2>
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-zinc-400">
              <th className="py-1.5">Participante</th>
              <th className="py-1.5 text-right">Atribuído</th>
              <th className="py-1.5 text-right">Pago</th>
              <th className="py-1.5 text-right">Pendente / A Receber</th>
            </tr>
          </thead>
          <tbody>
            {Object.values(summary.participantSummaries).map((s) => (
              <tr key={s.participant.id} className="border-b border-zinc-200">
                <td className="py-1.5 font-medium">{s.participant.name}</td>
                <td className="py-1.5 text-right font-mono">{formatCentsBRL(s.assignedCents)}</td>
                <td className="py-1.5 text-right font-mono">{formatCentsBRL(s.paidCents)}</td>
                <td className="py-1.5 text-right font-mono font-bold">
                  {s.creditCents > 0
                    ? `+${formatCentsBRL(s.creditCents)} (a receber)`
                    : formatCentsBRL(s.pendingCents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2 className="font-bold text-sm border-b border-zinc-400 pb-1 mb-2">
          2. Despesas e Regras de Divisão ({expenses.length})
        </h2>
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-zinc-400">
              <th className="py-1.5">Despesa</th>
              <th className="py-1.5">Categoria</th>
              <th className="py-1.5">Regra</th>
              <th className="py-1.5 text-right">Valor Total</th>
            </tr>
          </thead>
          <tbody>
            {expenses.map((exp) => (
              <tr key={exp.id} className="border-b border-zinc-200">
                <td className="py-1.5 font-medium">{exp.name}</td>
                <td className="py-1.5">{catMap.get(exp.categoryId) || 'Geral'}</td>
                <td className="py-1.5">{RULE_META[exp.ruleType]?.label || exp.ruleType}</td>
                <td className="py-1.5 text-right font-mono">
                  {formatCentsBRL(exp.totalAmountCents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section>
        <h2 className="font-bold text-sm border-b border-zinc-400 pb-1 mb-2">
          3. Lançamentos de Pagamento ({payments.length})
        </h2>
        {payments.length === 0 ? (
          <p className="text-zinc-600">Nenhum pagamento registrado.</p>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-zinc-400">
                <th className="py-1.5">Data</th>
                <th className="py-1.5">Participante</th>
                <th className="py-1.5">Método</th>
                <th className="py-1.5">Status</th>
                <th className="py-1.5 text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((pay) => (
                <tr key={pay.id} className="border-b border-zinc-200">
                  <td className="py-1.5 font-mono">{pay.paymentDate}</td>
                  <td className="py-1.5">{partMap.get(pay.participantId) || '—'}</td>
                  <td className="py-1.5">{pay.method.toUpperCase()}</td>
                  <td className="py-1.5">
                    {pay.status === 'confirmed' ? 'Confirmado' : 'Estornado'}
                  </td>
                  <td className="py-1.5 text-right font-mono">{formatCentsBRL(pay.amountCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {individualPixEntries.length > 0 && (
        <section className="break-inside-avoid-page">
          <h2 className="font-bold text-sm border-b border-zinc-400 pb-1 mb-2">
            4. QR Codes e Pix Copia e Cola por Cobrança
          </h2>
          <p className="text-[10px] text-zinc-600 mb-3">
            A geração do QR Code não confirma o pagamento automaticamente; após pagar, dê baixa na aba Pagamentos.
          </p>
          <div className="grid grid-cols-2 gap-3">
            {individualPixEntries.map((entry) => (
              <div
                key={entry.id}
                className="border border-zinc-300 rounded p-2.5 flex items-start gap-2.5 break-inside-avoid"
              >
                <img
                  src={entry.qrDataUrl}
                  alt={`QR Code Pix - ${entry.title}`}
                  className="w-20 h-20 object-contain shrink-0 border border-zinc-200 p-0.5"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="font-bold text-[11px] leading-tight">{entry.title}</p>
                  <p className="font-mono font-bold text-xs">{formatCentsBRL(entry.amountCents)}</p>
                  <p className="text-[10px] text-zinc-700 truncate">
                    Recebedor: {entry.beneficiary}
                  </p>
                  <p className="text-[9px] font-mono break-all text-zinc-600 mt-1">
                    {entry.brCode}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
