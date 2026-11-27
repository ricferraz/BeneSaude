import {
  Client,
  Invoice,
  BenefitUsage,
  Plan,
  Partner,
  CompanySettings,
  User,
  MedicalGuide,
  DEFAULT_ADMIN_PERMISSIONS,
  DEFAULT_SUPERVISOR_PERMISSIONS,
  DEFAULT_ATTENDANT_PERMISSIONS,
  DEFAULT_DEVELOPER_PERMISSIONS,
} from '../types';
import { generatePixCode, generateBoletoCode, getClientCode } from '../utils/formatters';

export const DEFAULT_WHATSAPP_BILLING_TEMPLATE = `Olá, *{cliente}*! Tudo bem? 🩺

Identificamos que a mensalidade do seu plano *{plano}* (*{cartao}*) com vencimento em *{vencimento}* no valor de *{valor}* está pendente.
📄 *Identificador do Boleto:* \`{identificador}\`

Para manter seu cartão e de seus dependentes ativos com descontos liberados em consultas, exames e farmácias credenciadas, você pode pagar facilmente via Pix Copia e Cola:

📋 *Código Pix:*
\`{pix}\`

Se já efetuou o pagamento, por favor desconsidere esta mensagem ou nos envie o comprovante por aqui.

Atenciosamente,
Equipe *{cartao}*`;

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  systemName: 'BeneSaúde Card',
  appShortName: '',
  companyName: 'BeneSaúde Benefícios & Saúde Suplementar Ltda',
  tradeName: 'BeneSaúde Card',
  cnpj: '48.912.345/0001-48',
  phone: '(11) 3456-7890',
  whatsapp: '(11) 98765-4321',
  email: 'atendimento@benesaudecard.com.br',
  pixKeyType: 'email',
  pixKey: 'financeiro@benesaudecard.com.br',
  address: {
    street: 'Av. Paulista',
    number: '1200',
    complement: 'Conjunto 502',
    neighborhood: 'Bela Vista',
    city: 'São Paulo',
    state: 'SP',
    cep: '01310-100',
  },
  logoUrl: '',
  appIconUrl: '',
  appIcons: null,
  whatsappBillingTemplate: DEFAULT_WHATSAPP_BILLING_TEMPLATE,
};

/**
 * Configurações limpas e neutras para ambiente de produção (sem dados fictícios)
 */
export const EMPTY_PRODUCTION_COMPANY_SETTINGS: CompanySettings = {
  systemName: 'Sistema de Gestão',
  appShortName: '',
  companyName: '',
  tradeName: '',
  cnpj: '',
  phone: '',
  whatsapp: '',
  email: '',
  pixKeyType: 'email',
  pixKey: '',
  address: {
    street: '',
    number: '',
    complement: '',
    neighborhood: '',
    city: '',
    state: '',
    cep: '',
  },
  logoUrl: '',
  appIconUrl: '',
  appIcons: null,
  whatsappBillingTemplate: DEFAULT_WHATSAPP_BILLING_TEMPLATE,
};

/**
 * Usuários Iniciais do Sistema com Perfis e Permissões Granulares (RBAC)
 */
export const INITIAL_USERS: User[] = [
  {
    id: 'usr_admin_01',
    name: 'Carlos Alberto (Diretoria)',
    username: 'admin',
    password: 'admin123',
    role: 'admin',
    email: 'diretoria@benesaude.com.br',
    phone: '(11) 99887-1122',
    active: true,
    avatarUrl: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=120&auto=format&fit=crop&q=80',
    createdAt: '2026-01-15T08:00:00Z',
    permissions: DEFAULT_ADMIN_PERMISSIONS,
  },
  {
    id: 'usr_super_01',
    name: 'Renata Albuquerque (Supervisora)',
    username: 'supervisor',
    password: 'super123',
    role: 'supervisor',
    email: 'supervisao@benesaude.com.br',
    phone: '(11) 98771-3344',
    active: true,
    avatarUrl: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=120&auto=format&fit=crop&q=80',
    createdAt: '2026-02-01T09:30:00Z',
    permissions: DEFAULT_SUPERVISOR_PERMISSIONS,
  },
  {
    id: 'usr_atend_01',
    name: 'Marcos Vinicius (Recepção)',
    username: 'atendente',
    password: 'atend123',
    role: 'attendant',
    email: 'recepcao@benesaude.com.br',
    phone: '(11) 97654-2211',
    active: true,
    avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=120&auto=format&fit=crop&q=80',
    createdAt: '2026-03-10T10:00:00Z',
    permissions: DEFAULT_ATTENDANT_PERMISSIONS,
  },
  {
    id: 'usr_dev_01',
    name: 'Desenvolvedor / Programador',
    username: 'dev',
    password: 'dev123',
    role: 'developer',
    email: 'dev@benesaude.com.br',
    phone: '(11) 99111-2233',
    active: true,
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
    createdAt: '2026-01-01T00:00:00Z',
    permissions: DEFAULT_DEVELOPER_PERMISSIONS,
  },
];

