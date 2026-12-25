/* JSS Pad Kit v1 (Jakey Snakey Studios). Master copy: studio/jss-pad.js in the home repo; each game carries an identical copy.
   Drives every menu with a game controller: D-pad or left stick moves a glowing frame between the buttons you can see,
   A selects, B goes back, LB/RB switch tabs, left/right nudge sliders, the right stick scrolls. Xbox, PlayStation and MFi pads.
   Set window.JSS_PAD before this script (all optional):
     playing: () => true while the game itself reads the pad (menus are then left alone)
     back:    () => true if the game handled B itself (else the kit presses a visible Back/Close/Cancel/Resume button, then Escape)
     start:   () => {}  Start in a menu (default: same as B on a pause screen)
     anyA:    () => {}  A when the screen has no buttons (e.g. "click anywhere to continue")
     tabs:    () => [buttons] for LB/RB (default: the visible [role=tab] or .tab buttons)
     root:    () => element to search (default: document)
   JSSPAD.pad() -> the active Gamepad or null (always null in a #showcase attract demo, so game pad code that uses it stays out too).  JSSPAD.ps -> true for PlayStation glyphs.  JSSPAD.active -> a pad was used last. */
(function () {
  if (window.JSSPAD) return;
  // Showcase attract demos (#showcase) are bot-played inside the gallery's frame and must never react to the pad the gallery is using
  var DEMO = function () { return /showcase/.test(location.hash) };
  var C = window.JSS_PAD || {};
  var SEL = 'button, [role=button], [data-a], input[type=range], select, a[href].btn, .btn, .card[onclick], [data-pad]';
  var S = { prev: [], el: null, dir: '', rep: 0, last: 0, active: false, ps: false, ring: null, hint: null, used: 0 };
  var css = document.createElement('style');
  css.textContent = '#jssPadRing{position:fixed;z-index:2147483646;pointer-events:none;border:3px solid #fff;border-radius:10px;box-shadow:0 0 0 2px rgba(0,0,0,.55),0 0 18px 4px rgba(255,255,255,.55);transition:left .08s,top .08s,width .08s,height .08s;display:none}' +
    '#jssPadHint{position:fixed;z-index:2147483646;left:50%;bottom:max(10px,env(safe-area-inset-bottom));transform:translateX(-50%);display:none;gap:14px;padding:6px 14px;border-radius:999px;background:rgba(0,0,0,.62);color:#fff;font:600 13px/1.2 system-ui,sans-serif;pointer-events:none}' +
    '#jssPadHint span{display:flex;align-items:center;gap:6px}#jssPadHint i{font-style:normal;min-width:22px;height:22px;padding:0 5px;border-radius:11px;background:#fff;color:#000;display:inline-flex;align-items:center;justify-content:center;font-size:12px}';
  (document.head || document.documentElement).appendChild(css);
  /* Dead Aim 0.4.3 (Jacob: "I could not select anything with the controller on the menu"): the first connected pad was taken, so a lightgun
     receiver or other device in slot 0 hid the real controller. Prefer a standard-mapped pad, then the one used most recently */
  function pad() { var ps = navigator.getGamepads ? navigator.getGamepads() : [], best = null;
    for (var i = 0; i < ps.length; i++) { var p = ps[i]; if (!p || !p.connected) continue; var sp = p.mapping === 'standard', sb = best && best.mapping === 'standard';
      if (!best || (sp && !sb) || (sp === sb && p.timestamp > best.timestamp)) best = p }
    return best }
  function vis(e) {
    if (!e || e.disabled || e.offsetParent === null && getComputedStyle(e).position !== 'fixed') return false;
    var r = e.getBoundingClientRect(); if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return false;
    var cs = getComputedStyle(e); if (cs.visibility === 'hidden' || +cs.opacity === 0 || cs.pointerEvents === 'none') return false;
    // only what is really on top: the middle of the button must hit-test to it (skips buttons under an overlay)
    var x = Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), y = Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2));
    var h = document.elementFromPoint(x, y); return !!h && (h === e || e.contains(h) || h.contains(e) || (S.ring && h === S.ring));
  }
  function items() {
    var root = (C.root && C.root()) || document, out = [], all = root.querySelectorAll(SEL);
    for (var i = 0; i < all.length; i++) { var e = all[i]; if (e.closest('#jssPadHint')) continue; if (e.tagName === 'DIV' && e.matches('.btn') && !e.onclick && !e.getAttribute('role') && !e.dataset.a && !e.dataset.pad && e.querySelector('button')) continue; if (vis(e) && !out.some(function (o) { return o.contains(e) })) out.push(e) }
    return out;
  }
  function ring() {
    if (!S.ring) { S.ring = document.createElement('div'); S.ring.id = 'jssPadRing'; document.body.appendChild(S.ring) }
    var e = S.el; if (!e || !S.active || !document.contains(e)) { S.ring.style.display = 'none'; return }
    var r = e.getBoundingClientRect(); S.ring.style.display = 'block'; S.ring.style.left = (r.left - 5) + 'px'; S.ring.style.top = (r.top - 5) + 'px'; S.ring.style.width = (r.width + 10) + 'px'; S.ring.style.height = (r.height + 10) + 'px';
  }
  function hint(on) {
    if (!S.hint) { S.hint = document.createElement('div'); S.hint.id = 'jssPadHint'; document.body.appendChild(S.hint) }
    S.hint.style.display = on ? 'flex' : 'none'; if (!on) return;
    var g = S.ps ? ['\u2715', '\u25cb'] : ['A', 'B'], h = '<span><i>' + g[0] + '</i>Select</span><span><i>' + g[1] + '</i>Back</span>';
    if (S.hint.innerHTML !== h) S.hint.innerHTML = h;
  }
  function focus(e) { if (S.el && S.el.classList) S.el.classList.remove('padf'); S.el = e; if (e) { e.classList.add('padf'); try { e.scrollIntoView({ block: 'nearest', inline: 'nearest' }) } catch (x) { } } ring() }
  function move(list, d) {
    var cur = S.el; if (!cur || list.indexOf(cur) < 0) { focus(list[0]); return }
    var a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, dx = d === 'l' ? -1 : d === 'r' ? 1 : 0, dy = d === 'u' ? -1 : d === 'd' ? 1 : 0, best = null, bs = 1e9;
    for (var i = 0; i < list.length; i++) {
      var b = list[i]; if (b === cur) continue; var r = b.getBoundingClientRect(), px = r.left + r.width / 2 - ax, py = r.top + r.height / 2 - ay, al = px * dx + py * dy; if (al <= 4) continue;
      var off = Math.abs(px * dy) + Math.abs(py * dx); if (off > al * 2.2) continue; var s = al * 2 + off * 1.5; if (s < bs) { bs = s; best = b }
    }
    if (!best) { // wrap around in a single row or column
      var sorted = list.slice().sort(function (p, q) { var P = p.getBoundingClientRect(), Q = q.getBoundingClientRect(); return dy ? (P.top - Q.top) * dy : (P.left - Q.left) * dx });
      if (sorted[0] !== cur && list.length > 1 && list.every(function (b) { var r = b.getBoundingClientRect(); return dy ? Math.abs(r.left - a.left) < 40 : Math.abs(r.top - a.top) < 30 })) best = sorted[0];
    }
    if (best) focus(best);
  }
  function key(k) { var o = { key: k, code: k, bubbles: true, cancelable: true }; (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', o)); setTimeout(function () { (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keyup', o)) }, 40) }
  function back(list) {
    if (C.back && C.back()) return;
    var re = /^\s*(back|close|cancel|resume|done|no|not now|later|exit|return|\u2039|<|\u00d7|\u2715|x)\s*$/i;
    for (var i = 0; i < list.length; i++) { var t = (list[i].getAttribute('aria-label') || list[i].textContent || '').trim(); if (re.test(t) || /(^|\s)(back|close|cancel)(\s|$)/i.test(list[i].id + ' ' + list[i].className)) { list[i].click(); return } }
    key('Escape');
  }
  function tabs() { if (C.tabs) return C.tabs(); var t = document.querySelectorAll('[role=tab], .tab, .tabs > button'), o = []; for (var i = 0; i < t.length; i++) if (vis(t[i])) o.push(t[i]); return o }
  function activate(e) {
    if (!e) return;
    if (e.tagName === 'SELECT') { e.selectedIndex = (e.selectedIndex + 1) % e.options.length; e.dispatchEvent(new Event('change', { bubbles: true })); return }
    if (e.tagName === 'INPUT') return;
    var r = e.getBoundingClientRect(), o = { bubbles: true, cancelable: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerType: 'mouse', isPrimary: true, button: 0 };
    // some menus listen for pointerdown, some for click: send the full press
    try { e.dispatchEvent(new PointerEvent('pointerdown', o)); e.dispatchEvent(new PointerEvent('pointerup', o)) } catch (x) { }
    e.click();
  }
  function nudge(e, d) { var st = parseFloat(e.step) || (parseFloat(e.max) - parseFloat(e.min)) / 20 || 1; e.value = Math.min(parseFloat(e.max), Math.max(parseFloat(e.min), parseFloat(e.value) + (d === 'r' ? st : -st))); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })) }
  function tick(now) {
    requestAnimationFrame(tick); C = window.JSS_PAD || {}; // games may set their hooks after this script loads
    var dt = Math.min(.1, (now - (S.last || now)) / 1000); S.last = now;
    var gp = DEMO() ? null : pad(); if (!gp) { if (S.active) { S.active = false; focus(null); hint(false) } return }
    S.ps = /054c|dualsense|dualshock|playstation/i.test(gp.id) || (/wireless controller/i.test(gp.id) && !/xbox|xinput|045e/i.test(gp.id)); JSSPAD.ps = S.ps;
    var b = function (i) { return !!(gp.buttons[i] && gp.buttons[i].pressed) }, edge = function (i) { return b(i) && !S.prev[i] };
    var any = gp.buttons.some(function (x) { return x.pressed }) || gp.axes.some(function (v) { return Math.abs(v) > .5 });
    if (any) { S.active = true; S.used = now } JSSPAD.active = S.active;
    var playing = C.playing && C.playing();
    if (playing || !S.active) { focus(null); hint(false); S.prev = gp.buttons.map(function (x) { return x.pressed }); return }
    var list = items(); hint(list.length > 0);
    if (!S.el || list.indexOf(S.el) < 0) focus(list.filter(function (e) { return /(^|\s)(on|sel|selected|active|primary|am)(\s|$)/.test(e.className) })[0] || list[0] || null);
    var ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    var d = b(12) || ay < -.6 ? 'u' : b(13) || ay > .6 ? 'd' : b(14) || ax < -.6 ? 'l' : b(15) || ax > .6 ? 'r' : '';
    if (d) {
      var go = function () { if (S.el && S.el.tagName === 'INPUT' && S.el.type === 'range' && (d === 'l' || d === 'r')) nudge(S.el, d); else move(list, d) };
      if (d !== S.dir) { S.dir = d; S.rep = .35; go() } else if ((S.rep -= dt) <= 0) { S.rep = .13; go() }
    } else S.dir = '';
    var ry = gp.axes[3] || 0; if (Math.abs(ry) > .2) { var sc = S.el; while (sc && sc !== document.body && !(sc.scrollHeight > sc.clientHeight + 4 && /(auto|scroll)/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement; (sc || document.scrollingElement).scrollTop += ry * dt * 900 }
    if (edge(0)) { if (S.el) activate(S.el); else if (C.anyA) C.anyA() }
    if (edge(1)) back(list);
    if (edge(9)) { if (C.start) C.start(); else if (list.some(function (e) { return /resume/i.test(e.textContent) })) back(list) }
    if (edge(4) || edge(5)) { var t = tabs(); if (t.length) { var i = t.findIndex(function (x) { return /(^|\s)(on|sel|selected|active)(\s|$)/.test(x.className) || x.getAttribute('aria-selected') === 'true' }); i = (i + (edge(5) ? 1 : -1) + t.length) % t.length; activate(t[i]); focus(null) } }
    ring(); S.prev = gp.buttons.map(function (x) { return x.pressed });
  }
  window.JSSPAD = { pad: function () { return DEMO() ? null : pad() }, ps: false, active: false, refresh: function () { focus(null) }, held: function (i) { return !!S.prev[i] } };
  addEventListener('pointerdown', function (e) { if (e.isTrusted) { S.active = false; focus(null); hint(false) } }, true);
  addEventListener('keydown', function (e) { if (e.isTrusted) { S.active = false; focus(null); hint(false) } }, true);
  requestAnimationFrame(tick);
})();

