import QRCode from 'qrcode';
import type { PixKeyType } from '../types';

export type DetectedPixKeyType = Exclude<PixKeyType, 'auto' | 'none'>;

export const PIX_KEY_TYPE_LABELS: Record<DetectedPixKeyType, string> = {
  cpf: 'CPF',
  cnpj: 'CNPJ',
  email: 'E-mail',
  phone: 'Telefone',
  random: 'Chave aleatória (EVP)',
};

export const PIX_KEY_OPTIONS: Array<{ value: PixKeyType; label: string }> = [
  { value: 'auto', label: 'Detectar automaticamente' },
  { value: 'none', label: 'Sem chave Pix configurada' },
  { value: 'cpf', label: 'CPF' },
  { value: 'cnpj', label: 'CNPJ' },
  { value: 'email', label: 'E-mail' },
  { value: 'phone', label: 'Telefone' },
  { value: 'random', label: 'Chave aleatória (EVP)' },
];

export interface PixValidationResult {
  valid: boolean;
  sanitizedKey: string;
  detectedType?: DetectedPixKeyType;
  error?: string;
}

function isValidCpfDigits(digits: string): boolean {
  if (digits.length !== 11 || /^(\d)\1{10}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i += 1) {
    sum += Number(digits[i]) * (10 - i);
  }
  let rem = (sum * 10) % 11;
  if (rem === 10) rem = 0;
  if (rem !== Number(digits[9])) return false;

  sum = 0;
  for (let i = 0; i < 10; i += 1) {
    sum += Number(digits[i]) * (11 - i);
  }
  rem = (sum * 10) % 11;
  if (rem === 10) rem = 0;
  return rem === Number(digits[10]);
}

export function detectPixKeyType(key: string): DetectedPixKeyType | null {
  const raw = key.trim();
  if (!raw) return null;

  // 1. E-mail
  if (raw.includes('@') && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
    return 'email';
  }

  // 2. Chave aleatória padrão BACEN (UUID v4)
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)) {
    return 'random';
  }

  const digits = raw.replace(/\D/g, '');
  const hasOnlyPhoneOrDocChars = /^[\d\s().+\-/]+$/.test(raw);

  if (hasOnlyPhoneOrDocChars && digits.length > 0) {
    // Telefone com prefixo internacional (+), parênteses ou espaçamento típico de DDD + número
    if (
      raw.startsWith('+') ||
      (raw.includes('(') && raw.includes(')')) ||
      /^\d{2}\s+\d{4,5}-?\d{4}$/.test(raw)
    ) {
      if (digits.length >= 10 && digits.length <= 13) {
        return 'phone';
      }
    }

    // CNPJ (14 dígitos sem '+' inicial)
    if (digits.length === 14 && !raw.startsWith('+')) {
      return 'cnpj';
    }

    // Telefone com DDI 55 (12 ou 13 dígitos)
    if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) {
      return 'phone';
    }

    // CPF formatado explicitamente (ex: 123.456.789-00)
    if (digits.length === 11 && raw.includes('.') && raw.includes('-')) {
      return 'cpf';
    }

    // Telefone fixo (10 dígitos: DDD + 8 dígitos)
    if (digits.length === 10) {
      return 'phone';
    }

    // 11 dígitos sem formatação explícita: desambigua CPF vs celular
    if (digits.length === 11) {
      if (isValidCpfDigits(digits)) {
        return 'cpf';
      }
      const ddd = Number(digits.slice(0, 2));
      if (ddd >= 11 && ddd <= 99 && digits[2] === '9') {
        return 'phone';
      }
      return 'cpf';
    }
  }

  // Fallback para chaves aleatórias/EVP sem hífens
  if (!/\s/.test(raw) && /[a-zA-Z]/.test(raw) && raw.length >= 10 && raw.length <= 77) {
    return 'random';
  }

  return null;
}