export const INITIAL_PLANS: Plan[] = [
  {
    id: 'plan_essencial',
    name: 'Plano Bem-Estar Essencial',
    description: 'Ideal para quem busca consultas com clínico geral e descontos em farmácias credenciadas. Dependentes isentos até 21 anos.',
    basePrice: 39.90,
    pricePerDependent: 0,
    includedDependentsCount: 999,
    active: true,
  },
  {
    id: 'plan_familia_plus',
    name: 'Plano Saúde Família Plus',
    description: 'Mais popular. Ampla rede de clínicas, até 70% em exames e descontos especiais em odontologia. Todos os dependentes 100% isentos.',
    basePrice: 59.90,
    pricePerDependent: 0,
    includedDependentsCount: 999,
    popular: true,
    active: true,
  },
  {
    id: 'plan_ouro_vip',
    name: 'Plano Ouro VIP Especialidades',
    description: 'Acesso prioritário a centros de diagnósticos por imagem, telemedicina 24h e farmácias nacionais. Dependentes 100% isentos.',
    basePrice: 89.90,
    pricePerDependent: 0,
    includedDependentsCount: 999,
    active: true,
  },
];

/**
 * Parceiros Credenciados com Múltiplas Especialidades e Tabela Tríplice
 * (Custo, Particular e Conveniado)
 */
