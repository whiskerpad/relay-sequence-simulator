/* 画面: 状態、操作、表示 */
(function () {
  "use strict";
  const { Sim, judge, family, isCoil, label, groups } = window.RelayEngine;
  const { BUILD, REPAIR, faultOf, given, proof } = window.RelayLessons;
  const F = window.RelayFigure;
  const $ = (id) => document.getElementById(id);
  const fig = $("fig");
  const NS = "relay_sim_v2";
  const HOME = { red: { x: 34, y: 330 }, black: { x: 82, y: 330 } };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const copy = (o) => JSON.parse(JSON.stringify(o));

  /* ---- 保存 ---- */
  let store = { done: {}, work: {}, last: null };
  try { store = Object.assign(store, JSON.parse(localStorage.getItem(NS)) || {}); } catch (e) { /* 保存なしで続ける */ }
  const save = () => { try { localStorage.setItem(NS, JSON.stringify(store)); } catch (e) { /* 同上 */ } };

  const S = {
    course: "build", id: "b1", def: null, circuit: { parts: [], wires: [] }, sim: null,
    sel: null, armed: null, drag: null, mouse: null, hold: null, latched: {},
    probe: { red: null, black: null }, dial: "V", undo: [], showV: true,
    hints: 0, result: null, model: false, R: null, msg: "", bad: false
  };
  const repair = () => S.course === "repair";
  const free = () => S.course === "free";
  const canEdit = () => !repair() && !S.sim.power;
  const colorOn = () => S.showV && (!repair() || S.R.solved);

  function say(text, bad) { S.msg = text; S.bad = !!bad; $("msg").textContent = text; $("msg").classList.toggle("bad", S.bad); }

  /* ---- 課題を開く ---- */
  function open(course, id) {
    S.course = course; S.id = id;
    S.sel = S.armed = S.drag = S.hold = null; S.latched = {};
    S.probe = { red: null, black: null }; S.dial = "V"; S.undo = [];
    S.hints = 0; S.result = null; S.model = false; S.R = null; S.sim = null; S.starts = []; S.hunting = false;
    let fault = null;
    if (course === "repair") {
      S.def = REPAIR.find((r) => r.id === id);
      const base = BUILD.find((b) => b.id === S.def.base);
      S.plant = base.plant; S.tank = base.tank; S.base = base;
      S.circuit = copy(base.circuit);
      if (S.def.sec) S.circuit.parts.forEach((p) => { if (p.sec) p.sec = S.def.sec; });
      let list = S.def.causes.filter((c) => c[1] !== (store.prev || {})[id]);
      if (!list.length) list = S.def.causes;
      const cause = list[Math.floor(Math.random() * list.length)];
      store.prev = Object.assign({}, store.prev, { [id]: cause[1] });
      fault = faultOf(S.def, cause);
      S.R = { fault, saw: false, log: [], dead: false, solved: false, tries: 0, unsafe: 0, kind: "", note: "", ask: false, askNg: false, answer: false, hints: 0 };
    } else {
      S.def = course === "build" ? BUILD.find((b) => b.id === id) : null;
      S.plant = S.def ? S.def.plant : null; S.tank = S.def ? S.def.tank : null; S.base = S.def;
      S.circuit = store.work[id] ? copy(store.work[id]) : blank();
    }
    store.last = [course, id]; save(); setAddress(id);
    rebuild(fault);
    say(course === "repair" ? "電源は入っています。まず" + (S.tank ? "左の水槽で水位を変え" : "盤のボタンを操作し") + "て、申告どおりの現象か確かめてください。"
      : store.work[id] && S.circuit.parts.length ? "前回の続きから始めます。" : S.circuit.parts.length ? "灰色の部分は組んであります。上の記号を足して完成させてください。" : "上の記号を図の中へドラッグして置きます。");
    if (course === "repair") { S.sim.setPower(true); S.sim.step(200); }
    renderAll();
    $("text").scrollTop = 0;
  }
  /* 課題の出発点。最初から組んである部分だけを置く */
  function blank() {
    if (!S.def) return { parts: [], wires: [] };
    const g = copy(given(S.def.circuit)); rename(g, "g"); return g;
  }
  function rename(c, pre) {
    const ren = {};
    c.parts.forEach((p, i) => { ren[p.id] = pre + (i + 1); p.id = ren[p.id]; });
    const t = (x) => x.includes(".") ? ren[x.split(".")[0]] + "." + x.split(".")[1] : x;
    c.wires.forEach((w, i) => { w.a = t(w.a); w.b = t(w.b); w.id = pre + "w" + (i + 1); });
  }
  const locked = (id) => { const x = S.circuit.parts.concat(S.circuit.wires).find((q) => q.id === id); return !!x && !!x.lock && !repair(); };
  /* 課題ごとの URL（?lesson=b4 など）。file:// で開いたときなど、使えなければ何もしない */
  function setAddress(id) {
    try { history.replaceState(null, "", "?lesson=" + id); } catch (e) { /* 表示には影響しない */ }
  }
  function fromAddress() {
    const q = new URLSearchParams(location.search), id = q.get("lesson"), c = q.get("course");
    /* 第3部のページから戻るとき。タブを押したときと同じく、まだ合格していない最初の課題を開く */
    if (c === "build" || c === "repair") { const list = c === "build" ? BUILD : REPAIR; return [c, (list.find((l) => !store.done[l.id]) || list[0]).id]; }
    if (id === "free") return ["free", "free"];
    if (BUILD.some((x) => x.id === id)) return ["build", id];
    return REPAIR.some((x) => x.id === id) ? ["repair", id] : null;
  }
  function rebuild(fault) {
    const old = S.sim;
    S.sim = new Sim(S.circuit, fault, S.tank);
    if (old && !fault && !repair()) {
      ["FS", "COS", "THR"].forEach((f) => Object.keys(old.input).forEach((d) => {
        if (family(d) === f && S.circuit.parts.some((p) => p.dev === d)) S.sim.input[d] = old.input[d];
      }));
      S.sim.fuse = old.fuse; S.sim.shortPath = null;
    }
    if (old && S.sim.tank) { S.sim.tank.inflow = old.tank.inflow; S.sim.input = Object.assign(S.sim.input, old.tank && Object.fromEntries(Object.keys(S.tank.floats).map((f) => [f, old.input[f]]))); S.sim.setLevel(old.tank.level); }
    ["red", "black"].forEach((k) => { const t = S.probe[k]; if (t && !["R", "S"].includes(t.t) && !F.termPos(S.circuit, t.t)) S.probe[k] = null; });
    setProbe();
  }
  function setProbe() {
    const { red, black } = S.probe;
    S.sim.setProbe(red && black && red.t !== black.t && S.dial === "V" ? [red.t, black.t] : null);
  }

  /* ---- 編集 ---- */
  function edited(fn) {
    if (!canEdit()) { say("電源が入っています。配線を変えるときは、先に電源を切ってください。", true); return false; }
    S.undo.push(JSON.stringify(S.circuit)); if (S.undo.length > 60) S.undo.shift();
    fn();
    S.result = null; S.model = false;
    commitWork();
    return true;
  }
  function commitWork() {
    store.work[S.id] = S.circuit; save(); rebuild(); renderAll();
  }
  function undo() {
    if (!S.undo.length || !canEdit()) return;
    S.circuit = JSON.parse(S.undo.pop()); S.sel = S.armed = null; commitWork(); say("1つ前に戻しました。");
  }
  const newId = (pre, list) => { let n = 1; while (list.some((x) => x.id === pre + n)) n++; return pre + n; };
  const partAt = (c, r) => S.circuit.parts.find((p) => p.c === c && p.r === r);
  function freeCell(c, r, self) {
    let best = null;
    for (let i = 0; i < F.COLS; i++) for (let j = 0; j < F.ROWS; j++) {
      const p = partAt(i, j);
      if (p && p !== self) continue;
      const d = Math.hypot((i - c) * F.PX, (j - r) * F.PY);
      if (!best || d < best.d) best = { c: i, r: j, d };
    }
    return best;
  }
  function nextDev(f) {
    let n = 1; while (S.circuit.parts.some((p) => p.dev === f + n && (p.kind === "load" || !["R", "MC", "TLR"].includes(f)))) n++;
    return f + n;
  }
  function addPart(item, c, r) {
    const cell = freeCell(c, r); if (!cell) return say("置ける場所がありません。", true);
    edited(() => {
      let dev = item.dev;
      if (!dev) {
        const coils = S.circuit.parts.filter((p) => p.kind === "load" && isCoil(p.dev) && (item.f !== "TLR" || family(p.dev) === "TLR") && (item.f !== "R" || family(p.dev) !== "TLR"));
        dev = item.kind !== "load" && ["R", "TLR"].includes(item.f) ? (coils.length ? coils[coils.length - 1].dev : item.f + "1") : nextDev(item.f);
      }
      const p = { id: newId("p", S.circuit.parts), kind: item.kind, dev, c: cell.c, r: cell.r };
      if (item.color) p.color = item.color;
      if (family(dev) === "TLR" && item.kind === "load") p.sec = item.sec || 3;
      S.circuit.parts.push(p); S.sel = p.id;
    }) && say("端子（白い丸）から端子へドラッグすると線がつながります。上下の太い線が母線です。");
  }
  function connect(a, b) {
    if (a === b) return;
    if (S.circuit.wires.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a))) return say("その2点はもうつながっています。");
    edited(() => S.circuit.wires.push({ id: newId("w", S.circuit.wires), a, b })) && say("");
  }
  function removeSel() {
    const id = S.sel; if (!id) return;
    if (locked(id)) return say("灰色の部分は最初から組んである回路です。消せません。");
    edited(() => {
      S.circuit.parts = S.circuit.parts.filter((p) => p.id !== id);
      S.circuit.wires = S.circuit.wires.filter((w) => w.id !== id && w.a.split(".")[0] !== id && w.b.split(".")[0] !== id);
      S.sel = S.armed = null;
    }) && say("消しました。Ctrl + Z で元に戻せます。");
  }

  /* ---- 電源・操作 ---- */
  function togglePower() {
    const on = !S.sim.power;
    if (on) { S.sim.shortPath = null; S.armed = null; if (!repair()) S.sel = null; }
    S.sim.setPower(on); S.sim.step(60);
    if (S.R) { S.R.dead = false; }
    if (on) say(repair() ? "電源を入れました。" : "電源を入れました。押しボタンは押している間だけ動作します。右クリックで押したまま保持できます。");
    else say(repair() ? "電源を切りました。修理の前に、テスターの赤と黒の棒を電源側の R0 と S0 に当てて、0 V を確かめます。" : "電源を切りました。配線を変えられます。");
    if (S.dial === "O" && on) S.dial = "V";
    checkDead(); setProbe(); renderAll();
  }
  function press(dev, on) {
    S.sim.setInput(dev, on);
    if (S.R && S.sim.power && on && !S.R.saw) { S.R.saw = true; renderText(); }
  }
  function toggleInput(p) {
    const f = family(p.dev), on = !S.sim.input[p.dev];
    if (f === "FS" && S.tank) return say(`${p.dev} は水位で動きます。左の水槽で水位を変えてください。`);
    if (f === "THR") {
      if (repair() && !S.R.solved) return;
      S.sim.setInput(p.dev, on); say(on ? `${p.dev} を動作（トリップ）させました。もう一度押すとリセットします。` : `${p.dev} をリセットしました。`);
    } else { press(p.dev, on); say(f === "FS" ? `${p.dev}: 水位が${on ? "上がり、動作しました" : "下がり、戻りました"}。` : ""); }
  }

  /* ---- 当たり判定 ---- */
  function pt(ev) {
    const p = fig.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY;
    const q = p.matrixTransform(fig.getScreenCTM().inverse()); return { x: q.x, y: q.y };
  }
  function hitTerm(p, rad) {
    let best = null;
    const tryT = (t, x, y) => { const d = Math.hypot(p.x - x, p.y - y); if (d < rad && (!best || d < best.d)) best = { t, x, y, d }; };
    S.circuit.parts.forEach((q) => ["t", "b"].forEach((e) => { const o = F.termPos(S.circuit, q.id + "." + e); tryT(q.id + "." + e, o.x, o.y); }));
    tryT("R0", F.SRC.R0.x, F.SRC.R0.y); tryT("S0", F.SRC.S0.x, F.SRC.S0.y);
    if (best) return best;
    if (p.x > F.RAIL_X0 - 6 && p.x < F.RAIL_X1 + 6) {
      const x = Math.max(F.RAIL_X0 + 4, Math.min(F.RAIL_X1 - 4, p.x));
      if (Math.abs(p.y - F.RAIL_R) < rad) return { t: "R", x, y: F.RAIL_R };
      if (Math.abs(p.y - F.RAIL_S) < rad) return { t: "S", x, y: F.RAIL_S };
    }
    return null;
  }
  const hitPart = (p) => S.circuit.parts.find((q) => Math.abs(p.x - F.cx(q.c)) < 32 && Math.abs(p.y - F.cy(q.r)) < 30);
  /* その位置を通る線。短い線ほど先に選ぶ */
  function wiresAt(p) {
    const len = (r) => r.pts.slice(1).reduce((n, q, i) => n + Math.abs(q[0] - r.pts[i][0]) + Math.abs(q[1] - r.pts[i][1]), 0);
    return routes.filter((r) => r.pts.slice(1).some((q, i) => {
      const o = r.pts[i];
      return p.x > Math.min(o[0], q[0]) - 7 && p.x < Math.max(o[0], q[0]) + 7 && p.y > Math.min(o[1], q[1]) - 7 && p.y < Math.max(o[1], q[1]) + 7;
    })).sort((x, y) => len(x) - len(y)).map((r) => r.id);
  }
  const cellOf = (p) => ({ c: Math.round((p.x - F.cx(0)) / F.PX), r: Math.round((p.y - F.cy(0)) / F.PY) });
  const inFig = (p) => p.x > 126 && p.x < F.W && p.y > 0 && p.y < F.H;
  const probePos = (k) => S.probe[k] || HOME[k];

  /* ---- 図のポインター操作 ---- */
  fig.addEventListener("pointerdown", (ev) => {
    const p = pt(ev), pk = ev.target.closest("[data-probe]");
    S.mouse = p;
    if (pk && ev.button === 0) {
      const k = pk.dataset.probe, o = probePos(k);
      S.drag = { type: "probe", k, dx: o.x - p.x, dy: o.y - p.y }; fig.setPointerCapture(ev.pointerId); return draw();
    }
    const t = hitTerm(p, 11), src = t && (t.t === "R0" || t.t === "S0");
    if (ev.button === 2) {
      const part = !t && hitPart(p);
      if (t) placeProbe("black", t);
      else if (part && part.kind !== "load" && family(part.dev) === "BS") {
        S.latched[part.dev] = !S.latched[part.dev]; press(part.dev, S.latched[part.dev]);
        say(S.latched[part.dev] ? `${part.dev} を押したままにしました。もう一度右クリックで離します。` : `${part.dev} を離しました。`);
      }
      return draw();
    }
    if (ev.button !== 0) return;
    if (t && canEdit() && !src) {
      if (S.armed && S.armed.t !== t.t) { const a = S.armed.t; S.armed = null; connect(a, t.t); return draw(); }
      S.armed = S.armed ? null : t;
      if (S.armed) { S.drag = { type: "wire", from: t }; fig.setPointerCapture(ev.pointerId); }
      return draw();
    }
    if (t) { placeProbe("red", t); return draw(); }
    S.armed = null;
    const part = hitPart(p);
    if (part) {
      if (canEdit() || repair()) select(part.id);
      const f = family(part.dev);
      if (part.kind !== "load" && (!canEdit() || f !== "BS")) {
        if (f === "BS") {
          if (S.latched[part.dev]) { S.latched[part.dev] = false; press(part.dev, false); }
          else { S.hold = part.dev; press(part.dev, true); }
          fig.setPointerCapture(ev.pointerId);
        } else if (!canEdit() && ["FS", "THR"].includes(f)) toggleInput(part);
      }
      if (canEdit() && !part.lock) { S.drag = { type: "part", part, sx: p.x, sy: p.y, moved: false }; fig.setPointerCapture(ev.pointerId); }
      return draw();
    }
    const ws = wiresAt(p), fu = ev.target.closest("[data-f]");
    if (ws.length) {
      const i = ws.indexOf(S.sel);
      select(ws[(i + 1) % ws.length]);
      if (ws.length > 1) say(`ここには線が${ws.length}本重なっています。同じ場所をもう一度クリックすると、選ぶ線が切り替わります。${canEdit() && !locked(S.sel) ? "Delete キーで消せます。" : ""}`);
    } else select(fu && repair() ? fu.dataset.f : null);
    draw();
  });
  fig.addEventListener("pointermove", (ev) => {
    S.mouse = pt(ev);
    if (S.drag && S.drag.type === "part" && Math.hypot(S.mouse.x - S.drag.sx, S.mouse.y - S.drag.sy) > 6) S.drag.moved = true;
    if (S.drag || S.armed || canEdit()) draw();
  });
  const release = () => { if (S.hold) { press(S.hold, false); S.hold = null; } };
  fig.addEventListener("pointerup", (ev) => {
    const p = S.mouse = pt(ev), d = S.drag; S.drag = null;
    release();
    if (d && d.type === "wire") {
      const t = hitTerm(p, 16);
      if (t && t.t !== d.from.t && t.t !== "R0" && t.t !== "S0") { S.armed = null; connect(d.from.t, t.t); }
      else if (!t) S.armed = null;
    }
    if (d && d.type === "part" && d.moved) {
      const c = cellOf(p), cell = freeCell(c.c, c.r, d.part);
      if (cell && (cell.c !== d.part.c || cell.r !== d.part.r)) edited(() => { d.part.c = cell.c; d.part.r = cell.r; });
    }
    if (d && d.type === "probe") {
      const t = hitTerm({ x: p.x + d.dx, y: p.y + d.dy }, 24);
      if (t) placeProbe(d.k, t); else { S.probe[d.k] = null; setProbe(); }
    }
    draw();
  });
  fig.addEventListener("pointercancel", () => { S.drag = null; release(); draw(); });
  fig.addEventListener("contextmenu", (ev) => ev.preventDefault());

  /* 停電の確認。電源を切って両方の棒を R0 と S0 に当てれば済み。抵抗のままなら電圧に切り替えて測る */
  function checkDead() {
    const R = S.R, a = S.probe.red, b = S.probe.black;
    if (!R || R.solved || R.dead || S.sim.power || !a || !b || [a.t, b.t].sort().join() !== "R0,S0") return;
    const turned = S.dial !== "V";
    S.dial = "V"; R.dead = true; R.toOhm = true; R.note = "";
    say((turned ? "テスターを電圧に切り替えました。" : "") + "電源側が0 V であることを確認しました。修理できます。");
  }
  function placeProbe(k, t) {
    S.probe[k] = { t: t.t, x: t.x, y: t.y };
    checkDead();
    /* 停電の確認が済んで別の所に当てたら、一度だけ抵抗に切り替える */
    if (S.R && S.R.dead && S.R.toOhm && !S.R.solved && !S.sim.power && t.t !== "R0" && t.t !== "S0") {
      S.R.toOhm = false; S.dial = "O"; say("テスターを抵抗に切り替えました。閉じている接点と電線は0 Ω が正常です。");
    }
    setProbe(); S.sim.step(4); S.logged = false; draw();
    const a = S.probe.red, b = S.probe.black;
    if (S.R && !S.R.solved && a && b && a.t !== b.t) {
      const m = reading();
      S.R.log.push({ a: F.termName(S.circuit, a.t), b: F.termName(S.circuit, b.t), v: m.text + " " + m.unit, on: S.sim.power, src: [a.t, b.t].sort().join() === "R0,S0" });
      renderText();
    }
  }
  function select(id) {
    if (S.sel === id) return;
    S.sel = id; if (S.R) S.R.kind = "";
    renderEdit(); if (S.R) renderText();
    /* 診断の欄を見せる。通電中のボタン操作では動かさない */
    if (S.R && !S.R.solved && id) {
      const p = S.circuit.parts.find((q) => q.id === id);
      if (!S.sim.power || !p || family(p.dev) !== "BS") $("diag").scrollIntoView({ block: "start" });
    }
    if (id && canEdit()) {
      const p = S.circuit.parts.find((q) => q.id === id);
      say(locked(id) ? "灰色の部分は最初から組んである回路です。消せません。" : `${p ? label(p) + " " : "線"}を選びました。Delete キーで消せます。`);
    }
  }

  /* ---- テスター ---- */
  /* 0 V には「つながっている」と「片方が浮いている」がある。母線を基準にしたときだけ意味を言い切る */
  function voltNote(v, a, b) {
    if (!S.sim.power) return "電源が切れています。接点や電線を調べるときは、抵抗 Ω にします。";
    const rail = (t) => t === "R" || t === "R0" ? "R" : t === "S" || t === "S0" ? "S" : "";
    const ref = rail(a) || rail(b), both = rail(a) && rail(b), on = v > 190, off = v < 1;
    if (!on && !off) return "電源電圧の一部だけがかかっています。";
    if (!both && ref === "S") return on ? "この点まで R の電位が来ています。" : "この点には R の電位が来ていません。負荷より R 側の点なら、途中の接点が開いているか、線が切れています。";
    if (!both && ref === "R") return on ? "この点は S 側につながっています。" : "この点は S 側につながっていないか、R と同じ電位です。";
    if (both && off && rail(a) !== rail(b)) return "R と S の間に電圧がありません。電源かヒューズを疑います。";
    return on ? "この2点の間に電源電圧がそのままかかっています。" : "つながっている場合と、片方が浮いている場合があります。黒を S 母線に当て、1点ずつ測ると見分けられます。";
  }
  /* 図の上で並列になっている接点の名前。1つだけなら空 */
  function parallel(a, b) {
    const g = groups(S.circuit.wires.map((w) => [w.a, w.b])), A = g.root(a), B = g.root(b);
    if (A === B) return "";
    const hit = S.circuit.parts.filter((p) => {
      const t = g.root(p.id + ".t"), u = g.root(p.id + ".b");
      return p.kind !== "load" && ((t === A && u === B) || (t === B && u === A));
    }).map(label);
    return hit.length > 1 ? [...new Set(hit)].join(" と ") : "";
  }
  function reading() {
    const { red, black } = S.probe;
    const unit = S.dial === "V" ? "V" : "Ω";
    if (!red || !black) return { text: S.dial === "V" ? "0.0" : "OL", unit, note: "" };
    const par = parallel(red.t, black.t);
    if (S.dial === "V") {
      const v = S.sim.volt(red.t, black.t);
      return { text: v.toFixed(1), unit, note: (par && S.sim.power ? `${par} は並列なので、まとめて測っています。` : "") + voltNote(v, red.t, black.t) };
    }
    const r = S.sim.ohm(red.t, black.t);
    if (par) {
      const note = r < 1 ? `${par} は並列です。少なくとも1つが導通しています。`
        : `${par} は並列なので、まとめて測っています。電線が外れていなければ、どれか1つが導通すると0 Ω になります。${r === Infinity ? "" : "今の値は、コイルやランプを通る別の道のものです。"}`;
      return r === Infinity ? { text: "OL", unit, note } : r < 1 ? { text: r.toFixed(1), unit, note } : { text: (r / 1000).toFixed(2), unit: "kΩ", note };
    }
    if (r === Infinity) return { text: "OL", unit, note: "つながっていません（OL は測定範囲を超えた表示です）。" };
    if (r < 1) return { text: r.toFixed(1), unit, note: "つながっています。" };
    return { text: (r / 1000).toFixed(2), unit: "kΩ", note: "コイルやランプなら、このくらいの値で正常です。閉じた接点や電線なら0 Ω が正常なので、切れていて別の道を回った値です。" };
  }
  function renderMeter() {
    const m = reading(), n = (k) => S.probe[k] ? F.termName(S.circuit, S.probe[k].t) : "未接続";
    $("lcd").textContent = m.text; $("unit").textContent = m.unit;
    const both = S.probe.red && S.probe.black;
    $("leads").innerHTML = `赤: ${esc(n("red"))}　黒: ${esc(n("black"))}<br>` + esc(both ? m.note :
      canEdit() ? "図の左にある赤と黒の棒を、端子へドラッグして当てます。" : "端子を左クリックで赤、右クリックで黒の棒を当てます。ドラッグでも動かせます。");
    document.querySelectorAll("[data-dial]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.dial === S.dial));
    $("unprobe").disabled = !S.probe.red && !S.probe.black;
  }
  document.querySelectorAll("[data-dial]").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.dial === "O" && S.sim.power) {
      if (S.R && !S.R.solved) S.R.unsafe++;
      return say("電源が入ったまま抵抗を測ると、テスターの破損や感電につながります。先に電源を切ってください。", true);
    }
    S.dial = b.dataset.dial; setProbe(); S.sim.step(4);
    if (S.probe.red && S.probe.black) placeProbe("red", S.probe.red);
    draw();
  }));
  $("unprobe").addEventListener("click", () => { S.probe = { red: null, black: null }; setProbe(); draw(); });

  /* ---- 図を描く ---- */
  let routes = [], dotList = [];
  function vClass(node) {
    if (!colorOn() || !S.sim.power || !(node in S.sim.V)) return "";
    const v = S.sim.V[node]; return v > 180 ? "vr" : v < 20 ? "vs" : "vm";
  }
  function draw() {
    const sim = S.sim, c = S.circuit, show = colorOn() && sim.power;
    const sel = S.sel, near = S.mouse && !S.hold ? hitTerm(S.mouse, S.drag && S.drag.type === "wire" ? 16 : 11) : null;
    let h = "";
    const d = S.drag;
    if (d && ((d.type === "part" && d.moved) || d.type === "new") && S.mouse) {
      const m = cellOf(S.mouse), best = inFig(S.mouse) && freeCell(m.c, m.r, d.part);
      for (let i = 0; i < F.COLS; i++) for (let j = 0; j < F.ROWS; j++) {
        const q = partAt(i, j); if (q && q !== d.part) continue;
        h += `<rect class="cell${best && best.c === i && best.r === j ? " near" : ""}" x="${F.cx(i) - 32}" y="${F.cy(j) - 30}" width="64" height="60"/>`;
      }
    }
    const line = (r, cls, extra) => `<polyline class="${cls}" points="${r.pts.map((q) => q.join()).join(" ")}" ${extra || ""}/>`;
    const hot = (id) => show && sim.I[id] > 1e-3;
    if (show) {
      routes.forEach((r) => { if (hot(r.id)) h += line(r, "flow"); });
      c.parts.forEach((p) => { if (hot(p.id)) h += `<line class="flow" x1="${F.cx(p.c)}" x2="${F.cx(p.c)}" y1="${F.cy(p.r) - 30}" y2="${F.cy(p.r) + 30}"/>`; });
    }
    if (sim.shortPath) {
      routes.forEach((r) => { if (sim.shortPath.includes(r.id)) h += line(r, "short"); });
      c.parts.forEach((p) => { if (sim.shortPath.includes(p.id)) h += `<line class="short" x1="${F.cx(p.c)}" x2="${F.cx(p.c)}" y1="${F.cy(p.r) - 30}" y2="${F.cy(p.r) + 30}"/>`; });
    }
    /* 電源側 */
    [["R", F.RAIL_R, "F1", "R0"], ["S", F.RAIL_S, "F2", "S0"]].forEach(([n, y, f, s]) => {
      const blown = !sim.fuse[f];
      h += `<g class="sym">${F.ln(14, y, 24, y)}${sim.power ? F.ln(24, y, 46, y) : F.ln(24, y - 11, 46, y)}${F.ln(46, y, 60, y)}${F.ln(72, y, 82, y)}<rect x="82" y="${y - 6}" width="30" height="12" fill="${blown ? "#fbe9e8" : "#fff"}"/>${blown ? F.ln(82, y, 92, y) + F.ln(102, y, 112, y) : F.ln(82, y, 112, y)}${F.ln(112, y, F.RAIL_X0, y)}</g>`;
      h += `<g data-f="${f}"><rect x="80" y="${y - 12}" width="34" height="24" fill="transparent"/></g>`;
      h += `<text class="tno" x="${n === "R" ? 88 : 88}" y="${y - 12}">${f}</text><text class="tno" x="60" y="${y + 20}">${s}</text><text class="name" x="10" y="${y + 20}">${n}</text>`;
      if (sel === f) h += `<rect class="selbox" x="76" y="${y - 24}" width="42" height="36"/>`;
      h += `<line class="rail ${vClass(n)}" style="stroke-width:3.6" x1="${F.RAIL_X0}" x2="${F.RAIL_X1}" y1="${y}" y2="${y}"/>`;
    });
    h += '<text class="tno" x="10" y="96">単相200V</text><text class="tno" x="10" y="109">制御電源</text>';
    /* 電線 */
    routes.forEach((r) => {
      const w = c.wires.find((x) => x.id === r.id);
      if (sel === r.id) h += line(r, "wsel");
      const broken = sim.isFault("open", r.id);
      h += line(r, "w " + (w.lock && !repair() ? "given " : "") + (broken ? "" : vClass(w.a) || vClass(w.b))) + line(r, "whit", `data-w="${r.id}"`);
      if (broken && S.R.solved) h += `<text x="${r.pts[0][0] - 7}" y="${(r.pts[0][1] + r.pts[1][1]) / 2 + 6}" font-size="18" fill="#cf2a27">×</text>`;
    });
    dotList.forEach(([x, y]) => { h += `<circle class="dot" cx="${x}" cy="${y}" r="3.4"/>`; });
    /* 部品 */
    c.parts.forEach((p) => {
      const x = F.cx(p.c), y = F.cy(p.r), moving = d && d.type === "part" && d.moved && d.part === p;
      const px = moving ? S.mouse.x : x, py = moving ? S.mouse.y : y;
      const on = p.kind === "load" && (isCoil(p.dev) ? sim.energized(p.dev) && sim.loadVolt(p) > 60 : sim.loadVolt(p) > 60);
      h += `<g transform="translate(${px} ${py})"${moving ? ' opacity=".6"' : ""}><rect x="-32" y="-28" width="64" height="56" fill="transparent" style="cursor:${canEdit() ? "move" : p.kind !== "load" && ["BS", "FS", "THR"].includes(family(p.dev)) ? "pointer" : "default"}"/>`;
      h += `<g class="${p.lock && !repair() ? "given" : ""}">${F.symbol(p, { closed: sim.shown(p), on })}</g>`;
      h += `<text class="name" x="${p.kind === "load" ? 20 : 16}" y="${p.kind === "load" ? -4 : 6}">${esc(label(p))}</text>`;
      h += `<text class="tno" x="6" y="-20">${F.termNo(c, p.id + ".t")}</text><text class="tno" x="6" y="27">${F.termNo(c, p.id + ".b")}</text>`;
      if (S.latched[p.dev] && p.kind !== "load") h += '<circle class="latched" cx="-30" cy="-12" r="3.5"/>';
      const left = p.kind === "load" && family(p.dev) === "TLR" ? sim.timerLeft(p) : null;
      if (family(p.dev) === "TLR" && p.kind === "load") h += `<text class="tno" x="20" y="9">${left !== null ? "残り" + Math.ceil(left) : p.sec || 3}秒</text>`;
      if (S.sel === p.id) h += '<rect class="selbox" x="-35" y="-34" width="76" height="68"/>';
      h += "</g>";
    });
    /* 端子 */
    const term = (t, x, y) => `<circle class="term ${vClass(t)}${near && near.t === t ? " near" : ""}" cx="${x}" cy="${y}" r="4.6"/>`;
    c.parts.forEach((p) => ["t", "b"].forEach((e) => { const o = F.termPos(c, p.id + "." + e); h += term(p.id + "." + e, o.x, o.y); }));
    h += term("R0", F.SRC.R0.x, F.SRC.R0.y) + term("S0", F.SRC.S0.x, F.SRC.S0.y);
    if (near && (near.t === "R" || near.t === "S")) h += `<circle class="term near" cx="${near.x}" cy="${near.y}" r="4.6"/>`;
    if (S.armed && S.mouse) h += `<line class="rubber" x1="${S.armed.x}" y1="${S.armed.y}" x2="${S.mouse.x}" y2="${S.mouse.y}"/>`;
    /* テスター棒 */
    h += `<text class="tno" x="14" y="${HOME.red.y + 18}">テスター棒</text>`;
    ["red", "black"].forEach((k) => {
      let o = probePos(k);
      if (d && d.type === "probe" && d.k === k) o = { x: S.mouse.x + d.dx, y: S.mouse.y + d.dy };
      const s = k === "red" ? 1 : -1, col = k === "red" ? "#cf2a27" : "#17201d";
      const atHome = o === HOME[k];
      if (!atHome) h += `<path class="lead" stroke="${col}" d="M${o.x + s * 21} ${o.y - 45}C${o.x + s * 50} ${o.y - 110} ${F.W - 60} ${k === "red" ? 330 : 380} ${F.W} ${k === "red" ? 420 : 440}"/>`;
      h += `<g class="probe" data-probe="${k}" transform="translate(${o.x} ${o.y}) rotate(${atHome ? 0 : s * 25})"><rect x="-10" y="-56" width="20" height="46" fill="transparent"/><path d="M0 0V-16" stroke="#6d7a75" stroke-width="2.6"/><rect x="-5" y="-50" width="10" height="35" rx="3" fill="${col}"/><rect x="-7" y="-20" width="14" height="4" fill="${col}"/></g>`;
    });
    fig.innerHTML = h;
    renderMeter(); renderDeck(); renderPlant();
  }

  /* ---- 図の下 ---- */
  let deckKey = "";
  function renderDeck() {
    const on = S.sim.power, blown = !S.sim.fuse.F1, key = [on, blown, S.course].join();
    if (key === deckKey) return; deckKey = key;
    $("power").textContent = on ? "電源を切る" : "電源を入れる"; $("power").setAttribute("aria-pressed", on);
    $("fuse").hidden = !blown;
    $("showV").disabled = false;
  }
  function renderEdit() {
    const e = $("edit"), p = S.circuit.parts.find((q) => q.id === S.sel), w = S.circuit.wires.find((q) => q.id === S.sel);
    if (repair()) { e.innerHTML = ""; return; }
    const lock = canEdit() ? "" : "disabled";
    let h = "";
    if (p) {
      h += `<span>${esc(label(p))}</span>`;
      if (free() && p.kind !== "load") {
        const f = family(p.dev), set = new Set([p.dev]);
        if (isCoil(p.dev)) S.circuit.parts.forEach((q) => { if (q.kind === "load" && isCoil(q.dev)) set.add(q.dev); });
        else for (let i = 1; i <= 6; i++) set.add(f + i);
        h += `<label>機器 <select data-e="dev" ${lock}>${[...set].sort().map((v) => `<option${v === p.dev ? " selected" : ""}>${v}</option>`).join("")}</select></label>`;
      }
      if (free() && p.kind === "load" && family(p.dev) === "TLR") h += `<label>設定 <input data-e="sec" type="number" min="1" max="30" value="${p.sec || 3}" ${lock}> 秒</label>`;
      if (free() && family(p.dev) === "SL") h += `<label>色 <select data-e="color" ${lock}>${[["red", "赤"], ["green", "緑"], ["yellow", "黄"]].map(([v, n]) => `<option value="${v}"${v === p.color ? " selected" : ""}>${n}</option>`).join("")}</select></label>`;
    }
    if (w) h += "<span>選んだ線</span>";
    if (p || w) h += `<button type="button" data-e="del" ${locked(S.sel) ? "disabled" : lock}>消す（Delete）</button>`;
    else if (!lock && S.circuit.parts.some((q) => !q.lock)) h += '<span class="tip">記号や線をクリックして Delete キーで消せます</span>';
    h += `<button type="button" data-e="undo" ${S.undo.length && !lock ? "" : "disabled"}>元に戻す（Ctrl+Z）</button><button type="button" data-e="clear" ${S.circuit.parts.some((q) => !q.lock) && !lock ? "" : "disabled"}>すべて消す</button>`;
    e.innerHTML = h;
  }
  $("edit").addEventListener("click", (ev) => {
    const a = ev.target.dataset.e;
    if (a === "del") removeSel();
    if (a === "undo") undo();
    if (a === "clear") edited(() => { S.circuit = blank(); S.sel = null; }) && say("すべて消しました。「元に戻す」で復元できます。");
  });
  $("edit").addEventListener("change", (ev) => {
    const a = ev.target.dataset.e, v = ev.target.value;
    edited(() => {
      const p = S.circuit.parts.find((q) => q.id === S.sel);
      if (a === "sec") p.sec = Math.max(1, Math.min(30, Number(v) || 3)); else p[a] = v;
    });
  });
  $("power").addEventListener("click", togglePower);
  $("fuse").addEventListener("click", () => {
    if (S.sim.power) return say("ヒューズは電源を切ってから交換します。", true);
    S.sim.fuse.F1 = true; S.sim.shortPath = null; S.sim.dirty = true; say("ヒューズを交換しました。短絡していた配線を直してから電源を入れてください。"); draw();
  });
  $("showV").addEventListener("change", (ev) => { S.showV = ev.target.checked; draw(); });

  /* ---- 設備の様子 ---- */
  let tankFor = "";
  const TY = (v) => 132 - v * 1.2; // 水位% → 図のy
  function buildTank() {
    const key = S.tank ? S.course + S.id : "";
    if (key === tankFor) return; tankFor = key;
    $("tank").hidden = !S.tank; if (!S.tank) { $("tank").innerHTML = ""; return; }
    const fl = Object.entries(S.tank.floats);
    $("tank").innerHTML = `<h2>水槽</h2><svg viewBox="0 0 188 142" role="img" aria-label="水槽の水位とフロートの高さ">
      <rect id="water" x="9" width="62" fill="#bcd9ee"/><path d="M8 6V133H72V6" fill="none" stroke="#17201d" stroke-width="2.4"/>
      <path id="inflow" d="M22 0V14" stroke="#1f5fae" stroke-width="5"/>
      ${fl.map(([f, [h, role]]) => `<path d="M8 ${TY(h)}H76" stroke="#17201d" stroke-dasharray="3 3"/><g id="ball-${f}"><circle cx="54" r="6" fill="#fff" stroke="#17201d" stroke-width="1.8"/></g><text x="80" y="${TY(h) - 1}" font-size="13" font-weight="700">${f} ${role}</text><text id="st-${f}" x="80" y="${TY(h) + 14}" font-size="12"></text>`).join("")}</svg>
      <label class="lv">水位 <input id="level" type="range" min="0" max="100" step="1"></label>
      <div class="taps"><button type="button" id="flow" aria-pressed="false"></button>${S.tank.hand ? '<button type="button" id="hand">ポンプ手動</button>' : ""}</div>`;
    if (S.tank.hand) bindHand();
    $("level").addEventListener("input", (ev) => { S.sim.setLevel(Number(ev.target.value)); sawTank(); });
    $("flow").addEventListener("click", () => { S.sim.tank.inflow = !S.sim.tank.inflow; sawTank(); });
    updateTank();
  }
  /* 図の手動運転ボタンと同じ動きをする、水槽横のボタン */
  function bindHand() {
    const b = $("hand"), dev = S.tank.hand;
    const push = (on) => {
      if (on && !S.circuit.parts.some((p) => p.dev === dev)) return say(`先に ${dev} を図に置いて配線してください。このボタンは図の ${dev} と連動します。`);
      if (on && !S.sim.power) say("電源が切れているので、押してもポンプは動きません。");
      press(dev, on); draw();
    };
    b.addEventListener("pointerdown", (ev) => { if (ev.button) return; b.setPointerCapture(ev.pointerId); push(true); });
    ["pointerup", "pointercancel"].forEach((t) => b.addEventListener(t, () => push(false)));
    b.addEventListener("keydown", (ev) => { if ((ev.key === "Enter" || ev.key === " ") && !ev.repeat) push(true); });
    b.addEventListener("keyup", (ev) => { if (ev.key === "Enter" || ev.key === " ") push(false); });
    b.addEventListener("blur", () => { if (S.sim.input[dev] && !S.latched[dev]) push(false); });
  }
  function sawTank() {
    if (S.R && S.sim.power && !S.R.saw) { S.R.saw = true; renderText(); }
    updateTank();
  }
  function updateTank() {
    const k = S.sim.tank; if (!k) return;
    const y = TY(k.level);
    $("water").setAttribute("y", y); $("water").setAttribute("height", Math.max(0, 132 - y));
    Object.keys(k.floats).forEach((f) => {
      const on = !!S.sim.input[f], h = TY(k.floats[f][0]);
      $("ball-" + f).setAttribute("transform", `translate(0 ${on ? h - 5 : h + 7})`);
      const t = f === k.stuck ? "引っ掛かり: 開" : on ? "水に浮いた: 閉" : "下がっている: 開"; if ($("st-" + f).textContent !== t) $("st-" + f).textContent = t;
    });
    $("inflow").setAttribute("visibility", k.inflow ? "visible" : "hidden");
    $("level").value = Math.round(k.level);
    const t = k.inflow ? "水を止める" : "水を入れる"; if ($("flow").textContent !== t) { $("flow").textContent = t; $("flow").setAttribute("aria-pressed", k.inflow); }
  }
  /* 短い間隔の起動停止を見つける */
  function watchPump(now) {
    const k = S.sim.tank; if (!k || !k.pump) return;
    const on = S.sim.isOn(k.pump);
    if (on && !S.pumpOn) S.starts.push(now);
    S.pumpOn = on; S.starts = S.starts.filter((t) => now - t < 6000);
    const h = S.starts.length >= 4;
    if (h && !S.hunting) say("ポンプが短い間隔で起動と停止を繰り返しています。この動きが続くと、モーターと接触器を傷めます。", true);
    S.hunting = h;
  }

  let plantKey = "";
  function renderPlant() {
    const list = (S.plant || []).map(([name, states]) => {
      const hit = states.find(([devs]) => devs.every((d) => S.sim.isOn(d)));
      return { name, on: !!hit, text: hit ? hit[1] : "停止" };
    });
    const key = JSON.stringify(list);
    if (key === plantKey) return; plantKey = key;
    $("plant").hidden = !list.length;
    $("plant").innerHTML = "<h2>設備の様子</h2>" + list.map((u) => `<div class="unit${u.on ? " on" : ""}${u.text === "逆転中" ? " rev" : ""}"><svg viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="15" fill="${u.on ? "#ffe34d" : "#fff"}" stroke="#17201d" stroke-width="1.6"/><g class="fan" fill="#17201d"><path d="M17 17C13 11 14 6 17 4C20 6 21 11 17 17Z"/><path d="M17 17C24 16 28 19 28 23C25 25 20 22 17 17Z"/><path d="M17 17C14 23 9 25 6 23C6 19 10 16 17 17Z"/></g></svg><span>${u.name}<br>${u.text}</span></div>`).join("");
  }

  /* ---- 記号の棚 ---- */
  const FREE = [
    ["a", "BS", "ボタンa"], ["b", "BS", "ボタンb"], ["a", "FS", "フロートa"], ["b", "FS", "フロートb"], ["a", "THR", "サーマルa"], ["b", "THR", "サーマルb"],
    ["a", "R", "a接点"], ["b", "R", "b接点"], ["a", "TLR", "限時a"], ["b", "TLR", "限時b"],
    ["load", "R", "リレー"], ["load", "MC", "接触器"], ["load", "TLR", "タイマー"], ["load", "SL", "表示灯"], ["load", "BZ", "ブザー"]
  ].map(([kind, f, n]) => ({ kind, f, text: n, color: f === "SL" ? "red" : undefined }));
  let trayItems = [];
  const itemSvg = (it) => { const p = { kind: it.kind, dev: it.dev || it.f + "1", color: it.color }; return `<svg viewBox="-34 -32 68 64">${F.symbol(p, { closed: it.kind === "b", on: false })}</svg>`; };
  function renderTray() {
    const t = $("tray"); t.classList.toggle("all", free()); t.hidden = repair(); if (repair()) return;
    trayItems = free() ? FREE : S.def.tray;
    t.innerHTML = trayItems.map((it, i) => {
      const left = free() ? 1 : it.n - S.circuit.parts.filter((p) => !p.lock && p.kind === it.kind && p.dev === it.dev).length;
      const kind = { a: "a接点", b: "b接点", load: { R: "コイル", MC: "コイル", TLR: "コイル", SL: "表示灯", BZ: "ブザー" }[family(it.dev || it.f + "1")] }[it.kind];
      return `<button type="button" class="item" data-i="${i}" ${left > 0 ? "" : "disabled"}>${itemSvg(it)}${free() ? it.text : `<b>${label(it)}</b>${kind}${it.n > 1 ? " ×" + left : ""}`}</button>`;
    }).join("");
  }
  $("tray").addEventListener("pointerdown", (ev) => {
    const b = ev.target.closest("[data-i]"); if (!b || b.disabled || ev.button !== 0) return;
    if (!canEdit()) return say("電源が入っています。記号を置くときは、先に電源を切ってください。", true);
    ev.preventDefault();
    const it = trayItems[b.dataset.i], g = $("ghost");
    S.drag = { type: "new", it }; g.innerHTML = itemSvg(it); g.hidden = false;
    const mv = (e) => { g.style.left = e.clientX - 30 + "px"; g.style.top = e.clientY - 30 + "px"; S.mouse = pt(e); draw(); };
    const end = (e) => {
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", end); window.removeEventListener("pointercancel", end);
      g.hidden = true; S.drag = null;
      const p = pt(e);
      if (e.type === "pointerup" && inFig(p)) { const c = cellOf(p); addPart(it, c.c, c.r); }
      draw();
    };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", end); window.addEventListener("pointercancel", end);
    mv(ev);
  });
  $("tray").addEventListener("keydown", (ev) => {
    const b = ev.target.closest("[data-i]");
    if (b && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); addPart(trayItems[b.dataset.i], 1, 1); }
  });

  /* ---- 目次・本文 ---- */
  function renderToc() {
    document.querySelectorAll("[data-course]").forEach((b) => b.setAttribute("aria-current", b.dataset.course === S.course));
    const list = S.course === "build" ? BUILD : S.course === "repair" ? REPAIR : [];
    $("toc").innerHTML = list.map((l, i) => `<li><button type="button" data-l="${l.id}" aria-current="${l.id === S.id}"><span class="no">${i + 1}</span><span>${l.title}</span><span class="done">${store.done[l.id] ? "✓" : ""}</span></button></li>`).join("") ||
      '<li style="padding:0 14px;font-size:13px">課題はありません。すべての記号を使って回路を組めます。</li>';
    const n = list.findIndex((l) => l.id === S.id) + 1;
    const cur = $("toc").querySelector('[aria-current="true"]'); if (cur) cur.scrollIntoView({ block: "nearest" });
    $("figno").textContent = free() ? "自由製作の図" : `図${S.course === "build" ? 1 : 2}・${n}　${repair() ? "「" + S.base.title + "」の回路" : S.def.title}`;
    $("legend").hidden = repair() && !S.R.solved; $("showV").parentNode.hidden = $("legend").hidden;
  }
  const mark = (c) => c.ok === null ? ["wait", "・"] : c.ok ? ["", "✓"] : ["ng", "×"];
  const rolesHtml = (L) => `<h3>使う機器</h3><dl class="roles">${L.roles.map(([d, t]) => `<dt>${d}</dt><dd>${t}</dd>`).join("")}</dl>${L.note ? `<p>${L.note}</p>` : ""}`;
  /* 最後のヒント: 置き方と、つなぐ端子の全一覧を模範回路から作る */
  function fullGuide(C) {
    const twin = (p) => C.parts.filter((q) => q.kind === p.kind && q.dev === p.dev);
    const name = (p) => label(p) + (p.kind === "load" ? "" : ` ${p.kind}接点`) + (twin(p).length > 1 ? `（${twin(p).indexOf(p) + 1}個目）` : "");
    const end = (t) => t === "R" || t === "S" ? t + " 母線" : name(C.parts.find((p) => p.id === t.split(".")[0])) + (t.endsWith(".t") ? " の上" : " の下");
    const add = C.parts.filter((p) => !p.lock);
    const cols = [...new Set(add.map((p) => p.c))].sort((a, b) => a - b);
    return `<h3>置き方（左の列から、上から順に）</h3><ol class="guide">${cols.map((c) => `<li>${add.filter((p) => p.c === c).sort((a, b) => a.r - b.r).map(name).join("、")}</li>`).join("")}</ol>
      <h3>つなぐ端子</h3><p>「上」「下」は、図での記号の上の端子と下の端子です。</p><ol class="guide">${C.wires.filter((w) => !w.lock).map((w) => `<li>${end(w.a)} ― ${end(w.b)}</li>`).join("")}</ol>`;
  }
  const KINDS = { open: "つながらない（断線・接触不良・線の外れ）", stuck: "切れない（溶着）", trip: "保護が動作している（トリップ）" };
  function placeName(id) {
    const p = S.circuit.parts.find((q) => q.id === id), w = S.circuit.wires.find((q) => q.id === id);
    return p ? `${label(p)} の${p.kind === "load" ? "本体" : `${p.kind}接点（端子 ${F.termNo(S.circuit, p.id + ".t")}-${F.termNo(S.circuit, p.id + ".b")}）`}` : w ? `${F.termName(S.circuit, w.a)} − ${F.termName(S.circuit, w.b)} の電線` : id ? `ヒューズ ${id}` : "";
  }
  /* 暫定: 図番号のクリックで開く、答えの表示。暗証番号はソースに書いてあるので秘密にはならない */
  const ANSWER_CODE = "1111";
  function proofHtml(R) {
    const n = (t) => esc(F.termName(S.circuit, t));
    const one = (how, head) => {
      const k = R.fault.chk[how]; if (!k) return "";
      const v = proof(S.circuit, S.tank, R.fault, how);
      if (v.button) return `<h3>${head}</h3><p>電源を切り、赤を ${n(k.a)}、黒を ${n(k.b)} に当て、${v.button} を離したときと押したときの抵抗を比べます。</p><table class="proof"><tr><th></th><th>離す</th><th>押す</th></tr><tr><th>正常</th><td>${v.ok0}</td><td>${v.ok}</td></tr><tr><th>この故障</th><td>${v.ng0}</td><td>${v.ng}</td></tr></table>${v.ng0 === v.ng ? "<p>押しても値が変わらないので、接点の不良です。</p>" : ""}`;
      return `<h3>${head}</h3><p>${k.d}、赤を ${n(k.a)}、黒を ${n(k.b)} に当て、${how === "o" ? "抵抗" : "電圧"}を測ります。${k.two ? "押す人と測る人の二人作業です。" : ""}</p><table class="proof"><tr><th>正常</th><td>${v.ok}</td></tr><tr><th>この故障</th><td>${v.ng}</td></tr></table>${v.ok === v.ng ? "<p>電圧は正常にかかっています。それでも動かないので、本体の故障です。</p>" : ""}`;
    };
    const { o, x } = R.fault.chk;
    return (x ? `<h3>確かめ方</h3><p>${x}</p>` : "") + one("o", "確かめ方（電源オフ）") + one("v", o ? "別の調べ方（電圧）" : "確かめ方（電圧）");
  }
  function answerHtml(R) {
    if (R.answer) return `<h3>答え</h3><p class="result"><b>${esc(placeName(R.fault.target))}</b><br>${KINDS[R.fault.kind]}<br>${R.fault.note}</p>${proofHtml(R)}`;
    if (!R.ask) return "";
    return `<h3>答えを見る</h3><form id="ask" class="row"><label>暗証番号 <input id="code" inputmode="numeric" autocomplete="off" maxlength="8" size="6"></label><button type="submit">表示する</button></form>${R.askNg ? '<p class="result ng">暗証番号が違います。</p>' : ""}`;
  }
  $("figno").addEventListener("click", () => {
    const R = S.R; if (!R || R.solved) return;
    if (R.answer) R.answer = R.ask = false; else R.ask = !R.ask;
    R.askNg = false; showAnswer();
  });
  $("text").addEventListener("submit", (ev) => {
    ev.preventDefault(); if (ev.target.id !== "ask") return;
    const ok = $("code").value.normalize("NFKC").trim() === ANSWER_CODE;
    S.R.answer = ok; S.R.askNg = !ok; showAnswer();
  });
  function showAnswer() {
    renderText();
    const h = [...$("text").querySelectorAll("h3")].find((x) => x.textContent.startsWith("答え"));
    if (h) h.scrollIntoView({ block: "start" });
    if ($("code")) $("code").focus();
  }
  function renderText() {
    const T = $("text"), keep = T.scrollTop;
    if (S.course === "build") {
      const L = S.def, i = BUILD.indexOf(L), r = S.result;
      let h = `<h2>${i + 1}　${L.title}</h2><p>${L.aim}</p><p class="point">${L.point}</p>` + rolesHtml(L);
      if (S.hints) h += `<h3>組み方</h3><ul class="hints">${L.hints.slice(0, S.hints).map((x) => `<li>${x}</li>`).join("")}</ul>`;
      if (S.hints > L.hints.length) h += fullGuide(L.circuit);
      h += `<div class="row act"><button type="button" class="main" data-a="judge">動作を判定する</button>`;
      if (S.hints <= L.hints.length) h += `<button type="button" data-a="hint">${S.hints < L.hints.length ? `ヒントを見る（残り${L.hints.length - S.hints}）` : "つなぐ端子をすべて見る"}</button>`;
      else h += `<button type="button" data-a="model">模範回路を置く</button>`;
      h += "</div>";
      if (r) {
        h += `<h3>判定の結果</h3><ul class="checks">${r.checks.map((c) => { const [k, m] = mark(c); return `<li class="${k}"><span>${m}</span><span>${c.text}</span>${c.why ? `<span class="why">${esc(c.why)}</span>` : ""}</li>`; }).join("")}</ul>`;
        if (r.ok) h += `<p class="result">すべての動作を確認できました。${S.model ? "模範回路での確認なので、合格の印はつきません。" : ""}</p>` + (BUILD[i + 1] ? '<div class="row"><button type="button" class="main" data-a="next">次の課題へ</button></div>' : "");
      }
      T.innerHTML = h;
    } else if (repair()) {
      const R = S.R, L = S.def, i = REPAIR.indexOf(L);
      let h = `<h2>${i + 1}　${L.title}</h2><p class="call">「${L.call}」</p>${L.memo ? `<p class="point">${L.memo}</p>` : ""}`;
      if (R.solved) {
        h += `<h3>修理しました</h3><p class="result">${R.fault.note}</p>${proofHtml(R)}<ul class="checks"><li><span></span><span>測定 ${R.log.length}回、診断 ${R.tries}回</span></li><li class="${R.unsafe ? "ng" : ""}"><span>${R.unsafe ? "×" : "✓"}</span><span>${R.unsafe ? `安全手順の抜けが${R.unsafe}回ありました` : "安全手順を守って作業できました"}</span></li></ul>
          <p>電源を入れて、正常に動くことを確かめてください。色で見る表示も使えます。</p>
          <div class="row"><button type="button" data-a="again">同じ申告で別の原因</button>${REPAIR[i + 1] ? '<button type="button" class="main" data-a="next">次の課題へ</button>' : ""}</div>`;
      } else {
        const st = [[S.tank ? "水位を変えて現象を確かめる" : "盤を操作して現象を確かめる", R.saw], ["電源を切る", !S.sim.power], ["テスターの赤と黒を電源側の R0 と S0 に当て、0 V を確かめる", R.dead], ["疑う部品や電線の両端を測る。電源オフの抵抗なら、閉じている接点と電線は0 Ω が正常", R.log.some((l) => !l.src)]];
        h += `<h3>進め方</h3><ul class="checks">${st.map(([t, ok]) => `<li class="${ok ? "" : "wait"}"><span>${ok ? "✓" : "・"}</span><span>${t}</span></li>`).join("")}</ul>`;
        const p = S.circuit.parts.find((q) => q.id === S.sel), n = placeName(S.sel);
        if (R.hints) h += `<h3>測り方のヒント</h3><ul class="hints">${L.hints.slice(0, R.hints).map((x) => `<li>${x}</li>`).join("")}</ul>`;
        if (R.hints < L.hints.length) h += `<div class="row"><button type="button" data-a="rhint">ヒントを見る（残り${L.hints.length - R.hints}）</button></div>`;
        h += answerHtml(R) + '<h3 id="diag">診断</h3>';
        if (!n) h += "<p>原因だと思う部品か電線を、図の中で選んでください。</p>";
        else {
          const ks = [["open", KINDS.open]];
          if (p && p.kind !== "load") ks.push(["stuck", KINDS.stuck]);
          if (p && family(p.dev) === "THR") ks.push(["trip", KINDS.trip]);
          h += `<p><b>${esc(n)}</b></p><fieldset>${ks.map(([k, t]) => `<label><input type="radio" name="kind" value="${k}"${R.kind === k ? " checked" : ""}>${t}</label>`).join("")}</fieldset><div class="row"><button type="button" class="main" data-a="fix">この診断で修理する</button></div>`;
        }
        if (R.note) h += `<p class="result ng">${esc(R.note)}</p>`;
        if (R.log.length) h += `<h3>測定の記録</h3><ul class="log">${R.log.slice(-8).reverse().map((l) => `<li><span>${esc(l.a)} − ${esc(l.b)}${l.on ? "" : "（停電中）"}</span><b>${l.v}</b></li>`).join("")}</ul>`;
        h += rolesHtml(S.base);
      }
      T.innerHTML = h;
    } else {
      T.innerHTML = `<h2>自由製作</h2><p>記号を図の中へ置き、端子どうしを線でつなぎます。接点を選ぶと、図の下でどの機器の接点かを変えられます。</p><p class="point">負荷を2つ直列にする、R と S を直接つなぐ、自分の b接点でコイルを切る。失敗する回路を試して、何が起きるかを確かめてください。</p>
        <h3>図面の保存</h3><p>作業中の図はこのブラウザに自動で残ります。別のPCへ渡すときはファイルに書き出します。</p><div class="row"><button type="button" data-a="export">ファイルに書き出す</button><button type="button" data-a="import">ファイルを読み込む</button></div><input type="file" id="file" accept=".json" hidden>`;
    }
    const bench = window.RelayLinks.toPanel(S.id);
    if (bench) {
      const d = document.createElement("p"), a = document.createElement("a");
      d.className = "read"; d.textContent = "第3部: "; a.href = bench.url; a.textContent = bench.title;
      d.append(a); T.append(d);
    }
    const art = window.RelayLinks.forLesson(S.id);
    if (art) {
      const d = document.createElement("p"), a = document.createElement("a");
      d.className = "read"; d.textContent = "解説記事: "; a.href = art.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = art.title;
      d.append(a); T.append(d);
    }
    T.scrollTop = keep;
  }
  function tryFix() {
    const R = S.R;
    if (!R.kind) { R.note = "故障の種類を選んでください。"; return renderText(); }
    if (S.sim.power) { R.unsafe++; R.note = "電源が入ったままです。感電と短絡を防ぐため、先に電源を切ってください。"; return renderText(); }
    if (!R.dead) { R.unsafe++; R.note = "停電の確認がまだです。テスターの赤と黒の棒を、図の左にある R0 と S0 に1本ずつ当ててください。母線 R−S だけでは、ヒューズが切れているときに見落とします。"; return renderText(); }
    R.tries++;
    if (R.fault.target !== S.sel || R.fault.kind !== R.kind) {
      const hit = R.fault.target === S.sel;
      R.note = hit ? "場所は合っていますが、故障の種類が違います。" : "交換しても現象は変わりませんでした。電源を入れ直し、電圧がどこまで来ているかを測ってください。";
      return renderText();
    }
    R.solved = true; store.done[S.id] = 1; save();
    S.latched = {}; S.sel = null;
    rebuild(null);
    say("修理しました。電源を入れて動作を確かめてください。"); renderAll();
  }
  $("text").addEventListener("change", (ev) => {
    if (ev.target.name === "kind") S.R.kind = ev.target.value;
    if (ev.target.id === "file" && ev.target.files[0]) ev.target.files[0].text().then(load);
  });
  function load(txt) {
    try {
      const c = JSON.parse(txt), dev = /^(BS|FS|THR|R|MC|TLR|SL|BZ)\d{1,2}$/, id = /^p\d+$/;
      const parts = c.parts.map((p) => {
        if (!id.test(p.id) || !dev.test(p.dev) || !["a", "b", "load"].includes(p.kind) || !(p.c >= 0 && p.c < F.COLS && p.r >= 0 && p.r < F.ROWS)) throw 0;
        return { id: p.id, kind: p.kind, dev: p.dev, c: Math.floor(p.c), r: Math.floor(p.r), color: ["red", "green", "yellow"].includes(p.color) ? p.color : undefined, sec: Number(p.sec) || undefined };
      });
      const ok = (t) => t === "R" || t === "S" || parts.some((p) => t === p.id + ".t" || t === p.id + ".b");
      const wires = c.wires.map((w, i) => { if (!ok(w.a) || !ok(w.b)) throw 0; return { id: "w" + (i + 1), a: w.a, b: w.b }; });
      if (edited(() => { S.circuit = { parts, wires }; S.sel = null; })) say("図面を読み込みました。");
    } catch (e) { say("このファイルは読み込めません。書き出した図面ファイル（.json）を選んでください。", true); }
  }
  $("text").addEventListener("click", (ev) => {
    const a = ev.target.dataset.a; if (!a) return;
    const list = repair() ? REPAIR : BUILD;
    if (a === "hint") { S.hints++; renderText(); const n = $("text").querySelectorAll(".hints li, .guide"); n[S.hints > S.def.hints.length ? n.length - 2 : n.length - 1].scrollIntoView({ block: "center" }); }
    if (a === "rhint") {
      S.R.hints++; renderText();
      const n = $("text").querySelectorAll(".hints li"); n[n.length - 1].scrollIntoView({ block: "center" });
    }
    if (a === "judge") {
      S.result = judge(copy(S.circuit), S.def.steps, null, S.tank);
      if (S.result.ok && !S.model) { store.done[S.id] = 1; save(); renderToc(); }
      renderText();
      const h3 = $("text").querySelector(".checks"); if (h3) h3.previousElementSibling.scrollIntoView({ block: "start" });
    }
    if (a === "model" && edited(() => {
      const m = copy(S.def.circuit); rename(m, "p");
      S.circuit = m; S.sel = null;
    })) { S.model = true; say("模範回路を置きました。「元に戻す」で自分の図に戻れます。"); renderText(); }
    if (a === "next") open(S.course, list[list.indexOf(S.def) + 1].id);
    if (a === "again") open("repair", S.id);
    if (a === "fix") tryFix();
    if (a === "import") $("file").click();
    if (a === "export") {
      const u = URL.createObjectURL(new Blob([JSON.stringify(S.circuit, null, 1)], { type: "application/json" }));
      const l = document.createElement("a"); l.href = u; l.download = "sequence.json"; l.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
    }
  });
  $("toc").addEventListener("click", (ev) => { const b = ev.target.closest("[data-l]"); if (b) open(S.course, b.dataset.l); });
  document.querySelector(".parts").addEventListener("click", (ev) => {
    const c = ev.target.dataset.course; if (!c || c === S.course) return;
    const list = c === "build" ? BUILD : REPAIR;
    open(c, c === "free" ? "free" : (list.find((l) => !store.done[l.id]) || list[0]).id);
  });
  window.addEventListener("keydown", (ev) => {
    if (/INPUT|SELECT|TEXTAREA/.test(ev.target.tagName)) return;
    if ((ev.key === "Delete" || ev.key === "Backspace") && !repair()) {
      ev.preventDefault();
      if (S.sel) removeSel(); else if (canEdit()) say("消したい記号か線を、先にクリックして選んでください。");
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") { ev.preventDefault(); undo(); }
    if (ev.key === "Escape") { S.armed = S.sel = null; renderEdit(); if (S.R) renderText(); draw(); }
  });
  window.addEventListener("blur", release);

  function renderAll() {
    routes = F.route(S.circuit); dotList = F.dots(routes);
    $("showV").checked = S.showV;
    buildTank(); renderToc(); renderTray(); renderEdit(); renderText(); draw();
  }

  /* ---- 時間を進める。ビビり中は点滅を避けて表示を間引く ---- */
  let last = performance.now(), lastDraw = 0, wasFault = "";
  setInterval(() => {
    const now = performance.now(), dt = Math.min(100, now - last); last = now;
    const changed = S.sim.step(dt); watchPump(now); updateTank();
    const chat = S.sim.power ? S.sim.chatter() : [];
    const timing = S.sim.power && S.circuit.parts.some((p) => p.kind === "load" && family(p.dev) === "TLR" && S.sim.timerLeft(p) !== null);
    const f = S.sim.shortPath && S.sim.power ? "short" : chat.length ? "chat" : "";
    if (f !== wasFault) {
      wasFault = f;
      if (f === "short") say("短絡です。R と S が負荷を通らずにつながり、ヒューズ F1 が切れました。赤い帯が大きな電流の通り道です。電源を切り、配線を直してからヒューズを交換してください。", true);
      if (f === "chat") say(`${chat[0]} が入ったり切れたりを繰り返しています（ビビり）。接点の焼損につながるので、電源を切って配線を直してください。`, true);
      draw();
    }
    if ((changed || timing) && now - lastDraw > (f === "chat" ? 500 : timing && !changed ? 100 : 0)) { lastDraw = now; draw(); }
  }, 20);

  const man = window.RelayLinks.manual();
  if (man) { $("manual").href = man.url; $("manual").textContent = man.title; $("manual").hidden = false; }
  const l = fromAddress() || store.last || ["build", "b1"];
  const known = l[0] === "free" || (l[0] === "build" ? BUILD : REPAIR).some((x) => x.id === l[1]);
  open(known ? l[0] : "build", known ? l[1] : "b1");
  window.__relay = S; // 動作試験用
})();
