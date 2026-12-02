(function () {
  "use strict";

  var STORE_KEY = "spanish-listening-study-v1";
  var GAP_REPEAT = 800, GAP_NEXT = 1500; // ms of silence in 연속 재생
  var POOL = window.SENTENCES || [];
  var byId = {};
  POOL.forEach(function (s) { byId[s.id] = s; });
  var esc = SLT.esc;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------- saved progress: stars + best dictation score per sentence ---------- */
  var store = { stars: {}, best: {}, rate: 1 };
  try {
    var saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (saved) { store.stars = saved.stars || {}; store.best = saved.best || {}; store.rate = saved.rate || 1; }
  } catch (e) {}
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {} }

  function trackLabel(file) {
    var m = /Leccion(\d+)_p(\d+)/.exec(file);
    return m ? "Lección " + m[1] + " · p." + m[2] : file;
  }
  function filtered() {
    var lessons = Array.prototype.map.call(
      document.querySelectorAll("input[name=lesson]:checked"), function (c) { return c.value; });
    var onlyStar = $("only-star").checked;
    return POOL.filter(function (s) {
      return lessons.indexOf(String(s.lesson)) >= 0 && (!onlyStar || store.stars[s.id]);
    });
  }
  function bestBadge(id) {
    var b = store.best[id];
    if (b === undefined) return "";
    var cls = b >= 0.95 ? "good" : b >= 0.6 ? "mid" : "low";
    return '<span class="best ' + cls + '" title="받아쓰기 최고 일치율">' + Math.round(b * 100) + "%</span>";
  }

  /* ---------- playback (shared by both tabs) ---------- */
  var seq = null;          // running 연속 재생: { list, i, rep, k }
  var activeBtn = null;    // the ▶ button whose clip is playing

  function setBtn(btn, isPlaying) {
    if (!btn) return;
    btn.classList.toggle("playing", isPlaying);
    btn.textContent = isPlaying ? "■" + (btn.dataset.long ? " 정지" : "") : "▶" + (btn.dataset.long ? " 듣기" : "");
  }
  function playOne(s, btn, onDone) {
    var prev = activeBtn;
    SLT.stopAudio();           // fires the previous clip's onEnd (resets its button)
    setBtn(prev, false);
    activeBtn = btn;
    setBtn(btn, true);
    SLT.playSegment(s, function (finished) {
      setBtn(btn, false);
      if (activeBtn === btn) activeBtn = null;
      if (onDone) onDone(finished);
    }, store.rate);
  }
  function toggleClip(s, btn) {
    if (btn.classList.contains("playing")) { stopSeq(); SLT.stopAudio(); return; }
    stopSeq();
    playOne(s, btn);
  }

  /* ---------- 문장 듣기 ---------- */
  function renderBrowse() {
    var list = filtered();
    if (!list.length) {
      $("browse-list").innerHTML = '<div class="card empty-note">선택한 범위에 문장이 없습니다.</div>';
      return;
    }
    var h = "", file = null;
    list.forEach(function (s) {
      if (s.file !== file) {
        if (file) h += "</div>";
        file = s.file;
        h += '<div class="card track"><h3 class="track-h">' + trackLabel(file) + "</h3>";
      }
      h += '<div class="row" data-id="' + s.id + '">' +
        '<button type="button" class="rplay" data-play="' + s.id + '" aria-label="재생">▶</button>' +
        '<div class="txt"><div class="es mask-es" lang="es">' + esc(s.es) + "</div>" +
        '<div class="ko mask-ko">' + esc(s.ko) + "</div></div>" +
        bestBadge(s.id) +
        '<button type="button" class="star' + (store.stars[s.id] ? " on" : "") + '" data-star="' + s.id +
        '" aria-label="어려운 문장 표시">' + (store.stars[s.id] ? "★" : "☆") + "</button></div>";
    });
    $("browse-list").innerHTML = h + "</div>";
    applyMasks();
  }
  function applyMasks() {
    var list = $("browse-list");
    list.classList.toggle("hide-es", !$("show-es").checked);
    list.classList.toggle("hide-ko", !$("show-ko").checked);
    list.querySelectorAll(".peek").forEach(function (el) { el.classList.remove("peek"); });
  }

  function startSeq() {
    var list = filtered();
    if (!list.length) return;
    seq = { list: list, i: 0, k: 0, rep: parseInt($("rep").value, 10), timer: 0 };
    $("btn-all").textContent = "■ 정지";
    stepSeq();
  }
  function stopSeq() {
    if (!seq) return;
    clearTimeout(seq.timer);
    seq = null;
    $("btn-all").textContent = "▶ 연속 재생";
    document.querySelectorAll(".row.now").forEach(function (r) { r.classList.remove("now"); });
  }
  function stepSeq() {
    var q = seq;
    if (!q) return;
    if (q.i >= q.list.length) { stopSeq(); return; }
    var s = q.list[q.i];
    document.querySelectorAll(".row.now").forEach(function (r) { r.classList.remove("now"); });
    var row = document.querySelector('.row[data-id="' + s.id + '"]');
    if (row) { row.classList.add("now"); row.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
    playOne(s, row && row.querySelector(".rplay"), function (finished) {
      if (seq !== q) return;
      if (!finished) { stopSeq(); return; }
      q.k++;
      var gap = GAP_REPEAT;
      if (q.k >= q.rep) { q.k = 0; q.i++; gap = GAP_NEXT; }
      q.timer = setTimeout(stepSeq, gap);
    });
  }

  $("browse-list").addEventListener("click", function (e) {
    var p = e.target.closest("[data-play]");
    if (p) { toggleClip(byId[p.dataset.play], p); return; }
    var st = e.target.closest("[data-star]");
    if (st) { toggleStar(st.dataset.star); return; }
    var m = e.target.closest(".es, .ko");
    if (m) m.classList.toggle("peek");
  });
  $("btn-all").addEventListener("click", function () {
    if (seq) { stopSeq(); SLT.stopAudio(); } else startSeq();
  });
  $("show-es").addEventListener("change", applyMasks);
  $("show-ko").addEventListener("change", applyMasks);

  function toggleStar(id) {
    if (store.stars[id]) delete store.stars[id]; else store.stars[id] = true;
    save();
    document.querySelectorAll('[data-star="' + id + '"]').forEach(function (b) {
      b.classList.toggle("on", !!store.stars[id]);
      b.textContent = store.stars[id] ? "★" : "☆";
    });
    if (drill.deck[drill.i] && drill.deck[drill.i].id === id) updateDrillStar();
  }

  /* ---------- 받아쓰기 연습 ---------- */
  var drill = { deck: [], i: 0, checked: false, session: { n: 0, sum: 0 } };

  function buildDeck() {
    var list = filtered().slice();
    if ($("d-shuffle").checked) SLT.shuffle(list);
    drill.deck = list;
    drill.i = 0;
  }
  function updateDrillStar() {
    var s = drill.deck[drill.i];
    var on = s && store.stars[s.id];
    $("d-star").textContent = on ? "★" : "☆";
    $("d-star").classList.toggle("on", !!on);
  }
  function renderDrill(autoplay) {
    SLT.stopAudio();
    var empty = !drill.deck.length;
    $("d-empty").hidden = !empty;
    $("d-body").hidden = empty;
    $("d-num").textContent = empty ? "" : "문장 " + (drill.i + 1) + " / " + drill.deck.length;
    if (empty) return;
    var s = drill.deck[drill.i];
    drill.checked = false;
    $("d-es").value = "";
    $("d-ko").value = "";
    $("d-result").hidden = true;
    $("d-check").hidden = false;
    $("d-next").hidden = true;
    $("d-prev").disabled = drill.i === 0;
    $("d-src").textContent = trackLabel(s.file);
    updateDrillStar();
    $("d-es").focus();
    if (autoplay && $("d-auto").checked) playOne(s, $("d-play"));
  }
  function checkDrill() {
    if (drill.checked) return;
    var s = drill.deck[drill.i];
    var es = $("d-es").value, ko = $("d-ko").value;
    var h = '<div class="cmp">';
    if (es.trim()) {
      var d = SLT.diffWords(s.es, es);
      h += '<div class="k">받아쓰기</div><div class="diff" lang="es">' + SLT.diffHtml(d) + "</div>";
      drill.session.n++;
      drill.session.sum += d.f1;
      if (store.best[s.id] === undefined || d.f1 > store.best[s.id]) { store.best[s.id] = d.f1; save(); }
    }
    h += '<div class="k">원문</div><div class="es" lang="es">' + esc(s.es) + "</div>";
    h += '<div class="k">모범 번역</div><div>' + esc(s.ko) + "</div>";
    if (ko.trim()) h += '<div class="k">내 번역</div><div>' + esc(ko) + "</div>";
    h += "</div>";
    $("d-result").innerHTML = h;
    $("d-result").hidden = false;
    $("d-check").hidden = true;
    $("d-next").hidden = false;
    $("d-next").textContent = drill.i === drill.deck.length - 1 ? "처음부터 다시" : "다음 →";
    drill.checked = true;
    updateStats();
    $("d-next").focus();
  }
  function nextDrill() {
    if (drill.i < drill.deck.length - 1) drill.i++;
    else buildDeck();
    renderDrill(true);
    refreshBadges();
  }
  function updateStats() {
    var n = drill.session.n;
    var bestN = Object.keys(store.best).length;
    $("d-stats").textContent = (n ? "이번 연습: " + n + "문장, 평균 일치율 " + Math.round(drill.session.sum / n * 100) + "% · " : "") +
      "받아쓰기 기록이 있는 문장: " + bestN + " / " + POOL.length;
  }
  function refreshBadges() { if (!$("tab-browse").hidden) renderBrowse(); }

  $("d-play").addEventListener("click", function () {
    var s = drill.deck[drill.i];
    if (s) toggleClip(s, $("d-play"));
  });
  $("d-star").addEventListener("click", function () {
    var s = drill.deck[drill.i];
    if (s) toggleStar(s.id);
  });
  $("d-check").addEventListener("click", checkDrill);
  $("d-next").addEventListener("click", nextDrill);
  $("d-prev").addEventListener("click", function () {
    if (drill.i > 0) { drill.i--; renderDrill(true); }
  });
  $("d-shuffle").addEventListener("change", function () { buildDeck(); renderDrill(false); });
  ["d-es", "d-ko"].forEach(function (id) {
    $(id).addEventListener("keydown", function (e) {
      if (e.key !== "Enter" || e.shiftKey || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      if (drill.checked) nextDrill(); else checkDrill();
    });
  });
  $("d-next").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); nextDrill(); }
  });
  var lastFocus = $("d-es");
  $("d-es").addEventListener("focus", function () { lastFocus = $("d-es"); });
  SLT.wireAccentKeys(document.querySelector("#tab-drill .accent-keys"), function () { return lastFocus; });

  /* ---------- shared controls ---------- */
  function onFilterChange() {
    stopSeq();
    SLT.stopAudio();
    renderBrowse();
    buildDeck();
    if (!$("tab-drill").hidden) renderDrill(false);
  }
  document.querySelectorAll("input[name=lesson]").forEach(function (c) { c.addEventListener("change", onFilterChange); });
  $("only-star").addEventListener("change", onFilterChange);

  function markRate() {
    document.querySelectorAll("#rate button").forEach(function (b) {
      b.classList.toggle("on", parseFloat(b.dataset.rate) === store.rate);
    });
  }
  $("rate").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-rate]");
    if (!b) return;
    store.rate = parseFloat(b.dataset.rate);
    save();
    markRate();
  });

  document.querySelector(".tabs").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-tab]");
    if (!b) return;
    stopSeq();
    SLT.stopAudio();
    document.querySelectorAll(".tabs button").forEach(function (x) { x.classList.toggle("on", x === b); });
    $("tab-browse").hidden = b.dataset.tab !== "browse";
    $("tab-drill").hidden = b.dataset.tab !== "drill";
    if (b.dataset.tab === "drill") renderDrill(false); else renderBrowse();
  });

  $("d-play").dataset.long = "1";
  markRate();
  renderBrowse();
  buildDeck();
  updateStats();
})();
