// ============================================================
// pack-orders v12/v13 helpers — plain JS so Node can unit-test them.
//
// Bold Product Options (the add-on builder) writes the customer's
// choices as custom attributes on the HAT line:
//   "Sewn-on Buttons" / "Sewn on Buttons"  → "✓" when chosen
//   "Embroidery Add-on"                    → "✓" when chosen
//   "Text to be embroidered Hat #1:"       → the text
//   "Embroidery Font Color Hat #1"         → hex, e.g. #e63b7a
//   "Font Style "                          → 1–4
//   "Embroidery Location"                  → Above Left Ear / Above Right Ear
//   "Embroidery Placement "                → Along Bottom Edge / 2" Above Bottom Edge…
//   "Embroidered Ribbon"                   → No Ribbon / …
//   "_boldBuilderId"                       → links the hat to its add-on lines
// The priced add-ons ("Button Set (Sewn On)", "Embroidery Add-on")
// are SEPARATE line items that carry only the same _boldBuilderId.
//
// v13 (2026-12-15) — the store's own add-on builder (theme
// snippets/tmsh-addons.liquid, live since Nov 2026) writes:
//   "Sewn-on Buttons"        → "Yes" ("Yes, on every cap" on bundles)
//   "Embroidery"             → "Yes"
//   "Embroidery Line 1" / "Embroidery Line 2"  (older carts: "Embroidery Text")
//   "Font Style"             → 1–6
//   "Embroidery Location"    → Above Left Ear / Center / Above Right Ear
//   "Embroidery Placement"   → Along Bottom Edge / 2" Above Bottom Edge (space for folding)
//   "Thread Color"           → a named thread ("Royal Blue") or
//                              "Custom #FF6B6A (close to Coral)"
//   "Embroidered Ribbon" / "Ribbon Color"
//   "_tmsh_group"            → links the hat to its charge lines
//   "_tmsh_addons"           → charge variant ids (only on the hat)
// Charge lines carry "_tmsh_group" and a readable "For" note.
// Each hat now gets embroidery.hats[0] = {n:1, text (lines joined by
// a newline), lines[], color (hex), colorName}.
// ============================================================

