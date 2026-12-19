import type {
  Category,
  Division,
  DivisionSnapshot,
  DivisionSummary,
  Expense,
  Participant,
  Payment,
} from '../types';
import { formatCentsBRL, parseBRLToCents, RULE_META } from './calculations';

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes(';')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function exportParticipantsCsv(
  divisionName: string,
  participants: Participant[],
  summary: DivisionSummary
): void {
  const headers = [
    'Nome',
    'CodigoInterno',
    'Telefone',
    'ChavePix',
    'Ativo',
    'AtribuidoBRL',
    'PagoBRL',
    'PendenteBRL',
    'Observacoes',
  ];
  const rows = participants.map((p) => {
    const s = summary.participantSummaries[p.id];
    return [
      p.name,
      p.internalCode,
      p.phone,
      p.pixKey,
      p.active ? 'Sim' : 'Não',
      ((s?.grossPayableCents ?? 0) / 100).toFixed(2),
      ((s?.paidCents ?? 0) / 100).toFixed(2),
      ((s?.pendingCents ?? 0) / 100).toFixed(2),
      p.notes,
    ].map(escapeCsvCell);
  });

  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  downloadTextFile(
    `divisionx-participantes-${divisionName.toLowerCase().replace(/\W+/g, '-')}.csv`,
    csv,
    'text/csv;charset=utf-8;'
  );
}

export function exportExpensesCsv(
  divisionName: string,
  expenses: Expense[],
  categories: Category[]
): void {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  const headers = [
    'Nome',
    'Categoria',
    'ValorUnitarioBRL',
    'Quantidade',
    'TotalBRL',
    'Data',
    'Regra',
    'Descricao',
    'Observacoes',
  ];
  const rows = expenses.map((e) =>
    [
      e.name,
      catMap.get(e.categoryId) || 'Geral',
      (e.unitAmountCents / 100).toFixed(2),
      e.quantity,
      (e.totalAmountCents / 100).toFixed(2),
      e.expenseDate,
      RULE_META[e.ruleType]?.label || e.ruleType,
      e.description,
      e.notes,
    ].map(escapeCsvCell)
  );

  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  downloadTextFile(
    `divisionx-despesas-${divisionName.toLowerCase().replace(/\W+/g, '-')}.csv`,
    csv,
    'text/csv;charset=utf-8;'
  );
}

export function exportResultsCsv(divisionName: string, summary: DivisionSummary): void {
  const headers = [
    'Participante',
    'ConsumoAtribuidoBRL',
    'AdiantadoComoPagadorBRL',
    'TotalDevidoBRL',
    'TotalPagoBRL',
    'SaldoPendenteBRL',
    'CreditoReceberBRL',
    'Status',
  ];
  const rows = Object.values(summary.participantSummaries).map((s) =>
    [
      s.participant.name,
      (s.assignedCents / 100).toFixed(2),
      (s.frontedCents / 100).toFixed(2),
      (s.grossPayableCents / 100).toFixed(2),
      (s.paidCents / 100).toFixed(2),
      (s.pendingCents / 100).toFixed(2),
      (s.creditCents / 100).toFixed(2),
      s.status,
    ].map(escapeCsvCell)
  );
  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  downloadTextFile(
    `divisionx-resultados-${divisionName.toLowerCase().replace(/\W+/g, '-')}.csv`,
    csv,
    'text/csv;charset=utf-8;'
  );
}

export function exportPaymentsCsv(
  divisionName: string,
  payments: Payment[],
  participants: Participant[]
): void {
  const pMap = new Map(participants.map((p) => [p.id, p.name]));
  const headers = ['Participante', 'ValorBRL', 'Data', 'Metodo', 'Status', 'Observacoes'];
  const rows = payments.map((pay) =>
    [
      pMap.get(pay.participantId) || pay.participantId,
      (pay.amountCents / 100).toFixed(2),
      pay.paymentDate,
      pay.method,
      pay.status === 'confirmed' ? 'Confirmado' : 'Estornado',
      pay.notes,
    ].map(escapeCsvCell)
  );
  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  downloadTextFile(
    `divisionx-pagamentos-${divisionName.toLowerCase().replace(/\W+/g, '-')}.csv`,
    csv,
    'text/csv;charset=utf-8;'
  );
}

export function parseCsvLines(text: string): string[][] {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  return lines.map((line) => {
    const separator = line.includes(';') && !line.includes(',') ? ';' : ',';
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === separator && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  });
}

export interface ParsedCsvParticipant {
  name: string;
  internalCode: string;
  phone: string;
  pixKey: string;
  notes: string;
  valid: boolean;
  error?: string;
}