export function resolvePixKeyType(
  key: string,
  keyType?: PixKeyType
): DetectedPixKeyType | null {
  if (keyType === 'none') return null;
  if (!keyType || keyType === 'auto') {
    return detectPixKeyType(key);
  }
  return keyType;
}

function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9 .\-_/]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function validateAndSanitizePixKey(key: string, keyType: PixKeyType): PixValidationResult {
  const raw = key.trim();
  if (!raw || keyType === 'none') {
    return { valid: false, sanitizedKey: '', error: 'Chave Pix não configurada.' };
  }

  if (keyType === 'auto') {
    const detected = detectPixKeyType(raw);
    if (!detected) {
      return {
        valid: false,
        sanitizedKey: raw,
        error:
          'Não foi possível detectar o tipo da chave Pix. Informe CPF, CNPJ, e-mail, telefone ou chave aleatória.',
      };
    }
    return validateAndSanitizePixKey(raw, detected);
  }

  switch (keyType) {
    case 'cpf': {
      const digits = raw.replace(/\D/g, '');
      if (digits.length !== 11) {
        return { valid: false, sanitizedKey: digits, error: 'CPF deve conter 11 dígitos.' };
      }
      return { valid: true, sanitizedKey: digits, detectedType: 'cpf' };
    }
    case 'cnpj': {
      const digits = raw.replace(/\D/g, '');
      if (digits.length !== 14) {
        return { valid: false, sanitizedKey: digits, error: 'CNPJ deve conter 14 dígitos.' };
      }
      return { valid: true, sanitizedKey: digits, detectedType: 'cnpj' };
    }
    case 'phone': {
      const digits = raw.replace(/\D/g, '');
      const normalized =
        digits.startsWith('55') && digits.length >= 12 ? `+${digits}` : `+55${digits}`;
      if (normalized.length < 13 || normalized.length > 14) {
        return {
          valid: false,
          sanitizedKey: normalized,
          error: 'Telefone Pix inválido (use DDD + número).',
        };
      }
      return { valid: true, sanitizedKey: normalized, detectedType: 'phone' };
    }
    case 'email': {
      const email = raw.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return { valid: false, sanitizedKey: email, error: 'E-mail Pix inválido.' };
      }
      return { valid: true, sanitizedKey: email, detectedType: 'email' };
    }
    case 'random': {
      if (raw.length < 10 || raw.length > 77) {
        return { valid: false, sanitizedKey: raw, error: 'Chave aleatória EVP inválida.' };
      }
      return { valid: true, sanitizedKey: raw, detectedType: 'random' };
    }
    default:
      return { valid: false, sanitizedKey: raw, error: 'Tipo de chave Pix inválido.' };
  }
}

function tlv(id: string, value: string): string {
  const len = value.length.toString().padStart(2, '0');
  return `${id}${len}${value}`;
}

function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j += 1) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export interface PixChargeInput {
  pixKey: string;
  pixKeyType: PixKeyType;
  beneficiaryName: string;
  city?: string;
  amountCents: number;
  txid?: string;
  description?: string;
}

