(function () {
  "use strict";

  var N_QUESTIONS = 10;
  var STORE_KEY = "spanish-listening-test-v1";
  // segment boundaries in data/sentences.js already sit in silence
  var PAD_BEFORE = 0, PAD_AFTER = 0.05;
  var NUMS = { "1": "una", "5": "cinco", "6": "seis", "7": "siete", "8": "ocho", "9": "nueve" };

  var RUBRIC = {
    lis: {
      title: "듣기와 내용 이해",
      levels: [
        [5, "제시된 스페인어 문장의 전체 의미와 주요 내용을 정확하게 파악한다."],
        [4, "문장의 의미를 대체로 파악하였으나 일부 내용에 오류가 있다."],
        [3, "문장의 일부 내용만 파악한다."],
        [2, "단어 또는 부분적인 내용만 파악한다."],
        [1, "듣고 의미를 거의 파악하지 못한다."],
        [0, "응답하지 않거나 전혀 파악하지 못한다."]
      ]
    },
    tr: {
      title: "한국어 번역",
      levels: [
        [5, "들은 스페인어 문장의 의미를 정확하고 자연스러운 한국어로 번역한다."],
        [4, "전체적인 의미는 정확하나 일부 표현에 오류가 있다."],
        [3, "주요 의미는 전달되나 일부 내용이 누락 되거나 오류가 있다."],
        [2, "일부 단어나 구의 의미만 번역한다."],
        [1, "번역 내용이 문장의 의미와 대부분 일치하지 않는다."],
        [0, "번역하지 않았거나 의미 전달이 전혀 되지 않는다."]
      ]
    }
  };

  var POOL = window.SENTENCES || [];
  var byId = {};
  POOL.forEach(function (s) { byId[s.id] = s; });

  var $ = function (id) { return document.getElementById(id); };
  var state = null;

  /* ---------- storage ---------- */
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {} }
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (s && s.items && s.items.every(function (it) { return byId[it.id]; })) return s;
    } catch (e) {}
    return null;
  }

  /* ---------- helpers ---------- */
  function esc(t) {
    return String(t).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function show(name) {
    ["start", "test", "grade"].forEach(function (n) { $("screen-" + n).hidden = n !== name; });
    window.scrollTo(0, 0);
  }

  /* pick N sentences, spreading them across as many audio clips as possible */
  function pickSentences(lessons) {
    var groups = {};
    shuffle(POOL.filter(function (s) { return lessons.indexOf(String(s.lesson)) >= 0; }))
      .forEach(function (s) { (groups[s.file] = groups[s.file] || []).push(s); });
    var files = shuffle(Object.keys(groups));
    var out = [];
    while (out.length < N_QUESTIONS) {
      var added = false;
      for (var i = 0; i < files.length && out.length < N_QUESTIONS; i++) {
        var g = groups[files[i]];
        if (g.length) { out.push(g.shift()); added = true; }
      }
      if (!added) break;
    }
    return shuffle(out);
  }

  /* ---------- audio ---------- */
  var audios = {};
  var playing = null;
  function getAudio(file) {
    if (!audios[file]) {
      var a = new Audio("audio/" + file);
      a.preload = "auto";
      audios[file] = a;
    }
    return audios[file];
  }
  function stopAudio() {
    if (playing) {
      var p = playing;
      playing = null;
      p.audio.pause();
      clearInterval(p.timer);
      p.audio.removeEventListener("timeupdate", p.check);
      if (p.onEnd) p.onEnd();
    }
  }
  function playSegment(s, onEnd) {
    stopAudio();
    var a = getAudio(s.file);
    var p = { audio: a, timer: 0, check: null, onEnd: onEnd };
    playing = p;
    // interval + timeupdate (not requestAnimationFrame) so the stop still fires in a background tab
    p.check = function () {
      if (playing !== p) return;
      if (a.currentTime >= s.end + PAD_AFTER || a.ended) stopAudio();
    };
    function start() {
      if (playing !== p) return;
      a.currentTime = Math.max(0, s.start - PAD_BEFORE);
      var pr = a.play();
      if (pr && pr.catch) pr.catch(function () { if (playing === p) stopAudio(); });
      a.addEventListener("timeupdate", p.check);
      p.timer = setInterval(p.check, 20);
    }
    if (a.readyState >= 1) start();
    else a.addEventListener("loadedmetadata", start, { once: true });
  }

  /* ---------- rubric table ---------- */
  function rubricTable() {
    var h = '<table class="rubric"><thead><tr><th>평가 요소</th><th>채점 기준</th><th>배점</th></tr></thead><tbody>';
    ["lis", "tr"].forEach(function (k) {
      RUBRIC[k].levels.forEach(function (lv, i) {
        h += "<tr>";
        if (i === 0) h += '<td class="cat" rowspan="6">' + RUBRIC[k].title + "</td>";
        h += "<td>" + lv[1] + '</td><td class="pt">' + lv[0] + "</td></tr>";
      });
    });
    h += '</tbody></table><p class="hint">10점 만점 × 10문장 (총 100점 만점 × 0.5 = 50점)</p>';
    return h;
  }

  /* ---------- test screen ---------- */
  function startTest() {
    var lessons = Array.prototype.map.call(
      document.querySelectorAll('input[name=lesson]:checked'), function (c) { return c.value; });
    if (!lessons.length) { $("start-msg").textContent = "출제 범위를 하나 이상 선택하세요."; return; }
    var picked = pickSentences(lessons);
    if (picked.length < N_QUESTIONS) {
      $("start-msg").textContent = "선택한 범위의 문장이 " + picked.length + "개뿐입니다. 범위를 넓혀 주세요.";
      return;
    }
    state = {
      name: $("in-name").value.trim(),
      plays: parseInt($("in-plays").value, 10),
      phase: "test",
      cur: 0,
      startedAt: new Date().toISOString(),
      items: picked.map(function (s) { return { id: s.id, es: "", ko: "", used: 0, lis: null, tr: null }; })
    };
    save();
    renderTest();
  }

  function storeAnswer() {
    if (!state || state.phase !== "test") return;
    var it = state.items[state.cur];
    it.es = $("in-es").value;
    it.ko = $("in-ko").value;
    save();
  }

  function renderTest() {
    show("test");
    stopAudio();
    var it = state.items[state.cur];
    $("q-num").textContent = "문항 " + (state.cur + 1) + " / " + state.items.length;
    $("in-es").value = it.es;
    $("in-ko").value = it.ko;
    var dots = "";
    state.items.forEach(function (x, i) {
      var cls = (i === state.cur ? "cur " : "") + (x.es.trim() || x.ko.trim() ? "done" : "");
      dots += '<button type="button" class="' + cls + '" data-i="' + i + '">' + (i + 1) + "</button>";
    });
    $("q-dots").innerHTML = dots;
    $("btn-prev").disabled = state.cur === 0;
    var last = state.cur === state.items.length - 1;
    $("btn-next").textContent = last ? "제출" : "다음 →";
    updatePlayButton();
    getAudio(byId[it.id].file); // warm up
  }

  function playsLeft(it) { return state.plays === 0 ? Infinity : state.plays - it.used; }

  function updatePlayButton() {
    var it = state.items[state.cur];
    var left = playsLeft(it);
    var btn = $("btn-play");
    var isPlaying = playing && btn.classList.contains("playing");
    btn.disabled = !isPlaying && left <= 0;
    $("plays-left").textContent = state.plays === 0 ? "재생 횟수 제한 없음"
      : "남은 재생 횟수: " + Math.max(0, left) + " / " + state.plays;
  }

  function onPlay() {
    var it = state.items[state.cur];
    var btn = $("btn-play");
    if (btn.classList.contains("playing")) return;
    if (playsLeft(it) <= 0) return;
    it.used++;
    save();
    btn.classList.add("playing");
    btn.textContent = "■ 재생 중";
    updatePlayButton();
    playSegment(byId[it.id], function () {
      btn.classList.remove("playing");
      btn.textContent = "▶ 듣기";
      updatePlayButton();
    });
  }

  function go(i) {
    storeAnswer();
    if (i < 0 || i >= state.items.length) return;
    state.cur = i;
    save();
    renderTest();
  }

  function submit() {
    storeAnswer();
    var blank = state.items.filter(function (x) { return !x.es.trim() && !x.ko.trim(); }).length;
    var msg = blank ? "답을 쓰지 않은 문항이 " + blank + "개 있습니다. 제출할까요?" : "제출하면 답안을 고칠 수 없습니다. 제출할까요?";
    if (!confirm(msg)) return;
    stopAudio();
    state.phase = "grade";
    state.submittedAt = new Date().toISOString();
    state.items.forEach(function (it) {
      var s = byId[it.id];
      if (it.lis === null) it.lis = suggestListening(it, s);
      if (it.tr === null && !it.ko.trim()) it.tr = 0;
    });
    save();
    renderGrade();
  }

  /* ---------- dictation comparison ---------- */
  function norm(w) {
    var n = w.toLowerCase().replace(/ñ/g, "\u0001").normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/\u0001/g, "ñ").replace(/[^a-z0-9ñ]/g, "");
    return NUMS[n] || n;
  }
  function tokens(t) {
    return t.split(/\s+/).map(function (w) { return { raw: w, n: norm(w) }; })
      .filter(function (w) { return w.n; });
  }
  function diffWords(ref, hyp) {
    var R = tokens(ref), H = tokens(hyp), n = R.length, m = H.length;
    var dp = [];
    for (var i = 0; i <= n; i++) { dp.push(new Array(m + 1).fill(0)); }
    for (i = n - 1; i >= 0; i--)
      for (var j = m - 1; j >= 0; j--)
        dp[i][j] = R[i].n === H[j].n ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    var ops = []; i = 0; j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && R[i].n === H[j].n) { ops.push(["hit", R[i].raw]); i++; j++; }
      else if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) { ops.push(["extra", H[j].raw]); j++; }
      else { ops.push(["miss", R[i].raw]); i++; }
    }
    var lcs = dp[0][0];
    return { ops: ops, f1: n + m ? (2 * lcs) / (n + m) : 0, hyp: m };
  }
  function suggestListening(it, s) {
    if (!it.es.trim()) return it.ko.trim() ? null : 0;
    var f = diffWords(s.es, it.es).f1;
    return f >= 0.95 ? 5 : f >= 0.8 ? 4 : f >= 0.6 ? 3 : f >= 0.35 ? 2 : f > 0 ? 1 : 0;
  }

  /* ---------- grade screen ---------- */
  function renderGrade() {
    show("grade");
    var h = "";
    state.items.forEach(function (it, idx) {
      var s = byId[it.id];
      var d = it.es.trim() ? diffWords(s.es, it.es) : null;
      var diffHtml = d ? d.ops.map(function (o) {
        return '<span class="' + o[0] + '">' + esc(o[1]) + "</span>";
      }).join(" ") + '<span class="acc">일치율 ' + Math.round(d.f1 * 100) + "%</span>"
        : '<span class="empty">(받아쓰기 없음)</span>';
      var sug = suggestListening(it, s);
      h += '<div class="card g-item" data-i="' + idx + '">';
      h += "<h3>" + (idx + 1) + '. <button type="button" class="ghost mini" data-replay="' + idx + '">▶ 다시 듣기</button>' +
           '<span class="pts" id="pts-' + idx + '"></span></h3>';
      h += '<div class="cmp">';
      h += '<div class="k">원문</div><div class="es" lang="es">' + esc(s.es) + "</div>";
      h += '<div class="k">받아쓰기</div><div class="diff" lang="es">' + diffHtml + "</div>";
      h += '<div class="k">모범 번역</div><div>' + esc(s.ko) + "</div>";
      h += '<div class="k">내 번역</div><div>' + (it.ko.trim() ? esc(it.ko) : '<span class="empty">(번역 없음)</span>') + "</div>";
      h += "</div>";
      ["lis", "tr"].forEach(function (k) {
        var r = RUBRIC[k];
        h += '<div class="crit"><div class="crit-title">' + r.title;
        if (k === "lis" && sug !== null) h += ' <span class="suggest">(받아쓰기 기준 제안: ' + sug + "점)</span>";
        h += '</div><div class="opts">';
        r.levels.forEach(function (lv) {
          var on = it[k] === lv[0];
          h += '<label class="' + (on ? "on" : "") + '"><input type="radio" name="' + k + "-" + idx + '" value="' + lv[0] + '"' +
               (on ? " checked" : "") + ' data-k="' + k + '" data-i="' + idx + '"><span class="p">' + lv[0] +
               "</span><span>" + lv[1] + "</span></label>";
        });
        h += "</div></div>";
      });
      h += "</div>";
    });
    $("grade-list").innerHTML = h;
    updateScore();
  }

  function updateScore() {
    var lis = 0, tr = 0, missing = 0;
    state.items.forEach(function (it, i) {
      if (it.lis === null) missing++; else lis += it.lis;
      if (it.tr === null) missing++; else tr += it.tr;
      var p = $("pts-" + i);
      if (p) p.textContent = (it.lis === null || it.tr === null) ? "채점 중"
        : (it.lis + it.tr) + " / 10점";
    });
    var raw = lis + tr;
    var who = state.name ? esc(state.name) + " · " : "";
    $("score-bar").innerHTML =
      '<div><span class="lbl">' + who + "최종 점수</span><span class=\"big\">" + (raw * 0.5).toFixed(1).replace(/\.0$/, "") + " / 50</span></div>" +
      '<div><span class="lbl">원점수</span>' + raw + " / 100</div>" +
      '<div><span class="lbl">듣기 이해</span>' + lis + " / 50</div>" +
      '<div><span class="lbl">번역</span>' + tr + " / 50</div>" +
      (missing ? '<div class="warn">채점하지 않은 항목 ' + missing + "개</div>" : "");
  }

  /* ---------- wiring ---------- */
  $("rubric-table").innerHTML = rubricTable();
  $("btn-start").addEventListener("click", function () {
    if (state && state.phase === "test" && !confirm("진행 중인 시험이 있습니다. 새로 시작할까요?")) return;
    startTest();
  });
  $("btn-resume").addEventListener("click", function () {
    if (state.phase === "grade") renderGrade(); else renderTest();
  });
  $("btn-play").addEventListener("click", onPlay);
  $("btn-prev").addEventListener("click", function () { go(state.cur - 1); });
  $("btn-next").addEventListener("click", function () {
    if (state.cur === state.items.length - 1) submit(); else go(state.cur + 1);
  });
  $("q-dots").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-i]");
    if (b) go(parseInt(b.dataset.i, 10));
  });
  ["in-es", "in-ko"].forEach(function (id) { $(id).addEventListener("input", storeAnswer); });

  var lastFocus = $("in-es");
  $("in-es").addEventListener("focus", function () { lastFocus = $("in-es"); });
  document.querySelector(".accent-keys").addEventListener("mousedown", function (e) { e.preventDefault(); });
  document.querySelector(".accent-keys").addEventListener("click", function (e) {
    if (e.target.tagName !== "BUTTON") return;
    var ta = lastFocus, ch = e.target.textContent;
    var a = ta.selectionStart, b = ta.selectionEnd;
    ta.value = ta.value.slice(0, a) + ch + ta.value.slice(b);
    ta.selectionStart = ta.selectionEnd = a + ch.length;
    ta.focus();
    storeAnswer();
  });

  $("grade-list").addEventListener("change", function (e) {
    var t = e.target;
    if (t.type !== "radio") return;
    var it = state.items[parseInt(t.dataset.i, 10)];
    it[t.dataset.k] = parseInt(t.value, 10);
    save();
    t.closest(".opts").querySelectorAll("label").forEach(function (l) {
      l.classList.toggle("on", l.contains(t));
    });
    updateScore();
  });
  $("grade-list").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-replay]");
    if (!b) return;
    var s = byId[state.items[parseInt(b.dataset.replay, 10)].id];
    b.textContent = "■ 재생 중";
    playSegment(s, function () { b.textContent = "▶ 다시 듣기"; });
  });
  $("btn-print").addEventListener("click", function () { window.print(); });
  $("btn-restart").addEventListener("click", function () {
    if (!confirm("현재 결과를 지우고 새 시험을 시작할까요?")) return;
    stopAudio();
    state = null;
    localStorage.removeItem(STORE_KEY);
    $("btn-resume").hidden = true;
    show("start");
  });

  state = load();
  if (state) {
    $("btn-resume").hidden = false;
    $("btn-resume").textContent = state.phase === "grade" ? "지난 결과 보기" : "이어서 하기";
    if (state.name) $("in-name").value = state.name;
  }
})();
