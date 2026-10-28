import { PixKeyType } from '../types/index';

/**
 * pixOfficial.ts
 * Gera o payload do Pix estático ("Pix Copia e Cola" / BR Code) conforme o
 * Manual de Padrões para Iniciação do Pix do Banco Central do Brasil.
 *
 * Baseado na referência oficial Bacen (EMVCo) e compatível com pixPayload_94315384.js.
 */

const GUI_PIX = 'br.gov.bcb.pix';

// ---------------------------------------------------------------------------
// Utilitários
// ---------------------------------------------------------------------------

/** Remove acentos e qualquer caractere fora do ASCII imprimível. */
export const paraAscii = (texto: string = ''): string =>
  String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();

/** Monta um campo TLV: ID (2) + tamanho (2) + valor. */
export const campo = (id: string, valor: string): string =>
  `${id}${String(valor.length).padStart(2, '0')}${valor}`;

/** Alias para compatibilidade anterior */
export const formatEmvField = campo;

/** CRC16-CCITT (poly 0x1021, init 0xFFFF) – exigido pelo campo 63 do BR Code. */
export function crc16(texto: string): string {
  let crc = 0xffff;
  for (let i = 0; i < texto.length; i++) {
    crc ^= texto.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
      crc &= 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Alias para compatibilidade anterior */
export const calculateCrc16 = crc16;

/** Normaliza texto de recebedor ou cidade */
export const normalizeMerchantText = (text: string, maxLength: number): string => {
  const ascii = paraAscii(text).toUpperCase();
  return ascii.slice(0, maxLength) || 'EMPRESA';
};

// ---------------------------------------------------------------------------
// Validação / normalização das chaves
// ---------------------------------------------------------------------------

export function validarCPF(cpf: string): boolean {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const dv = (base: string) => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (base.length + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(cpf.slice(0, 9)) === Number(cpf[9]) && dv(cpf.slice(0, 10)) === Number(cpf[10]);
}

/** Aceita CNPJ numérico e o novo CNPJ alfanumérico (12 caracteres + 2 dígitos verificadores). */
export function validarCNPJ(cnpj: string): boolean {
  if (!/^[A-Z0-9]{12}\d{2}$/.test(cnpj) || /^(.)\1{13}$/.test(cnpj)) return false;
  const valor = (c: string) => c.charCodeAt(0) - 48; // dígitos 0-9, letras A=17 ... Z=42
  const dv = (base: string) => {
    const pesos =
      base.length === 12
        ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += valor(base[i]) * pesos[i];
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(cnpj.slice(0, 12)) === Number(cnpj[12]) && dv(cnpj.slice(0, 13)) === Number(cnpj[13]);
}

export const normalizarTipo = (tipo: string = ''): 'cpf' | 'cnpj' | 'telefone' | 'email' | 'aleatoria' => {
  const t = String(tipo || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z]/g, '');

  if (t === 'cpf') return 'cpf';
  if (t === 'cnpj') return 'cnpj';
  if (['telefone', 'celular', 'fone', 'phone'].includes(t)) return 'telefone';
  if (['email', 'mail'].includes(t)) return 'email';
  if (['aleatoria', 'evp', 'chavealeatoria', 'random'].includes(t)) return 'aleatoria';
  return 'email'; // fallback seguro
};

/** Devolve a chave no formato exigido pelo Pix, conforme o tipo. */
export function normalizarChavePix(chave: string, tipo?: string): string {
  const t = normalizarTipo(tipo);
  const bruta = String(chave ?? '').trim();

  switch (t) {
    case 'cpf': {
      const cpf = bruta.replace(/\D/g, '');
      return cpf.slice(0, 11);
    }
    case 'cnpj': {
      const cnpj = bruta.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      return cnpj.slice(0, 14);
    }
    case 'telefone': {
      let d = bruta.replace(/\D/g, '');
      if (!(d.startsWith('55') && (d.length === 12 || d.length === 13))) {
        if (d.length === 10 || d.length === 11) d = `55${d}`;
      }
      return `+${d}`; // formato internacional exigido pelo Bacen: +5511999998888
    }
    case 'email': {
      return bruta.toLowerCase();
    }
    case 'aleatoria': {
      return bruta.toLowerCase();
    }
    default:
      return bruta;
  }
}

/** Alias para formatPixKey */
export const formatPixKey = (rawKey: string, type?: PixKeyType): string => {
  return normalizarChavePix(rawKey, type);
};

// ---------------------------------------------------------------------------
// Identificadores de Cliente e Boleto
// ---------------------------------------------------------------------------

/**
 * Extrai ou garante o código numérico estável do cliente (ex: "1001", "1002")
 */
export const getClientCode = (client: { id: string; clientCode?: string } | string): string => {
  if (typeof client === 'object' && client.clientCode && client.clientCode.trim()) {
    return client.clientCode.trim();
  }

  const idStr = typeof client === 'object' ? client.id : client;
  if (!idStr) return '1001';

  const match = idStr.match(/^cli_(\d+)$/);
  if (match) {
    const num = parseInt(match[1], 10);
    return (1000 + num).toString();
  }

  const digits = idStr.replace(/\D/g, '');
  if (digits.length >= 4) {
    return digits.slice(-4);
  }

  return '1001';
};

/**
 * Gera o Identificador Único do Boleto:
 * BOL + Código do Cliente + Sequência da fatura (ex: BOL1001-0001)
 */
export const generateBoletoCode = (
  clientOrCode: { id: string; clientCode?: string } | string,
  invoiceOrSeq: { id?: string; referenceMonth?: string } | string | number,
  fallbackIndex: number = 1
): string => {
  const clientCode =
    typeof clientOrCode === 'string' && /^\d+$/.test(clientOrCode)
      ? clientOrCode
      : getClientCode(clientOrCode);

  let seqStr = '0001';

  if (typeof invoiceOrSeq === 'number') {
    seqStr = Math.max(1, invoiceOrSeq).toString().padStart(4, '0');
  } else if (typeof invoiceOrSeq === 'string') {
    const digits = invoiceOrSeq.replace(/\D/g, '');
    if (digits.length >= 4) {
      seqStr = digits.slice(-4);
    } else if (digits.length > 0) {
      seqStr = digits.padStart(4, '0');
    } else {
      seqStr = fallbackIndex.toString().padStart(4, '0');
    }
  } else if (invoiceOrSeq && typeof invoiceOrSeq === 'object' && invoiceOrSeq.id) {
    const digits = invoiceOrSeq.id.replace(/\D/g, '');
    if (digits.length >= 4) {
      seqStr = digits.slice(-4);
    } else if (digits.length > 0) {
      seqStr = digits.padStart(4, '0');
    } else {
      seqStr = fallbackIndex.toString().padStart(4, '0');
    }
  }

  return `BOL${clientCode}-${seqStr}`;
};

// ---------------------------------------------------------------------------
// Valor
// ---------------------------------------------------------------------------

/** Aceita number (10.5) ou string ("10.50", "1.234,56", "R$ 10,50"). Retorna "10.50" ou null. */
export function formatarValor(valor: number | string | undefined | null): string | null {
  if (valor === undefined || valor === null || valor === '') return null;
  let n: number;
  if (typeof valor === 'number') {
    n = valor;
  } else {
    const s = String(valor).replace(/[^\d,.-]/g, '');
    n = s.includes(',') ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s);
  }
  if (!Number.isFinite(n) || n <= 0) return null;
  const texto = n.toFixed(2);
  if (texto.length > 13) return null;
  return texto;
}

// ---------------------------------------------------------------------------
// Geração Oficial do Payload
// ---------------------------------------------------------------------------

export interface GerarPayloadPixParams {
  chavePix: string;
  tipoChave?: string;
  valor?: number | string | null;
  nomeRecebedor: string;
  cidade: string;
  identBoleto?: string;
  incluirTxid?: boolean;
}

/**
 * Gera o payload "Pix Copia e Cola" de um Pix estático conforme especificações do Bacen
 */
export function gerarPayloadPix({
  chavePix,
  tipoChave,
  valor,
  nomeRecebedor,
  cidade,
  identBoleto = '',
  incluirTxid = true,
}: GerarPayloadPixParams): string {
  const chave = normalizarChavePix(chavePix || 'financeiro@benesaudecard.com.br', tipoChave);

  const nome = paraAscii(nomeRecebedor || 'BENESAUDE BENEFICIOS').toUpperCase().slice(0, 25);
  const cid = paraAscii(cidade || 'SAO PAULO').toUpperCase().slice(0, 15);

  const valorTxt = formatarValor(valor);

  // Campo 26 (Merchant Account Information) tem limite de 99 caracteres no total
  const maxDescricao = 99 - campo('00', GUI_PIX).length - campo('01', chave).length - 4;
  const descricao = paraAscii(identBoleto).slice(0, Math.max(maxDescricao, 0));

  const contaPix =
    campo('00', GUI_PIX) +
    campo('01', chave) +
    (descricao ? campo('02', descricao) : '');

  // Subcampo txid (campo 62-05): caracteres alfanuméricos até 25 caracteres
  const txid = incluirTxid
    ? String(identBoleto).replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***'
    : '***';

  const semCrc =
    campo('00', '01') + // Payload Format Indicator
    campo('01', '11') + // 11 = QR estático (reutilizável)
    campo('26', contaPix) + // Dados da conta Pix
    campo('52', '0000') + // MCC
    campo('53', '986') + // Moeda: BRL
    (valorTxt ? campo('54', valorTxt) : '') +
    campo('58', 'BR') +
    campo('59', nome) +
    campo('60', cid) +
    campo('62', campo('05', txid)) + // TxID
    '6304'; // ID + tamanho do CRC

  return semCrc + crc16(semCrc);
}

export interface OfficialPixParams {
  pixKey: string;
  pixKeyType?: PixKeyType;
  merchantName?: string;
  merchantCity?: string;
  amount: number;
  txid: string; // Ex: BOL1001-0001
  identBoleto?: string;
  incluirTxid?: boolean;
}

/**
 * Constrói o Payload Oficial do Banco Central do Brasil (BR Code Estático) com CRC-16
 */
export const buildOfficialPixPayload = (params: OfficialPixParams): string => {
  return gerarPayloadPix({
    chavePix: params.pixKey,
    tipoChave: params.pixKeyType,
    valor: params.amount,
    nomeRecebedor: params.merchantName || 'BENESAUDE BENEFICIOS',
    cidade: params.merchantCity || 'SAO PAULO',
    identBoleto: params.identBoleto || params.txid || '',
    incluirTxid: params.incluirTxid !== false,
  });
};
