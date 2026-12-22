// Iconos de navegación. Un solo SVG: contorno por defecto, relleno cuando el item está activo (CSS).
// Los trazos con clase "cut" se pintan con el color de la cápsula para verse sobre el relleno.
export const ICONS = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  mind: '<path d="M12 5a3.5 3.5 0 0 0-6.5 1.8A3.5 3.5 0 0 0 4 10.5a3.5 3.5 0 0 0 1.2 5.7A3.8 3.8 0 0 0 12 18.5a3.8 3.8 0 0 0 6.8-2.3A3.5 3.5 0 0 0 20 10.5a3.5 3.5 0 0 0-1.5-3.7A3.5 3.5 0 0 0 12 5z"/><path class="cut" d="M12 5.5v13M8.5 9.5c.8 0 1.5.7 1.5 1.5M15.5 9.5c-.8 0-1.5.7-1.5 1.5M8.5 14.5c.8 0 1.5-.5 1.5-1.2M15.5 14.5c-.8 0-1.5-.5-1.5-1.2"/>',
  todo: '<rect x="3" y="3" width="18" height="18" rx="3"/><path class="cut" d="M8 12l3 3 5-6"/>',
  store: '<path d="M5 8h14l-1 13H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  rank: '<rect x="4" y="11" width="4" height="9" rx="1"/><rect x="10" y="4" width="4" height="16" rx="1"/><rect x="16" y="14" width="4" height="6" rx="1"/>',
  stonks: '<path d="M3 18l6-7 4 4 8-9v12H3z"/>',
  tell: '<path d="M4 5h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 3v-3H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><path class="cut" d="M8 10h8M8 13.5h5"/>',
  track: '<rect x="3" y="4" width="18" height="16" rx="3"/><path class="cut" d="M6.5 13h2.5l2-4.5 2.5 7 2-3.5H17.5"/>',
  // Termómetro de contorno único, idéntico al resto de los íconos monocromáticos del nav.
  termometro:
    '<path d="M4 14.5a8 8 0 0 1 16 0"/><path d="M12 14.5l-5.2-4.1"/><circle cx="12" cy="14.5" r="1.8"/><path d="M12 6.5v2M7 8.2l1.2 1.7M17 8.2l-1.2 1.7M4.8 11.8l1.8.7M19.2 11.8l-1.8.7"/>',
  default: '<circle cx="12" cy="12" r="9"/>',
};

export function iconSvg(name, size = 24) {
  const body = ICONS[name] ?? ICONS.default;
  const className = name === 'termometro' ? 'nav-icon nav-icon-termometro' : 'nav-icon';
  return `<svg class="${className}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export const PLUS_ICON =
  '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