export const INITIAL_PARTNERS: Partner[] = [
  {
    id: 'part_1',
    name: 'Hospital & Centro Médico São Lucas',
    category: 'consultation',
    discountPercentage: 60,
    phone: '(11) 3321-4500',
    email: 'convenios@saolucassaude.com.br',
    address: 'Av. Paulista, 1200 - Bela Vista',
    city: 'São Paulo - SP',
    notes: 'Descontos de até 60% em consultas eletivas de diversas especialidades.',
    active: true,
    specialties: [
      {
        id: 'spec_1_1',
        name: 'Clínica Geral / Medicina da Família',
        category: 'consultation',
        costPrice: 50.00,
        privatePrice: 180.00,
        memberPrice: 70.00,
      },
      {
        id: 'spec_1_2',
        name: 'Cardiologia & Eletrocardiograma',
        category: 'consultation',
        costPrice: 80.00,
        privatePrice: 280.00,
        memberPrice: 110.00,
      },
      {
        id: 'spec_1_3',
        name: 'Ortopedia & Traumatologia',
        category: 'consultation',
        costPrice: 75.00,
        privatePrice: 250.00,
        memberPrice: 95.00,
      },
      {
        id: 'spec_1_4',
        name: 'Ginecologia & Obstetrícia',
        category: 'consultation',
        costPrice: 70.00,
        privatePrice: 240.00,
        memberPrice: 90.00,
      },
    ],
  },
  {
    id: 'part_2',
    name: 'Laboratório Sabin Medicina Diagnóstica',
    category: 'exam',
    discountPercentage: 65,
    phone: '(11) 4004-8005',
    email: 'atendimento@sabin.com.br',
    address: 'Rua das Flores, 450 - Cerqueira César',
    city: 'São Paulo - SP',
    notes: 'Exames laboratoriais, de sangue e imagem com até 65% de economia.',
    active: true,
    specialties: [
      {
        id: 'spec_2_1',
        name: 'Hemograma Completo + Plaquetas',
        category: 'exam',
        costPrice: 12.00,
        privatePrice: 55.00,
        memberPrice: 22.00,
      },
      {
        id: 'spec_2_2',
        name: 'Perfil Lipídico (Colesterol Total e Frações)',
        category: 'exam',
        costPrice: 16.00,
        privatePrice: 68.00,
        memberPrice: 28.00,
      },
      {
        id: 'spec_2_3',
        name: 'Glicemia de Jejum & Hemoglobina Glicada',
        category: 'exam',
        costPrice: 14.00,
        privatePrice: 60.00,
        memberPrice: 25.00,
      },
      {
        id: 'spec_2_4',
        name: 'Ultrassonografia Abdominal Total',
        category: 'exam',
        costPrice: 65.00,
        privatePrice: 220.00,
        memberPrice: 85.00,
      },
    ],
  },
  {
    id: 'part_3',
    name: 'Rede Droga Raia & Drogasil',
    category: 'pharmacy',
    discountPercentage: 45,
    phone: '0800 770 2000',
    email: 'parcerias@drogasil.com.br',
    address: 'Unidades em todo Brasil',
    city: 'Nacional',
    notes: 'Apresentar carteirinha digital e CPF diretamente no caixa da farmácia.',
    active: true,
    specialties: [
      {
        id: 'spec_3_1',
        name: 'Medicamentos Tarjados Genéricos',
        category: 'pharmacy',
        costPrice: 0.00,
        privatePrice: 100.00,
        memberPrice: 55.00,
      },
      {
        id: 'spec_3_2',
        name: 'Medicamentos de Marca / Referência',
        category: 'pharmacy',
        costPrice: 0.00,
        privatePrice: 100.00,
        memberPrice: 75.00,
      },
    ],
  },
  {
    id: 'part_4',
    name: 'Instituto Odontológico Sorriso Pleno',
    category: 'dental',
    discountPercentage: 50,
    phone: '(11) 2234-9000',
    email: 'contato@sorrisopleno.com.br',
    address: 'Rua Vergueiro, 890 - Paraíso',
    city: 'São Paulo - SP',
    notes: 'Profilaxia, restaurações, clareamento e ortodontia com 50% de desconto.',
    active: true,
    specialties: [
      {
        id: 'spec_4_1',
        name: 'Consulta de Avaliação Odontológica',
        category: 'dental',
        costPrice: 25.00,
        privatePrice: 120.00,
        memberPrice: 40.00,
      },
      {
        id: 'spec_4_2',
        name: 'Profilaxia (Limpeza) + Aplicação de Flúor',
        category: 'dental',
        costPrice: 45.00,
        privatePrice: 220.00,
        memberPrice: 75.00,
      },
      {
        id: 'spec_4_3',
        name: 'Restauração Resina em Dente Posterior',
        category: 'dental',
        costPrice: 60.00,
        privatePrice: 240.00,
        memberPrice: 90.00,
      },
    ],
  },
  {
    id: 'part_5',
    name: 'Centro Oftalmológico Visão & Saúde',
    category: 'consultation',
    discountPercentage: 55,
    phone: '(11) 3145-8800',
    email: 'oftalmo@visaoesaude.med.br',
    address: 'Alameda Santos, 310 - Cerqueira César',
    city: 'São Paulo - SP',
    notes: 'Consultas com oftalmologistas e exames de refração e tonometria.',
    active: true,
    specialties: [
      {
        id: 'spec_5_1',
        name: 'Consulta Oftalmológica Completa (Refração + Grau)',
        category: 'consultation',
        costPrice: 70.00,
        privatePrice: 250.00,
        memberPrice: 95.00,
      },
      {
        id: 'spec_5_2',
        name: 'Tonometria Binocular (Pressão Ocular)',
        category: 'exam',
        costPrice: 30.00,
        privatePrice: 110.00,
        memberPrice: 45.00,
      },
      {
        id: 'spec_5_3',
        name: 'Mapeamento de Retina',
        category: 'exam',
        costPrice: 90.00,
        privatePrice: 320.00,
        memberPrice: 130.00,
      },
    ],
  },
];

