/* 第3部の操作。図と盤は同じ端子名（stop.t など）で対応し、計算は engine.js に任せる */
(function () {
  "use strict";
  const { Sim, judge, groups, label, isCoil } = window.RelayEngine, F = window.RelayFigure, V = window.PanelView;
  const $ = (id) => document.getElementById(id), fig = $("fig"), panel = $("panel");
  const LESSONS = window.PanelLessons;

  /* ---- 課題ごとに決まるもの ---- */
  let Q, FIG, PARTS, NO, TERM, TERMS, NET, LINE, routes, dots, view;
  const LOCKED = [{ id: "k1", a: "brk1", b: "R0" }, { id: "k2", a: "brk2", b: "S0" }];
  /* ---- 状態 ---- */
  let wires = [], past = [], sel = null, armed = null, drag = null, mouse = null, hover = [], pin = [], latched = {}, held = null, result = null, seq = 0, warned = "", over = false, R = null, probe = { red: null, black: null }, dial = "V";
  let sim;
  function open(id) {
    Q = LESSONS.find((q) => q.id === id) || LESSONS[0];
    FIG = Q.fig; PARTS = FIG.parts.concat(Q.spare); NO = Q.no; view = V.LAYOUT[Q.layout || Q.id]; TERM = view.TERM;
    TERMS = Object.keys(TERM).filter((t) => Q.causes || !/^(R0|S0|brk\d)$/.test(t));
    NET = groups(FIG.wires.map((w) => [w.a, w.b])).root;
    LINE = {}; Q.lines.forEach(([no, t, color]) => { LINE[NET(t)] = { no, color }; });
    routes = F.route(FIG); dots = F.dots(routes);
    fig.setAttribute("viewBox", Q.view); panel.setAttribute("viewBox", view.box);
    past = []; sel = armed = drag = held = result = null; hover = []; pin = []; latched = {}; warned = ""; over = false; sim = null;
    const fix = !!Q.causes;
    document.querySelector(".bench").classList.toggle("repair", fix);
    $("meter").hidden = !fix; $("judge").hidden = $("edit").hidden = $("seeV").hidden = $("figkey").hidden = fix;
    if (fix) { $("showV").checked = false; $("legend").hidden = true; }
    R = null;
    wires = fix ? Q.wired.map((s, i) => { const [a, b] = s.split(" "); return { id: "s" + i, a, b }; }) : load(); rebuild();
    $("cap").textContent = Q.caption; $("trip").hidden = !Q.trip; $("pump").hidden = !Q.pump;
    document.querySelectorAll("[data-q]").forEach((b) => b.setAttribute("aria-current", b.dataset.q === Q.id));
    try { localStorage.setItem("relay-panel-last", Q.id); } catch (e) { /* 覚えなくても使える */ }
    try { history.replaceState(null, "", "?lesson=" + Q.id); } catch (e) { /* file:// など。表示には影響しない */ }
    $("where").textContent = "";
    if (fix) return startFault();
    renderText(); draw();
    say(wires.length ? "前回の続きから始めます。" : "盤の端子をクリックして、線をつなぎ始めてください。");
  }
  /* 端子台は、つながる図の線の仲間として扱う */
  const figT = (t) => Q.tb[t.split(".")[0]] || t;
  const inFig = (t) => { const u = figT(t); return u === "R" || u === "S" || FIG.parts.some((p) => p.id === u.split(".")[0]); };
  const net = (t) => NET(figT(t));
  /* 端子台がある課題では、扉の機器と端子台の扉側は結線済みで触れない */
  const free = (t) => !Q.door.length || (!TERM[t].door && !t.endsWith(".o"));
  const line = (t) => inFig(t) ? LINE[net(t)] : null;
  function load() {
    try {
      const w = JSON.parse(localStorage.getItem(Q.key));
      return Array.isArray(w) ? w.filter((q) => TERMS.includes(q.a) && TERMS.includes(q.b) && free(q.a) && free(q.b)).map((q, i) => ({ id: "s" + i, a: q.a, b: q.b })) : [];
    } catch (e) { return []; }
  }
  function save() { try { localStorage.setItem(Q.key, JSON.stringify(wires)); } catch (e) { /* 保存できない設定でも使える */ } }
  const circuit = () => ({ parts: PARTS, wires: wires.concat(Q.door, Q.inner) });
  function rebuild() {
    const fuse = sim ? sim.fuse : { F1: true, F2: true };
    /* 線を変えても、トリップは手でリセットするまで残る */
    const tripped = !!(sim && Q.trip && sim.input[Q.trip]);
    sim = new Sim(circuit(), R && !R.solved ? { kind: "open", target: R.cause } : null); sim.fuse = fuse;
    if (tripped) sim.setInput(Q.trip, true);
  }
  const count = (t) => wires.filter((w) => w.a === t || w.b === t).length;
  const no = (t) => NO[t] || "";
  /* 端子の役目。番号だけでは分からない人のための補足 */
  function role(t) {
    const [id, e] = t.split("."), p = PARTS.find((q) => q.id === id);
    if (!p || p.kind === "load") return p && isCoil(p.dev) ? "（コイル）" : "";
    return p.dev === "R1" && e === "t" ? "（共通）" : p.kind === "a" ? "（a接点）" : "（b接点）";
  }
  function name(t) {
    if (t === "brk1") return "遮断器の二次側 左（R）";
    if (t === "brk2") return "遮断器の二次側 右（S）";
    if (t === "R0") return "F1 の上の端子";
    if (t === "S0") return "F2 の上の端子";
    if (t === "R") return "F1 の下の端子（R）";
    if (t === "S") return "F2 の下の端子（S）";
    if (t.startsWith("tb")) return `端子台の${ban(t.slice(2).split(".")[0])}（${t.endsWith(".i") ? "盤側" : "扉側"}）`;
    const p = PARTS.find((q) => q.id === t.split(".")[0]);
    return `${p.dev} の${ban(no(t)).replace(/^[A-Z]\d$/, "$&端子")}`;
  }
  function ban(n) { return /^\d+$/.test(n) ? n + "番" : n; }
  function say(s, bad) { $("msg").textContent = s; $("msg").classList.toggle("bad", !!bad); }

  /* ---- 結線 ---- */
  function change(fn) {
    if (sim.power) return say("電源が入っています。線を変える前に電源を切ってください。", true), false;
    past.push(wires.slice()); if (past.length > 60) past.shift();
    fn(); sel = null; pin = []; result = null; rebuild(); save(); renderText();
    return true;
  }
  function connect(a, b) {
    if (wires.some((w) => (w.a === a && w.b === b) || (w.a === b && w.b === a))) return say("この2つの端子は、もうつながっています。", true);
    const full = [a, b].find((t) => count(t) >= 2);
    if (full) return say(`${name(full)}には、もう線が2本入っています。1つの端子につなぐ線は2本までです。同じ線でつながっている別の端子から渡してください。`, true);
    if (change(() => { wires = wires.concat({ id: "n" + (++seq), a, b }); })) say(`${name(a)}と${name(b)}をつなぎました。`);
  }
  function remove() {
    if (!sel) return say("外したい線を、先にクリックして選んでください。");
    if (change(() => { const id = sel; wires = wires.filter((w) => w.id !== id); })) say("線を外しました。");
  }

  /* ---- 図と照らし合わせる ---- */
  const panelNet = () => groups(wires.concat(Q.door, Q.inner).map((w) => [w.a, w.b])).root;
  const isDone = (w) => { const g = panelNet(); return g(w.a) === g(w.b); };
  /* 図では別の線になっている端子どうしを、盤でつないでいる所 */
  function wrongWires() { return wires.filter((w) => !inFig(w.a) || !inFig(w.b) || net(w.a) !== net(w.b)); }
  function next() {
    const w = FIG.wires.find((q) => !isDone(q));
    if (!w) return null;
    const g = panelNet(), same = TERMS.filter((t) => free(t) && inFig(t) && net(t) === net(w.a) && count(t) < 2);
    /* 図の線の両端がそのまま使えればそれを、だめなら同じ線番の空いた端子を選ぶ */
    const pick = (x) => same.includes(x) ? x : same.find((t) => g(t) === g(x));
    const a = pick(w.a), b = pick(w.b);
    return a && b ? [a, b] : null;
  }

  /* ---- 電源と操作 ---- */
  function power() {
    const on = !sim.power;
    armed = null; sel = null; pin = [];
    sim.setPower(on); sim.step(60);
    if (R && on) { R.dead = false; if (dial === "O") dial = "V"; }
    setProbe();
    say(on ? "電源を入れました。扉の BS2（起動）を押してみてください。右クリックで押したままにできます。" : R ? "電源を切りました。測る前に、遮断器の二次側（下の2つの端子）が0 V であることを確かめます。" : "電源を切りました。線を変えられます。");
    if (R) renderText();
    watch(); draw();
  }
  function watch() {
    const f = sim.power && sim.shortPath ? "short" : sim.power && sim.chatter().length ? "chat" : "";
    if (f === warned) return;
    warned = f;
    if (f === "short") say("短絡です。R と S が負荷を通らずにつながり、ヒューズ F1 が切れました。電源を切り、線を直してからヒューズを交換してください。", true);
    if (f === "chat") say("R1 が入ったり切れたりを繰り返しています。電源を切り、R1 のb接点を使っていないか確かめてください。", true);
  }
  function press(dev, on) {
    sim.setInput(dev, on); sim.step(4);
    if (on && !sim.power) say(R ? `${dev} を押しました。電源が切れていても接点は切り替わるので、抵抗を測れます。` : `${dev} を押しました。電源が切れているので、回路は動きません。`);
    if (R && on && sim.power && dev === "BS2" && !R.saw) { R.saw = true; renderText(); }
    if (R) record();
  }
  function letGo() { if (held) { press(held, false); held = null; draw(); } }

  /* ---- 当たり判定 ---- */
  function pt(svg, ev) {
    const p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY;
    const q = p.matrixTransform(svg.getScreenCTM().inverse()); return { x: q.x, y: q.y };
  }
  function nearest(list, p, rad) {
    let best = null;
    list.forEach(([t, x, y]) => { const d = Math.hypot(p.x - x, p.y - y); if (d < rad && (!best || d < best.d)) best = { t, d }; });
    return best && best.t;
  }
  const panelTerm = (p, rad) => nearest(TERMS.map((t) => [t, TERM[t].x, TERM[t].y]), p, rad);
  const figTerm = (p, rad) => nearest(FIG.parts.flatMap((q) => ["t", "b"].map((e) => { const o = F.termPos(FIG, q.id + "." + e); return [q.id + "." + e, o.x, o.y]; })), p, rad);
  const devTerms = (dev) => dev === "F1" ? ["R"] : dev === "F2" ? ["S"] : dev === "TB" ? [] : PARTS.filter((p) => p.dev === dev).flatMap((p) => [p.id + ".t", p.id + ".b"]).filter((t) => TERMS.includes(t));
  const toSeg = (p, a, b) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p.x - a[0] - k * dx, p.y - a[1] - k * dy);
  };
  /* 束になった線からは、いちばん近い1本を選ぶ */
  function panelWire(p) {
    let best = null;
    V.route(TERM, LOCKED.concat(Q.door, wires), view.geo).forEach((r) => {
      const d = Math.min(...r.pts.slice(1).map((q, i) => toSeg(p, r.pts[i], q)));
      if (d < 6 && (!best || d < best.d)) best = { id: r.id, d };
    });
    return best && wires.concat(Q.door).find((w) => w.id === best.id);
  }
  /* マウスの下にある物を、端子の一覧で返す */
  function under(svg, ev) {
    const p = pt(svg, ev);
    if (svg === panel) {
      const t = panelTerm(p, 15); if (t) return [t];
      const w = panelWire(p); if (w) return [w.a, w.b];
      const d = ev.target.closest && ev.target.closest("[data-dev]"); return d ? devTerms(d.dataset.dev) : [];
    }
    const t = figTerm(p, 11); if (t) return [t];
    const el = ev.target.closest && ev.target.closest("[data-p],[data-w]"); if (!el) return [];
    if (el.dataset.p) return [el.dataset.p + ".t", el.dataset.p + ".b"];
    const w = FIG.wires.find((q) => q.id === el.dataset.w); return withTb([w.a, w.b]);
  }
  /* 扉の機器につながる図の線では、同じ線番の端子台も一緒に光らせる */
  function withTb(ts) {
    if (!Q.door.length || !ts.some((t) => TERM[t].door)) return ts;
    const tb = Object.keys(Q.tb).find((k) => net(k + ".i") === net(ts[0]));
    return tb ? ts.concat(tb + ".i") : ts;
  }
  function describe(ts) {
    if (!ts.length) return "";
    if (ts.length === 1 && ts[0].startsWith("tb")) {
      const id = ts[0].split(".")[0], w = Q.door.find((q) => q.a === id + ".o");
      return `線番 ${id.slice(2)}　${name(ts[0])}。扉の${name(w.b)}につながっています`;
    }
    if (/^([RS]0|brk\d)$/.test(ts[0])) return ts.length > 1 ? `${name(ts[0])} ― ${name(ts[1])}` : name(ts[0]);
    if (ts.length === 1) return name(ts[0]) + role(ts[0]) + (inFig(ts[0]) ? "" : "　この図では使いません");
    const ln = line(ts[0]), head = ln ? `線番 ${ln.no}　` : "";
    if (ts.length === 3 && ts[2].startsWith("tb")) return `${head}${name(ts[0])} ― ${name(ts[1])}。${name(ts[2])}`;
    if (ts.length === 2 && ts[0].split(".")[0] !== ts[1].split(".")[0]) return `${head}${name(ts[0])} ― ${name(ts[1])}`;
    const p = PARTS.find((q) => q.id === ts[0].split(".")[0]);
    if (ts.length > 2) return `${p.dev}　図の${FIG.parts.filter((q) => q.dev === p.dev).length}か所に分かれて出てきます`;
    return `${label(p)}　${no(ts[0])}番と${no(ts[1])}番`;
  }
  function setHover(ts) {
    if (ts.join() === hover.join()) return false;
    hover = ts; $("where").textContent = describe(ts.length ? ts : pin); return true;
  }

  /* ---- ポインター ---- */
  [fig, panel].forEach((svg) => {
    svg.addEventListener("contextmenu", (ev) => ev.preventDefault());
    svg.addEventListener("pointerleave", () => { mouse = null; if (setHover([]) || armed) draw(); });
    svg.addEventListener("pointermove", (ev) => {
      if (svg === panel) mouse = pt(panel, ev);
      if (setHover(under(svg, ev)) || (armed && svg === panel)) draw();
    });
    svg.addEventListener("pointerdown", (ev) => {
      const p = pt(svg, ev), bsEl = ev.target.closest("[data-bs]"), bs = bsEl && bsEl.dataset.bs;
      const t = svg === panel && panelTerm(p, 15);
      if (ev.button === 0 && ev.target.closest("[data-reset]")) { armed = sel = null; pin = []; return reset(); }
      if (R && t && (ev.button === 0 || ev.button === 2)) { pin = []; return placeProbe(ev.button ? "black" : "red", t); }
      if (ev.button === 2) {
        if (bs && !t) { latched[bs] = !latched[bs]; press(bs, latched[bs]); if (sim.power || R) say(latched[bs] ? `${bs} を押したままにしました。もう一度右クリックで離します。` : `${bs} を離しました。`); draw(); }
        return;
      }
      if (ev.button !== 0) return;
      if (t) {
        if (sim.power) { say("電源が入っています。線を変える前に電源を切ってください。", true); return; }
        if (!free(t)) { armed = null; say("扉の機器と端子台の間は結線済みです。端子台の左側（盤側）につないでください。"); return draw(); }
        sel = null; pin = [];
        if (armed && armed !== t) { const a = armed; armed = null; connect(a, t); }
        else if (armed) { armed = null; say(""); }
        else { armed = t; drag = t; say(`${name(t)}から出します。つなぐ先の端子をクリックしてください。`); }
        return draw();
      }
      const was = armed; armed = null;
      if (svg === panel) {
        const w = panelWire(p);
        if (w && !was && (R || Q.door.includes(w))) { sel = null; pin = [w.a, w.b]; say(`${name(w.a)}と${name(w.b)}をつなぐ${R ? "" : "、結線済みの"}線です。`); return draw(); }
        if (w && !was) {
          sel = sel === w.id ? null : w.id; pin = sel ? [w.a, w.b] : [];
          if (sel) say(`${name(w.a)}と${name(w.b)}をつなぐ線です。${sim.power ? "" : "Delete キーで外せます。"}`);
          return draw();
        }
      }
      sel = null;
      if (bs && (sim.power || svg === panel)) {
        if (latched[bs]) { latched[bs] = false; press(bs, false); } else { held = bs; press(bs, true); }
        pin = []; return draw();
      }
      const dev = ev.target.closest("[data-dev]");
      if (dev && dev.dataset.dev === "MCCB") return power();
      const ts = under(svg, ev);
      pin = ts.join() === pin.join() ? [] : ts;
      draw();
    });
  });
  window.addEventListener("pointerup", (ev) => {
    letGo();
    if (!drag) return;
    const from = drag, t = panelTerm(pt(panel, ev), 18); drag = null;
    if (t && t !== from && armed === from) { armed = null; connect(from, t); draw(); }
    else if (!t && armed === from) { armed = null; say(""); draw(); }
  });
  window.addEventListener("pointercancel", () => { drag = null; letGo(); });
  window.addEventListener("blur", letGo);
  window.addEventListener("keydown", (ev) => {
    if (R && (ev.key !== "Escape" || /INPUT/.test(ev.target.tagName))) return;
    if (ev.key === "Delete" || ev.key === "Backspace") { ev.preventDefault(); remove(); draw(); }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") { ev.preventDefault(); undo(); }
    if (ev.key === "Escape") { armed = null; drag = null; sel = null; pin = []; say(""); draw(); }
  });
  function undo() {
    if (sim.power) return say("電源が入っています。線を変える前に電源を切ってください。", true);
    if (!past.length) return say("これより前には戻れません。");
    wires = past.pop(); sel = armed = null; pin = []; result = null; rebuild(); save(); say("1つ前に戻しました。"); renderText(); draw();
  }

  /* 過負荷の原因（over）とサーマルのトリップは別に扱う。原因を除去しても、リセットするまでトリップは残る */
  function overload() {
    over = !over; pin = [];
    if (over) { press(Q.trip, true); say(`${Q.trip} が過負荷で動作（トリップ）しました。b接点が開き、a接点が閉じます。`); }
    else say(`過負荷の原因を除去しました。${Q.trip} はトリップしたままです。${Q.trip} の青いリセットボタンを押してください。`);
    draw();
  }
  function reset() {
    if (R) say("THR1 の動作表示は「正常」です。トリップしていないので、リセットは不要です。");
    else if (!sim.input[Q.trip]) say(`${Q.trip} は正常です。リセットは不要です。`);
    else if (over) say("過負荷の原因が残っています。先に「過負荷を除去」を押してください。", true);
    else { press(Q.trip, false); say(`${Q.trip} をリセットしました。b接点が閉じ、a接点が開きます。`); }
    draw();
  }

  /* ---- ボタン ---- */
  $("trip").addEventListener("click", overload);
  $("tabs").innerHTML = LESSONS.map((q) => `<button type="button" data-q="${q.id}">${q.tab}</button>`).join("");
  $("tabs").addEventListener("click", (ev) => { const b = ev.target.closest("[data-q]"); if (b && b.dataset.q !== Q.id) open(b.dataset.q); });
  $("power").addEventListener("click", power);
  $("undo").addEventListener("click", undo);
  $("del").addEventListener("click", () => { remove(); draw(); });
  $("clear").addEventListener("click", () => { if (wires.length && change(() => { wires = []; })) say("線を全部外しました。「元に戻す」で戻せます。"); draw(); });
  $("fuse").addEventListener("click", () => {
    if (sim.power) return say("ヒューズは、電源を切ってから交換してください。", true);
    sim.fuse = { F1: true, F2: true }; sim.shortPath = null; say("ヒューズを交換しました。"); draw();
  });
  $("hint").addEventListener("click", () => {
    if (sim.power) return say("電源を切ってから、次の線をつないでください。", true);
    armed = null; sel = null;
    const bad = wrongWires();
    if (bad.length) { sel = bad[0].id; pin = [bad[0].a, bad[0].b]; say(`先に直す線があります。${name(bad[0].a)}と${name(bad[0].b)}は、図ではつながっていません。Delete キーで外せます。`, true); return draw(); }
    const n = next();
    pin = n || [];
    say(n ? `次は、${name(n[0])}と${name(n[1])}をつなぎます。図と盤の両方で光っています。` : FIG.wires.every(isDone) ? "図の線はすべてつながっています。「結線を確かめる」を押してください。" : "空いている端子がありません。図にない渡り線を外してください。");
    $("where").textContent = describe(pin); draw();
  });
  $("judge").addEventListener("click", () => {
    if (sim.power) { sim.setPower(false); sim.step(60); }
    armed = null; sel = null; pin = [];
    const r = judge(circuit(), Q.steps);
    r.checks.forEach((c) => { if (c.why) c.why = c.why.replace(/R 母線からの配線/, "F1 からの線").replace(/R 母線/g, "F1 の下の端子").replace(/S 母線/g, "F2 の下の端子"); });
    result = { ok: r.ok, checks: r.checks, miss: FIG.wires.filter((w) => !isDone(w)), extra: wrongWires() };
    say(r.ok ? "動作はすべて合格です。" : "動かない所があります。左の結果を見てください。", !r.ok);
    renderText(); draw(); $("result").scrollIntoView({ block: "start" });
  });

  /* ---- 故障を直す ---- */
  const DONE = "relay-panel-repair";
  function done() { try { return JSON.parse(localStorage.getItem(DONE)) || {}; } catch (e) { return {}; } }
  function startFault(cause) {
    const ids = Object.keys(Q.causes), d = done(), prev = R && R.cause;
    const rest = ids.filter((c) => c !== prev), fresh = rest.filter((c) => !d[c]), list = fresh.length ? fresh : rest;
    R = { cause: cause || list[Math.floor(Math.random() * list.length)], saw: false, dead: false, log: [], hint: 0, pick: "", note: "", solved: false, ask: false, askNg: false, answer: false };
    probe = { red: null, black: null }; dial = "V"; latched = {}; held = null; pin = []; sim = null; rebuild();
    sim.setPower(true); sim.step(200); renderText(true); draw();
    say("電源は入っています。扉の BS2 と BS1 を押して、申告どおりの現象か確かめてください。");
  }
  function setProbe() { if (R) { sim.setProbe(dial === "V" && probe.red && probe.black ? [node(probe.red), node(probe.black)] : null); sim.step(4); } }
  /* 遮断器の二次側は、計算では F1・F2 の上の端子と同じ点 */
  const node = (t) => t === "brk1" ? "R0" : t === "brk2" ? "S0" : t;
  const wiredNet = () => { const g = groups(wires.concat(Q.door, Q.inner).map((w) => [w.a, w.b])).root; return (t) => g(node(t)); };
  /* 2点の間に直接入っている部品。線のつながりだけから求めるので、故障の答えは漏れない */
  function between(a, b) {
    const g = wiredNet(), A = g(a), B = g(b);
    return PARTS.filter((p) => { const t = g(p.id + ".t"), u = g(p.id + ".b"); return (t === A && u === B) || (t === B && u === A); });
  }
  const partName = (p) => `${p.dev} の${p.kind === "load" ? (isCoil(p.dev) ? "コイル" : "ランプ") : p.kind + "接点"}（${no(p.id + ".t")}-${no(p.id + ".b")}、${TERM[p.id + ".t"].door ? "扉側" : "盤側"}）`;
  function reading() {
    const a = probe.red, b = probe.black, volt = dial === "V";
    if (!a || !b) return { text: volt ? "0.0" : "OL", unit: volt ? "V" : "Ω", note: "端子を左クリックで赤、右クリックで黒の棒を当てます。" };
    const g = wiredNet(), same = g(a) === g(b), ps = between(a, b), what = ps.length ? `間にあるのは ${ps.map(partName).join("と ")}です。` : "";
    if (volt) {
      const v = sim.volt(node(a), node(b)), on = v > 190, rail = (t) => node(t) === "R0" || g(t) === g("R") ? "R" : node(t) === "S0" || g(t) === g("S") ? "S" : "";
      const ra = rail(a), rb = rail(b), other = ra === "S" ? a : rb === "S" ? b : "", pt = other === a ? b : a;
      let note = "";
      if (!sim.power) note = [a, b].sort().join() === "brk1,brk2" ? "電源が切れていることを確かめました。" : ra && rb && ra !== rb ? "停電の確認は、遮断器の二次側（下の2つの端子）で行います。ヒューズより下は、ヒューズが切れていても0 V になります。" : "電源が切れています。接点や電線を調べるときは、抵抗 Ω にします。";
      else if (ra && rb && ra !== rb) note = on ? "電源電圧が来ています。" : "電源電圧がありません。";
      else if (other) note = on ? `${name(pt)}まで R の電位が来ています。` : `${name(pt)}には R の電位が来ていません。途中の接点が開いているか、つながっていません。`;
      else note = what + (on ? "この間で電気が止まっています。" : "0 V は、つながっている場合と、どちらにも電気が来ていない場合があります。");
      return { text: v.toFixed(1), unit: "V", note };
    }
    const r = sim.ohm(node(a), node(b)), text = r === Infinity ? "OL" : r < 1 ? r.toFixed(1) : (r / 1000).toFixed(2), unit = r !== Infinity && r >= 1 ? "kΩ" : "Ω";
    let note;
    if (same) note = "同じ線番の端子です。電線が切れていなければ0 Ω です。";
    else if (ps.length) {
      const p = ps[0], load = p.kind === "load";
      const ok = load ? "決まった抵抗値が出れば正常です。" : p.dev.startsWith("BS") ? (p.kind === "b" ? "押していなければ0 Ω、押すと OL か大きな値が正常です。" : "押している間だけ0 Ω になれば正常です。") : p.dev === "THR1" ? (p.kind === "b" ? "トリップしていなければ0 Ω が正常です。" : "トリップしていなければ OL か大きな値が正常です。") : p.kind === "a" ? "電源を切った状態では OL か大きな値が正常です。" : "電源を切った状態では0 Ω が正常です。";
      note = what + ok + (!load && unit === "kΩ" ? "今の値は、コイルやランプを回り込む別の道のものです。" : "");
    } else note = r < 1 ? "つながっています。" : r === Infinity ? "つながっていません。間に複数の機器があるので、1つずつ測ると絞り込めます。" : "コイルやランプを通る道の抵抗です。1つの部品の両端を測ると判断しやすくなります。";
    return { text, unit, note };
  }
  /* 測定を記録する。棒を動かしている途中の値は残さないよう、少し待ってから書く */
  let recTimer = 0;
  function record() { clearTimeout(recTimer); recTimer = setTimeout(recordNow, 500); }
  function recordNow() {
    if (!R || R.solved || !probe.red || !probe.black || probe.red === probe.black) return;
    const m = reading(), hold = Object.keys(sim.input).filter((d) => d.startsWith("BS") && sim.input[d]);
    const e = `${name(probe.red)} ― ${name(probe.black)}${hold.length ? `（${hold.join("、")} を押して）` : ""}|${sim.power ? "電源入" : "電源切"}|${m.text} ${m.unit}`;
    if (R.log[0] === e) return;
    R.log = [e].concat(R.log.filter((x) => x !== e)).slice(0, 12); renderText();
  }
  function placeProbe(k, t) {
    probe[k] = t;
    const pair = [probe.red, probe.black].sort().join();
    if (!sim.power && !R.dead && pair === "brk1,brk2") {
      dial = "V"; R.dead = true; R.fresh = true; R.note = ""; renderText();
      say("遮断器の二次側が0 V であることを確認しました。抵抗を測って調べられます。");
    } else if (R.dead && R.fresh && !/^brk\d$/.test(t)) { R.fresh = false; dial = "O"; say("テスターを抵抗に切り替えました。閉じている接点と電線は0 Ω が正常です。"); }
    setProbe(); record(); draw();
  }
  function tryFix() {
    if (!R.pick) R.note = "先に、原因だと思う部品を選んでください。";
    else if (sim.power) R.note = "電源が入っています。電源を切ってから修理してください。";
    else if (!R.dead) R.note = "停電の確認がまだです。テスターの赤と黒を、遮断器の二次側（下の2つの端子）に当ててください。";
    else if (R.pick !== R.cause) R.note = "違います。選んだ部品は正常でした。測定の記録を見直してください。";
    else {
      const d = done(); d[R.cause] = 1; try { localStorage.setItem(DONE, JSON.stringify(d)); } catch (e) { /* 記録できなくても続ける */ }
      R.solved = true; R.note = ""; latched = {}; rebuild(); setProbe(); say("修理しました。電源を入れ、BS2 と BS1 で動作を確かめてください。");
      renderText(true); return draw();
    }
    renderText(); const n = $("text").querySelector(".result.ng"); if (n) n.scrollIntoView({ block: "nearest" });
  }
  const proof = (c) => `<table class="proof"><tr><th>測る所（抵抗）</th><th>正常なとき</th><th>今回の故障</th></tr>${c.proof.map((r) => `<tr><th>${r[0]}</th><td>${r[1]}</td><td>${r[2]}</td></tr>`).join("")}</table>`;
  /* 指導者用の隠し機能。図の番号をクリックすると暗証番号の欄が出る（v2 と同じ） */
  const ANSWER_CODE = "1111";
  function showAnswer() {
    renderText(); const q = $("answer"); if (q) q.scrollIntoView({ block: "start" });
    if ($("code")) $("code").focus();
  }
  $("cap").addEventListener("click", () => {
    if (!R || R.solved) return;
    if (R.answer) R.answer = R.ask = false; else R.ask = !R.ask;
    R.askNg = false; showAnswer();
  });
  $("text").addEventListener("submit", (ev) => {
    ev.preventDefault(); if (!R || ev.target.id !== "ask") return;
    R.answer = $("code").value.normalize("NFKC").trim() === ANSWER_CODE; R.askNg = !R.answer; showAnswer();
  });
  function renderRepair(top) {
    const c = Q.causes[R.cause], box = $("text"), keep = box.scrollTop, d = done(), ids = Object.keys(Q.causes);
    const step = (ok, s) => `<li class="${ok ? "on" : ""}"><span>${ok ? "✓" : "・"}</span><span>${s}</span></li>`;
    let h = `<h2>${Q.title}</h2><p class="call">「${c.call}」</p>`;
    if (R.solved) {
      h += `<p class="result"><b>修理できました（${c.side}の故障）。</b><br>${c.why}</p>${proof(c)}
        <div class="row"><button type="button" class="main" data-act="again">別の故障で練習する</button></div>`;
    } else {
      h += `<ul class="todo-list">${step(R.saw, "BS2 と BS1 を押して、現象を確かめる")}${step(!sim.power, "電源を切る")}${step(R.dead, "遮断器の二次側（下の2つの端子）に赤と黒を当て、0 V を確かめる")}${step(R.log.some((e) => /電源切\|.*Ω/.test(e)), "端子台で測り、扉側か盤側かを絞る。続けて部品の両端を測る")}</ul>`;
      h += `<h3>診断</h3>${Q.choices.map(([side, list]) => `<fieldset><b>${side}</b>${list.map(([id, s]) => `<label><input type="radio" name="pick" value="${id}" ${R.pick === id ? "checked" : ""}>${s}</label>`).join("")}</fieldset>`).join("")}
        ${R.note ? `<p class="result ng">${R.note}</p>` : ""}<div class="row"><button type="button" class="main" data-act="fix">この診断で修理する</button>${R.hint < c.hints.length ? `<button type="button" data-act="hint">ヒントを見る（残り${c.hints.length - R.hint}）</button>` : ""}</div>`;
      if (R.hint) h += `<ul class="hints">${c.hints.slice(0, R.hint).map((s) => `<li>${s}</li>`).join("")}</ul>`;
    }
    if (!R.solved && R.answer) h += `<div id="answer"><h3>答え</h3><p class="result"><b>${Q.choices.flatMap((x) => x[1]).find((x) => x[0] === R.cause)[1]}（${c.side}）</b><br>${c.why}</p>${proof(c)}</div>`;
    else if (!R.solved && R.ask) h += `<div id="answer"><h3>答えを見る</h3><form id="ask" class="row"><label>暗証番号 <input id="code" inputmode="numeric" autocomplete="off" maxlength="8" size="6"></label><button type="submit">表示する</button></form>${R.askNg ? '<p class="result ng">暗証番号が違います。</p>' : ""}</div>`;
    if (R.log.length) h += `<h3>測定の記録（新しい順）</h3><ul class="log">${R.log.map((e) => { const [w, p, v] = e.split("|"); return `<li><span>${w}　${p}</span><b>${v}</b></li>`; }).join("")}</ul>`;
    h += `<p class="point">端子台の R と1の間は扉の BS1、1と2の間は扉の BS2 です。端子台で測れば、扉の裏を測らずに、扉側と盤側のどちらが悪いかを分けられます。</p><p>修理した故障 ${ids.filter((x) => d[x]).length} / ${ids.length}</p>${related()}`;
    box.innerHTML = h; box.scrollTop = top ? 0 : keep;
  }
  $("text").addEventListener("change", (ev) => { if (R && ev.target.name === "pick") { R.pick = ev.target.value; R.note = ""; } });
  $("text").addEventListener("click", (ev) => {
    const a = ev.target.closest("[data-act]"); if (!a || !R) return;
    if (a.dataset.act === "fix") tryFix();
    if (a.dataset.act === "hint") { R.hint++; renderText(); $("text").querySelector(".hints li:last-child").scrollIntoView({ block: "nearest" }); }
    if (a.dataset.act === "again") startFault();
  });
  document.querySelectorAll("[data-dial]").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.dial === "O" && sim.power) return say("電源が入ったまま抵抗を測ると、テスターの破損や感電につながります。先に電源を切ってください。", true);
    if (b.dataset.dial === "O" && !R.dead) return say("抵抗を測る前に、遮断器の二次側が0 V であることを確かめてください。", true);
    dial = b.dataset.dial; R.fresh = false; setProbe(); record(); draw();
  }));
  $("unprobe").addEventListener("click", () => { probe = { red: null, black: null }; setProbe(); draw(); });
  function renderMeter() {
    const m = reading(), n = (k) => probe[k] ? name(probe[k]) : "未接続";
    $("lcd").textContent = m.text; $("unit").textContent = m.unit;
    $("leads").textContent = `赤: ${n("red")}　黒: ${n("black")}\n${m.note}`;
    document.querySelectorAll("[data-dial]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.dial === dial));
    $("unprobe").disabled = !probe.red && !probe.black;
  }

  /* ---- 説明 ---- */
  /* 第1部・第2部の同じ回路と、ブログの解説記事への案内 */
  function related() {
    const art = window.RelayLinks.forLesson(Q.from);
    return `<p class="read">図で練習: <a href="index.html?lesson=${Q.from}">${Q.back}</a></p>` + (art ? `<p class="read">解説記事: <a href="${art.url}" target="_blank" rel="noopener">${art.title}</a></p>` : "");
  }
  function renderText(top) {
    if (R) return renderRepair(top);
    let h = "";
    if (result) {
      h += `<div id="result"><h3>結線の結果</h3><ul class="checks">` + result.checks.map((c) =>
        `<li class="${c.ok === null ? "wait" : c.ok ? "" : "ng"}"><span>${c.ok === null ? "―" : c.ok ? "✓" : "×"}</span><span>${c.text}</span>${c.why ? `<span class="why">${c.why}</span>` : ""}</li>`).join("") + "</ul>";
      const li = (w) => `<li>${name(w.a)} ― ${name(w.b)}</li>`;
      if (result.ok && !result.miss.length && !result.extra.length) h += '<p class="result">動作も端子番号も、図のとおりです。</p>';
      else {
        if (result.ok) h += '<p class="result">動作は合格ですが、図の端子番号と違う所があります。図と盤が食い違うと、次に点検する人が迷います。</p>';
        if (result.miss.length) h += `<p>図にあって、盤でつながっていない所</p><ul class="steps">${result.miss.map(li).join("")}</ul>`;
        if (result.extra.length) h += `<p>図にない線</p><ul class="steps">${result.extra.map(li).join("")}</ul>`;
      }
      h += "</div>";
    }
    h += `<h2>${Q.title}</h2><p>上の図のとおりに、右の盤へ線をつなぎます。</p><ol class="steps">${Q.guide}</ol><p class="point">${Q.point}</p>
      <h3>使う機器</h3><dl class="roles">${Q.roles.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>${Q.more}${related()}`;
    $("text").innerHTML = h; $("text").scrollTop = 0;
  }

  /* ---- 描く ---- */
  const vClass = (t) => {
    if (!sim.power || !(t in sim.V)) return "";
    if (!byVolt()) return "";
    const v = sim.V[t]; return v > 180 ? " vr" : v < 20 ? " vs" : " vm";
  };
  const poly = (pts, c, extra) => `<polyline class="${c}" points="${pts.map((q) => q.map((n) => +n.toFixed(1)).join()).join(" ")}" ${extra || ""}/>`;
  const hotSet = () => new Set(hover.length && !armed ? hover : pin);
  /* 線の色は線番ごとに決め、図と盤で同じ色を使う */
  const hue = (w) => (line(w.a) || line(w.b) || { color: "#6b5a4a" }).color;
  const paint = (w) => byVolt() ? "" : `style="stroke:${hue(w)}"`;
  const byVolt = () => $("showV").checked;
  $("showV").addEventListener("change", () => { $("legend").hidden = !byVolt(); draw(); });
  function drawFig(hot) {
    let h = "";
    [["R", F.RAIL_R, "F1"], ["S", F.RAIL_S, "F2"]].forEach(([n, y, f]) => {
      h += `<g class="sym">${F.ln(24, y, 82, y)}<rect x="82" y="${y - 6}" width="30" height="12" fill="${sim.fuse[f] ? "#fff" : "#fbe9e8"}"/>${sim.fuse[f] ? F.ln(82, y, 128, y) : F.ln(112, y, 128, y)}</g>`;
      if (hot.has(n)) h += `<line class="hotline" x1="112" x2="${Q.rail}" y1="${y}" y2="${y}"/>`;
      h += `<line class="rail${vClass(n)}" ${paint({ a: n, b: n })} x1="128" x2="${Q.rail}" y1="${y}" y2="${y}"/><text class="tno" x="90" y="${y - 11}">${f}</text><text class="name" x="10" y="${y + 5}">${n}</text>`;
    });
    routes.forEach((r) => {
      const w = FIG.wires.find((q) => q.id === r.id), done = isDone(w);
      if (hot.has(w.a) && hot.has(w.b)) h += poly(r.pts, "hotline");
      h += poly(r.pts, "fw" + (done ? " done" + vClass(w.a) : ""), paint(w)) + poly(r.pts, "whit", `data-w="${r.id}"`);
    });
    Q.lines.forEach(([n, , color, x, y]) => { if (x) h += `<text class="lineno" x="${x}" y="${y}" fill="${color}">${n}</text>`; });
    dots.forEach(([x, y]) => { h += `<circle class="dot" cx="${x}" cy="${y}" r="3.4"/>`; });
    FIG.parts.forEach((p) => {
      const x = F.cx(p.c), y = F.cy(p.r), bs = p.dev.startsWith("BS");
      h += `<g transform="translate(${x} ${y})" data-p="${p.id}" ${bs ? `data-bs="${p.dev}"` : ""} style="cursor:pointer"><rect x="-32" y="-26" width="78" height="52" fill="transparent"/>${F.symbol(p, { closed: sim.shown(p), on: p.kind === "load" && sim.loadVolt(p) > 60 })}` +
        `<text class="name" x="${p.kind === "load" ? 20 : 16}" y="${p.kind === "load" ? -4 : 6}">${label(p)}</text><text class="tno" x="7" y="-19">${no(p.id + ".t")}</text><text class="tno" x="7" y="27">${no(p.id + ".b")}</text></g>`;
      ["t", "b"].forEach((e) => {
        const t = p.id + "." + e, o = F.termPos(FIG, t);
        if (hot.has(t)) h += `<circle class="halo" cx="${o.x}" cy="${o.y}" r="12"/>`;
        h += `<circle class="term${vClass(t)}${hot.has(t) ? " hot" : ""}" cx="${o.x}" cy="${o.y}" r="4.6"/>`;
      });
    });
    fig.innerHTML = h;
  }
  function drawPanel(hot) {
    /* 結線の途中でも、マウスの下の端子を案内する */
    const guide = hover.length ? hover : armed ? [armed] : pin;
    const mates = guide.length === 1 ? view.partners(guide[0]) : [];
    const hotDev = (dev) => devTerms(dev).some((t) => hot.has(t));
    let h = view.frame() + view.devices({
      power: sim.power, fuse: sim.fuse, on: (d) => sim.isOn(d), pressed: (d) => !!sim.input[d], hot: hotDev, guide,
      shown: (id) => sim.shown(PARTS.find((p) => p.id === id))
    });
    /* 引き込み線。遮断器を切っても一次側には電圧がある */
    view.IN.forEach((x, i) => { h += `<path class="pw ${i ? "vs" : "vr"}" d="M${x} 4V98"/>`; });
    h += `<text class="pl" x="${view.IN[0] - 6}" y="74" text-anchor="end" style="font-size:11px">単相200V</text>`;
    const all = LOCKED.concat(Q.door, wires), focus = wires.concat(Q.door).filter((w) => w.id === sel || (hot.has(w.a) && hot.has(w.b) && hot.size < 4)).map((w) => w.id);
    const list = V.route(TERM, all, view.geo).map((r) => ({ r, w: all.find((q) => q.id === r.id) }));
    list.sort((x, y) => focus.includes(x.w.id) - focus.includes(y.w.id)).forEach(({ r, w }) => {
      const lock = w.id[0] === "k", door = w.id[0] === "d", node = w.id === "k1" ? "R0" : w.id === "k2" ? "S0" : w.a, on = focus.includes(w.id);
      h += poly(r.pts, "back") + poly(r.pts, `pw${lock ? " lock" : door ? " door" : ""}${on ? " sel" : focus.length ? " off" : ""}${vClass(node)}`, lock ? "" : paint(w));
    });
    const tag = (t, s) => {
      const o = TERM[t], up = o.h < o.y;
      if (o.sock) return `<text class="no inv" text-anchor="end" x="${o.x - 8}" y="${o.y - 23}">${s}</text>`;
      if (o.box) return "";
      return `<text class="no" x="${o.x + 12}" y="${o.y + (up ? 12 : -3)}">${s}</text>`;
    };
    (R ? [] : ["brk1", "brk2", "R0", "S0"]).forEach((t) => { const o = TERM[t]; h += `<circle class="term" cx="${o.x}" cy="${o.y}" r="7" style="fill:#d5ddd9"/>`; });
    view.IN.forEach((x) => { h += `<circle class="term" cx="${x}" cy="98" r="7" style="fill:#d5ddd9"/>`; });
    TERMS.forEach((t) => {
      const o = TERM[t], on = hot.has(t);
      if (on) h += `<circle class="halo" cx="${o.x}" cy="${o.y}" r="${o.sock ? 23 : o.box ? 16 : 19}"/>`;
      if (mates.includes(t)) h += `<circle class="mate" cx="${o.x}" cy="${o.y}" r="${o.sock ? 17 : 14}"/>`;
      h += `<g style="cursor:${sim.power || !free(t) ? "default" : "crosshair"}"><circle cx="${o.x}" cy="${o.y}" r="15" fill="transparent"/><circle class="term${vClass(t)}${on ? " hot" : ""}${armed === t ? " armed" : ""}" cx="${o.x}" cy="${o.y}" r="${o.sock ? 12.5 : o.box ? 9.5 : 8}"/>` +
        (on || armed === t ? "" : o.sock ? V.slot(o.x, o.y) : o.box ? V.slot(o.x, o.y, 0.75) : `<path d="M${o.x - 4} ${o.y}h8M${o.x} ${o.y - 4}v8" stroke="#51615b" stroke-width="1.4"/>`) + "</g>" + (/^([RS]0|brk\d)$/.test(t) ? "" : tag(t, no(t) || t));
    });
    if (armed && mouse) h += `<line class="rubber" pointer-events="none" x1="${TERM[armed].x}" y1="${TERM[armed].y}" x2="${mouse.x}" y2="${mouse.y}"/>`;
    /* テスターの棒。端子の番号に重ならないよう斜めに描く */
    if (R) ["red", "black"].forEach((k) => {
      if (!probe[k]) return;
      const o = TERM[probe[k]], s = k === "red" ? 1 : -1, col = k === "red" ? "#cf2a27" : "#17201d";
      const side = /^tb.*\.i$/.test(probe[k]) ? -1 : /^tb.*\.o$/.test(probe[k]) ? 1 : 0, lean = side ? side * (k === "red" ? 40 : 75) : s * 32;
      h += `<g class="probe2" transform="translate(${o.x} ${o.y}) rotate(${lean})"><path d="M0 0V-18" stroke="#fff" stroke-width="5"/><path d="M0 0V-18" stroke="#6d7a75" stroke-width="3"/><rect x="-6" y="-58" width="12" height="41" rx="3" fill="${col}" stroke="#fff" stroke-width="1.4"/><rect x="-8" y="-22" width="16" height="5" fill="${col}" stroke="#fff" stroke-width=".8"/></g>`;
    });
    panel.innerHTML = h;
  }
  function draw() {
    const hot = hotSet();
    if (armed) hot.add(armed);
    drawFig(hot); drawPanel(hot);
    if (R) renderMeter();
    if (Q.pump) {
      $("trip").textContent = over ? "過負荷を除去" : "過負荷にする";
      $("pump").innerHTML = `ポンプ <b>${sim.isOn(Q.pump) ? "運転中" : "停止"}</b>`; $("pump").classList.toggle("on", sim.isOn(Q.pump));
    }
    const b = $("power"); b.textContent = sim.power ? "電源を切る" : "電源を入れる"; b.setAttribute("aria-pressed", sim.power);
    $("fuse").hidden = sim.fuse.F1; $("hint").hidden = !!R || !sim.fuse.F1; $("undo").disabled = !past.length; $("del").disabled = !sel; $("clear").disabled = !wires.length;
  }

  let first = new URLSearchParams(location.search).get("lesson");
  if (!LESSONS.some((q) => q.id === first)) try { first = localStorage.getItem("relay-panel-last"); } catch (e) { /* 最初の課題から始める */ }
  open(first);
  let last = performance.now(), drawn = 0;
  setInterval(() => {
    const now = performance.now(), dt = Math.min(100, now - last); last = now;
    const ch = sim.step(dt); watch();
    if (ch && now - drawn > (warned === "chat" ? 500 : 0)) { drawn = now; draw(); }
  }, 20);

  window.__panel = { get wires() { return wires; }, get sim() { return sim; }, get TERM() { return TERM; }, get geo() { return view.geo; }, get R() { return R; }, start: startFault }; // 動作試験用
})();
