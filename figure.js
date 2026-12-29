/* 図の描画: 記号、配線の経路、接続点。状態は持たない。 */
(function (global) {
  "use strict";
  const { family, groups, label } = global.RelayEngine;
  const W = 960, H = 604, COLS = 9, ROWS = 5;
  const RAIL_R = 52, RAIL_S = 556, RAIL_X0 = 128, RAIL_X1 = 944;
  const HALF = 30, X0 = 176, PX = 90, Y0 = 112, PY = 96;
  const cx = (c) => X0 + c * PX;
  const cy = (r) => Y0 + r * PY;
  const SRC = { R0: { x: 66, y: RAIL_R }, S0: { x: 66, y: RAIL_S } };

  function termPos(circuit, t) {
    if (SRC[t]) return SRC[t];
    const [id, e] = t.split(".");
    const p = circuit.parts.find((q) => q.id === id);
    return p && e ? { x: cx(p.c), y: cy(p.r) + (e === "t" ? -HALF : HALF) } : null;
  }

  /* 端子番号。同じ機器の接点が複数あれば 13-14, 23-24 と進める */
  function termNo(circuit, t) {
    const [id, e] = t.split(".");
    const p = circuit.parts.find((q) => q.id === id);
    if (!p) return "";
    const i = e === "t" ? 0 : 1, f = family(p.dev);
    if (p.kind === "load") return (f === "SL" || f === "BZ" ? ["X1", "X2"] : ["A1", "A2"])[i];
    if (f === "THR") return (p.kind === "b" ? ["95", "96"] : ["97", "98"])[i];
    const same = circuit.parts.filter((q) => q.kind !== "load" && q.dev === p.dev);
    return String(same.indexOf(p) + 1) + (p.kind === "b" ? ["1", "2"] : ["3", "4"])[i];
  }
  function termName(circuit, t) {
    const fixed = { R: "R 母線", S: "S 母線", R0: "電源側 R0", S0: "電源側 S0" };
    if (fixed[t]) return fixed[t];
    const p = circuit.parts.find((q) => q.id === t.split(".")[0]);
    return p ? `${label(p)} の ${termNo(circuit, t)}` : "";
  }

  /* ---- 記号。原点は中心、上下 ±30 が端子 ---- */
  const ln = (x1, y1, x2, y2, extra) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${extra || ""}/>`;
  const LAMP = { red: ["#e5342b", "RD"], green: ["#1fa35a", "GN"], yellow: ["#f2b705", "YE"] };

  function contact(kind, f, closed) {
    let s = ln(0, -HALF, 0, -10) + ln(0, 11, 0, HALF);
    if (kind === "a") s += closed ? ln(0, 11, 0, -10) + ln(-5, -10, 5, -10) : ln(0, 11, -12, -11);
    else s += ln(0, -10, 10, -10) + (closed ? ln(0, 11, 8, -15) : ln(0, 11, 18, -11));
    const mx = kind === "a" ? (closed ? 0 : -6) : (closed ? 3 : 7);
    const dash = (x) => ln(x, 0, mx, 0, 'class="dash"');
    if (f === "BS") s += '<path d="M-20 -7h-6v14h6M-26 0h6"/>' + dash(-20);
    if (f === "FS") s += '<circle cx="-24" cy="0" r="5.5"/>' + dash(-18);
    if (f === "THR") s += '<path d="M-28 -8h10v5h-5v6h5v5h-10z"/>' + dash(-23);
    if (f === "TLR") s += `<path d="M-19 -8a9 9 0 0 0 0 16"/>` + ln(-27.6, -2, mx, -2) + ln(-27.6, 2, mx, 2);
    return s;
  }
  function load(p, st) {
    const f = family(p.dev);
    if (f === "SL") {
      const [col, code] = LAMP[p.color] || LAMP.red;
      return ln(0, -HALF, 0, -14) + ln(0, 14, 0, HALF) +
        (st.on ? `<circle r="22" fill="${col}" opacity=".28" stroke="none"/>` : "") +
        `<circle r="14" fill="${st.on ? col : "#fff"}"/>` + ln(-9.9, -9.9, 9.9, 9.9) + ln(9.9, -9.9, -9.9, 9.9) +
        `<text class="code" x="19" y="13">${code}</text>`;
    }
    if (f === "BZ") {
      return ln(0, -HALF, 0, -8) + ln(0, 8, 0, HALF) + `<path d="M-13 8a13 16 0 0 1 26 0z" fill="${st.on ? "#ffd93b" : "#fff"}"/>` +
        (st.on ? '<path d="M-18 -6a16 16 0 0 0 -3 12M18 -6a16 16 0 0 1 3 12"/>' : "");
    }
    let s = ln(0, -HALF, 0, -9) + ln(0, 9, 0, HALF) + `<rect x="-17" y="-9" width="34" height="18" fill="${st.on ? "#ffd93b" : "#fff"}"/>`;
    if (f === "TLR") s += '<rect x="-28" y="-9" width="11" height="18" fill="#fff"/>' + ln(-28, -9, -17, 9) + ln(-17, -9, -28, 9);
    return s;
  }
  function symbol(p, st) {
    const f = family(p.dev);
    return `<g class="sym">${p.kind === "load" ? load(p, st) : contact(p.kind, f, st.closed)}</g>`;
  }

  /* ---- 配線の経路 ---- */
  function netOf(circuit) { return groups(circuit.wires.map((w) => [w.a, w.b])).root; }

  function route(circuit) {
    const at = {}; circuit.parts.forEach((p) => { at[p.id] = p; });
    const used = new Set(circuit.parts.map((p) => p.c + "," + p.r));
    const net = netOf(circuit);
    const info = (t) => {
      const [id, e] = t.split("."), p = at[id];
      return { x: cx(p.c), c: p.c, gap: e === "t" ? p.r : p.r + 1, y: cy(p.r) + (e === "t" ? -HALF : HALF), up: e === "t" };
    };
    const clear = (c, g1, g2) => {
      for (let r = Math.min(g1, g2); r < Math.max(g1, g2); r++) if (used.has(c + "," + r)) return false;
      return true;
    };
    const hs = {}, vs = {}; // 横の区間 / 列間の縦の区間
    const H1 = (n, gap, xa, xb, ends) => {
      const k = n + "|" + gap, h = hs[k] || (hs[k] = { n, gap, lo: 1e9, hi: -1e9, up: false, dn: false });
      h.lo = Math.min(h.lo, xa, xb); h.hi = Math.max(h.hi, xa, xb);
      ends.forEach((e) => { if (e.up) h.up = true; else h.dn = true; });
      return h;
    };
    const V1 = (n, ch, g1, g2) => {
      const k = n + "|" + ch, v = vs[k] || (vs[k] = { n, ch, lo: 99, hi: -99 });
      v.lo = Math.min(v.lo, g1, g2); v.hi = Math.max(v.hi, g1, g2);
      return v;
    };
    const plans = circuit.wires.map((w) => {
      const n = net(w.a);
      let a = w.a, b = w.b;
      if (a === "R" || a === "S") [a, b] = [b, a];
      if (a === "R" || a === "S") { // 母線どうしの直結
        return { w, n, rails: true };
      }
      const A = info(a);
      if (b === "R" || b === "S") {
        const g = b === "R" ? 0 : ROWS, y = b === "R" ? RAIL_R : RAIL_S;
        if (clear(A.c, A.gap, g)) return { w, n, pts: [[A.x, A.y], [A.x, y]] };
        const ch = A.c < COLS - 1 ? A.c : A.c - 1;
        const v = V1(n, ch, A.gap, g);
        return { w, n, A, h1: H1(n, A.gap, A.x, cx(ch) + PX / 2, [A]), v, y };
      }
      const B = info(b);
      if (A.c === B.c && clear(A.c, A.gap, B.gap)) return { w, n, pts: [[A.x, A.y], [B.x, B.y]] };
      if (A.gap === B.gap) return { w, n, A, B, h1: H1(n, A.gap, A.x, B.x, [A, B]) };
      const straight = clear(B.c, A.gap, B.gap) ? B.c : clear(A.c, A.gap, B.gap) ? A.c : null;
      if (straight === B.c) return { w, n, A, B, h1: H1(n, A.gap, A.x, B.x, [A]), end: "b" };
      if (straight === A.c) return { w, n, A: B, B: A, h1: H1(n, B.gap, A.x, B.x, [B]), end: "b" };
      const ch = B.c > A.c ? B.c - 1 : B.c < A.c ? B.c : (A.c < COLS - 1 ? A.c : A.c - 1);
      const vx = cx(ch) + PX / 2;
      return { w, n, A, B, h1: H1(n, A.gap, A.x, vx, [A]), v: V1(n, ch, A.gap, B.gap), h2: H1(n, B.gap, vx, B.x, [B]) };
    });
    const hList = Object.values(hs), vList = Object.values(vs);
    hList.forEach((h, i) => {
      const order = h.up && !h.dn ? [0, 9, -9, 5, -5] : [0, -9, 9, -5, 5];
      const busy = hList.slice(0, i).filter((o) => o.gap === h.gap && o.lo <= h.hi + 4 && h.lo <= o.hi + 4).map((o) => o.off);
      h.off = order.find((o) => !busy.includes(o)) ?? 0;
      const base = h.gap === 0 ? (RAIL_R + Y0 - HALF) / 2 : h.gap === ROWS ? (RAIL_S + cy(ROWS - 1) + HALF) / 2 : cy(h.gap) - PY / 2;
      h.y = base + (h.gap === 0 || h.gap === ROWS ? h.off * 0.7 : h.off);
    });
    vList.forEach((v, i) => {
      const busy = vList.slice(0, i).filter((o) => o.ch === v.ch && o.lo <= v.hi && v.lo <= o.hi).map((o) => o.off);
      v.off = [0, 8, -8, 4, -4, 12].find((o) => !busy.includes(o)) ?? 0;
      v.x = cx(v.ch) + PX / 2 + v.off;
    });
    return plans.map((p) => {
      let pts = p.pts;
      if (p.rails) pts = [[RAIL_X1 - 6, RAIL_R], [RAIL_X1 - 6, RAIL_S]];
      else if (!pts) {
        const { A, B, h1, v, h2 } = p;
        if (v && !B) pts = [[A.x, A.y], [A.x, h1.y], [v.x, h1.y], [v.x, p.y]];
        else if (v) pts = [[A.x, A.y], [A.x, h1.y], [v.x, h1.y], [v.x, h2.y], [B.x, h2.y], [B.x, B.y]];
        else pts = [[A.x, A.y], [A.x, h1.y], [B.x, h1.y], [B.x, B.y]];
      }
      return { id: p.w.id, net: p.n, pts };
    });
  }

  /* 同じ電線網の3方向以上が集まる点に黒丸を打つ */
  function dots(routes) {
    const byNet = {}, out = [];
    routes.forEach((r) => (byNet[r.net] = byNet[r.net] || []).push(r));
    Object.values(byNet).forEach((list) => {
      const seen = new Set();
      list.forEach((r) => r.pts.forEach(([x, y]) => {
        const k = x + "," + y;
        if (seen.has(k)) return;
        seen.add(k);
        const dir = new Set();
        list.forEach((q) => q.pts.slice(1).forEach((b, i) => {
          const a = q.pts[i];
          if (a[0] === b[0] && a[0] === x) {
            if (Math.min(a[1], b[1]) < y && Math.max(a[1], b[1]) >= y) dir.add("u");
            if (Math.max(a[1], b[1]) > y && Math.min(a[1], b[1]) <= y) dir.add("d");
          } else if (a[1] === b[1] && a[1] === y) {
            if (Math.min(a[0], b[0]) < x && Math.max(a[0], b[0]) >= x) dir.add("l");
            if (Math.max(a[0], b[0]) > x && Math.min(a[0], b[0]) <= x) dir.add("r");
          }
        }));
        if (dir.size >= 3 || y === RAIL_R || y === RAIL_S) out.push([x, y]);
      }));
    });
    return out;
  }

  global.RelayFigure = { W, H, COLS, ROWS, RAIL_R, RAIL_S, RAIL_X0, RAIL_X1, HALF, cx, cy, PX, PY, SRC, LAMP, termPos, termNo, termName, symbol, route, dots, ln };
})(window);