export const INITIAL_CLIENTS: Client[] = [
  {
    id: 'cli_1',
    clientCode: '1001',
    clientType: 'conveniado',
    membershipDate: '10/01/2025',
    name: 'Carlos Eduardo da Silva',
    cpf: '123.456.789-01',
    rg: '28.456.123-9 SSP/SP',
    birthDate: '1985-04-12',
    email: 'carlos.silva@email.com',
    phone: '(11) 98765-4321',
    address: {
      street: 'Rua das Palmeiras',
      number: '142',
      complement: 'Apto 42B',
      neighborhood: 'Jardins',
      city: 'São Paulo',
      state: 'SP',
      cep: '01420-000',
    },
    planId: 'plan_familia_plus',
    dueDay: 10,
    status: 'active',
    cardNumber: '5040 2891 4401 9283',
    createdAt: '2025-01-10',
    dependents: [
      {
        id: 'dep_1_1',
        clientId: 'cli_1',
        name: 'Mariana Santos da Silva',
        cpf: '234.567.890-12',
        relationship: 'spouse',
        birthDate: '1987-08-23',
        cardNumber: '5040 2891 4401 9284',
        createdAt: '2025-01-10',
        isExempt: true,
      },
      {
        id: 'dep_1_2',
        clientId: 'cli_1',
        name: 'Gabriel Santos da Silva',
        cpf: '345.678.901-23',
        relationship: 'child',
        birthDate: '2005-12-15',
        cardNumber: '5040 2891 4401 9285',
        createdAt: '2025-01-10',
        isExempt: true,
      },
      {
        id: 'dep_1_3',
        clientId: 'cli_1',
        name: 'Lucas Santos da Silva',
        cpf: '456.123.789-01',
        relationship: 'child',
        birthDate: '2016-11-05',
        cardNumber: '5040 2891 4401 9286',
        createdAt: '2025-01-10',
        isExempt: true,
      },
    ],
  },
  {
    id: 'cli_2',
    clientCode: '1002',
    clientType: 'conveniado',
    membershipDate: '05/02/2025',
    name: 'Juliana Costa Ferreira',
    cpf: '456.789.012-34',
    rg: '34.901.234-5 SSP/SP',
    birthDate: '1992-09-18',
    email: 'juliana.costa@email.com',
    phone: '(11) 97654-3210',
    address: {
      street: 'Av. Brigadeiro Faria Lima',
      number: '2040',
      complement: 'Bloco A 12',
      neighborhood: 'Pinheiros',
      city: 'São Paulo',
      state: 'SP',
      cep: '01452-000',
    },
    planId: 'plan_essencial',
    dueDay: 5,
    status: 'active',
    cardNumber: '5040 7712 9034 1120',
    createdAt: '2025-02-05',
    dependents: [],
  },
  {
    id: 'cli_3',
    clientCode: '1003',
    clientType: 'conveniado',
    membershipDate: '15/03/2025',
    name: 'Roberto Mendes de Oliveira',
    cpf: '567.890.123-45',
    rg: '19.823.456-1 SSP/SP',
    birthDate: '1974-02-28',
    email: 'roberto.mendes@email.com',
    phone: '(11) 96543-2109',
    address: {
      street: 'Rua Domingos de Morais',
      number: '890',
      neighborhood: 'Vila Mariana',
      city: 'São Paulo',
      state: 'SP',
      cep: '04010-000',
    },
    planId: 'plan_ouro_vip',
    dueDay: 15,
    status: 'overdue',
    cardNumber: '5040 6109 8234 4491',
    createdAt: '2025-03-15',
    dependents: [
      {
        id: 'dep_3_1',
        clientId: 'cli_3',
        name: 'Clara Mendes de Oliveira',
        cpf: '678.901.234-56',
        relationship: 'child',
        birthDate: '2004-06-10',
        cardNumber: '5040 6109 8234 4492',
        createdAt: '2025-03-15',
        isExempt: true,
      },
      {
        id: 'dep_3_2',
        clientId: 'cli_3',
        name: 'Matheus Mendes de Oliveira',
        cpf: '789.234.567-89',
        relationship: 'child',
        birthDate: '2001-08-20',
        cardNumber: '5040 6109 8234 4493',
        createdAt: '2025-03-15',
        isPcd: true,
        isExempt: true,
      },
    ],
  },
  {
    id: 'cli_4',
    clientCode: '1004',
    clientType: 'conveniado',
    membershipDate: '20/04/2025',
    name: 'Fernanda Lima Duarte',
    cpf: '789.012.345-67',
    rg: '41.234.567-8 SSP/SP',
    birthDate: '1989-12-03',
    email: 'fernanda.lima@email.com',
    phone: '(11) 95432-1098',
    address: {
      street: 'Rua Vergueiro',
      number: '1750',
      neighborhood: 'Aclimação',
      city: 'São Paulo',
      state: 'SP',
      cep: '04102-000',
    },
    planId: 'plan_familia_plus',
    dueDay: 20,
    status: 'active',
    cardNumber: '5040 3390 1284 7762',
    createdAt: '2025-04-20',
    dependents: [],
  },
  {
    id: 'cli_5',
    clientCode: '1005',
    clientType: 'particular',
    name: 'Thiago Rocha Albuquerque',
    cpf: '890.123.456-78',
    rg: '38.991.442-3 SSP/SP',
    birthDate: '1995-07-14',
    email: 'thiago.rocha@email.com',
    phone: '(11) 94321-0987',
    address: {
      street: 'Rua Bela Cintra',
      number: '920',
      complement: 'Apto 101',
      neighborhood: 'Consolação',
      city: 'São Paulo',
      state: 'SP',
      cep: '01415-000',
    },
    planId: '',
    dueDay: 0,
    status: 'active',
    cardNumber: 'PART-1005',
    createdAt: '2026-02-15',
    dependents: [
      {
        id: 'dep_5_1',
        clientId: 'cli_5',
        name: 'Clara Rocha Albuquerque',
        cpf: '901.234.567-89',
        relationship: 'child',
        birthDate: '2020-03-22',
        cardNumber: 'PART-1005-D1',
        createdAt: '2026-02-15',
      },
    ],
  },
];

