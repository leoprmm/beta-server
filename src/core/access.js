// Control de visibilidad privada por categoría/pack, escalable a futuros usuarios y packs.
// Un usuario puede acceder a una categoría privada si:
// 1) isAdmin === true, O
// 2) su correo está en allowedEmails de esa categoría/pack, O
// 3) su perfil en Firestore incluye ese id en allowedPacks (opcional).

export const PRIVATE_CATEGORIES = {
  leo: {
    allowedEmails: ['leoprzdelacrz@gmail.com', 'leonardoprzdelacrz@gmail.com'],
  },
  admin: {
    adminOnly: true,
  },
};

export function canAccessCategory(userContext, categoryId) {
  const key = String(categoryId ?? '').trim().toLowerCase();
  if (!key) return true;
  const rule = PRIVATE_CATEGORIES[key];
  if (!rule) return true; // categorías públicas ('core', 'entretenimiento', etc.)

  if (!userContext) return false;
  if (rule.adminOnly) return userContext.isAdmin === true;
  if (userContext.isAdmin === true) return true;

  const email = String(userContext.email ?? '').trim().toLowerCase();
  if (email && Array.isArray(rule.allowedEmails) && rule.allowedEmails.includes(email)) {
    return true;
  }

  const packs = Array.isArray(userContext.allowedPacks) ? userContext.allowedPacks : [];
  return packs.some((p) => String(p).trim().toLowerCase() === key);
}

export function canAccessModule(userContext, moduleDef) {
  if (!moduleDef) return false;
  if (moduleDef.category && !canAccessCategory(userContext, moduleDef.category)) {
    return false;
  }
  if (moduleDef.pack && !canAccessCategory(userContext, moduleDef.pack)) {
    return false;
  }
  return true;
}
