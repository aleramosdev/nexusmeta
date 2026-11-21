import type { GroupCategory } from '../../types/index.js';

const LINKS_PROMO_REGEX =
  /\b(link|links|divulga[cç][aã]o|divulgar|divulgue|an[uú]ncio|anuncios|troca\s+de\s+links?|grupos?\s+whatsapp|parcerias?|divulgacoes|divulgações|spam\s+liberado|propaganda)\b/i;

const VIP_PAID_REGEX = /\b(vip|premium|assinantes?|mentoria|exclusivo|clube|fechado|paid|pago)\b/i;

const STAFF_REGEX = /\b(staff|administra[cç][aã]o|admins?|modera[cç][aã]o|equipe|suporte\s+interno)\b/i;

export const GROUP_CATEGORY_META: Record<
  GroupCategory,
  { label: string; shortLabel: string; description: string }
> = {
  community_hub: {
    label: 'Comunidade / Avisos',
    shortLabel: 'Comunidade',
    description: 'Grupo principal ou canal de avisos vinculado a uma comunidade.',
  },
  admin_managed: {
    label: 'Grupo que Administro',
    shortLabel: 'Admin',
    description: 'Grupo ativo onde o chip é Admin/Dono com moderação, comandos e IA.',
  },
  links_promo: {
    label: 'Grupo de Links & Divulgação',
    shortLabel: 'Links / Divulgação',
    description: 'Grupo voltado para divulgação e links — ideal para a Central de Postagens.',
  },
  staff_ops: {
    label: 'Grupo Staff / Equipe',
    shortLabel: 'Staff',
    description: 'Grupo interno da administração para alertas, X9 e aprovações.',
  },
  vip_paid: {
    label: 'Grupo VIP / Alugado',
    shortLabel: 'VIP',
    description: 'Grupo de acesso pago, mentoria ou controle de aluguel mensal.',
  },
  member_only: {
    label: 'Apenas Participo (Membro)',
    shortLabel: 'Participante',
    description: 'Grupo onde o chip não é administrador (somente leitura/participação).',
  },
};

export function detectGroupCategory(params: {
  name: string;
  description?: string | null;
  botIsAdmin: boolean;
  botRole?: string | null;
  isCommunity?: boolean;
  isCommunityAnnounce?: boolean;
  isStaffGroup?: boolean;
  groupRentalEnabled?: boolean;
  existingCategory?: GroupCategory | null;
  manualOverride?: boolean;
}): GroupCategory {
  if (params.manualOverride && params.existingCategory && params.existingCategory in GROUP_CATEGORY_META) {
    return params.existingCategory;
  }

  if (params.isCommunity || params.isCommunityAnnounce) {
    return 'community_hub';
  }
  if (params.isStaffGroup) {
    return 'staff_ops';
  }

  const combined = `${params.name || ''} ${params.description || ''}`;
  const isAdmin = Boolean(params.botIsAdmin || params.botRole === 'OWNER' || params.botRole === 'ADMIN');

  if (LINKS_PROMO_REGEX.test(combined)) {
    return 'links_promo';
  }
  if (!isAdmin) {
    return 'member_only';
  }
  if (params.groupRentalEnabled || VIP_PAID_REGEX.test(params.name || '')) {
    return 'vip_paid';
  }
  if (STAFF_REGEX.test(params.name || '')) {
    return 'staff_ops';
  }
  return 'admin_managed';
}

export function isValidGroupCategory(raw: unknown): raw is GroupCategory {
  return typeof raw === 'string' && raw in GROUP_CATEGORY_META;
}