export const INITIAL_INVOICES: Invoice[] = [
  {
    id: 'inv_1',
    boletoCode: 'BOL1001-0001',
    clientId: 'cli_1',
    clientName: 'Carlos Eduardo da Silva',
    clientCpf: '123.456.789-01',
    clientPhone: '(11) 98765-4321',
    referenceMonth: '10/2026',
    dueDate: '2026-10-10',
    baseAmount: 59.90,
    dependentsCount: 2,
    chargeableDependentsCount: 1,
    exemptDependentsCount: 1,
    dependentsAmount: 19.90,
    totalAmount: 79.80,
    status: 'paid',
    paymentMethod: 'pix',
    paidAt: '10/10/2026 14:22:15',
    receivedByUserId: 'usr_atend_01',
    receivedByUserName: 'Marcos Vinicius (Recepção)',
  },
  {
    id: 'inv_2',
    boletoCode: 'BOL1001-0002',
    clientId: 'cli_1',
    clientName: 'Carlos Eduardo da Silva',
    clientCpf: '123.456.789-01',
    clientPhone: '(11) 98765-4321',
    referenceMonth: '11/2026',
    dueDate: '2026-11-10',
    baseAmount: 59.90,
    dependentsCount: 2,
    chargeableDependentsCount: 1,
    exemptDependentsCount: 1,
    dependentsAmount: 19.90,
    totalAmount: 79.80,
    status: 'pending',
  },
  {
    id: 'inv_3',
    boletoCode: 'BOL1002-0001',
    clientId: 'cli_2',
    clientName: 'Juliana Costa Ferreira',
    clientCpf: '456.789.012-34',
    clientPhone: '(11) 97654-3210',
    referenceMonth: '10/2026',
    dueDate: '2026-10-05',
    baseAmount: 39.90,
    dependentsCount: 0,
    chargeableDependentsCount: 0,
    exemptDependentsCount: 0,
    dependentsAmount: 0.00,
    totalAmount: 39.90,
    status: 'paid',
    paymentMethod: 'pix',
    paidAt: '05/10/2026 09:15:32',
    receivedByUserId: 'usr_super_01',
    receivedByUserName: 'Renata Albuquerque (Supervisora)',
  },
  {
    id: 'inv_4',
    boletoCode: 'BOL1003-0001',
    clientId: 'cli_3',
    clientName: 'Roberto Mendes de Oliveira',
    clientCpf: '567.890.123-45',
    clientPhone: '(11) 96543-2109',
    referenceMonth: '09/2026',
    dueDate: '2026-09-15',
    baseAmount: 89.90,
    dependentsCount: 1,
    chargeableDependentsCount: 0,
    exemptDependentsCount: 1,
    dependentsAmount: 0.00,
    totalAmount: 89.90,
    status: 'overdue',
  },
  {
    id: 'inv_5',
    boletoCode: 'BOL1003-0002',
    clientId: 'cli_3',
    clientName: 'Roberto Mendes de Oliveira',
    clientCpf: '567.890.123-45',
    clientPhone: '(11) 96543-2109',
    referenceMonth: '10/2026',
    dueDate: '2026-10-15',
    baseAmount: 89.90,
    dependentsCount: 1,
    chargeableDependentsCount: 0,
    exemptDependentsCount: 1,
    dependentsAmount: 0.00,
    totalAmount: 89.90,
    status: 'overdue',
  },
  {
    id: 'inv_6',
    boletoCode: 'BOL1004-0001',
    clientId: 'cli_4',
    clientName: 'Fernanda Lima Duarte',
    clientCpf: '789.012.345-67',
    clientPhone: '(11) 95432-1098',
    referenceMonth: '10/2026',
    dueDate: '2026-10-20',
    baseAmount: 59.90,
    dependentsCount: 0,
    chargeableDependentsCount: 0,
    exemptDependentsCount: 0,
    dependentsAmount: 0.00,
    totalAmount: 59.90,
    status: 'paid',
    paymentMethod: 'pix',
    paidAt: '18/10/2026 16:45:00',
    receivedByUserId: 'usr_admin_01',
    receivedByUserName: 'Carlos Alberto (Diretoria)',
  },
];

