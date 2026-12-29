/* 計算エンジン: 配線・接点・負荷を抵抗網として解き、各点の電位と電流を求める。画面には依存しない。 */
(function (global) {
  "use strict";
  const E = 200;            // 制御電源 [V]
  const G_WIRE = 100;       // 電線・閉じた接点 (0.01Ω)
  const G_METER = 1e-7;     // テスターの内部抵抗 (10MΩ)
  const OHM = { R: 12000, MC: 2000, TLR: 15000, SL: 20000, BZ: 10000 };
  const FUSE_A = 5;
  const PICK = 0.75 * E;    // コイルが吸引する電圧
  const HOLD = 0.35 * E;    // これを下回ると復帰
  const FLOW_IN = 8, FLOW_OUT = 20; // 水槽の流入・排水 [%/秒]
  const FLOAT_DIFF = 4;     // フロートが戻るまでの水位差 [%]
  const T_MOVE = 20, T_END = 32; // 動き始め / 切り替わり完了 [ms]

  const family = (dev) => dev.replace(/\d+$/, "");
  const isCoil = (dev) => ["R", "MC", "TLR"].includes(family(dev));

  function find(p, x) {
    while (p[x] !== x) { p[x] = p[p[x]]; x = p[x]; }
    return x;
  }
  function groups(edges) {
    const p = {};
    edges.forEach(([a, b]) => {
      if (!(a in p)) p[a] = a;
      if (!(b in p)) p[b] = b;
      p[find(p, a)] = find(p, b);
    });
    return { root: (x) => (x in p ? find(p, x) : x) };
  }

  /* elems: [{a,b,g}], fixed: {node:V}  ->  {node:V}。電源とつながらない点は含まれない */
  function solveNet(elems, fixed) {
    const use = elems.filter((e) => e.g > 0 && e.a !== e.b);
    const grp = groups(use.map((e) => [e.a, e.b]));
    const live = new Set(Object.keys(fixed).map((n) => grp.root(n)));
    const idx = {}, names = [];
    const act = use.filter((e) => live.has(grp.root(e.a)));
    act.forEach((e) => [e.a, e.b].forEach((n) => {
      if (!(n in fixed) && !(n in idx)) { idx[n] = names.length; names.push(n); }
    }));
    const n = names.length;
    const M = Array.from({ length: n }, () => new Float64Array(n + 1));
    act.forEach((e) => {
      [[e.a, e.b], [e.b, e.a]].forEach(([u, v]) => {
        if (u in fixed) return;
        const i = idx[u];
        M[i][i] += e.g;
        if (v in fixed) M[i][n] += e.g * fixed[v]; else M[i][idx[v]] -= e.g;
      });
    });
    for (let c = 0; c < n; c++) {
      let piv = c;
      for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
      [M[c], M[piv]] = [M[piv], M[c]];
      for (let r = c + 1; r < n; r++) {
        const f = M[r][c] / M[c][c];
        if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
      }
    }
    const V = Object.assign({}, fixed);
    const x = new Float64Array(n);
    for (let r = n - 1; r >= 0; r--) {
      let s = M[r][n];
      for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
      x[r] = s / M[r][r];
      V[names[r]] = x[r];
    }
    return V;
  }

  class Sim {
    /* circuit: {parts:[{id,kind:'a'|'b'|'load',dev,sec}], wires:[{id,a,b}]}
       fault: {kind:'open'|'stuck'|'trip', target:部品/電線/ヒューズのid} */
    /* tank: {floats:{FS1:[高さ%,役割]}, pump:'MC1'|null, stuck:'FS2'(引っ掛かって動かないフロート)}。水位でフロート接点が動く */
    constructor(circuit, fault, tank) {
      this.c = circuit;
      this.fault = fault || null;
      this.t = 0;
      this.power = false;
      this.fuse = { F1: true, F2: true };
      this.input = {};
      this.dev = {};
      this.probe = null;
      this.shortPath = null;
      this.V = {}; this.I = {};
      if (fault && fault.kind === "trip") this.input[this.part(fault.target).dev] = true;
      this.tank = tank ? { floats: tank.floats, pump: tank.pump, stuck: tank.stuck, level: 10, inflow: false, manual: false } : null;
      if (tank) this.setLevel(10);
      this.dirty = true;
      this.solve();
    }
    setLevel(v) {
      const k = this.tank;
      k.level = Math.max(0, Math.min(100, v));
      Object.keys(k.floats).forEach((f) => {
        if (f === k.stuck) return;
        const h = k.floats[f][0], was = !!this.input[f];
        const now = k.level >= h || (was && k.level > h - FLOAT_DIFF);
        if (now !== was) { this.input[f] = now; this.dirty = true; }
      });
    }
    part(id) { return this.c.parts.find((p) => p.id === id); }
    d(dev) {
      return this.dev[dev] || (this.dev[dev] = { pos: 0, want: 0, t0: -1e9, flips: [], since: null });
    }
    isFault(kind, id) { return !!this.fault && this.fault.kind === kind && this.fault.target === id; }
    /* 図に描く接点の位置。故障していても機構の位置だけを示す */
    shown(p) {
      const s = isCoil(p.dev) ? this.d(p.dev).pos : (this.input[p.dev] ? 1 : 0);
      return p.kind === "a" ? s === 1 : s === 0;
    }
    conducts(p) {
      if (this.isFault("open", p.id)) return false;
      if (this.isFault("stuck", p.id)) return true;
      return this.shown(p);
    }
    links() {
      const L = [];
      this.c.wires.forEach((w) => { if (!this.isFault("open", w.id)) L.push({ a: w.a, b: w.b, g: G_WIRE, ref: w.id }); });
      this.c.parts.forEach((p) => {
        if (p.kind !== "load" && this.conducts(p)) L.push({ a: p.id + ".t", b: p.id + ".b", g: G_WIRE, ref: p.id });
      });
      [["F1", "R0", "R"], ["F2", "S0", "S"]].forEach(([f, a, b]) => {
        if (this.fuse[f] && !this.isFault("open", f)) L.push({ a, b, g: G_WIRE, ref: f });
      });
      return L;
    }
    elems() {
      const L = this.links();
      this.c.parts.forEach((p) => {
        if (p.kind === "load" && !this.isFault("open", p.id)) {
          L.push({ a: p.id + ".t", b: p.id + ".b", g: 1 / OHM[family(p.dev)], ref: p.id });
        }
      });
      return L;
    }
    solve() {
      this.dirty = false;
      this.V = {}; this.I = {};
      if (!this.power) return;
      const L = this.elems();
      L.push({ a: "EMF", b: "R0", g: 20, ref: "SRC" });
      if (this.probe) L.push({ a: this.probe[0], b: this.probe[1], g: G_METER, ref: "METER" });
      const V = this.V = solveNet(L, { EMF: E, S0: 0 });
      L.forEach((e) => { this.I[e.ref] = e.a in V && e.b in V ? Math.abs((V[e.a] - V[e.b]) * e.g) : 0; });
      if (this.I.SRC > FUSE_A) {
        this.shortPath = Object.keys(this.I).filter((k) => this.I[k] > FUSE_A);
        this.fuse.F1 = false;
        this.solve();
      }
    }
    volt(a, b) { return Math.abs((this.V[a] || 0) - (this.V[b] || 0)); }
    loadVolt(p) { return this.isFault("open", p.id) ? 0 : this.volt(p.id + ".t", p.id + ".b"); }
    /* 負荷が働いているか。コイルは接点の位置、表示灯とブザーは電圧で判断 */
    isOn(dev) {
      if (isCoil(dev)) return this.d(dev).pos === 1;
      return this.c.parts.some((p) => p.kind === "load" && p.dev === dev && this.loadVolt(p) >= E / 2);
    }
    energized(dev) { return isCoil(dev) ? this.d(dev).want === 1 : this.isOn(dev); }
    /* 停電状態の2点間の抵抗。つながっていなければ Infinity */
    ohm(a, b) {
      if (a === b) return 0;
      const L = this.elems();
      const V = solveNet(L, { [a]: 1, [b]: 0 });
      let i = 0;
      L.forEach((e) => {
        if (!(e.a in V) || !(e.b in V)) return;
        if (e.a === a) i += (V[e.a] - V[e.b]) * e.g;
        if (e.b === a) i += (V[e.b] - V[e.a]) * e.g;
      });
      return i > 1e-9 ? 1 / i : Infinity;
    }
    setPower(on) { this.power = on; this.dirty = true; }
    setInput(dev, on) { this.input[dev] = on; this.dirty = true; }
    setProbe(p) { this.probe = p; this.dirty = true; }
    chatter() {
      return Object.keys(this.dev).filter((k) => this.dev[k].flips.length >= 8);
    }
    /* 見た目が変わったら true */
    step(ms) {
      let changed = false;
      const end = this.t + ms;
      while (this.t < end) {
        this.t += 4;
        const k = this.tank;
        if (k && !k.manual) {
          const rate = (k.inflow ? FLOW_IN : 0) - (k.pump && this.isOn(k.pump) ? FLOW_OUT : 0);
          if (rate) this.setLevel(k.level + rate * 0.004);
        }
        if (this.dirty) { this.solve(); changed = true; }
        this.c.parts.forEach((p) => {
          if (p.kind !== "load" || !isCoil(p.dev)) return;
          const d = this.d(p.dev);
          const want = this.loadVolt(p) >= (d.want ? HOLD : PICK) ? 1 : 0;
          if (want !== d.want) {
            d.want = want; d.t0 = this.t; d.flips.push(this.t); changed = true;
          }
          d.flips = d.flips.filter((t) => this.t - t < 800);
          if (d.pos === want) return;
          const el = this.t - d.t0;
          const wait = family(p.dev) === "TLR" && want ? (p.sec || 3) * 1000 : 0;
          if (el >= wait + T_END) { d.pos = want; this.dirty = changed = true; }
          else if (el >= wait + T_MOVE && d.pos !== 0.5) { d.pos = 0.5; this.dirty = changed = true; }
        });
      }
      if (this.dirty) { this.solve(); changed = true; }
      return changed;
    }
    timerLeft(p) {
      const d = this.d(p.dev);
      return d.want && d.pos !== 1 ? Math.max(0, (p.sec || 3) - (this.t - d.t0) / 1000) : null;
    }
    /* 負荷を通らずに母線とつながる点の集まり */
    reach(rail) {
      const g = groups(this.links().map((e) => [e.a, e.b]));
      return (n) => g.root(n) === g.root(rail);
    }
  }

  const label = (p) => (p.kind === "load" || !isCoil(p.dev) ? p.dev : p.dev.toLowerCase());

  function whyOff(sim, dev) {
    const p = sim.c.parts.find((q) => q.kind === "load" && q.dev === dev);
    if (!p) return dev + " が図に置かれていません。";
    const onR = sim.reach("R"), onS = sim.reach("S");
    const t = p.id + ".t", b = p.id + ".b";
    if (!onR(t) && !onR(b)) {
      const open = sim.c.parts.filter((q) => q.kind !== "load" && !sim.conducts(q) && onR(q.id + ".t") !== onR(q.id + ".b")).map(label);
      return `${dev} まで R の電位が届いていません。` +
        (open.length ? `R 側から見て、開いている接点 ${[...new Set(open)].join("、")} で止まっています。` : "R 母線からの配線を確かめてください。");
    }
    if (!onS(t) && !onS(b)) return `${dev} の先が S 母線につながっていません。`;
    return `${dev} にかかる電圧が ${Math.round(sim.loadVolt(p))} V しかありません。ほかの負荷と直列になっていないか確かめてください。`;
  }
  function whyOn(sim, dev) {
    const via = sim.c.parts.filter((q) => q.kind !== "load" && sim.I[q.id] > 1e-3).map(label);
    return `${dev} が働いたままです。いま電流が通っている接点は ${[...new Set(via)].join("、") || "ありません（直結）"} です。`;
  }

  /* 手順どおりに動かして確かめる。steps: ["tap",dev] ["on",dev] ["off",dev] ["wait",ms] ["level",水位%] ["see",{dev:0|1},説明] */
  function judge(circuit, steps, fault, tank) {
    const sim = new Sim(circuit, fault, tank);
    if (tank) sim.tank.manual = true;
    const out = [];
    sim.setPower(true); sim.step(200);
    let stop = false;
    for (const s of steps) {
      if (s[0] === "see") {
        if (stop) { out.push({ text: s[2], ok: null }); continue; }
        let why = "";
        if (sim.shortPath) why = "R と S が負荷を通らずにつながり、ヒューズが切れました。";
        else if (sim.chatter().length) why = sim.chatter()[0] + " が入ったり切れたりを繰り返しています。自分の b接点でコイルを切っていないか確かめてください。";
        else for (const dev of Object.keys(s[1])) {
          if (sim.isOn(dev) !== !!s[1][dev]) { why = s[1][dev] ? whyOff(sim, dev) : whyOn(sim, dev); break; }
        }
        out.push({ text: s[2], ok: !why, why });
        if (why) stop = true;
      } else if (!stop) {
        if (s[0] === "wait") sim.step(s[1]);
        if (s[0] === "level") {
          while (sim.tank.level !== s[1]) {
            const d = s[1] - sim.tank.level;
            sim.setLevel(Math.abs(d) <= 1 ? s[1] : sim.tank.level + Math.sign(d)); sim.step(20);
          }
          sim.step(200);
        }
        if (s[0] === "on" || s[0] === "tap") { sim.setInput(s[1], true); sim.step(200); }
        if (s[0] === "off" || s[0] === "tap") { sim.setInput(s[1], false); sim.step(200); }
      }
    }
    return { ok: !stop, checks: out };
  }

  global.RelayEngine = { Sim, judge, groups, family, isCoil, label, E, solveNet };
})(typeof window === "undefined" ? globalThis : window);
