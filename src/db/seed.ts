import { getDb, getPool, ensureDatabaseTables } from './index';
import { hashPassword, isHashedPassword } from '../utils/security';
import {
  companySettingsTable,
  plansTable,
  partnersTable,
  clientsTable,
  dependentsTable,
  invoicesTable,
  benefitUsagesTable,
  usersTable,
  medicalGuidesTable,
} from './schema';
import {
  DEFAULT_COMPANY_SETTINGS,
  INITIAL_PLANS,
  INITIAL_PARTNERS,
  INITIAL_CLIENTS,
  INITIAL_INVOICES,
  INITIAL_USAGES,
  INITIAL_USERS,
  INITIAL_GUIDES,
} from '../data/mockData';
import { eq } from 'drizzle-orm';

export interface SeedExecutionResult {
  success: boolean;
  message: string;
  counts?: Record<string, number>;
  insertedCounts?: Record<string, number>;
  migratedPasswordUsers?: string[];
  updatedPartnerSpecialties?: number;
  devUserRestored?: boolean;
  hasMutations?: boolean;
}

export async function seedInitialDatabase(): Promise<SeedExecutionResult> {
  if (process.env.NODE_ENV === 'production') {
    return {
      success: false,
      message: 'Carga de dados de demonstração desabilitada em modo de produção.',
      hasMutations: false,
    };
  }

  const db = getDb();
  const pool = getPool();

  if (!db || !pool) {
    return {
      success: false,
      message: 'Banco de dados PostgreSQL não configurado nas variáveis de ambiente.',
    };
  }

  try {
    await ensureDatabaseTables();

    const insertedCounts: Record<string, number> = {
      users: 0,
      settings: 0,
      plans: 0,
      partners: 0,
      clients: 0,
      dependents: 0,
      invoices: 0,
      guides: 0,
      usages: 0,
    };
    const migratedPasswordUsers: string[] = [];
    let updatedPartnerSpecialties = 0;
    let devUserRestored = false;

    // 0. Usuários e Permissões do Sistema (RBAC) com senhas criptografadas (scrypt)
    const existingUsers = await db.select().from(usersTable);
    if (existingUsers.length === 0) {
      for (const u of INITIAL_USERS) {
        const rawPassword = u.password || '123456';
        const hashedPassword = await hashPassword(rawPassword);
        await db.insert(usersTable).values({
          id: u.id,
          name: u.name,
          username: u.username,
          password: hashedPassword,
          role: u.role,
          email: u.email || '',
          phone: u.phone || '',
          active: u.active !== false,
          avatarUrl: u.avatarUrl || '',
          permissions: u.permissions,
        });
        insertedCounts.users += 1;
      }
    } else {
      // Migração automática transparente de senhas em texto puro já gravadas
      for (const u of existingUsers) {
        if (!isHashedPassword(u.password)) {
          const hashedPassword = await hashPassword(u.password || '123456');
          await db.update(usersTable).set({ password: hashedPassword }).where(eq(usersTable.id, u.id));
          migratedPasswordUsers.push(u.username);
        }
      }

      // Garante que o usuário programador/desenvolvedor exista
      const hasDev = existingUsers.some((u) => u.username === 'dev');
      if (!hasDev) {
        const devUser = INITIAL_USERS.find((u) => u.username === 'dev');
        if (devUser) {
          const hashedPassword = await hashPassword(devUser.password || 'dev123');
          await db.insert(usersTable).values({
            id: devUser.id,
            name: devUser.name,
            username: devUser.username,
            password: hashedPassword,
            role: devUser.role,
            email: devUser.email || '',
            phone: devUser.phone || '',
            active: true,
            avatarUrl: devUser.avatarUrl || '',
            permissions: devUser.permissions,
          });
          insertedCounts.users += 1;
          devUserRestored = true;
        }
      }
    }

    // 1. Configurações da Empresa
    const existingSettings = await db.select().from(companySettingsTable).limit(1);
    if (existingSettings.length === 0) {
      await db.insert(companySettingsTable).values({
        id: 'default',
        systemName: DEFAULT_COMPANY_SETTINGS.systemName,
        companyName: DEFAULT_COMPANY_SETTINGS.companyName,
        tradeName: DEFAULT_COMPANY_SETTINGS.tradeName || DEFAULT_COMPANY_SETTINGS.systemName,
        cnpj: DEFAULT_COMPANY_SETTINGS.cnpj,
        phone: DEFAULT_COMPANY_SETTINGS.phone,
        whatsapp: DEFAULT_COMPANY_SETTINGS.whatsapp,
        email: DEFAULT_COMPANY_SETTINGS.email,
        pixKeyType: DEFAULT_COMPANY_SETTINGS.pixKeyType || 'email',
        pixKey: DEFAULT_COMPANY_SETTINGS.pixKey,
        address: DEFAULT_COMPANY_SETTINGS.address,
        logoUrl: DEFAULT_COMPANY_SETTINGS.logoUrl || '',
        whatsappBillingTemplate: DEFAULT_COMPANY_SETTINGS.whatsappBillingTemplate,
      });
      insertedCounts.settings += 1;
    }

    // 2. Planos de Benefícios
    const existingPlans = await db.select().from(plansTable);
    if (existingPlans.length === 0) {
      for (const p of INITIAL_PLANS) {
        await db.insert(plansTable).values({
          id: p.id,
          name: p.name,
          description: p.description,
          basePrice: p.basePrice,
          pricePerDependent: p.pricePerDependent,
          includedDependentsCount: p.includedDependentsCount || 0,
          popular: p.popular || false,
          active: p.active !== false,
        });
        insertedCounts.plans += 1;
      }
    }

    // 3. Parceiros e Clínicas Credenciadas (com tabela de especialidades)
    const existingPartners = await db.select().from(partnersTable);
    if (existingPartners.length === 0) {
      for (const pt of INITIAL_PARTNERS) {
        await db.insert(partnersTable).values({
          id: pt.id,
          name: pt.name,
          category: pt.category,
          discountPercentage: pt.discountPercentage,
          phone: pt.phone || '',
          email: pt.email || '',
          address: pt.address,
          city: pt.city,
          notes: pt.notes || '',
          active: pt.active !== false,
          specialties: pt.specialties || [],
        });
        insertedCounts.partners += 1;
      }
    } else {
      // Atualiza especialidades para os parceiros já existentes caso estejam sem
      for (const pt of INITIAL_PARTNERS) {
        const found = existingPartners.find((p) => p.id === pt.id);
        if (found && (!found.specialties || (found.specialties as any[]).length === 0) && (pt.specialties || []).length > 0) {
          await db
            .update(partnersTable)
            .set({ specialties: pt.specialties || [] })
            .where(eq(partnersTable.id, pt.id));
          updatedPartnerSpecialties += 1;
        }
      }
    }

    // 4. Clientes e Dependentes
    const existingClients = await db.select().from(clientsTable);
    if (existingClients.length === 0) {
      for (const c of INITIAL_CLIENTS) {
        await db.insert(clientsTable).values({
          id: c.id,
          clientCode: c.clientCode || '1001',
          clientType: c.clientType || 'conveniado',
          membershipDate: c.membershipDate || null,
          cancelledAt: c.cancelledAt || null,
          reactivatedAt: c.reactivatedAt || null,
          name: c.name,
          cpf: c.cpf,
          rg: c.rg || '',
          birthDate: c.birthDate,
          email: c.email,
          phone: c.phone,
          address: c.address,
          planId: c.planId,
          dueDay: c.dueDay || 10,
          status: c.status,
          cardNumber: c.cardNumber,
          createdAt: c.createdAt,
        });
        insertedCounts.clients += 1;

        if (c.dependents && c.dependents.length > 0) {
          for (const d of c.dependents) {
            await db.insert(dependentsTable).values({
              id: d.id,
              clientId: c.id,
              name: d.name,
              cpf: d.cpf,
              relationship: d.relationship,
              birthDate: d.birthDate,
              cardNumber: d.cardNumber,
              createdAt: d.createdAt,
              isExempt: d.isExempt || false,
              exemptionReason: d.exemptionReason || '',
            });
            insertedCounts.dependents += 1;
          }
        }
      }
    }

    // 5. Faturas e Boletos
    const existingInvoices = await db.select().from(invoicesTable);
    if (existingInvoices.length === 0) {
      for (const inv of INITIAL_INVOICES) {
        await db.insert(invoicesTable).values({
          id: inv.id,
          boletoCode: inv.boletoCode || 'BOL1001-0001',
          clientId: inv.clientId,
          clientName: inv.clientName,
          clientCpf: inv.clientCpf,
          clientPhone: inv.clientPhone,
          referenceMonth: inv.referenceMonth,
          dueDate: inv.dueDate,
          baseAmount: inv.baseAmount,
          dependentsCount: inv.dependentsCount || 0,
          chargeableDependentsCount: inv.chargeableDependentsCount || 0,
          exemptDependentsCount: inv.exemptDependentsCount || 0,
          dependentsAmount: inv.dependentsAmount || 0,
          totalAmount: inv.totalAmount,
          status: inv.status,
          paymentMethod: inv.paymentMethod || null,
          paidAt: inv.paidAt || null,
          pixCode: inv.pixCode || '',
          receivedByUserId: inv.receivedByUserId || null,
          receivedByUserName: inv.receivedByUserName || null,
        });
        insertedCounts.invoices += 1;
      }
    }

    // 6. Guias Médicas de Atendimento
    const existingGuides = await db.select().from(medicalGuidesTable);
    if (existingGuides.length === 0) {
      for (const g of INITIAL_GUIDES) {
        await db.insert(medicalGuidesTable).values({
          id: g.id,
          guideNumber: g.guideNumber,
          clientId: g.clientId,
          clientName: g.clientName,
          patientName: g.patientName,
          patientRole: g.patientRole,
          patientCpf: g.patientCpf,
          cardNumber: g.cardNumber,
          isMember: g.isMember !== false,
          partnerId: g.partnerId,
          partnerName: g.partnerName,
          partnerAddress: g.partnerAddress || '',
          partnerPhone: g.partnerPhone || '',
          specialtyId: g.specialtyId,
          specialtyName: g.specialtyName,
          category: g.category,
          costPrice: g.costPrice,
          privatePrice: g.privatePrice,
          chargedAmount: g.chargedAmount,
          savings: g.savings,
          items: g.items || [],
          invoiceId: g.invoiceId || '',
          paymentStatus: g.paymentStatus,
          paymentMethod: g.paymentMethod || 'pix',
          issuedAt: g.issuedAt,
          validUntil: g.validUntil,
          hasOverdueAlert: g.hasOverdueAlert || false,
          authorizedByUserId: g.authorizedByUserId || null,
          authorizedByUserName: g.authorizedByUserName || null,
          authorizedAt: g.authorizedAt || null,
          overrideJustification: g.overrideJustification || null,
          receivedByUserId: g.receivedByUserId || null,
          receivedByUserName: g.receivedByUserName || null,
          paidAt: g.paidAt || null,
          status: g.status,
          notes: g.notes || '',
        });
        insertedCounts.guides += 1;
      }
    }

    // 7. Utilizações de Benefícios
    const existingUsages = await db.select().from(benefitUsagesTable);
    if (existingUsages.length === 0) {
      for (const u of INITIAL_USAGES) {
        await db.insert(benefitUsagesTable).values({
          id: u.id,
          clientId: u.clientId,
          clientName: u.clientName,
          patientName: u.patientName,
          patientRole: u.patientRole,
          partnerName: u.partnerName,
          category: u.category,
          serviceName: u.serviceName,
          date: u.date,
          standardPrice: u.standardPrice,
          benefitPrice: u.benefitPrice,
          savings: u.savings,
        });
        insertedCounts.usages += 1;
      }
    }

    const totalInserted = Object.values(insertedCounts).reduce((acc, n) => acc + n, 0);
    const hasMutations =
      totalInserted > 0 ||
      migratedPasswordUsers.length > 0 ||
      updatedPartnerSpecialties > 0 ||
      devUserRestored;

    return {
      success: true,
      message: hasMutations
        ? 'Carga inicial do PostgreSQL concluída com sucesso.'
        : 'Banco de dados já populado. Nenhuma alteração necessária.',
      counts: {
        users: INITIAL_USERS.length,
        plans: INITIAL_PLANS.length,
        partners: INITIAL_PARTNERS.length,
        clients: INITIAL_CLIENTS.length,
        invoices: INITIAL_INVOICES.length,
        guides: INITIAL_GUIDES.length,
        usages: INITIAL_USAGES.length,
      },
      insertedCounts,
      migratedPasswordUsers,
      updatedPartnerSpecialties,
      devUserRestored,
      hasMutations,
    };
  } catch (err: any) {
    console.error('Erro durante o seed do PostgreSQL:', err);
    return {
      success: false,
      message: `Erro ao popular banco de dados: ${err.message || String(err)}`,
    };
  }
}
