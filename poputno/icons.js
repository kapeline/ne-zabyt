const shapes={
 wallet:'<path d="M3 6h16v3H5a2 2 0 0 1 0-4h12M3 7v11a2 2 0 0 0 2 2h15V9H6m14 3h-5v5h5"/><path d="M17 14.5h1"/>',
 note:'<path d="M5 3h9l5 5v13H5z"/><path d="M14 3v5h5M8 12h8m-8 4h6"/>',
 phone:'<path d="M7 3H4c-1 0-1 1-1 2 0 8 8 16 16 16 1 0 2 0 2-1v-3l-5-2-2 2a15 15 0 0 1-7-7l2-2z"/>',
 compass:'<circle cx="12" cy="12" r="9"/><path d="m16.3 7.7-2.8 5.8-5.8 2.8 2.8-5.8z"/>',
 route:'<circle cx="6" cy="17" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 17h7a3.3 3.3 0 0 0 0-6.6h-4a2.2 2.2 0 0 1 0-4.4h4"/>',
 ticket:'<path d="M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4z"/><path d="M15 7v2m0 2v2m0 2v2"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18m-14 4h3m3 0h3"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',external:'<path d="M7 17 18 6m-8 0h8v8"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',
 pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0z"/><circle cx="12" cy="10" r="2"/>',
 food:'<path d="M5 3v5a3 3 0 0 0 6 0V3M8 3v18m11 0V3c-4 2-4 8-4 10h4"/>',
 visit:'<path d="m3 10 9-6 9 6M4 10h16M6 11v7m6-7v7m6-7v7M3 20h18"/>',
 web:'<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
 upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
 trash:'<path d="M4 7h16m-11 0V4h6v3M6 7l1 14h10l1-14m-8 3v7m4-7v7"/>',
 file:'<path d="M6 3h8l5 5v13H6zM14 3v5h5M9 13h7m-7 4h5"/>'
};
export function icon(name){return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+(shapes[name]||shapes.pin)+'</svg>';}
export function paintIcons(root=document){root.querySelectorAll('[data-ico]').forEach(node=>node.innerHTML=icon(node.dataset.ico));}
