// Catálogo extensible de mascotas/skins para el header y futuro escaparate de Tienda.
// Totalmente desacoplado del DOM: devuelve SVG inline limpio y ligero (sin cajas ni marcos).

export const DEFAULT_PET_ID = 'default';

const DEFAULT_MONITO_BODY = `
  <path d="M72 92 C96 90 102 68 91 61 C83 56 79 64 84 69" fill="none" stroke="#8b5a2b" stroke-width="6" stroke-linecap="round"/>
  <ellipse cx="52" cy="84" rx="22" ry="20" fill="#8b5a2b"/>
  <ellipse cx="52" cy="86" rx="13" ry="13" fill="#f1d3a5"/>
  <ellipse cx="32" cy="83" rx="6" ry="11" transform="rotate(14 32 83)" fill="#8b5a2b"/>
  <ellipse cx="72" cy="83" rx="6" ry="11" transform="rotate(-14 72 83)" fill="#8b5a2b"/>
  <ellipse cx="40" cy="105" rx="9" ry="6" fill="#8b5a2b"/>
  <ellipse cx="40" cy="106" rx="5" ry="3.2" fill="#f1d3a5"/>
  <ellipse cx="64" cy="105" rx="9" ry="6" fill="#8b5a2b"/>
  <ellipse cx="64" cy="106" rx="5" ry="3.2" fill="#f1d3a5"/>
  <circle cx="24" cy="42" r="9" fill="#8b5a2b"/>
  <circle cx="24" cy="42" r="4.5" fill="#f1d3a5"/>
  <circle cx="80" cy="42" r="9" fill="#8b5a2b"/>
  <circle cx="80" cy="42" r="4.5" fill="#f1d3a5"/>
  <circle cx="52" cy="40" r="28" fill="#8b5a2b"/>
  <ellipse cx="52" cy="47" rx="20" ry="17" fill="#f1d3a5"/>
  <circle cx="43" cy="39" r="3.8" fill="#1a1033"/>
  <circle cx="61" cy="39" r="3.8" fill="#1a1033"/>
  <circle cx="44.4" cy="37.5" r="1.3" fill="#ffffff"/>
  <circle cx="62.4" cy="37.5" r="1.3" fill="#ffffff"/>
  <ellipse cx="52" cy="47" rx="3" ry="2.2" fill="#8b5a2b"/>
  <path d="M43 54 Q52 61 61 54" fill="none" stroke="#8b5a2b" stroke-width="2.6" stroke-linecap="round"/>
`;

export const PET_CATALOG = [
  {
    id: DEFAULT_PET_ID,
    name: 'Monito',
    viewBox: '0 0 110 116',
    svgBody: DEFAULT_MONITO_BODY,
  },
];

export function registerPet(pet) {
  if (!pet || typeof pet.id !== 'string' || !pet.id.trim()) {
    throw new Error('La mascota debe tener un id válido.');
  }
  if (PET_CATALOG.some((p) => p.id === pet.id)) {
    throw new Error(`Mascota duplicada: ${pet.id}`);
  }
  const normalized = {
    id: pet.id.trim(),
    name: String(pet.name ?? pet.id),
    viewBox: pet.viewBox ?? '0 0 110 116',
    svgBody: String(pet.svgBody ?? DEFAULT_MONITO_BODY),
  };
  PET_CATALOG.push(normalized);
  return normalized;
}

export function getPet(petId = DEFAULT_PET_ID) {
  const key = typeof petId === 'string' && petId.trim() ? petId.trim() : DEFAULT_PET_ID;
  return PET_CATALOG.find((p) => p.id === key) ?? PET_CATALOG[0];
}

export function listPets() {
  return [...PET_CATALOG];
}

// Renderiza la figura de cuerpo completo de la mascota (reutilizable en header y futura Tienda).
export function renderPetFigure(petId = DEFAULT_PET_ID, { className = 'pet-figure-svg', height = 58 } = {}) {
  const pet = getPet(petId);
  const width = Math.round((height * 110) / 116);
  return `<svg class="${className}" viewBox="${pet.viewBox}" width="${width}" height="${height}" aria-hidden="true">${pet.svgBody}</svg>`;
}