export function parseParticipantsCsvPreview(text: string): ParsedCsvParticipant[] {
  const rows = parseCsvLines(text);
  if (rows.length === 0) return [];

  const firstLower = rows[0].map((c) => c.toLowerCase());
  const hasHeader =
    firstLower[0]?.includes('nome') ||
    firstLower[0]?.includes('name') ||
    firstLower[0]?.includes('participante');
  const dataRows = hasHeader ? rows.slice(1) : rows;

  return dataRows.slice(0, 200).map((cols) => {
    const name = (cols[0] || '').slice(0, 100);
    const internalCode = (cols[1] || '').slice(0, 40);
    const phone = (cols[2] || '').slice(0, 30);
    const pixKey = (cols[3] || '').slice(0, 140);
    const notes = (cols[4] || '').slice(0, 500);
    return {
      name,
      internalCode,
      phone,
      pixKey,
      notes,
      valid: name.length >= 1,
      error: name.length >= 1 ? undefined : 'Nome obrigatório',
    };
  });
}

export interface ParsedCsvExpense {
  name: string;
  categoryName: string;
  unitAmountCents: number;
  quantity: number;
  totalAmountCents: number;
  expenseDate: string;
  description: string;
  valid: boolean;
  error?: string;
}

export function parseExpensesCsvPreview(text: string): ParsedCsvExpense[] {
  const rows = parseCsvLines(text);
  if (rows.length === 0) return [];

  const firstLower = rows[0].map((c) => c.toLowerCase());
  const hasHeader =
    firstLower[0]?.includes('nome') ||
    firstLower[0]?.includes('despesa') ||
    firstLower[0]?.includes('item');
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const today = new Date().toISOString().slice(0, 10);

  return dataRows.slice(0, 200).map((cols) => {
    const name = (cols[0] || '').slice(0, 120);
    const categoryName = (cols[1] || 'Outros').slice(0, 60);
    const unitCents = parseBRLToCents(cols[2] || '0');
    const qtyRaw = Number.parseFloat((cols[3] || '1').replace(',', '.'));
    const quantity = Number.isFinite(qtyRaw) && qtyRaw > 0 ? qtyRaw : 1;
    const totalFromCol = cols[4] ? parseBRLToCents(cols[4]) : 0;
    const totalAmountCents = totalFromCol > 0 ? totalFromCol : Math.round(unitCents * quantity);
    const expenseDate = (cols[5] || today).slice(0, 32);
    const description = (cols[6] || '').slice(0, 500);

    const valid = name.length >= 1 && totalAmountCents >= 0;
    return {
      name,
      categoryName,
      unitAmountCents: unitCents > 0 ? unitCents : totalAmountCents,
      quantity,
      totalAmountCents,
      expenseDate,
      description,
      valid,
      error: name.length < 1 ? 'Nome obrigatório' : undefined,
    };
  });
}

export interface DivisionXBackupPayload {
  app: 'Division X';
  version: 1;
  exportedAt: string;
  scope: 'single' | 'all';
  divisions: DivisionSnapshot[];
}

export function exportDivisionJsonBackup(snapshot: DivisionSnapshot): void {
  const payload: DivisionXBackupPayload = {
    app: 'Division X',
    version: 1,
    exportedAt: new Date().toISOString(),
    scope: 'single',
    divisions: [snapshot],
  };
  downloadTextFile(
    `divisionx-backup-${snapshot.division.name.toLowerCase().replace(/\W+/g, '-')}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8;'
  );
}

export function exportAllDivisionsJsonBackup(snapshots: DivisionSnapshot[]): void {
  const payload: DivisionXBackupPayload = {
    app: 'Division X',
    version: 1,
    exportedAt: new Date().toISOString(),
    scope: 'all',
    divisions: snapshots,
  };
  downloadTextFile(
    `divisionx-backup-completo-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8;'
  );
}

export function validateBackupJson(rawText: string): {
  valid: boolean;
  data?: DivisionXBackupPayload;
  error?: string;
} {
  try {
    const parsed = JSON.parse(rawText) as Partial<DivisionXBackupPayload>;
    if (!parsed || parsed.app !== 'Division X' || !Array.isArray(parsed.divisions)) {
      return {
        valid: false,
        error: 'Arquivo JSON inválido: formato de backup Division X não reconhecido.',
      };
    }
    for (const snap of parsed.divisions) {
      if (!snap.division || typeof snap.division.name !== 'string') {
        return { valid: false, error: 'Backup contém divisão sem nome válido.' };
      }
      if (!Array.isArray(snap.participants) || !Array.isArray(snap.expenses)) {
        return { valid: false, error: 'Estrutura de participantes ou despesas ausente no backup.' };
      }
    }
    return { valid: true, data: parsed as DivisionXBackupPayload };
  } catch {
    return { valid: false, error: 'Não foi possível interpretar o arquivo JSON.' };
  }
}

export function formatReportPrintTitle(division: Division): string {
  return `Division X — Relatório: ${division.name} (${formatCentsBRL(0).slice(0, 2)})`;
}
