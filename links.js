/* ブログ記事へのリンク。URL が空の間は画面に出ない。公開したら "" の中に https:// から貼る */
(function (global) {
  "use strict";
  const ARTICLE = {
    manual: { title: "取扱説明：ブログ元ビルメン係員の棚卸", url: "https://survivor2026fire.com/2026/12/30/relay-sequence-simulator-manual/" }, // 取説
    hold: { title: "自己保持回路の仕組み", url: "https://survivor2026fire.com/2026/12/30/self-hold-circuit/" },
    thermal: { title: "サーマルリレー95−96の導通の見方", url: "https://survivor2026fire.com/2026/12/30/thermal-relay-95-96/" },
    alarm: { title: "排水ポンプの満水警報回路", url: "https://survivor2026fire.com/2026/12/30/high-water-alarm-circuit/" },
    contact: { title: "a接点とb接点の違い", url: "https://survivor2026fire.com/2027/01/01/a-contact-b-contact/" },
    inter: { title: "インターロック回路の仕組み", url: "https://survivor2026fire.com/2027/01/01/interlock-circuit/" },
    yd: { title: "スターデルタ始動の制御回路", url: "https://survivor2026fire.com/2027/01/01/star-delta-starting/" },
    timer: { title: "タイマー回路の仕組み", url: "https://survivor2026fire.com/2027/01/01/timer-relay-circuit/" }
  };
  /* 課題の id → 記事 */
  const LESSON = {
    b2: "contact", b3: "contact",
    b6: "inter", f7: "inter", b7: "timer", b9: "yd", f10: "yd",
    b4: "hold", b5: "hold", f4: "hold",
    f2: "thermal", f3: "thermal",
    drain: "alarm", alarm1: "alarm", alarm2: "alarm", f11: "alarm", f8: "alarm", f9: "alarm"
  };
  /* 第1部・第2部の課題 → 第3部（盤で結線する）の課題 */
  const PANEL = {
    b4: { title: "この回路を盤で結線する", url: "panel.html?lesson=hold" },
    b5: { title: "この回路を盤で結線する", url: "panel.html?lesson=pump" },
    f3: { title: "盤の故障をテスターで探す", url: "panel.html?lesson=repair" },
    f4: { title: "盤の故障をテスターで探す", url: "panel.html?lesson=repair" }
  };
  const ok = (a) => (a && /^https:\/\//.test(a.url) ? a : null);
  global.RelayLinks = { manual: () => ok(ARTICLE.manual), forLesson: (id) => ok(ARTICLE[LESSON[id]]), toPanel: (id) => PANEL[id] || null, ARTICLE };
})(window);
