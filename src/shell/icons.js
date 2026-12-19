// Iconos de navegación. Un solo SVG: contorno por defecto, relleno cuando el item está activo (CSS).
// Los trazos con clase "cut" se pintan con el color de la cápsula para verse sobre el relleno.
export const ICONS = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  task: '<rect x="3" y="3" width="18" height="18" rx="3"/><path class="cut" d="M8 12l3 3 5-6"/>',
  week: '<rect x="3" y="5" width="18" height="16" rx="3"/><path class="cut" d="M3 10h18M8 3v4M16 3v4"/>',
  store: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  default: '<circle cx="12" cy="12" r="9"/>',
};

export function iconSvg(name) {
  const body = ICONS[name] ?? ICONS.default;
  return `<svg class="nav-icon" viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}
