/**
 * pixPayload.js
 * Gera o payload do Pix estático ("Pix Copia e Cola" / BR Code) conforme o
 * Manual de Padrões para Iniciação do Pix do Banco Central do Brasil.
 *
 * Sem dependências. Funciona no navegador (React) e no Node.
 */

const GUI_PIX = 'br.gov.bcb.pix';

// ---------------------------------------------------------------------------
// Utilitários
// ---------------------------------------------------------------------------

/** Remove acentos e qualquer caractere fora do ASCII imprimível. */
const paraAscii = (texto = '') =>
  String(texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]/g, '')
    .trim();

/** Monta um campo TLV: ID (2) + tamanho (2) + valor. */
const campo = (id, valor) => `${id}${String(valor.length).padStart(2, '0')}${valor}`;

/** CRC16-CCITT (poly 0x1021, init 0xFFFF) – exigido pelo campo 63 do BR Code. */
export function crc16(texto) {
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

// ---------------------------------------------------------------------------
// Validação / normalização das chaves
// ---------------------------------------------------------------------------

export function validarCPF(cpf) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  const dv = (base) => {
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += Number(base[i]) * (base.length + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(cpf.slice(0, 9)) === Number(cpf[9]) && dv(cpf.slice(0, 10)) === Number(cpf[10]);
}

/** Aceita CNPJ numérico e o novo CNPJ alfanumérico (12 caracteres + 2 dígitos verificadores). */
export function validarCNPJ(cnpj) {
  if (!/^[A-Z0-9]{12}\d{2}$/.test(cnpj) || /^(.)\1{13}$/.test(cnpj)) return false;
  const valor = (c) => c.charCodeAt(0) - 48; // dígitos 0-9, letras A=17 ... Z=42
  const dv = (base) => {
    const pesos = base.length === 12
      ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
      : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let soma = 0;
    for (let i = 0; i < base.length; i++) soma += valor(base[i]) * pesos[i];
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(cnpj.slice(0, 12)) === Number(cnpj[12]) && dv(cnpj.slice(0, 13)) === Number(cnpj[13]);
}

const normalizarTipo = (tipo = '') => {
  const t = String(tipo).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
  if (t === 'cpf') return 'cpf';
  if (t === 'cnpj') return 'cnpj';
  if (['telefone', 'celular', 'fone', 'phone'].includes(t)) return 'telefone';
  if (['email', 'mail'].includes(t)) return 'email';
  if (['aleatoria', 'evp', 'chavealeatoria'].includes(t)) return 'aleatoria';
  throw new Error(`Tipo de chave Pix inválido: "${tipo}". Use cpf, cnpj, telefone, email ou aleatoria.`);
};

/** Devolve a chave no formato exigido pelo Pix, conforme o tipo. */
export function normalizarChavePix(chave, tipo) {
  const t = normalizarTipo(tipo);
  const bruta = String(chave ?? '').trim();

  switch (t) {
    case 'cpf': {
      const cpf = bruta.replace(/\D/g, '');
      if (!validarCPF(cpf)) throw new Error('CPF inválido.');
      return cpf;
    }
    case 'cnpj': {
      const cnpj = bruta.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
      if (!validarCNPJ(cnpj)) throw new Error('CNPJ inválido.');
      return cnpj;
    }
    case 'telefone': {
      let d = bruta.replace(/\D/g, '');
      if (!((d.startsWith('55') && (d.length === 12 || d.length === 13)))) {
        if (d.length === 10 || d.length === 11) d = `55${d}`;
        else throw new Error('Telefone inválido. Informe DDD + número (ex.: 18999998888).');
      }
      return `+${d}`; // formato: +5518999998888
    }
    case 'email': {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bruta) || bruta.length > 77) {
        throw new Error('E-mail inválido (máx. 77 caracteres).');
      }
      return bruta;
    }
    case 'aleatoria': {
      const evp = bruta.toLowerCase();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(evp)) {
        throw new Error('Chave aleatória inválida (esperado UUID).');
      }
      return evp;
    }
    default:
      throw new Error('Tipo de chave não suportado.');
  }
}

// ---------------------------------------------------------------------------
// Valor
// ---------------------------------------------------------------------------

/** Aceita number (10.5) ou string ("10.50", "1.234,56", "R$ 10,50"). Retorna "10.50" ou null. */
export function formatarValor(valor) {
  if (valor === undefined || valor === null || valor === '') return null; // valor livre
  let n;
  if (typeof valor === 'number') {
    n = valor;
  } else {
    const s = String(valor).replace(/[^\d,.-]/g, '');
    n = s.includes(',') ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s);
  }
  if (!Number.isFinite(n) || n <= 0) throw new Error('Valor inválido: deve ser maior que zero.');
  const texto = n.toFixed(2);
  if (texto.length > 13) throw new Error('Valor excede o limite de 13 caracteres do Pix.');
  return texto;
}

// ---------------------------------------------------------------------------
// Payload
// ---------------------------------------------------------------------------

/**
 * Gera o payload "Pix Copia e Cola" de um Pix estático.
 *
 * @param {object}        p
 * @param {string}        p.chavePix       Chave Pix (conforme tipoChave)
 * @param {string}        p.tipoChave      'cpf' | 'cnpj' | 'telefone' | 'email' | 'aleatoria'
 * @param {number|string} [p.valor]        Se omitido, o pagador digita o valor
 * @param {string}        p.nomeRecebedor  Máx. 25 caracteres
 * @param {string}        p.cidade         Máx. 15 caracteres
 * @param {string}        [p.identBoleto]  Comentário/identificador. Vai na descrição (campo 26-02)
 *                                          e, se incluirTxid=true, também no TxID (campo 62-05)
 * @param {boolean}       [p.incluirTxid=true]  Usa identBoleto (só letras/números, máx. 25) como TxID
 * @returns {string} payload completo, com CRC16
 */
export function gerarPayloadPix({
  chavePix,
  tipoChave,
  valor,
  nomeRecebedor,
  cidade,
  identBoleto = '',
  incluirTxid = true,
}) {
  const chave = normalizarChavePix(chavePix, tipoChave);

  const nome = paraAscii(nomeRecebedor).toUpperCase().slice(0, 25);
  const cid = paraAscii(cidade).toUpperCase().slice(0, 15);
  if (!nome) throw new Error('nomeRecebedor é obrigatório.');
  if (!cid) throw new Error('cidade é obrigatória.');

  const valorTxt = formatarValor(valor);

  // Campo 26 (Merchant Account Information) tem limite de 99 caracteres no total.
  const maxDescricao = 99 - campo('00', GUI_PIX).length - campo('01', chave).length - 4;
  const descricao = paraAscii(identBoleto).slice(0, Math.max(maxDescricao, 0));

  const contaPix =
    campo('00', GUI_PIX) +
    campo('01', chave) +
    (descricao ? campo('02', descricao) : '');

  const txid = incluirTxid
    ? String(identBoleto).replace(/[^A-Za-z0-9]/g, '').slice(0, 25) || '***'
    : '***';

  const semCrc =
    campo('00', '01') +                 // Payload Format Indicator
    campo('01', '11') +                 // 11 = QR estático (reutilizável)
    campo('26', contaPix) +             // Dados da conta Pix
    campo('52', '0000') +               // MCC
    campo('53', '986') +                // Moeda: BRL
    (valorTxt ? campo('54', valorTxt) : '') +
    campo('58', 'BR') +
    campo('59', nome) +
    campo('60', cid) +
    campo('62', campo('05', txid)) +    // TxID
    '6304';                             // ID + tamanho do CRC

  return semCrc + crc16(semCrc);
}
