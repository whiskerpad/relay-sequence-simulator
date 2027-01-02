/* 第3部の課題。figure の部品 id と、盤の端子名（id.t / id.b）は共通。
   no=端子番号、lines=線番と色、door=結線済みの扉側の線、tb=端子台（id: つながる図の端子） */
(function (global) {
  "use strict";
  const fig = (parts, pairs) => ({
    parts: parts.map(([id, kind, dev, c, r, color]) => ({ id, kind, dev, c, r, color })),
    wires: pairs.map((s, i) => { const [a, b] = s.split(" "); return { id: "f" + i, a, b }; })
  });
  const spare = (list) => list.map(([id, kind, dev]) => ({ id, kind, dev }));
  const links = (list) => list.map((s, i) => { const [a, b] = s.split(" "); return { id: "c" + i, a, b }; });
  const ORANGE = "#e08600", GREEN = "#12884a", PURPLE = "#8a3fa0", BROWN = "#7a5230", TEAL = "#0797a3", PINK = "#d6418f";
  const COLORS = "<p>起動ボタンは赤、停止ボタンは緑にしています。盤によっては逆の配色もあるので、現場では色だけで判断せず、名板を見ます。</p>";

  const hold = {
    id: "hold", key: "relay-panel-trial", from: "b4", back: "第1部　課題4「自己保持」を図で組む", tab: "1　自己保持", title: "自己保持を盤で結線する", caption: "図3・1　自己保持回路", rail: 620, view: "0 22 640 562",
    fig: fig([["stop", "b", "BS1", 1, 0], ["start", "a", "BS2", 1, 1], ["coil", "load", "R1", 1, 3], ["hold", "a", "R1", 2, 1], ["x5", "a", "R1", 4, 1], ["x6", "load", "SL1", 4, 3, "red"]],
      ["R stop.t", "stop.b start.t", "start.b coil.t", "coil.b S", "stop.b hold.t", "hold.b start.b", "R x5.t", "x5.b x6.t", "x6.b S"]),
    spare: spare([["p3", "a", "R1"], ["p4", "a", "R1"], ["n1", "b", "R1"], ["n2", "b", "R1"], ["n3", "b", "R1"], ["n4", "b", "R1"], ["stopA", "a", "BS1"], ["startB", "b", "BS2"]]),
    /* リレーの中で、同じ極の a接点と b接点は共通端子でつながっている */
    inner: links(["hold.t n1.t", "x5.t n2.t", "p3.t n3.t", "p4.t n4.t"]), door: [], tb: {},
    no: {
      "coil.t": "13", "coil.b": "14", "hold.t": "9", "hold.b": "5", "n1.b": "1", "x5.t": "10", "x5.b": "6", "n2.b": "2", "p3.t": "11", "p3.b": "7", "n3.b": "3", "p4.t": "12", "p4.b": "8", "n4.b": "4",
      "stop.t": "11", "stop.b": "12", "stopA.t": "13", "stopA.b": "14", "start.t": "13", "start.b": "14", "startB.t": "11", "startB.b": "12", "x6.t": "X1", "x6.b": "X2"
    },
    lines: [["R", "R", "#cf2a27"], ["S", "S", "#1f5fae"], ["1", "stop.b", ORANGE, 300, 154], ["2", "start.b", GREEN, 273, 305], ["3", "x5.b", PURPLE, 543, 305]],
    steps: [["see", { R1: 0, SL1: 0 }, "はじめは切れている"], ["on", "BS2"], ["see", { R1: 1, SL1: 1 }, "BS2 を押すと入る"], ["off", "BS2"], ["see", { R1: 1, SL1: 1 }, "BS2 を離しても入ったまま"],
      ["on", "BS1"], ["see", { R1: 0, SL1: 0 }, "BS1 を押すと切れる"], ["off", "BS1"], ["see", { R1: 0, SL1: 0 }, "BS1 を離しても切れたまま"]],
    guide: `<li>図の線にマウスを当てると、盤のどの端子かが光ります。</li><li>盤の端子をクリックし、つなぐ先の端子をクリックします。</li><li>リレーの端子にマウスを当てると、カバーの図で役目と相手の端子が分かります。</li><li>電源を入れ、扉の BS2 と BS1 を押して動きを見ます。</li><li>「結線を確かめる」で合否を見ます。</li>`,
    point: "図では R1 のコイルと2つの接点が離れていますが、盤では1台のリレーの中にあります。接点は4組あり、9番と5番のように、共通端子とa接点の端子を組で使います。",
    roles: [["BS1", "停止ボタン。b接点 11-12 を使う"], ["BS2", "起動ボタン。a接点 13-14 を使う"], ["R1", "リレー。コイル 13-14、a接点 9-5 と 10-6"], ["SL1", "運転灯（赤）"], ["F1, F2", "ヒューズ。下の端子が図の R と S"]],
    more: "<h3>リレーの端子の並び</h3><p>b接点は1〜4番、a接点は5〜8番、共通は9〜12番、コイルは13番と14番です。14ピンのリレー用ソケットの並びに合わせたので、4番だけは左下にあります。</p>" + COLORS +
      "<p>BS と SL の端子番号は教材用です。扉の機器は、裏の端子と表の顔を並べて描いています。遮断器の上側は、切っていても電圧がかかっています。</p>"
  };

  const pump = {
    id: "pump", key: "relay-panel-pump", from: "b5", back: "第1部　課題5「ポンプの起動と停止」を図で組む", tab: "2　ポンプの起動と停止", title: "ポンプの起動と停止を盤で結線する", caption: "図3・2　ポンプの起動と停止", rail: 800, view: "0 22 820 562", trip: "THR1", pump: "MC1",
    fig: fig([["stop", "b", "BS1", 1, 0], ["start", "a", "BS2", 1, 1], ["thr", "b", "THR1", 1, 2], ["mc", "load", "MC1", 1, 3], ["hold", "a", "MC1", 2, 1],
      ["runC", "a", "MC1", 4, 1], ["run", "load", "SL1", 4, 3, "red"], ["offC", "b", "MC1", 5, 1], ["off", "load", "SL2", 5, 3, "green"], ["trpC", "a", "THR1", 6, 1], ["trp", "load", "SL3", 6, 3, "yellow"]],
      ["R stop.t", "stop.b hold.t", "stop.b start.t", "start.b thr.t", "hold.b start.b", "thr.b mc.t", "mc.b S", "R runC.t", "runC.b run.t", "run.b S", "R offC.t", "offC.b off.t", "off.b S", "R trpC.t", "trpC.b trp.t", "trp.b S"]),
    spare: spare([["sp", "b", "MC1"], ["stopA", "a", "BS1"], ["startB", "b", "BS2"]]),
    inner: links(["R", "1", "2", "4", "5", "6", "S"].map((n) => `tb${n}.i tb${n}.o`)),
    door: links(["tbR.o stop.t", "tb1.o stop.b", "stop.b start.t", "tb2.o start.b", "tb4.o run.t", "tb5.o off.t", "tb6.o trp.t", "tbS.o run.b", "run.b off.b", "off.b trp.b"]).map((w) => Object.assign(w, { id: "d" + w.id })),
    tb: { tbR: "R", tb1: "stop.b", tb2: "start.b", tb4: "runC.b", tb5: "offC.b", tb6: "trpC.b", tbS: "S" },
    no: {
      "stop.t": "11", "stop.b": "12", "stopA.t": "13", "stopA.b": "14", "start.t": "13", "start.b": "14", "startB.t": "11", "startB.b": "12", "thr.t": "95", "thr.b": "96", "trpC.t": "97", "trpC.b": "98",
      "mc.t": "A1", "mc.b": "A2", "hold.t": "13", "hold.b": "14", "runC.t": "43", "runC.b": "44", "sp.t": "21", "sp.b": "22", "offC.t": "31", "offC.b": "32", "run.t": "X1", "run.b": "X2", "off.t": "X1", "off.b": "X2", "trp.t": "X1", "trp.b": "X2"
    },
    lines: [["R", "R", "#cf2a27"], ["S", "S", "#1f5fae"], ["1", "stop.b", ORANGE, 300, 154], ["2", "start.b", GREEN, 300, 251], ["3", "thr.b", BROWN, 273, 357], ["4", "runC.b", PURPLE, 543, 305], ["5", "offC.b", TEAL, 633, 305], ["6", "trpC.b", PINK, 723, 305]],
    steps: [["see", { MC1: 0, SL1: 0, SL2: 1, SL3: 0 }, "はじめは停止灯だけがつく"], ["tap", "BS2"], ["see", { MC1: 1, SL1: 1, SL2: 0 }, "BS2 で運転し、離しても続く"], ["tap", "BS1"], ["see", { MC1: 0, SL2: 1 }, "BS1 で停止する"], ["tap", "BS2"], ["on", "THR1"],
      ["see", { MC1: 0, SL3: 1 }, "サーマルが動作すると止まり、故障灯がつく"], ["on", "BS2"], ["see", { MC1: 0 }, "サーマル動作中は起動できない"], ["off", "BS2"], ["off", "THR1"], ["see", { MC1: 0, SL3: 0 }, "リセットしても勝手に動き出さない"]],
    guide: `<li>扉の機器から端子台までは結線済みです。盤の中の13本をつなぎます。</li><li>図の線番と、端子台の番号は同じです。扉の機器につなぐ線は、同じ番号の端子台の左側につなぎます。</li><li>MC1 と THR1 の端子にマウスを当てると、役目と相手の端子が分かります。</li><li>電源を入れ、BS2 と BS1 を押します。</li><li>「過負荷にする」を押し、サーマルが動作したときの動きを見ます。戻すときは「過負荷を除去」を押してから、サーマルの青いリセットボタンを押します。</li><li>「結線を確かめる」で合否を見ます。</li>`,
    point: "扉は開け閉めするので、扉の機器への線は端子台でいったん受けます。現場では、線番を頼りに端子台で測れば、扉の裏まで行かずに BS や表示灯の状態を調べられます。",
    roles: [["BS1", "停止ボタン。b接点 11-12"], ["BS2", "起動ボタン。a接点 13-14"], ["MC1", "ポンプの電磁接触器。コイル A1-A2、a接点 13-14 と 43-44、b接点 31-32（21-22 は予備）"], ["THR1", "サーマル。b接点 95-96、a接点 97-98"], ["SL1", "運転灯（赤）"], ["SL2", "停止灯（緑）"], ["SL3", "故障灯（黄）"], ["端子台", "左が盤側、右が扉側"]],
    more: "<h3>電磁接触器の端子の並び</h3><p>コイルは上の左右、主接点は中央の上下、補助接点は左右の列です。補助接点は、列の外側の2つがa接点、内側の2つがb接点の組です。</p>" + COLORS + "<p>主接点とポンプへの配線は、この課題では扱いません。線番は教材用です。サーマルの端子の位置は、機種によって違います。</p>"
  };
  /* 課題3: 課題2の盤が結線済みの状態から始め、故障を1つ探す。測る→部品を選ぶ→修理する */
  const DOWN = "起動ボタンを押してもポンプが動かない。停止灯はついている。", DROP = "起動ボタンを押している間だけポンプが動き、離すと止まる。";
  const HINT_DOWN = ["まず THR1 の動作表示を見ます。「正常」なら、過負荷によるトリップではありません。",
    "電源を切り、端子台で測ります。R と1の間は扉の BS1、1と2の間は扉の BS2 です。BS2 は押している間だけ0 Ω になれば正常です。",
    "端子台で見て扉側が正常なら、残りは盤側です。THR1 の95番と96番、MC1 の A1 と A2 を測ります。"];
  const repair = Object.assign({}, pump, {
    id: "repair", layout: "pump", from: "f3", back: "第2部　課題4「起動ボタンを押しても動かない」を図で探す", tab: "3　故障を直す", title: "盤で故障を探して直す", caption: "図3・3　ポンプの起動と停止（課題2と同じ回路）", trip: "",
    wired: ["R tbR.i", "tbR.i runC.t", "runC.t offC.t", "R trpC.t", "S tbS.i", "S mc.b", "tb1.i hold.t", "tb2.i thr.t", "thr.t hold.b", "thr.b mc.t", "runC.b tb4.i", "offC.b tb5.i", "trpC.b tb6.i"],
    causes: {
      stop: { call: DOWN, hints: HINT_DOWN, side: "扉側", why: "BS1 のb接点（11-12）が接触不良でした。端子台の R と1の間には扉の BS1 しかないので、ここが OL なら、扉の裏を測らなくても扉側の故障と分かります。",
        proof: [["端子台 R ― 1", "0 Ω", "OL"], ["端子台 1 ― 2（BS2 を押す）", "0 Ω", "0 Ω"], ["THR1 95 ― 96", "0 Ω", "0 Ω"]] },
      thr: { call: DOWN, hints: HINT_DOWN, side: "盤側", why: "THR1 のb接点（95-96）が接触不良でした。動作表示が「正常」でも、接点だけが悪いことがあります。端子台で BS1 と BS2 の正常を確かめてあれば、扉側を調べる必要はありません。",
        proof: [["端子台 R ― 1", "0 Ω", "0 Ω"], ["端子台 1 ― 2（BS2 を押す）", "0 Ω", "0 Ω"], ["THR1 95 ― 96", "0 Ω", "OL"]] },
      hold: { call: DROP, side: "盤側", why: "MC1 の自己保持の接点（13-14）が接触不良でした。押している間は動くので、BS1、BS2、THR1、コイルは正常です。電線にも異常がなければ、残るのは13-14の接点です。この接点は電源を切ると開いているのが正常なので、13番と14番の間を測っても違いは出ません。出てくる約22 kΩ は、停止灯とコイルを回り込んだ別の道の値です。",
        hints: ["押している間は動くので、電気が通っている BS1、BS2、THR1、MC1 のコイルは正常です。", "ボタンを離したあとは、BS2 と並列につながる MC1 の13-14 が電気の通り道になります。", "電源を切り、13番と端子台の1、14番と端子台の2を測ります。どちらも0 Ω なら電線は正常で、残るのは接点です。"],
        proof: [["MC1 13 ― 端子台 1", "0 Ω", "0 Ω"], ["MC1 14 ― 端子台 2", "0 Ω", "0 Ω"], ["MC1 13 ― 14（電源を切った状態）", "約22 kΩ", "約22 kΩ"]] }
    },
    choices: [["扉側", [["stop", "BS1 のb接点 11-12"], ["start", "BS2 のa接点 13-14"]]], ["盤側", [["thr", "THR1 のb接点 95-96"], ["mc", "MC1 のコイル A1-A2"], ["hold", "MC1 の自己保持の接点 13-14"]]]]
  });
  global.PanelLessons = [hold, pump, repair];
})(window);
