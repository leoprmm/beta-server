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
  // Medidor semicircular de 5 segmentos (rojo-naranja → verde oscuro) con aguja negra. Los colores
  // vienen de los tokens --gauge-* del tema (clases .gauge-* en shell.css), no de currentColor.
  termometro:
    '<path class="gauge-seg gauge-seg-1" d="M2.50 16.55A9.5 9.5 0 0 1 4.17 11.42"/><path class="gauge-seg gauge-seg-2" d="M4.46 11.02A9.5 9.5 0 0 1 8.83 7.84"/><path class="gauge-seg gauge-seg-3" d="M9.30 7.69A9.5 9.5 0 0 1 14.70 7.69"/><path class="gauge-seg gauge-seg-4" d="M15.17 7.84A9.5 9.5 0 0 1 19.54 11.02"/><path class="gauge-seg gauge-seg-5" d="M19.83 11.42A9.5 9.5 0 0 1 21.50 16.55"/><path class="gauge-needle-edge" d="M12 16.8L13.85 8.09"/><path class="gauge-needle" d="M12 16.8L13.85 8.09"/><circle class="gauge-hub-edge" cx="12" cy="16.8" r="3"/><circle class="gauge-hub" cx="12" cy="16.8" r="2.2"/>',
  default: '<circle cx="12" cy="12" r="9"/>',
};

export function iconSvg(name, size = 24) {
  const body = ICONS[name] ?? ICONS.default;
  return `<svg class="nav-icon" viewBox="0 0 24 24" width="${size}" height="${size}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export const PLUS_ICON =
  '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