const ADDON_TITLE = /^(button set|embroidery add-?on|sewn[\s-]*on buttons)/i;
const STYLE_START = /^(luxe\s+|classic\s+)?(skull(\s*hat)?|ponytail|taylor'?ed\s*euro|euro|(the\s+)?original|headband)\b/i;
// Fees, surcharges, logo/print/embroidery charges and samples on custom orders.
const SERVICE_TITLE = /surcharge|\brush\b|jump the line|\bfees?\b|digitiz|set-?up|custom printed|printed logo|\blogo\b|swatch/i;
const CUSTOM_LISTING = /^(cesh|csh|cpsh)$/i;
const CHECKED = /✓|✔|^yes\b|^true$|^checked$/i;
const GROUP_KEYS = ["_boldBuilderId", "_tmsh_group"];
const PARENT_KEYS = ["_boldVariantIds", "_tmsh_addons"];
const CHARGE_NOTE = /^for$/i;   // the readable "For" note on a charge line

// The store's popular thread colors (theme default list, Name|#hex).
export const THREAD_HEX = {
  "white": "#FFFFFF", "black": "#111111", "navy": "#1F2A44", "gray": "#8A8D91", "grey": "#8A8D91",
  "light pink": "#F4B6C8", "hot pink": "#E0457B", "red": "#C8102E", "royal blue": "#2350A8",
  "light blue": "#9CC8E8", "teal": "#008B8E", "purple": "#6B3FA0", "gold": "#C99A2E",
};

// "Royal Blue" → {hex:"#2350A8", name:"Royal Blue"}; "Custom #FF6B6A (close to Coral)" →
// {hex:"#FF6B6A", name:"Custom, close to Coral", custom:true}; a bare hex passes through.
export function parseThread(v) {
  v = String(v || "").trim();
  if (!v) return null;
  const m = v.match(/^custom\s*(#[0-9a-f]{3,8})\s*(?:\(\s*close to\s*([^)]+)\))?/i);
  if (m) return { hex: m[1].toUpperCase(), name: "Custom" + (m[2] ? ", close to " + m[2].trim() : ""), custom: true };
  if (/^#[0-9a-f]{3,8}$/i.test(v)) return { hex: v.toUpperCase(), name: null, custom: false };
  const hex = THREAD_HEX[v.toLowerCase()];
  return { hex: hex || null, name: v, custom: false };
}

export function parseAttrs(attrs) {
  attrs = attrs || [];
  const vis = attrs.filter((a) => a && a.key && !a.key.startsWith("_") && String(a.value ?? "").trim() !== "");
  const get = (re) => { const a = vis.find((x) => re.test(x.key.trim())); return a ? String(a.value).trim() : null; };
  const checked = (re) => vis.some((a) => re.test(a.key.trim()) && CHECKED.test(String(a.value).trim()));
  const builderAttr = attrs.find((a) => a && GROUP_KEYS.includes(a.key) && String(a.value ?? "").trim() !== "");
  const isParent = attrs.some((a) => a && PARENT_KEYS.includes(a.key));

  const buttons = checked(/sewn[\s-]*on\s*buttons?/i);
  const embOn = checked(/embroidery\s*add[\s-]*on/i) || checked(/^embroidery$/i);

  // One text / color per hat number ("Hat #1", "Hat #2", …). Keys without a
  // number count as hat 1.
  const texts = {}, colors = {};
  for (const a of vis) {
    const m = a.key.match(/#\s*(\d+)/);
    const n = m ? Number(m[1]) : 1;
    if (/text.*embroider/i.test(a.key)) texts[n] = String(a.value).trim();
    else if (/font\s*colou?r/i.test(a.key)) colors[n] = String(a.value).trim();
  }

  // v13: the store's own builder — one hat per line, text in up to two lines.
  const lines = [];
  for (const a of vis) {
    const m = a.key.trim().match(/^embroidery\s*line\s*(\d+)$/i);
    if (m) lines[Number(m[1]) - 1] = String(a.value).trim();
  }
  const oneText = get(/^embroidery\s*text$/i);
  const tidyLines = lines.filter((l) => l);
  if (!tidyLines.length && oneText) tidyLines.push(oneText);
  const thread = parseThread(get(/^thread\s*colou?r$/i));
  if (tidyLines.length && texts[1] == null) texts[1] = tidyLines.join("\n");
  if (thread && colors[1] == null) colors[1] = thread.hex || thread.name;

  const nums = [...new Set([...Object.keys(texts), ...Object.keys(colors)].map(Number))].sort((x, y) => x - y);

  let embroidery = null;
  if (embOn || nums.length) {
    const ribbonColor = get(/ribbon\s*colou?r/i);
    let ribbon = get(/embroidered\s*ribbon|^ribbon$/i) || (ribbonColor ? null : get(/ribbon/i));
    if (ribbon && ribbonColor && !/^no\b/i.test(ribbon)) ribbon = ribbon + " · " + (parseThread(ribbonColor)?.name || ribbonColor);
    embroidery = {
      hats: (nums.length ? nums : [1]).map((n) => {
        const h = { n, text: texts[n] || null, color: colors[n] || null };
        if (n === 1 && tidyLines.length) h.lines = tidyLines;
        if (n === 1 && thread) { h.color = thread.hex || thread.name; h.colorName = thread.name || null; if (thread.custom) h.customColor = true; }
        return h;
      }),
      font: get(/font\s*style/i),
      location: get(/embroidery\s*location/i),
      placement: get(/embroidery\s*placement/i),
      ribbon,
    };
  }

  const KNOWN = /sewn[\s-]*on\s*buttons?|embroidery\s*add[\s-]*on|^embroidery$|embroidery\s*(line\s*\d+|text)|text.*embroider|font\s*(style|colou?r)|thread\s*colou?r|embroidery\s*location|embroidery\s*placement|ribbon|^for$/i;
  const other = vis.filter((a) => !KNOWN.test(a.key.trim())).map((a) => ({ key: a.key.trim(), value: String(a.value).trim() }));

  return {
    builderId: builderAttr ? String(builderAttr.value) : null,
    // Option keys the customer filled in on THIS line (a charge line's "For" note doesn't count).
    hasOptionKeys: attrs.some((a) => a && a.key && !a.key.startsWith("_") && !CHARGE_NOTE.test(a.key.trim())),
    isParent,
    forNote: get(CHARGE_NOTE),
    buttons,
    embroidery,
    other,
  };
}

// Classify a mapped line item. Mutates and returns it.
export function classifyLine(li, productType) {
  const p = parseAttrs(li._attrs);
  li.builderId = p.builderId;
  li.addons = { buttons: p.buttons, embroidery: p.embroidery, other: p.other };
  const hiddenType = /options_hidden/i.test(productType || "");
  // An add-on CHILD line: priced add-on carrying only the builder id.
  li.isAddon = !!(p.builderId && !p.isParent && !p.hasOptionKeys && (ADDON_TITLE.test(li.title || "") || hiddenType));
  if (li.isAddon && p.forNote) li.forNote = p.forNote;
  // v13: older screens read these two fields for the little color dot.
  const h1 = p.embroidery && p.embroidery.hats && p.embroidery.hats[0];
  if (h1 && !li.embroideryColor && /^#[0-9a-f]{3,8}$/i.test(h1.color || "")) li.embroideryColor = h1.color;
  if (h1 && !li.embroideryText && h1.text) li.embroideryText = h1.text.replace(/\n/g, " / ");
  // A service line on a custom order (logo, digitizing, fees) or an
  // order-wide button set with no hat to attach to: never picked or scanned.
  const customListing = CUSTOM_LISTING.test((li.title || "").trim());
  li.isService = !li.isAddon && (
    (customListing && !STYLE_START.test((li.variantTitle || "").trim())) ||
    (ADDON_TITLE.test(li.title || "") && !p.builderId)
  );
  delete li._attrs;
  return li;
}

// Attach each add-on child to its hat (same _boldBuilderId / _tmsh_group).
export function linkAddons(order) {
  // Fees / surcharges / printed-logo charges / swatches — only on CUSTOM orders, and never a
  // "… Scrub Hat" product (retail names like "Blush Rush" must stay hats).
  if (order.isCustom) {
    for (const it of order.items) {
      if (it.isAddon || it.isService || CUSTOM_LISTING.test((it.title || "").trim())) continue;
      if (/scrub hat/i.test(it.title || "")) continue;
      if (SERVICE_TITLE.test(it.title || "")) it.isService = true;
    }
  }
  const parents = new Map();
  for (const it of order.items) if (it.builderId && !it.isAddon) parents.set(it.builderId, it);
  for (const it of order.items) {
    if (!it.isAddon) continue;
    const p = parents.get(it.builderId);
    if (!p) { it.isAddon = false; it.isService = true; it.orphanAddon = true; continue; }   // no hat found: show as an order-level note, never scanned
    it.parentLineId = p.lineId;
    (p.addonLines = p.addonLines || []).push({ lineId: it.lineId, title: it.title, qty: it.qty });
  }
  // Button sets that couldn't be tied to a hat (bought on their own, or the
  // builder lost the link). If their count equals the hats on the order that
  // don't already have buttons, every one of those hats gets buttons —
  // flagged `buttonsInferred` so the screen can say "check the order".
  const looseButtons = order.items.filter((i) => i.isService && /^button set/i.test(i.title || "") && !order.isCustom);
  const looseQty = looseButtons.reduce((s, i) => s + (i.qty || 0), 0);
  if (looseQty) {
    const hats = order.items.filter((i) => !i.isAddon && !i.isService && i.requiresShipping !== false && !(i.addons && i.addons.buttons));
    const hatUnits = hats.reduce((s, i) => s + (i.qty || 0), 0);
    if (hatUnits === looseQty) {
      hats.forEach((h) => { h.addons.buttons = true; h.buttonsInferred = true; });
      looseButtons.forEach((b) => { b.isAddon = true; b.isService = false; b.inferredAddon = true; });
    } else {
      order.looseButtonSets = looseQty;   // shown as an order-level warning
    }
  }
  return order;
}