export const INITIAL_GUIDES: MedicalGuide[] = [
  {
    id: 'gui_1001',
    guideNumber: 'GC-2026-000001',
    clientId: 'cli_1',
    clientName: 'Carlos Eduardo da Silva',
    patientName: 'Mariana Santos da Silva',
    patientRole: 'Dependente',
    patientCpf: '234.567.890-12',
    cardNumber: '5040 2891 4401 9284',
    isMember: true,
    partnerId: 'part_1',
    partnerName: 'Hospital & Centro Médico São Lucas',
    partnerAddress: 'Av. Paulista, 1200 - Bela Vista, São Paulo - SP',
    partnerPhone: '(11) 3321-4500',
    specialtyId: 'spec_1_4',
    specialtyName: 'Ginecologia & Obstetrícia',
    category: 'consultation',
    costPrice: 70.00,
    privatePrice: 240.00,
    chargedAmount: 90.00,
    savings: 150.00,
    invoiceId: 'inv_gui_1001',
    paymentStatus: 'paid',
    paymentMethod: 'pix',
    issuedAt: '24/10/2026 10:15:30',
    validUntil: '23/11/2026',
    hasOverdueAlert: false,
    receivedByUserId: 'usr_atend_01',
    receivedByUserName: 'Marcos Vinicius (Recepção)',
    paidAt: '24/10/2026 10:18:00',
    status: 'active',
    notes: 'Consulta ginecológica periódica e preventivo.',
  },
];

export const INITIAL_USAGES: BenefitUsage[] = [
  {
    id: 'use_1',
    clientId: 'cli_1',
    clientName: 'Carlos Eduardo da Silva',
    patientName: 'Mariana Santos da Silva',
    patientRole: 'Dependente',
    partnerName: 'Hospital & Centro Médico São Lucas',
    category: 'consultation',
    serviceName: 'Consulta com Cardiologista',
    date: '2026-10-12',
    standardPrice: 280.00,
    benefitPrice: 90.00,
    savings: 190.00,
  },
  {
    id: 'use_2',
    clientId: 'cli_1',
    clientName: 'Carlos Eduardo da Silva',
    patientName: 'Carlos Eduardo da Silva',
    patientRole: 'Titular',
    partnerName: 'Laboratório Sabin Medicina Diagnóstica',
    category: 'exam',
    serviceName: 'Hemograma Completo + Colesterol Total e Frações',
    date: '2026-10-14',
    standardPrice: 195.00,
    benefitPrice: 65.00,
    savings: 130.00,
  },
  {
    id: 'use_3',
    clientId: 'cli_2',
    clientName: 'Juliana Costa Ferreira',
    patientName: 'Juliana Costa Ferreira',
    patientRole: 'Titular',
    partnerName: 'Centro Oftalmológico Visão & Saúde',
    category: 'consultation',
    serviceName: 'Consulta Oftalmológica com Exame de Refração',
    date: '2026-10-08',
    standardPrice: 250.00,
    benefitPrice: 95.00,
    savings: 155.00,
  },
  {
    id: 'use_4',
    clientId: 'cli_4',
    clientName: 'Fernanda Lima Duarte',
    patientName: 'Fernanda Lima Duarte',
    patientRole: 'Titular',
    partnerName: 'Instituto Odontológico Sorriso Pleno',
    category: 'dental',
    serviceName: 'Limpeza Profilática + Aplicação de Flúor',
    date: '2026-09-28',
    standardPrice: 220.00,
    benefitPrice: 75.00,
    savings: 145.00,
  },
];

