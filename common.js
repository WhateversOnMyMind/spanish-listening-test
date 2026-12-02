/* Shared by the test page (app.js) and the study page (study.js). */
window.SLT = (function () {
  "use strict";

  // segment boundaries in data/sentences.js already sit in silence
  var PAD_AFTER = 0.05;
  var NUMS = { "1": "una", "5": "cinco", "6": "seis", "7": "siete", "8": "ocho", "9": "nueve" };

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

  /* ---------- audio: play one sentence out of a longer track ---------- */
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
  // Servers without HTTP range support leave the track unseekable, so the clip would
  // start at 0 s. In that case load the whole file once as a blob (always seekable).
  function canSeek(a, t) {
    var r = a.seekable;
    return a._blob || (r.length > 0 && r.end(r.length - 1) >= t);
  }
  function loadAsBlob(a, file, then) {
    if (a._blob) { then(); return; }
    a._blob = true;
    fetch("audio/" + file).then(function (res) { return res.blob(); }).then(function (b) {
      a.addEventListener("loadedmetadata", then, { once: true });
      a.src = URL.createObjectURL(b);
      a.load();
    }).catch(then);
  }
  // stopAudio(true) = the clip finished on its own; onEnd gets that flag
  function stopAudio(finished) {
    if (playing) {
      var p = playing;
      playing = null;
      p.audio.pause();
      clearInterval(p.timer);
      p.audio.removeEventListener("timeupdate", p.check);
      if (p.onEnd) p.onEnd(finished === true);
    }
  }
  function playSegment(s, onEnd, rate) {
    stopAudio();
    var a = getAudio(s.file);
    var p = { audio: a, timer: 0, check: null, onEnd: onEnd };
    playing = p;
    // interval + timeupdate (not requestAnimationFrame) so the stop still fires in a background tab
    p.check = function () {
      if (playing !== p) return;
      if (a.currentTime >= s.end + PAD_AFTER || a.ended) stopAudio(true);
    };
    function start() {
      if (playing !== p) return;
      if (!canSeek(a, s.start)) { loadAsBlob(a, s.file, start); return; }
      a.currentTime = Math.max(0, s.start);
      a.playbackRate = rate || 1;
      var pr = a.play();
      if (pr && pr.catch) pr.catch(function () { if (playing === p) stopAudio(); });
      a.addEventListener("timeupdate", p.check);
      p.timer = setInterval(p.check, 20);
    }
    if (a.readyState >= 1) start();
    else a.addEventListener("loadedmetadata", start, { once: true });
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
  // word-level LCS diff: ops are ["hit"|"miss"|"extra", word]; f1 is the overlap score 0..1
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
    return { ops: ops, f1: n + m ? (2 * dp[0][0]) / (n + m) : 0 };
  }
  function diffHtml(d) {
    return d.ops.map(function (o) { return '<span class="' + o[0] + '">' + esc(o[1]) + "</span>"; }).join(" ") +
      '<span class="acc">일치율 ' + Math.round(d.f1 * 100) + "%</span>";
  }

  /* accent buttons that type into the last focused textarea */
  function wireAccentKeys(container, getTarget, onInput) {
    container.addEventListener("mousedown", function (e) { e.preventDefault(); });
    container.addEventListener("click", function (e) {
      if (e.target.tagName !== "BUTTON") return;
      var ta = getTarget(), ch = e.target.textContent;
      var a = ta.selectionStart, b = ta.selectionEnd;
      ta.value = ta.value.slice(0, a) + ch + ta.value.slice(b);
      ta.selectionStart = ta.selectionEnd = a + ch.length;
      ta.focus();
      if (onInput) onInput();
    });
  }

  return {
    esc: esc, shuffle: shuffle, getAudio: getAudio, playSegment: playSegment, stopAudio: stopAudio,
    isPlaying: function () { return !!playing; }, diffWords: diffWords, diffHtml: diffHtml,
    wireAccentKeys: wireAccentKeys
  };
})();