export function buildPixBrCode(input: PixChargeInput): {
  valid: boolean;
  payload: string;
  sanitizedKey?: string;
  detectedType?: DetectedPixKeyType;
  error?: string;
} {
  const keyCheck = validateAndSanitizePixKey(input.pixKey, input.pixKeyType);
  if (!keyCheck.valid) {
    return { valid: false, payload: '', error: keyCheck.error };
  }

  const beneficiary = stripDiacritics(input.beneficiaryName || 'RECEBEDOR DIVISION X').slice(0, 25);
  if (!beneficiary) {
    return { valid: false, payload: '', error: 'Nome de quem vai receber é obrigatório.' };
  }

  const city = stripDiacritics(input.city || 'BRASIL').slice(0, 15) || 'BRASIL';
  const txidClean =
    (input.txid || 'DIVISIONX')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 25) || 'DIVISIONX';

  const merchantGui = tlv('00', 'br.gov.bcb.pix');
  const merchantKey = tlv('01', keyCheck.sanitizedKey);
  const merchantDesc = input.description
    ? tlv('02', stripDiacritics(input.description).slice(0, 40))
    : '';
  const merchantAccountInfo = tlv('26', `${merchantGui}${merchantKey}${merchantDesc}`);

  const amountField =
    input.amountCents > 0 ? tlv('54', (input.amountCents / 100).toFixed(2)) : '';

  const additionalData = tlv('62', tlv('05', txidClean));

  const basePayload =
    tlv('00', '01') +
    merchantAccountInfo +
    tlv('52', '0000') +
    tlv('53', '986') +
    amountField +
    tlv('58', 'BR') +
    tlv('59', beneficiary.toUpperCase()) +
    tlv('60', city.toUpperCase()) +
    additionalData +
    '6304';

  const crc = crc16Ccitt(basePayload);
  return {
    valid: true,
    payload: `${basePayload}${crc}`,
    sanitizedKey: keyCheck.sanitizedKey,
    detectedType: keyCheck.detectedType,
  };
}

export async function generatePixQrDataUrl(brCode: string): Promise<string> {
  return QRCode.toDataURL(brCode, {
    width: 280,
    margin: 2,
    color: {
      dark: '#000000',
      light: '#ffffff',
    },
    errorCorrectionLevel: 'M',
  });
}

export interface ShareablePixPayload {
  pixKey: string;
  pixKeyType: PixKeyType;
  beneficiaryName: string;
  amountCents: number;
  txid?: string;
  description?: string;
  payerName?: string;
  divisionName?: string;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): string {
  const normalized = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(`${normalized}${pad}`);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodeShareablePixUrl(payload: ShareablePixPayload): string {
  const compact: Record<string, string | number> = {
    k: payload.pixKey.trim(),
    t: payload.pixKeyType,
    b: payload.beneficiaryName.trim(),
    a: Math.max(0, Math.round(payload.amountCents)),
  };
  if (payload.txid) compact.tx = payload.txid.slice(0, 25);
  if (payload.description) compact.d = payload.description.slice(0, 60);
  if (payload.payerName) compact.p = payload.payerName.slice(0, 60);
  if (payload.divisionName) compact.dv = payload.divisionName.slice(0, 80);

  const token = toBase64Url(JSON.stringify(compact));
  if (typeof window === 'undefined') {
    return `?pix=${token}`;
  }
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?pix=${token}`;
}

export function decodeShareablePixFromUrl(search?: string): ShareablePixPayload | null {
  try {
    const queryString = search ?? (typeof window !== 'undefined' ? window.location.search : '');
    if (!queryString) return null;
    const params = new URLSearchParams(queryString);
    const token = params.get('pix');
    if (!token) return null;

    const parsed = JSON.parse(fromBase64Url(token)) as Record<string, unknown>;
    if (
      typeof parsed.k !== 'string' ||
      !parsed.k.trim() ||
      typeof parsed.b !== 'string' ||
      typeof parsed.a !== 'number'
    ) {
      return null;
    }

    const validTypes: PixKeyType[] = ['auto', 'cpf', 'cnpj', 'email', 'phone', 'random'];
    const rawType = typeof parsed.t === 'string' ? (parsed.t as PixKeyType) : 'auto';
    const pixKeyType: PixKeyType = validTypes.includes(rawType) ? rawType : 'auto';

    return {
      pixKey: parsed.k,
      pixKeyType,
      beneficiaryName: parsed.b,
      amountCents: Math.max(0, Math.round(parsed.a)),
      txid: typeof parsed.tx === 'string' ? parsed.tx : undefined,
      description: typeof parsed.d === 'string' ? parsed.d : undefined,
      payerName: typeof parsed.p === 'string' ? parsed.p : undefined,
      divisionName: typeof parsed.dv === 'string' ? parsed.dv : undefined,
    };
  } catch {
    return null;
  }
}