const STORAGE_KEYS = {
  CLIENTS: 'benesaude_clients_v1',
  INVOICES: 'benesaude_invoices_v1',
  USAGES: 'benesaude_usages_v1',
  PLANS: 'benesaude_plans_v1',
  PARTNERS: 'benesaude_partners_v1',
  SETTINGS: 'benesaude_company_settings_v1',
  USERS: 'benesaude_users_v1',
  GUIDES: 'benesaude_guides_v1',
  CURRENT_USER: 'benesaude_current_user_v1',
};

export const loadStoredData = () => {
  const isProdBuild =
    typeof import.meta !== 'undefined' && Boolean((import.meta as any).env?.PROD);

  const emptyProductionState = () => ({
    clients: [] as Client[],
    invoices: [] as Invoice[],
    usages: [] as BenefitUsage[],
    plans: [] as Plan[],
    partners: [] as Partner[],
    settings: EMPTY_PRODUCTION_COMPANY_SETTINGS,
    users: [] as User[],
    guides: [] as MedicalGuide[],
  });

  try {
    const rawClients = localStorage.getItem(STORAGE_KEYS.CLIENTS);
    const rawInvoices = localStorage.getItem(STORAGE_KEYS.INVOICES);
    const rawUsages = localStorage.getItem(STORAGE_KEYS.USAGES);
    const rawPlans = localStorage.getItem(STORAGE_KEYS.PLANS);
    const rawPartners = localStorage.getItem(STORAGE_KEYS.PARTNERS);
    const rawSettings = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    const rawUsers = localStorage.getItem(STORAGE_KEYS.USERS);
    const rawGuides = localStorage.getItem(STORAGE_KEYS.GUIDES);

    const parsedClients: Client[] = rawClients
      ? JSON.parse(rawClients)
      : isProdBuild
      ? []
      : INITIAL_CLIENTS;
    const clientsWithCodes = parsedClients.map((c, idx) => {
      if (c.clientCode && c.clientCode.trim()) return c;
      return { ...c, clientCode: (1001 + idx).toString() };
    });

    const parsedSettings: CompanySettings = rawSettings
      ? JSON.parse(rawSettings)
      : isProdBuild
      ? EMPTY_PRODUCTION_COMPANY_SETTINGS
      : DEFAULT_COMPANY_SETTINGS;

    if (!parsedSettings.pixKeyType) {
      parsedSettings.pixKeyType = parsedSettings.pixKey?.includes('@') ? 'email' : 'cnpj';
    }
    if (!isProdBuild) {
      if (!parsedSettings.pixKey || parsedSettings.pixKey === '12345678000190' || parsedSettings.pixKey === '48.912.345/0001-89') {
        parsedSettings.pixKey = DEFAULT_COMPANY_SETTINGS.pixKey;
        parsedSettings.pixKeyType = DEFAULT_COMPANY_SETTINGS.pixKeyType;
      }
      if (parsedSettings.cnpj === '48.912.345/0001-89') {
        parsedSettings.cnpj = '48.912.345/0001-48';
      }
    }

    const parsedInvoices: Invoice[] = rawInvoices
      ? JSON.parse(rawInvoices)
      : isProdBuild
      ? []
      : INITIAL_INVOICES;
    const invoicesWithBoleto = parsedInvoices.map((inv, idx) => {
      const client = clientsWithCodes.find((c) => c.id === inv.clientId);
      const clientCode = client?.clientCode || getClientCode(inv.clientId || '1001');
      const boletoCode = inv.boletoCode || generateBoletoCode(clientCode, inv.id || idx + 1);
      const pixCode = generatePixCode(inv.id, inv.totalAmount, clientCode, parsedSettings, boletoCode);

      return {
        ...inv,
        boletoCode,
        pixCode,
      };
    });

    const parsedPartners: Partner[] = rawPartners
      ? JSON.parse(rawPartners)
      : isProdBuild
      ? []
      : INITIAL_PARTNERS;
    // Em desenvolvimento, assegura especialidades de demonstração; em produção preserva exatamente o cadastro real
    const partnersWithSpecialties = isProdBuild
      ? parsedPartners.map((p) => ({ ...p, specialties: Array.isArray(p.specialties) ? p.specialties : [] }))
      : parsedPartners.map((p) => {
          if (p.specialties && p.specialties.length > 0) return p;
          const initialMatch = INITIAL_PARTNERS.find((ip) => ip.id === p.id);
          if (initialMatch && initialMatch.specialties) {
            return { ...p, specialties: initialMatch.specialties };
          }
          return {
            ...p,
            specialties: [
              {
                id: `spec_${p.id}_1`,
                name: `${p.name} - Atendimento Geral`,
                category: p.category,
                costPrice: 50.00,
                privatePrice: 180.00,
                memberPrice: 70.00,
              },
            ],
          };
        });

    const parsedUsers: User[] = rawUsers
      ? JSON.parse(rawUsers)
      : isProdBuild
      ? []
      : INITIAL_USERS;
    const parsedGuides: MedicalGuide[] = rawGuides
      ? JSON.parse(rawGuides)
      : isProdBuild
      ? []
      : INITIAL_GUIDES;

    return {
      clients: clientsWithCodes,
      invoices: invoicesWithBoleto,
      usages: rawUsages ? JSON.parse(rawUsages) : isProdBuild ? [] : INITIAL_USAGES,
      plans: rawPlans ? JSON.parse(rawPlans) : isProdBuild ? [] : INITIAL_PLANS,
      partners: partnersWithSpecialties,
      settings: parsedSettings,
      users: parsedUsers,
      guides: parsedGuides,
    };
  } catch {
    if (isProdBuild) {
      return emptyProductionState();
    }
    return {
      clients: INITIAL_CLIENTS,
      invoices: INITIAL_INVOICES,
      usages: INITIAL_USAGES,
      plans: INITIAL_PLANS,
      partners: INITIAL_PARTNERS,
      settings: DEFAULT_COMPANY_SETTINGS,
      users: INITIAL_USERS,
      guides: INITIAL_GUIDES,
    };
  }
};

