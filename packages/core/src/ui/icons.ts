/** Minimal stroke icon set (24×24, currentColor). Unknown ids fall back to the item's label. */
const P: Record<string, string> = {
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
  bold: '<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>',
  italic: '<path d="M10 5h8M6 19h8M14 5l-4 14"/>',
  underline: '<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14"/>',
  strikethrough: '<path d="M5 12h14M16 7a4 3 0 0 0-4-2c-2.5 0-4 1.3-4 3 0 4 8 3 8 7 0 1.7-1.5 3-4 3a4 3 0 0 1-4-2"/>',
  code: '<path d="m8 8-4 4 4 4M16 8l4 4-4 4"/>',
  forecolor: '<path d="m7 16 5-12 5 12M9 12h6"/>',
  backcolor: '<path d="m9 15 7-7 3 3-7 7H9zM14 6l2-2 3 3-2 2"/>',
  "align-left": '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
  "align-center": '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  "align-right": '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  "align-justify": '<path d="M4 6h16M4 10h16M4 14h16M4 18h16"/>',
  bullet:
    '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor"/>',
  number:
    '<path d="M10 6h10M10 12h10M10 18h10M4 4.5l1.5-.8V8M3.6 10.5c.4-.6 2.4-.8 2.2.6-.2 1-2.2 1.8-2.2 2.9h2.4M3.6 16h2.2l-1.2 1.3c1 0 1.6.4 1.4 1.2-.2.9-1.8 1-2.4.4"/>',
  check: '<rect x="3" y="4" width="6" height="6" rx="1"/><path d="m4.5 7 1.2 1.2L8 5.8M12 7h8M3 15h6v6H3zM12 18h8"/>',
  outdent: '<path d="M20 6H4M20 18H4M20 12h-9M8 9l-3 3 3 3"/>',
  indent: '<path d="M20 6H4M20 18H4M20 12h-9M5 9l3 3-3 3"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m21 16-5-5-8 8"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 10h18M3 15h18M9 4v16M15 4v16"/>',
  removeformat: '<path d="M6 5h12M12 5 9 19M15 14l5 5M20 14l-5 5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17.5v.01"/>',
  more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
  chevron: '<path d="m7 10 5 5 5-5"/>',
  // Table context toolbar
  "table-props": '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 10h18M9 10v10"/>',
  "table-delete": '<rect x="3" y="4" width="13" height="12" rx="1.5"/><path d="M3 9h13M8 4v12M16 15l5 5M21 15l-5 5"/>',
  "row-before": '<rect x="3" y="11" width="18" height="9" rx="1.5"/><path d="M3 15.5h18M12 3v6M9 6h6"/>',
  "row-after": '<rect x="3" y="4" width="18" height="9" rx="1.5"/><path d="M3 8.5h18M12 15v6M9 18h6"/>',
  "row-delete":
    '<rect x="3" y="4" width="18" height="6" rx="1.5"/><rect x="3" y="14" width="18" height="6" rx="1.5"/><path d="M9 12h6"/>',
  "col-before": '<rect x="11" y="3" width="9" height="18" rx="1.5"/><path d="M15.5 3v18M3 12h6M6 9v6"/>',
  "col-after": '<rect x="4" y="3" width="9" height="18" rx="1.5"/><path d="M8.5 3v18M15 12h6M18 9v6"/>',
  "col-delete":
    '<rect x="4" y="3" width="6" height="18" rx="1.5"/><rect x="14" y="3" width="6" height="18" rx="1.5"/><path d="M12 9v6"/>',
};

export function icon(id: string | undefined): SVGSVGElement | null {
  const body = id ? P[id] : undefined;
  if (!body) return null;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", "20");
  svg.setAttribute("height", "20");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  // Static, trusted markup defined above (never user input).
  svg.innerHTML = body;
  return svg;
}