/* Studio cursor rule (Jacob, 20 Dec 2026, refined 21 Dec 2026): the mouse pointer stays visible on every menu.
   It hides only while gameplay is running AND a controller or light gun has taken over ("don't hide it on the menu,
   hide it once gameplay starts and the controls are identified"). A real mouse move brings it back. Only changes count
   (a newly pressed button, a stick that moved), so a stuck button or a resting axis never hides it. Mouse moves within
   a second of pad input are ignored: some light guns are a pad and a mouse at once, and the pointer would flicker.
   Each game calls jssCursor.play(true) when play starts or resumes, and jssCursor.play(false) on pause, menus,
   results and game over. Shared as studio/jss-cursor.js and at the end of studio/jss-pad.js. */
(function () {
  if (window.__jssCursor) return; window.__jssCursor = 1;
  var root = document.documentElement, st = document.createElement('style'), prev = {}, padT = -1e9, mx = -1, my = -1, playing = false, pad = false;
  st.textContent = 'html.jss-nocur,html.jss-nocur *{cursor:none!important}'; (document.head || root).appendChild(st);
  function sync() { root.classList.toggle('jss-nocur', playing && pad); root.classList.toggle('jss-play', playing) }
  window.jssCursor = {
    play: function (on) { playing = !!on; sync() },
    get playing() { return playing },
    get hidden() { return root.classList.contains('jss-nocur') }
  };
  addEventListener('pointermove', function (e) {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    var far = mx >= 0 && Math.abs(e.screenX - mx) + Math.abs(e.screenY - my) > 6; mx = e.screenX; my = e.screenY;
    if (far && performance.now() - padT > 1000 && pad) { pad = false; sync() }
  }, true);
  (function tick() {
    requestAnimationFrame(tick);
    var ps = navigator.getGamepads ? navigator.getGamepads() : [], hit = false;
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i]; if (!p || !p.connected) continue;
      var was = prev[p.index] || { b: [], a: [] }, now = { b: [], a: [] };
      for (var j = 0; j < p.buttons.length; j++) { now.b[j] = !!(p.buttons[j] && p.buttons[j].pressed); if (now.b[j] && !was.b[j] && was.b.length) hit = true }
      for (var k = 0; k < p.axes.length; k++) { now.a[k] = p.axes[k]; if (was.a.length && Math.abs(p.axes[k] - was.a[k]) > .2 && Math.abs(p.axes[k]) > .3) hit = true }
      prev[p.index] = now;
    }
    if (hit) { padT = performance.now(); if (!pad) { pad = true; sync() } }
  })();
})();