export const persistAllData = (
  clients: Client[],
  invoices: Invoice[],
  usages: BenefitUsage[],
  plans?: Plan[],
  partners?: Partner[],
  settings?: CompanySettings,
  users?: User[],
  guides?: MedicalGuide[]
) => {
  try {
    localStorage.setItem(STORAGE_KEYS.CLIENTS, JSON.stringify(clients));
    localStorage.setItem(STORAGE_KEYS.INVOICES, JSON.stringify(invoices));
    localStorage.setItem(STORAGE_KEYS.USAGES, JSON.stringify(usages));
    if (plans) localStorage.setItem(STORAGE_KEYS.PLANS, JSON.stringify(plans));
    if (partners) localStorage.setItem(STORAGE_KEYS.PARTNERS, JSON.stringify(partners));
    if (settings) localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
    if (users) localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
    if (guides) localStorage.setItem(STORAGE_KEYS.GUIDES, JSON.stringify(guides));
  } catch (err) {
    console.error('Falha ao persistir no localStorage:', err);
  }
};

export const getStoredCurrentUser = (): User | null => {
  try {
    // 1. Verifica sessão temporária (quando "Lembrar-me" não estava marcado)
    const sessionRaw = sessionStorage.getItem(STORAGE_KEYS.CURRENT_USER);
    if (sessionRaw) return JSON.parse(sessionRaw);

    // 2. Se a opção Lembrar-me estava ativa, recupera do localStorage
    const rememberMe = localStorage.getItem('benesaude_remember_me') === 'true';
    if (rememberMe) {
      const raw = localStorage.getItem(STORAGE_KEYS.CURRENT_USER);
      if (raw) return JSON.parse(raw);
    }
  } catch (_) {}
  return null;
};

export const setStoredCurrentUser = (user: User | null, rememberMe: boolean = true) => {
  try {
    if (user) {
      if (rememberMe) {
        localStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(user));
        localStorage.setItem('benesaude_remember_me', 'true');
        sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
      } else {
        sessionStorage.setItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(user));
        localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
        localStorage.removeItem('benesaude_remember_me');
      }
    } else {
      localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
      localStorage.removeItem('benesaude_remember_me');
      sessionStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
    }
  } catch (_) {}
};

export const resetStoredData = () => {
  try {
    localStorage.removeItem(STORAGE_KEYS.CLIENTS);
    localStorage.removeItem(STORAGE_KEYS.INVOICES);
    localStorage.removeItem(STORAGE_KEYS.USAGES);
    localStorage.removeItem(STORAGE_KEYS.PLANS);
    localStorage.removeItem(STORAGE_KEYS.PARTNERS);
    localStorage.removeItem(STORAGE_KEYS.SETTINGS);
    localStorage.removeItem(STORAGE_KEYS.USERS);
    localStorage.removeItem(STORAGE_KEYS.GUIDES);
    localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
  } catch (err) {
    console.error(err);
  }
};
