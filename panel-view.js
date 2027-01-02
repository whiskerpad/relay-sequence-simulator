/* 盤の配置、機器の絵、電線の引き回し。状態は持たない。
   課題ごとの配置は LAYOUT に置く。TERM は端子の位置と、つながる横ダクト。 */
(function (global) {
  "use strict";
  const T = 34, M = 282, B = 586, H = 300;  // 横ダクトの中心: 上、左列の中ほど、下、扉への渡り
  const L = 36, C = 248, RT = 546, D = 626;            // 縦ダクト: 盤内の左・中・右、扉
  const IN = [116, 168];                               // 遮断器の端子の横位置
  const SOURCE = {
    brk1: { x: IN[0], y: 218, h: M }, brk2: { x: IN[1], y: 218, h: M },
    R0: { x: 102, y: 354, h: M }, S0: { x: 182, y: 354, h: M },
    R: { x: 102, y: 474, h: B }, S: { x: 182, y: 474, h: B }
  };
  /* 扉の機器。rows: [[端子の組, 名前, 名板, 色, 中心の高さ]]、th=端子までの高さ、ch=ダクトまでの高さ */
  const BX = 688, AX = 740, LX = 712;
  function doorTerms(rows, th, ch) {
    const o = {};
    rows.forEach((r) => Object.entries(r.ids).forEach(([k, id]) => {
      const x = k === "b" ? BX : k === "a" ? AX : LX;
      o[id + ".t"] = { x, y: r.y - th, h: r.y - ch, door: true };
      o[id + ".b"] = { x, y: r.y + th, h: r.y + ch, door: true };
    }));
    return o;
  }

  /* ==== 課題1: 自己保持 ==== */
  const HOLD = Object.assign({}, SOURCE);
  /* 14ピンの角形ソケット（上から見た並び）。左上と右下は取付穴。
       穴  3  2  1 / 8  7  6  5 / 12 11 10  9 / 4 14 13 穴
     内側の2段から出る線は、外側のねじをよけて列の間を通す（jog） */
  const COL = [481, 425, 369, 313], ROW = [92, 150, 470, 528];
  const POLES = [["hold", "n1"], ["x5", "n2"], ["p3", "n3"], ["p4", "n4"]]; // 1極から4極
  POLES.forEach(([a, b], i) => {
    HOLD[b + ".b"] = i < 3 ? { x: COL[i], y: ROW[0], h: T, sock: true } : { x: COL[3], y: ROW[3], h: B, sock: true };
    HOLD[a + ".b"] = { x: COL[i], y: ROW[1], h: T, sock: true, jog: 25 };
    HOLD[a + ".t"] = { x: COL[i], y: ROW[2], h: B, sock: true, jog: 25 };
  });
  HOLD["coil.b"] = { x: COL[2], y: ROW[3], h: B, sock: true };
  HOLD["coil.t"] = { x: COL[1], y: ROW[3], h: B, sock: true };
  const RED = "#d9302a", GREEN = "#12884a", YELLOW = "#e6b400";
  const HOLD_DOOR = [
    { ids: { l: "x6" }, dev: "SL1", name: "運転灯", color: RED, y: 108 },
    { ids: { a: "start", b: "startB" }, dev: "BS2", name: "起動", color: RED, y: 312 },
    { ids: { a: "stopA", b: "stop" }, dev: "BS1", name: "停止", color: GREEN, y: 510 }
  ];
  Object.assign(HOLD, doorTerms(HOLD_DOOR, 38, 72));

  /* ==== 課題2: ポンプの起動と停止 ====
     左から、遮断器とヒューズ、縦ダクト、電磁接触器とサーマル、縦ダクト、縦の端子台、縦ダクト、扉。
     v は、横向きに出てすぐ入る縦ダクト */
  const PUMP = {}, PC = 187, PE = 500, PRT = 614, PD = 686, SX = -51, DXP = 60;
  Object.entries(SOURCE).forEach(([t, o]) => { PUMP[t] = Object.assign({}, o, { x: o.x + SX }); });
  /* 接触器とサーマルの絵は幅320の座標で描き、K 倍して置く */
  const K = 0.84, MGX = 210, MGY = 63, SY = [112, 148, 244, 280];
  const mg = (x, y, o) => Object.assign({ x: MGX + x * K, y: MGY + y * K }, o);
  const LEFT = ["hold.t", "sp.t", "sp.b", "hold.b"], RIGHT = ["runC.t", "offC.t", "offC.b", "runC.b"];
  LEFT.forEach((t, i) => { PUMP[t] = mg(22, SY[i], { v: PC, box: "MC1" }); });
  RIGHT.forEach((t, i) => { PUMP[t] = mg(298, SY[i], { v: PE, box: "MC1" }); });
  PUMP["mc.t"] = mg(66, 19, { h: T, box: "MC1" });
  PUMP["mc.b"] = mg(254, 19, { h: T, box: "MC1" });
  /* サーマルの線は、下の主回路のねじの間を通って下へ出る */
  [["thr.t", 72, -8], ["thr.b", 126, 3], ["trpC.t", 180, 5], ["trpC.b", 234, 7]].forEach(([t, x, jog]) => { PUMP[t] = mg(x, 493, { h: B, box: "THR1", jog }); });
  const TB = ["R", "1", "2", "4", "5", "6", "S"], TBY = (i) => 190 + i * 40;
  /* 端子台は左が盤側（.i）、右が扉側（.o） */
  TB.forEach((n, i) => {
    PUMP["tb" + n + ".i"] = { x: 538, y: TBY(i), v: PE, box: "TB" };
    PUMP["tb" + n + ".o"] = { x: 580, y: TBY(i), v: PRT, box: "TB" };
  });
  const PUMP_DOOR = [
    { ids: { l: "run" }, dev: "SL1", name: "運転灯", color: RED, y: 82 },
    { ids: { l: "off" }, dev: "SL2", name: "停止灯", color: GREEN, y: 194 },
    { ids: { l: "trp" }, dev: "SL3", name: "故障灯", color: YELLOW, y: 306 },
    { ids: { a: "start", b: "startB" }, dev: "BS2", name: "起動", color: RED, y: 418 },
    { ids: { a: "stopA", b: "stop" }, dev: "BS1", name: "停止", color: GREEN, y: 530 }
  ];
  Object.entries(doorTerms(PUMP_DOOR, 24, 56)).forEach(([t, o]) => { PUMP[t] = Object.assign(o, { x: o.x + DXP }); });

  /* ---- 電線の引き回し ---- */
  const LANES = [0, 1, -1, 2, -2, 3, -3, 4, -4].map((k) => k * 3.8);
  /* 通るダクトの列。縦横を交互に並べる。geo: {mid:[渡りに使える縦ダクト], rt:扉側の縦ダクト, d:扉のダクト} */
  function path(P, Q, geo) {
    const near = (list, x1, x2) => list.reduce((m, x) => Math.abs(x1 - x) + Math.abs(x2 - x) < Math.abs(x1 - m) + Math.abs(x2 - m) ? x : m);
    if (P.door && Q.door) return P.h === Q.h ? [["h", P.h, 1]] : [["h", P.h, 1], ["v", geo.d], ["h", Q.h, 1]];
    if (P.door) return path(Q, P, geo).reverse();
    /* 縦ダクトどうしは、近いほうの横ダクトで渡る */
    const over = Math.abs(P.y - T) + Math.abs(Q.y - T) < Math.abs(P.y - B) + Math.abs(Q.y - B) ? T : B;
    if (Q.door) {
      const head = !P.v ? [["h", P.h], ["v", geo.rt]] : P.v === geo.rt ? [["v", P.v]] : [["v", P.v], ["h", P.y - T < B - P.y ? T : B], ["v", geo.rt]];
      return head.concat([["h", H], ["v", geo.d], ["h", Q.h, 1]]);
    }
    if (P.v && Q.v) return P.v === Q.v ? [["v", P.v]] : [["v", P.v], ["h", over], ["v", Q.v]];
    if (P.v) return [["v", P.v], ["h", Q.h]];
    if (Q.v) return [["h", P.h], ["v", Q.v]];
    return P.h === Q.h ? [["h", P.h]] : [["h", P.h], ["v", near(geo.mid, P.x, Q.x)], ["h", Q.h]];
  }
  /* wires: [{id,a,b}] -> [{id,pts}]。同じダクトの同じ区間を通る線は、列をずらして重ねない */
  function route(TERM, wires, geo) {
    const used = {}, slot = {};
    return wires.map((w) => {
      const A = TERM[w.a], Z = TERM[w.b], p = path(A, Z, geo);
      const span = p.map((q, i) => {
        const pre = i ? p[i - 1][1] : q[0] === "h" ? A.x : A.y, nxt = i < p.length - 1 ? p[i + 1][1] : q[0] === "h" ? Z.x : Z.y;
        return { k: q[0] + q[1] + (q[2] ? "d" : ""), lo: Math.min(pre, nxt) - 10, hi: Math.max(pre, nxt) + 10 };
      });
      const hit = (i) => span.reduce((n, s) => n + (used[s.k] || []).filter((u) => u.i === i && u.lo < s.hi && s.lo < u.hi).length, 0);
      const score = LANES.map((_, i) => hit(i)), lane = score.indexOf(Math.min(...score));
      span.forEach((s) => (used[s.k] = used[s.k] || []).push({ i: lane, lo: s.lo, hi: s.hi }));
      const o = LANES[lane];
      /* 1つの端子の2本目は少しずらす。横に出る端子は上下に、ほかは左右に */
      const at0 = (t, P) => {
        const n = slot[t] = (slot[t] || 0) + 1, d = n === 1 ? -4 : 4;
        return P.v ? [P.x, P.y + d * 0.8] : [P.x + (P.jog ? P.jog + (n - 1) * 5 : d), P.y];
      };
      const a0 = at0(w.a, A), z0 = at0(w.b, Z), pts = A.jog ? [[A.x, A.y], a0] : [a0];
      let [x, y] = a0;
      p.forEach(([dir, at]) => { if (dir === "h") y = at + o; else x = at + o; pts.push([x, y]); });
      pts.push(p[p.length - 1][0] === "h" ? [z0[0], y] : [x, z0[1]], z0);
      if (Z.jog) pts.push([Z.x, Z.y]);
      return { id: w.id, pts };
    });
  }

  const rect = (x, y, w, h, c, r) => `<rect class="${c}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r || 0}"/>`;
  const text = (x, y, s, c, a) => `<text class="${c}" x="${x}" y="${y}" text-anchor="${a || "start"}">${s}</text>`;
  const g = (st, dev, s, extra) => `<g class="part${st.hot(dev) ? " hot" : ""}" data-dev="${dev}" ${extra || ""}>${s}</g>`;

  /* 箱、ダクト、レール */
  function frame() {
    let h = rect(4, 4, 572, 612, "box", 3) + rect(598, 4, 278, 612, "box", 3);
    h += rect(572, H - 17, 30, 34, "duct");
    [[T, 19, 544], [B, 19, 544], [M, 19, 246]].forEach(([y, x, w]) => { h += rect(x, y - 17, w, 34, "duct"); });
    [L, C, RT].forEach((x) => { h += rect(x - 17, T - 17, 34, B - T + 34, "duct"); });
    h += rect(D - 17, 10, 34, 600, "duct");
    h += rect(57, 146, 170, 22, "din") + rect(57, 402, 170, 22, "din") + rect(268, 300, 258, 22, "din");
    h += text(60, 257, "盤の中", "zone") + text(870, 20, "扉", "zone", "end");
    return h;
  }
  function framePump() {
    let h = rect(4, 4, 630, 612, "box", 3) + rect(658, 4, 278, 612, "box", 3);
    h += rect(628, H - 17, 34, 34, "duct");
    h += rect(PC - 17, T - 17, 461, 34, "duct") + rect(14, B - 17, 617, 34, "duct") + rect(14, M - 17, 190, 34, "duct");
    [PC, PE, PRT].forEach((x) => { h += rect(x - 17, T - 17, 34, B - T + 34, "duct"); });
    h += rect(PD - 17, 10, 34, 600, "duct");
    h += rect(14, 146, 156, 22, "din") + rect(14, 402, 156, 22, "din") + rect(206, 216, 276, 22, "din") + rect(548, 60, 22, 500, "din");
    h += text(18, 257, "盤の中", "zone") + text(930, 20, "扉", "zone", "end");
    return h;
  }

  /* ---- リレー ---- */
  const PX = [477, 425, 369, 317];   // カバーの図での1〜4極の位置。ソケットの列とそろえる
  const PIN = { nc: 250, no: 288, com: 344 };
  const NUM = { nc: [1, 2, 3, 4], no: [5, 6, 7, 8], com: [9, 10, 11, 12] };
  /* 端子名 -> 極と役目 */
  function pinOf(t) {
    if (t === "coil.t" || t === "coil.b") return { kind: "coil", n: t === "coil.t" ? 13 : 14 };
    for (let i = 0; i < 4; i++) {
      const [a, b] = POLES[i], k = t === a + ".t" ? "com" : t === a + ".b" ? "no" : t === b + ".b" ? "nc" : "";
      if (k) return { kind: k, pole: i, n: NUM[k][i] };
    }
    return null;
  }
  /* その端子と組で使う端子 */
  function partners(t) {
    const p = pinOf(t); if (!p) return [];
    if (p.kind === "coil") return [t === "coil.t" ? "coil.b" : "coil.t"];
    const [a, b] = POLES[p.pole];
    return p.kind === "com" ? [a + ".b", b + ".b"] : [a + ".t"];
  }
  function guideText(ps) {
    const word = { nc: "b接点", no: "a接点", com: "共通端子", coil: "励磁コイル" };
    if (ps.length === 2) {
      const [p, q] = ps, c = ps.find((x) => x.kind === "com"), o = ps.find((x) => x.kind === "no" || x.kind === "nc");
      if (p.kind === "coil" && q.kind === "coil") return ["13番と14番　励磁コイル", "電圧がかかると動作する"];
      if (c && o && c.pole === o.pole) return [`${c.n}番と${o.n}番　${word[o.kind]}`, o.kind === "no" ? "リレーが動作すると閉じる" : "リレーが動作すると開く"];
      return ps.map((x) => `${x.n}番　${word[x.kind]}`);
    }
    const p = ps[0];
    if (p.kind === "coil") return [`${p.n}番　励磁コイル`, "13番と14番に電圧で動作"];
    const i = p.pole;
    return [`${p.n}番　${word[p.kind]}`, p.kind === "com" ? `a接点は${NUM.no[i]}番、b接点は${NUM.nc[i]}番` : p.kind === "no" ? `動作すると${NUM.com[i]}番とつながる` : `復帰中は${NUM.com[i]}番とつながる`];
  }

  /* ねじ。溝付きの頭と座金 */
  const screw = (x, y) => `<rect class="plate2" x="${x - 16}" y="${y - 16}" width="32" height="32" rx="2"/>`;
  const slot = (x, y, k) => `<path transform="translate(${x} ${y}) scale(${k || 1})" d="M-9 -1.8h7.2v-7.2h3.6v7.2h7.2v3.6h-7.2v7.2h-3.6v-7.2h-7.2z" fill="#7d8a91" stroke="#2b3134" stroke-width=".9"/>`;

  function relay(st) {
    const TERM = HOLD;
    const on = st.on("R1"), gs = st.guide.map(pinOf).filter(Boolean), guide = gs.length && gs.length < 3 ? gs : [];
    const lit = (kind, i) => guide.some((p) => p.kind === kind && (kind === "coil" || p.pole === i));
    const X0 = 276, Y0 = 56, W = 242, HH = 508;
    /* ソケット */
    let h = `<path d="M340 562h114v8l-14 8h-86l-14-8z" fill="#e0a92c" stroke="#5c4510" stroke-width="1.4"/>`;
    h += `<rect class="socket" x="${X0}" y="${Y0}" width="${W}" height="${HH}" rx="8"/>`;
    h += `<path d="M${X0 + 3} ${Y0 + 58}H${X0 + W - 3}M${X0 + 3} ${Y0 + 122}H${X0 + W - 3}M${X0 + 3} 435H${X0 + W - 3}M${X0 + 3} 492.5H${X0 + W - 3}" stroke="#23282b" stroke-width="1.6"/>`;
    [341, 397, 453].forEach((x, i) => {
      h += `<path d="M${x} ${Y0 + 3}V${Y0 + 120}M${x} 442V${Y0 + HH - 3}" stroke="#6b757b" stroke-width="7"/><path d="M${x} ${Y0 + 3}V${Y0 + 120}M${x} 442V${Y0 + HH - 3}" stroke="#565f65" stroke-width="4"/>`;
    });
    [[COL[3], ROW[0]], [COL[0], ROW[3]]].forEach(([x, y]) => { h += rect(x - 25, y - 28, 52, 54, "blank", 6) + `<circle cx="${x}" cy="${y}" r="11" fill="#f4f6f5" stroke="#23282b" stroke-width="1.6"/>`; });
    Object.keys(TERM).forEach((t) => { const o = TERM[t]; if (o.sock) h += rect(o.x - 20, o.y - 20, 40, 40, "well", 2) + screw(o.x, o.y); });

    /* カバーの中に見える本体。図の読み取りを邪魔しない濃さにする */
    h += rect(294, 186, 206, 248, "case", 6);
    h += `<g opacity=".3" pointer-events="none"><rect x="312" y="246" width="170" height="26" rx="3" fill="#4a555b"/>` +
      `<rect x="348" y="296" width="98" height="104" rx="4" fill="#d9692e"/>` + Array.from({ length: 12 }, (_, i) => `<path d="M349 ${302 + i * 8}h96" stroke="#8f3d12" stroke-width="1.2"/>`).join("") +
      `<rect x="342" y="288" width="110" height="10" fill="#5b666c"/><rect x="342" y="398" width="110" height="10" fill="#5b666c"/>` +
      `<path d="M326 250C322 300 334 320 330 392M468 250C472 300 460 320 464 392" stroke="#fff" stroke-width="7" fill="none"/></g>`;
    h += `<path d="M300 192H410L324 428H300z" fill="#fff" opacity=".28" pointer-events="none"/>`;

    /* カバーの接続図 */
    const cls = (k) => "cv" + (k ? " lit" : guide.length ? " dim" : "");
    const pin = (x, y, k) => `<rect x="${x - 4}" y="${y - 3}" width="8" height="6" class="cvpin ${cls(k)}"/>`;
    const num = (x, y, n, k) => `<text class="cvno ${cls(k)}" x="${x}" y="${y}" text-anchor="middle">${n}</text>`;
    POLES.forEach(([a, b], i) => {
      const x = PX[i], x0 = x - 15, made = st.shown(a), rest = st.shown(b);
      const nc = lit("nc", i), no = lit("no", i), com = lit("com", i), any = nc || no || com;
      h += `<path class="${cls(nc)}" d="M${x0} ${PIN.nc}H${x + 14}V274h-5"/>` + pin(x0, PIN.nc, nc) + num(x0, PIN.nc - 7, NUM.nc[i], nc || com);
      h += `<path class="${cls(no)}" d="M${x0} ${PIN.no}V279h7"/>` + pin(x0, PIN.no, no) + num(x0, PIN.no + 17, NUM.no[i], no || com);
      h += `<path class="${cls(any)}" d="M${x0} ${PIN.com}H${x}V322L${made ? x - 7 : rest ? x + 8 : x} 269"/><circle cx="${x}" cy="322" r="2.6" class="cvdot ${cls(any)}"/>` + pin(x0, PIN.com, com) + num(x0, PIN.com + 17, NUM.com[i], any);
    });
    const c = lit("coil");
    h += `<path class="${cls(c)}" d="M341 394H371M423 394H453"/><rect class="${cls(c)}" x="371" y="382" width="52" height="24" style="fill:${on ? "#ffd93b" : "#fff"}"/>` + pin(341, 394, c) + pin(453, 394, c) + num(341, 384, 14, c) + num(453, 384, 13, c);
    h += `<text class="cvno ${cls(c)}" x="397" y="399" text-anchor="middle" style="font-size:12px">コイル</text>`;
    h += `<rect x="304" y="414" width="18" height="11" rx="2" fill="${on ? "#ff3b2e" : "#8d4a45"}" stroke="#51615b"/>`;
    if (on) h += '<rect x="299" y="409" width="28" height="21" rx="6" fill="#ff3b2e" opacity=".3"/>';
    h += `<text class="pl" x="330" y="425" style="font-weight:700;font-size:12px;fill:${on ? "#cf2a27" : "#35443e"}">${on ? "動作中" : "復帰"}</text>`;

    /* ガイド: 選んだ端子から、カバーの図の該当する所まで線で示す */
    if (guide.length) {
      const g = guideText(guide);
      st.guide.forEach((t) => {
        const p = pinOf(t), o = TERM[t]; if (!p || !o) return;
        const gap = t === "coil.t" ? o.x + 28 : o.x - 28;
        const y = p.kind === "coil" ? 394 : PIN[p.kind], x = p.kind === "coil" ? gap : PX[p.pole] - 15;
        const d = `M${o.x} ${o.y}H${gap}V${y}H${x}`;
        h += `<path d="${d}" class="lead0"/><path d="${d}" class="lead1"/>`;
      });
      h += `<rect x="298" y="189" width="198" height="39" rx="3" fill="#0b6650"/><text x="306" y="206" class="gt">${g[0]}</text><text x="306" y="222" class="gt sub">${g[1]}</text>`;
    } else h += text(306, 212, "R1", "pn") + text(334, 212, "リレー", "pl");
    return h;
  }

  /* ---- 電磁接触器とサーマル。幅320の座標で描く ---- */
  const AUXNO = { hold: ["13", "14", "a"], sp: ["21", "22", "b"], runC: ["43", "44", "a"], offC: ["31", "32", "b"], mc: ["A1", "A2", "coil"] };
  const THRNO = { thr: ["95", "96", "b"], trpC: ["97", "98", "a"] };
  function pumpInfo(t) {
    const [id, e] = t.split("."), q = AUXNO[id] || THRNO[id];
    if (!q) return null;
    const i = e === "t" ? 0 : 1;
    return { box: AUXNO[id] ? "MC1" : "THR1", id, k: q[2], n: q[i], m: q[1 - i], mate: id + (i ? ".t" : ".b") };
  }
  /* 案内する端子。機器全体を指したときのように多すぎる場合は出さない */
  const picked = (st, box) => { const a = st.guide.map(pumpInfo).filter((q) => q && q.box === box); return a.length < 3 ? a : []; };
  function pumpGuide(a) {
    const p = a[0], pair = a.length === 2 && a[1].id === p.id, ban = (n) => /^\d/.test(n) ? n + "番" : n;
    if (a.length === 2 && !pair) return a.map((q) => `${ban(q.n)} ${q.k === "coil" ? "コイル" : q.k + "接点"}`).concat("");
    const head = pair ? `${p.n}と${a[1].n}` : ban(p.n);
    if (p.k === "coil") return [head + "　コイル", "電圧がかかると", "接触器が動作する"];
    const when = p.box === "MC1" ? "動作すると" : "過負荷になると";
    return [`${head}　${p.k}接点`, when, pair ? (p.k === "a" ? "閉じる" : "開く") : `${p.m}番と${p.k === "a" ? "つながる" : "離れる"}`];
  }
  const GRN = "#0b6650", INK = "#17201d";
  const bx = (x, y, w, h, f, st, sw, rx) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx === undefined ? 2 : rx}" fill="${f}" stroke="${st || "#1d2224"}" stroke-width="${sw || 1.4}"/>`;
  const tx = (x, y, s, size, f, w, a) => `<text x="${x}" y="${y}" text-anchor="${a || "middle"}" style="font-size:${size}px;font-weight:${w || 700};fill:${f || INK}">${s}</text>`;
  const seat = (x, y) => bx(x - 17, y - 17, 34, 34, "#30363a") + bx(x - 14, y - 14, 28, 28, "#b9c4ca", "#1d2224", 1);
  const mainScrew = (x, y, rr) => `<circle cx="${x}" cy="${y}" r="${rr}" fill="#eef1f2" stroke="${INK}" stroke-width="1.5"/>` + slot(x, y, rr / 12.5);
  const card = (x, y, w, h, q, step) => bx(x, y, w, h, GRN, "#fff", 2, 4) + q.map((s, i) => tx(x + w / 2, y + 22 + i * step, s, i ? 14.5 : 16.5, "#fff", i ? 400 : 700)).join("");
  const MX = [104, 160, 216];
  function contactor(st) {
    const on = st.on("MC1"), a = picked(st, "MC1"), lit = (id) => a.some((q) => q.id === id), dim = a.length ? ' opacity=".35"' : "";
    let h = bx(42, -8, 236, 60, "#4d5459", 0, 0, 5) + seat(66, 19) + seat(254, 19);
    const cc = lit("mc") ? GRN : INK, cw = lit("mc") ? 4 : 1.8;
    h += bx(88, 0, 144, 38, "#e6f3f8", "#7fa3b3", 1.6, 3) + `<path d="M90 21H130M190 21H230" stroke="${cc}" stroke-width="${cw}"/>` + bx(130, 9, 60, 23, on ? "#ffd93b" : "#fff", cc, cw, 0) + tx(160, 26, "コイル", 14.5) + tx(101, 15, "A1", 13.5, cc) + tx(219, 15, "A2", 13.5, cc);
    h += '<path d="M276 46h40v34h-40zM4 316h40v34h-40z" fill="#4d5459" stroke="#1d2224" stroke-width="1.4"/><circle cx="300" cy="60" r="8" fill="#fff" stroke="#1d2224"/><circle cx="20" cy="338" r="8" fill="#fff" stroke="#1d2224"/>';
    h += bx(0, 76, 320, 240, "#efece1", 0, 0, 4) + bx(44, 40, 232, 322, "#e4e0d3", 0, 0, 4);
    [132, 188].forEach((x) => { h += `<path d="M${x} 42V100M${x} 292V360" stroke="#8d8a7e" stroke-width="9"/><path d="M${x} 42V100M${x} 292V360" stroke="#f6f3ea" stroke-width="6.5"/>`; });
    MX.forEach((x) => [68, 328].forEach((y) => { h += bx(x - 22, y - 22, 44, 44, "#30363a") + bx(x - 19, y - 19, 38, 38, "#b9c4ca", 0, 1) + mainScrew(x, y, 16); }));
    [[22, LEFT], [298, RIGHT]].forEach(([x, ts]) => {
      h += bx(x - 15, 167, 30, 59, "#fff", "#a29e90", 1);
      ts.forEach((t, i) => { const q = pumpInfo(t); h += seat(x, SY[i]) + tx(x, 180 + i * 14.2, q.n, 14.5, lit(q.id) ? GRN : INK); });
    });
    /* 前面の接続図。外側の端子どうしがa接点、内側どうしがb接点 */
    h += '<path d="M60 98H260L274 112V294H46V112z" fill="#fbfaf5" stroke="#8d8a7e" stroke-width="1.8"/>';
    MX.forEach((x, i) => {
      h += tx(x, 115, ["1/L1", "3/L2", "5/L3"][i], 13.5) + tx(x, 290, ["2/T1", "4/T2", "6/T3"][i], 13.5);
      h += `<path${dim} d="M${x} 121V134M${x} 275V158${on ? `L${x} 134M${x - 6} 134h12` : `L${x - 12} 137`}" stroke="${INK}" stroke-width="2.4" fill="none"/>`;
    });
    [["hold", 0], ["sp", 0], ["runC", 1], ["offC", 1]].forEach(([id, side]) => {
      const k = AUXNO[id][2], m = (x) => side ? 320 - x : x, X = m(k === "a" ? 80 : 62), E = m(46), [y1, y2, cy] = k === "a" ? [112, 280, 232] : [148, 244, 190];
      const s = st.shown(id), l = lit(id), up = cy - 11, dn = cy + 11;
      const blade = k === "a" ? `M${X} ${dn}${s ? `L${X} ${up}M${X - 5} ${up}h10` : `L${X - 11} ${up + 3}`}` : `h9M${X} ${dn}${s ? `L${X + 7} ${up - 5}` : `L${X + 11} ${up + 1}`}`;
      const top = `M${E} ${y1}H${X}V${up}`, bottom = `M${E} ${y2}H${X}V${dn}`;
      h += `<path${l ? "" : dim} d="${k === "b" ? bottom + top + blade : top + bottom + blade}" stroke="${l ? GRN : INK}" stroke-width="${l ? 4.4 : 1.9}" fill="none" stroke-linejoin="round"/>` + tx(k === "a" ? m(70) : X, k === "a" ? 270 : 142, k, 15.5, l ? GRN : INK);
    });
    /* 中央の可動部は状態を示すだけで、操作はできない */
    h += bx(122, 170, 76, 92, "#d5dddb", "#3b4643", 2, 3) + bx(129, 177, 62, 78, "#2b3336");
    h += on ? bx(136, 188, 48, 56, "#7b868b", "#0d1112", 2) + bx(143, 194, 34, 28, "#69747a", "#4b555a", 1) + tx(160, 239, "動作中", 13.5, "#ffd93b") : bx(134, 182, 52, 64, "#c9d2d5", "#0d1112", 1.6) + bx(142, 190, 36, 32, "#e6ebec", "#8b979c", 1) + tx(160, 240, "復帰", 14);
    h += tx(20, 68, "MC1", 18);
    if (a.length) h += card(91, 170, 138, 88, pumpGuide(a), 25);
    return h;
  }
  function thermal(st) {
    const trip = st.pressed("THR1"), a = picked(st, "THR1"), lit = (id) => a.some((q) => q.id === id);
    let h = MX.map((x) => bx(x - 9, 356, 18, 28, "#b9c4ca")).join("") + bx(44, 378, 232, 80, "#454d52", 0, 0, 4) + bx(38, 456, 250, 62, "#efece1", 0, 0, 3) + bx(44, 516, 232, 58, "#454d52", 0, 0, 4);
    h += `<circle cx="76" cy="411" r="22" fill="#d9ddd9" stroke="${INK}" stroke-width="1.5"/><circle cx="76" cy="411" r="12" fill="#eef1f2" stroke="#6d7a75"/><path d="M69 404l14 14M83 404l-14 14" stroke="#51615b" stroke-width="3.4"/>`;
    for (let i = 0; i < 9; i++) { const q = (-220 + i * 32.5) * Math.PI / 180; h += `<path d="M${76 + 16 * Math.cos(q)} ${411 + 16 * Math.sin(q)}L${76 + 21 * Math.cos(q)} ${411 + 21 * Math.sin(q)}" stroke="${INK}" stroke-width="1.3"/>`; }
    h += tx(77, 451, "整定電流", 13, "#fff", 400) + bx(110, 384, 62, 21, trip ? "#d9302a" : "#12884a", INK, 1.2) + tx(141, 400, trip ? "トリップ" : "正常", 14, "#fff");
    h += `<g data-reset="1" style="cursor:pointer"><rect x="112" y="406" width="58" height="50" fill="transparent"/>` + (trip ? bx(124, 406, 34, 34, "none", "#ffd93b", 3, 5) : "") + bx(128, 410, 26, 26, "#2f73b8", INK, 1.4, 3) + '<circle cx="141" cy="423" r="8.5" fill="#4b8ccd" stroke="#1f5288"/>' + tx(141, 451, "リセット", 13, "#fff", 400) + "</g>";
    h += bx(177, 383, 96, 70, "#fbfaf5", "#8d8a7e", 1.4, 3);
    [["thr", 183], ["trpC", 231]].forEach(([id, x]) => {
      const [n1, n2, k] = THRNO[id], l = lit(id), c = l ? GRN : INK, y = 418;
      const d = `M${x + 4} ${y + 14}V${y}H${x + 12}${k === "b" ? "v-7" : ""}M${x + 32} ${y + 14}V${y}H${x + 25}` + (k === "b" ? (trip ? `L${x + 9} ${y - 14}` : `L${x + 10} ${y - 4}`) : trip ? `L${x + 12} ${y}` : `L${x + 13} ${y - 10}`);
      h += `<path${a.length && !l ? ' opacity=".35"' : ""} d="${d}" stroke="${c}" stroke-width="${l ? 4 : 1.9}" fill="none"/>` + tx(x + 18, 399, k, 14.5, c) + tx(x + 5, 447, n1, 13, c) + tx(x + 32, 447, n2, 13, c);
    });
    [["thr.t", 72], ["thr.b", 126], ["trpC.t", 180], ["trpC.b", 234]].forEach(([t, x]) => { const q = pumpInfo(t); h += seat(x, 493) + tx(x, 473, q.n, 15, lit(q.id) ? GRN : INK); });
    MX.forEach((x, i) => { h += bx(x - 20, 520, 40, 38, "#30363a") + bx(x - 17, 522, 34, 34, "#b9c4ca", 0, 1) + mainScrew(x, 539, 14) + tx(x, 571, ["2/T1", "4/T2", "6/T3"][i], 13, "#fff"); });
    h += tx(18, 424, "THR1", 17);
    if (a.length) h += card(46, 380, 130, 76, pumpGuide(a), 23);
    return h;
  }
  const mag = (s) => `<g transform="translate(${MGX} ${MGY}) scale(${K})">${s}</g>`;
  function terminalBlock(st) {
    let h = rect(519, TBY(0) - 26, 80, TBY(6) - TBY(0) + 52, "tbody", 3) + text(559, TBY(0) - 34, "端子台", "pl", "middle");
    TB.forEach((n, i) => {
      const y = TBY(i), on = st.guide.some((t) => t.startsWith("tb" + n + "."));
      h += `<rect x="522" y="${y - 18}" width="74" height="36" rx="2" fill="${on ? "#c5ddd4" : "#e9e4d3"}" stroke="#51615b"/>`;
      h += `<path d="M538 ${y}H580" stroke="#8b9893" stroke-width="6"/>` + rect(549, y - 11, 20, 22, "body", 2) + text(559, y + 5, n, "pn", "middle");
    });
    return h;
  }

  /* 機器の絵。st: {power, fuse, on(dev), shown(id), pressed(dev), hot(dev), guide:[端子名]} */
  function common(st) {
    let h = "";
    /* 配線用遮断器 */
    h += g(st, "MCCB", rect(89, 84, 106, 148, "body", 3) + rect(123, 128, 38, 62, "block", 3) +
      `<rect x="128" y="${st.power ? 133 : 163}" width="28" height="22" rx="2" fill="${st.power ? "#cf2a27" : "#51615b"}"/>` +
      text(142, 122, st.power ? "ON" : "OFF", "pl", "middle") + text(142, 207, "遮断器", "pl", "middle"), 'style="cursor:pointer"');
    /* ガラス管ヒューズ: 両端の電極を受け金具がつかむ。溶断すると中の線が切れて管が黒ずむ */
    [["F1", 102], ["F2", 182]].forEach(([f, x]) => {
      const cut = !st.fuse[f];
      const clip = (y) => `<path class="metal" d="M${x - 17} ${y}h4v13h26v-13h4v17h-34z"/>`;
      const cap = (y) => `<rect class="metal" x="${x - 11}" y="${y}" width="22" height="17" rx="2"/><path d="M${x - 6} ${y + 2.5}v12" stroke="#fff" stroke-width="3" opacity=".8"/>`;
      let q = rect(x - 30, 84, 60, 148, "body", 3) + rect(x - 21, 112, 42, 92, "block", 2);
      q += `<path class="metal" d="M${x - 5} 104h10v12h-10zM${x - 5} 200h10v12h-10z"/>`;
      q += `<rect x="${x - 9}" y="132" width="18" height="52" fill="${cut ? "#cdc7bd" : "#eaf5f8"}" stroke="#6d7f88" stroke-width="1.2"/>`;
      q += cut ? `<path d="M${x} 133v14l-3 5M${x} 183v-14l3-5" stroke="#17201d" stroke-width="1.6" fill="none"/><ellipse cx="${x}" cy="158" rx="8" ry="9" fill="#17201d" opacity=".45"/>`
        : `<path d="M${x} 133V183" stroke="#51615b" stroke-width="1.6"/>`;
      q += `<path d="M${x - 5.5} 136v44" stroke="#fff" stroke-width="2.4" opacity=".85"/>`;
      q += clip(119) + clip(180) + cap(116) + cap(183);
      h += g(st, f, `<g transform="translate(0 256)">${q}</g>`) + text(x - 10, 332, f, "pn", "end");
      if (cut) h += text(x + 9, 332, "溶断", "pl").replace(">", ' style="font-weight:700;fill:#cf2a27">');
    });
    return h;
  }
  /* 扉の機器。左が裏側の端子、右が表側。表示灯は四角いレンズ、押しボタンは丸い頭にして形で見分ける */
  function door(st, rows, th) {
    return rows.map((r) => {
      const y = r.y, bs = !r.ids.l, down = st.pressed(r.dev), on = !bs && st.on(r.dev), small = th < 30, e = small ? 8 : 12;
      let s = rect(664, y - th - 14, 106, 2 * th + 28, "block", 3);
      if (bs) {
        const nb = r.ids.b, na = r.ids.a;
        s += `<path class="in" d="M${BX} ${y - th}V${y - e}h10M${BX} ${y + th}V${y + e}${st.shown(nb) ? `L${BX + 8} ${y - e - 4}` : `L${BX + 19} ${y - e + 1}`}"/>`;
        s += `<path class="in" d="M${AX} ${y - th}V${y - e}M${AX} ${y + th}V${y + e}${st.shown(na) ? `V${y - e}M${AX - 5} ${y - e}h10` : `L${AX - 13} ${y - e + 1}`}"/>`;
        s += `<path class="in" stroke-dasharray="3 2.5" d="M${BX + 5} ${y}H790"/>` + text(BX - 7, y + 5, "b", "mini", "end") + text(AX + 8, y + (small ? 5 : 15), "a", "mini");
      } else s += `<path class="in" d="M${LX} ${y - th}V${y - 11}M${LX} ${y + 11}V${y + th}M${LX - 7.5} ${y - 7.5}l15 15M${LX + 7.5} ${y - 7.5}l-15 15"/><circle class="in" cx="${LX}" cy="${y}" r="11"/>`;
      const cx = 822, cy = y + 11;
      s += rect(776, y - 49, 92, 24, "body", 2) + text(cx, y - 32, `${r.dev} ${r.name}`, "pl", "middle").replace('class="pl"', 'class="pl" style="font-weight:700"');
      if (bs) {
        s += `<circle cx="${cx}" cy="${cy}" r="30" fill="#aeb8b4" stroke="#51615b" stroke-width="1.6"/><circle cx="${cx}" cy="${cy}" r="25" fill="#6d7974"/>`;
        s += down ? `<circle cx="${cx}" cy="${cy}" r="20" fill="${r.color}" stroke="#17201d" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="20" fill="#000" opacity=".3"/>`
          : `<circle cx="${cx}" cy="${cy + 2.5}" r="22" fill="#17201d" opacity=".45"/><circle cx="${cx}" cy="${cy}" r="22" fill="${r.color}" stroke="#17201d" stroke-width="1.2"/><path d="M${cx - 14} ${cy - 9}a17 17 0 0 1 28 0" stroke="#fff" stroke-width="3" opacity=".55" fill="none" stroke-linecap="round"/>`;
      } else {
        if (on) s += `<rect x="${cx - 46}" y="${cy - 32}" width="92" height="64" rx="14" fill="${r.color}" opacity=".28"/>`;
        s += `<rect x="${cx - 34}" y="${cy - 22}" width="68" height="44" rx="3" fill="#3b4346" stroke="#17201d"/>`;
        s += `<rect x="${cx - 28}" y="${cy - 16}" width="56" height="32" rx="2" fill="#fff"/><rect x="${cx - 28}" y="${cy - 16}" width="56" height="32" rx="2" fill="${r.color}" opacity="${on ? 1 : 0.22}"/>`;
        s += `<path d="M${cx - 14} ${cy - 16}v32M${cx} ${cy - 16}v32M${cx + 14} ${cy - 16}v32M${cx - 28} ${cy}h56" stroke="${on ? "#fff" : "#51615b"}" stroke-width="1" opacity="${on ? 0.55 : 0.35}"/>`;
        s += text(cx, cy + 5, on ? "点灯" : "消灯", "pl", "middle").replace('class="pl"', `class="pl" style="font-size:13px;font-weight:700;fill:${on ? (r.color === YELLOW ? "#17201d" : "#fff") : "#51615b"}"`);
      }
      return g(st, r.dev, s, bs ? `data-bs="${r.dev}" style="cursor:pointer"` : "");
    }).join("");
  }

  const shift = (x, s) => `<g transform="translate(${x} 0)">${s}</g>`;
  /* box=図の範囲、IN=引き込み線の横位置、geo=渡りに使う縦ダクト */
  const LAYOUT = {
    hold: { box: "0 0 880 620", IN, TERM: HOLD, geo: { mid: [C, RT], rt: RT, d: D }, frame, devices: (st) => common(st) + g(st, "R1", relay(st)) + door(st, HOLD_DOOR, 38), partners },
    pump: {
      box: "0 0 940 620", IN: IN.map((x) => x + SX), TERM: PUMP, geo: { mid: [PC, PE], rt: PRT, d: PD }, frame: framePump, partners: (t) => { const p = pumpInfo(t); return p ? [p.mate] : []; },
      devices: (st) => shift(SX, common(st)) + g(st, "MC1", mag(contactor(st))) + g(st, "THR1", mag(thermal(st))) + g(st, "TB", terminalBlock(st)) + shift(DXP, door(st, PUMP_DOOR, 24))
    }
  };
  global.PanelView = { LAYOUT, route, slot };
})(window);
