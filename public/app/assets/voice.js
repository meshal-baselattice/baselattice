/* Rodo: the assistant's name, mascot and voice, shared by the interview and the workspace.
   Voice uses the browser only: speech recognition turns speech into text (Chrome sends audio to Google,
   Safari to Apple, for this), and speech synthesis reads replies aloud. It costs us nothing and nothing
   is sent to BaseLattice until the owner sends the message. Browsers without speech recognition
   (for example Firefox) simply do not show the microphone. */
(() => {
  const NAME = 'BaseLattice';

  /* The executive assistant keeps the original artwork and motion. The two new
     companions have six aligned frames in a three-column, two-row sprite sheet:
     idle, blink, wave A, wave B, thinking and speaking. This is visual identity,
     not a claim that a role has a separate account or independent permissions. */
  const ROLES = Object.freeze([
    Object.freeze({ id: 'analyst', name: NAME, label: 'Business Analyst', fullLabel: 'BaseLattice — Business Analyst', description: 'Makes sense of your business records.', sheet: 'rodo-analyst-sprite.webp', ratio: 1 }),
    Object.freeze({ id: 'researcher', name: NAME, label: 'Strategic Researcher', fullLabel: 'BaseLattice — Strategic Researcher', description: 'Explores options using your business context.', sheet: 'rodo-researcher-sprite.webp', ratio: 1 }),
    Object.freeze({ id: 'assistant', name: NAME, label: 'Executive Assistant', fullLabel: 'BaseLattice — Executive Assistant', description: 'Keeps your next steps in view.' }),
  ]);
  const getRoleMeta = id => ROLES.find(role => role.id === id) || ROLES[2];
  const ROLE_STATES = ['idle', 'listening', 'thinking', 'speaking', 'wave', 'blink'];

  /* Rodo is the magic round (19 Dec 2026), the same as the iPhone app and the website: no character.
     Every role (assistant, analyst, researcher) shows the same round; the role is said in words.
     size is the height in pixels: 64 and up the dotted orb (rodo-round.svg, a 4 : 5 picture with the
     orb in the middle), smaller the simple ring (rodo-round-small.svg). While Rodo thinks or speaks
     the round turns slowly (voice.css); it is still with reduce motion on. */
  const ROUND = '/app/assets/rodo-round.svg', SMALL = '/app/assets/rodo-round-small.svg';
  function avatar(size = 32, state = 'idle', role = 'assistant', options = {}) {
    const meta = getRoleMeta(role);
    const s = Number.isFinite(size) && size > 0 ? size : 32;
    const pose = ROLE_STATES.includes(state) ? state : 'idle';
    const big = s >= 64, src = big ? ROUND : SMALL, w = big ? Math.round(s * 0.8) : s;
    return `<span class="rodo rodo-round" data-role="${meta.id}" data-state="${pose}" style="--s:${s}px" aria-hidden="true"><img src="${src}" alt="" width="${w}" height="${s}" decoding="async"></span>`;
  }
  // The conversation portrait: the small ring in a soft rounded square.
  // 56px on phones and 64px on computers unless a size is given. Decorative (the name is text).
  function portrait(size, state = 'idle') {
    const p = Number.isFinite(size) && size > 0 ? `${size}px` : 'var(--rodo-portrait,56px)';
    return `<span class="rodo-portrait rodo-round" data-state="${state}" style="--p:${p}" aria-hidden="true"><img src="${SMALL}" alt="" width="100" height="100" decoding="async"></span>`;
  }
  // Change the state in place (the voice layer and the building screen); the round turns while busy.
  const setState = (el, state) => {
    const r = el?.classList?.contains('rodo') || el?.classList?.contains('rodo-portrait') ? el : el?.querySelector?.('.rodo, .rodo-portrait');
    if (!r) return;
    const next = ROLE_STATES.includes(state) ? state : 'idle';
    if (r.dataset.state !== next) r.dataset.state = next;
  };

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const canListen = Boolean(SR) && window.isSecureContext !== false;
  const canSpeak = 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function';
  /* iPhone and iPad browsers other than Safari (Chrome, Firefox, Edge, and apps such as WhatsApp or
     Instagram opening links inside themselves) often start the microphone but return no words. */
  const iosOther = /iP(hone|ad|od)/.test(navigator.userAgent) && /CriOS|FxiOS|EdgiOS|OPiOS|GSA\/|FBAN|FBAV|Instagram|WhatsApp|Line\//.test(navigator.userAgent);
  /* iPhone and iPad (every browser there is WebKit) only give the microphone to a tap. Starting it
     by itself after Rodo speaks turns the mic on but returns no words, so each turn starts from a tap. */
  const tapToTalk = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const HEARD_NOTHING = `I couldn’t hear anything. Tap the microphone to try again, or type below.${iosOther ? ' On iPhone, voice works best in Safari.' : ''}`;
  /* Voice language: Auto follows the device; the owner can pick one, remembered on this device. */
  const LANGS = [
    { id: 'auto', label: 'Auto', short: 'Auto' },
    { id: 'en-GB', label: 'English', short: 'EN' },
    { id: 'ar-AE', label: 'العربية', short: 'ع' },
    { id: 'ml-IN', label: 'മലയാളം', short: 'മ' },
  ];
  const LKEY = 'bl-voice-lang';
  const getLang = () => { try { const v = localStorage.getItem(LKEY); return LANGS.some(l => l.id === v) ? v : 'auto'; } catch { return 'auto'; } };
  const lang = () => { const v = getLang(); return v === 'auto' ? (navigator.language || 'en-GB') : v; };
  /* The language the microphone listens in (Hanan, 23 Dec 2026). Speech recognition hears one language: on Auto
     it is the device's (English on most phones in India), so Malayalam came back as English words that made no
     sense and Rodo answered those. A small chip beside every microphone shows and changes it (the same setting
     as the voice screen's picker, remembered on this device). */
  const heardAs = () => { const b = lang().toLowerCase().split('-')[0]; return LANGS.find(l => l.id !== 'auto' && l.id.toLowerCase().startsWith(b)) || null; };
  const NAMES_EN = { 'en-GB': 'English', 'ar-AE': 'Arabic', 'ml-IN': 'Malayalam' };
  const listeningText = () => { const h = heardAs(); return h ? `Listening in ${NAMES_EN[h.id]}…` : 'Listening…'; };
  const CHIP = { 'en-GB': 'EN', 'ar-AE': 'AR', 'ml-IN': 'ML' }; // Latin letters: the site's font has no Malayalam or Arabic, so their letters showed tiny
  const chipShort = () => CHIP[heardAs()?.id] || 'Auto';
  const chipTitle = () => `Voice language: ${heardAs() ? NAMES_EN[heardAs().id] : 'your device’s'}${getLang() === 'auto' ? ' (Auto)' : ''}. Tap to change.`;
  function langChip() {
    if (!canListen) return '';
    const h = heardAs();
    return `<label class="rz-btn v-lang" title="${chipTitle()}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/></svg><span aria-hidden="true">${chipShort()}</span><select data-voice-lang aria-label="Voice language">${LANGS.map(l => `<option value="${l.id}"${l.id === getLang() ? ' selected' : ''}>${l.id === 'auto' ? `Auto${getLang() === 'auto' && h ? ` (${h.label})` : ''}` : l.label}</option>`).join('')}</select></label>`;
  }
  // One listener for every chip; a recording that is on keeps its language, the next one uses the new one.
  document.addEventListener('change', e => {
    if (!e.target.matches?.('[data-voice-lang]')) return;
    setLang(e.target.value);
    document.querySelectorAll('[data-voice-lang]').forEach(s => { s.value = getLang(); const c = s.closest('.v-lang'); if (c) { c.title = chipTitle(); c.querySelector('span').textContent = chipShort(); } });
    document.querySelectorAll('[data-rv=lang]').forEach(s => { s.value = getLang(); });
  });
  let rec = null;
  /* Rodo's voice (speech output) can be muted on its own, separate from the microphone.
     Remembered on this device. Muting stops current speech at once; replies stay as text. */
  const OKEY = 'bl-voice-out';
  let voiceMuted = (() => { try { return localStorage.getItem(OKEY) === 'off'; } catch { return false; } })();
  const isVoiceMuted = () => voiceMuted;
  function setVoiceMuted(on) { voiceMuted = Boolean(on); try { if (voiceMuted) localStorage.setItem(OKEY, 'off'); else localStorage.removeItem(OKEY); } catch { /* private mode */ } if (voiceMuted) hush(); }
  let speakingNow = false, speakSeq = 0;
  const speakWatchers = new Set();
  const setSpeaking = on => { if (speakingNow === on) return; speakingNow = on; speakWatchers.forEach(fn => { try { fn(on); } catch { /* host gone */ } }); };
  const onSpeaking = fn => { speakWatchers.add(fn); return () => speakWatchers.delete(fn); };

  /* Listen once. onText(finalSoFar, interim) while speaking; onEnd(finalText) when the browser
     stops (after a pause, or when stop() is called); onError(code) for "not-allowed" and the like. */
  function listen({ onText, onEnd, onError, continuous = true, silenceMs = 8000 } = {}) {
    if (!canListen) { onError?.('unsupported'); return false; }
    abort();
    const r = new SR();
    r.lang = lang(); r.interimResults = true; r.continuous = continuous; r.maxAlternatives = 1;
    let finalText = '', failed = false, gotWords = false;
    const quiet = silenceMs ? setTimeout(() => { if (rec === r && !gotWords) { failed = true; abort(); onError?.('no-input'); } }, silenceMs) : 0;
    r.addEventListener('end', () => clearTimeout(quiet));
    r.onresult = e => {
      gotWords = true; clearTimeout(quiet);
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText += `${finalText && !/\s$/.test(finalText) ? ' ' : ''}${res[0].transcript.trim()}`;
        else interim += res[0].transcript;
      }
      onText?.(finalText, interim.trim());
    };
    r.onerror = e => { if (e.error !== 'no-speech' && e.error !== 'aborted') { failed = true; clearTimeout(quiet); onError?.(e.error); } };
    r.onend = () => { if (rec === r) rec = null; if (!failed) onEnd?.(finalText.trim()); };
    rec = r;
    try { r.start(); } catch { clearTimeout(quiet); rec = null; onError?.('start'); return false; }
    return true;
  }
  const stop = () => { try { rec?.stop(); } catch { /* already stopped */ } };
  function abort() { const r = rec; rec = null; if (r) { r.onend = null; r.onresult = null; r.onerror = null; try { r.abort(); } catch { /* already stopped */ } } }

  let voice = null;
  function pickVoice() {
    if (!canSpeak) return null;
    const list = speechSynthesis.getVoices();
    if (!list.length) return null;
    const want = lang().toLowerCase(), base = want.split('-')[0];
    const same = list.filter(v => v.lang?.toLowerCase().startsWith(base));
    const pool = same.length ? same : list;
    // Prefer natural-sounding voices where the device has them.
    return pool.find(v => /natural|neural|premium|enhanced/i.test(v.name) && v.lang?.toLowerCase() === want)
      || pool.find(v => /natural|neural|premium|enhanced|samantha|google uk english female|google us english/i.test(v.name))
      || pool.find(v => v.lang?.toLowerCase() === want) || pool[0];
  }
  // True when the device has a voice for the chosen language (Malayalam voices are missing on many devices).
  const hasVoice = () => Boolean(voice && voice.lang?.toLowerCase().startsWith(lang().toLowerCase().split('-')[0]));
  function setLang(id) {
    try { if (id === 'auto') localStorage.removeItem(LKEY); else localStorage.setItem(LKEY, id); } catch { /* private mode */ }
    voice = pickVoice();
  }
  if (canSpeak) { voice = pickVoice(); speechSynthesis.addEventListener?.('voiceschanged', () => { voice = pickVoice(); }); }

  /* Natural voice: the server turns a reply into speech with Google's voices (English, Arabic and
     Malayalam). If it is not set up, fails or hits its daily cap, the device's own voice is used. */
  let natural = typeof Audio === 'function', speakId = 0;
  const player = natural ? new Audio() : null;
  const SILENT = 'data:audio/wav;base64,UklGRmQGAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YUAGAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const speakUrl = () => /^\/pilot/.test(location.pathname) ? '/api/assistant/speak' : '/api/session/speak';
  // Call during a tap (opening the voice view) so phones allow the audio that follows.
  function unlock() { if (player && !player.dataset.ok) { player.dataset.ok = '1'; player.src = SILENT; player.play().catch(() => {}); } }
  async function clip(text) {
    const r = await fetch(speakUrl(), { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
    if (r.status === 404) { natural = false; return null; }
    if (!r.ok) return null;
    const j = await r.json();
    if (j.enabled === false) { natural = false; return null; }
    return j.audio ? `data:${j.type || 'audio/mpeg'};base64,${j.audio}` : null;
  }
  // Up to ~800 characters per piece, split at sentence ends.
  function pieces(text) {
    const out = [];
    for (const p of text.match(/[^.!?؟।]+[.!?؟।]*\s*/g) || [text]) { if (out.length && (out.at(-1) + p).length <= 800) out[out.length - 1] += p; else out.push(p.slice(0, 800)); }
    return out.map(p => p.trim()).filter(Boolean);
  }
  async function speakNatural(text, onEnd, fallback) {
    const id = ++speakId, parts = pieces(text);
    let next = clip(parts[0]);
    for (let i = 0; i < parts.length; i++) {
      const src = await next.catch(() => null);
      if (id !== speakId) return;
      if (!src) { if (i === 0) return fallback(); onEnd?.(); return; }
      if (i + 1 < parts.length) next = clip(parts[i + 1]);
      const ok = await new Promise(res => { player.onended = () => res(true); player.onerror = () => res(false); player.src = src; player.play().then(null, () => res(false)); });
      if (id !== speakId) return;
      if (!ok) { if (i === 0) return fallback(); break; }
    }
    onEnd?.();
  }

  /* Read text aloud. Long replies are split into sentences so mobile browsers do not cut them off. */
  function speak(text, { onEnd } = {}) {
    hush();
    if (voiceMuted || !String(text || '').trim()) { onEnd?.(); return; }
    const my = ++speakSeq;
    const done = () => { if (my === speakSeq) setSpeaking(false); onEnd?.(); };
    setSpeaking(true);
    const device = () => speakDevice(text, { onEnd: done });
    if (natural) { speakNatural(String(text).replace(/\(Test mode\)\s*/g, ''), done, device); return; }
    device();
  }
  function speakDevice(text, { onEnd } = {}) {
    // Never read Arabic or Malayalam with an English voice: show the text only.
    if (!canSpeak || !hasVoice()) { onEnd?.(); return; }
    speechSynthesis.cancel();
    const clean = String(text).replace(/\(Test mode\)\s*/g, '').replace(/[“”]/g, '"').replace(/\s*\n+\s*/g, '. ').replace(/\.\s*\./g, '.');
    const parts = clean.match(/[^.!?؟।]+[.!?؟।]*\s*/g) || [clean];
    let left = parts.length, done = false;
    const finish = () => { if (!done) { done = true; onEnd?.(); } };
    parts.forEach(p => {
      const u = new SpeechSynthesisUtterance(p.trim());
      u.lang = voice?.lang || lang(); if (voice) u.voice = voice; u.rate = 1.03; u.pitch = 1;
      u.onend = u.onerror = () => { if (--left <= 0) finish(); };
      speechSynthesis.speak(u);
    });
    // Some browsers never fire onend: do not leave the owner waiting.
    setTimeout(finish, Math.min(60000, 1500 + clean.length * 75));
  }
  // One stop path for both outputs: the server clip and the device voice. A stopped reply never resumes.
  function hush() { speakId++; if (player) { player.onended = player.onerror = null; player.pause(); try { player.removeAttribute('src'); player.load(); } catch { /* not loaded */ } } if (canSpeak) speechSynthesis.cancel(); speakSeq++; setSpeaking(false); }
  // Phone keyboard open (the visible height drops well below the window): decorative Rodo space is hidden
  // by CSS (html.kb-open) so the question, the composer and its controls stay visible.
  if (window.visualViewport) {
    const kb = () => document.documentElement.classList.toggle('kb-open', visualViewport.height < 480 || visualViewport.height < window.innerHeight * 0.78);
    visualViewport.addEventListener('resize', kb); kb();
  }
  // Hiding the tab stops speech and the microphone. Coming back shows a ready state; nothing restarts by itself.
  document.addEventListener('visibilitychange', () => { if (document.hidden) { hush(); stop(); } });

  const MIC = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>';
  const TALK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M5 10v4M9 7v10M13 4v16M17 8v8M21 11v2"/></svg>';
  const ATTACH = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  const KEYBOARD = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M7.5 14h9"/></svg>';
  const CLOSE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  // Paper plane, like a messenger's send button.
  const SEND = '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6 3.39 10.13 15 12 3.39 13.87z"/></svg>';
  const MIC_OFF = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 9V6a3 3 0 0 1 5.9-.8M15 11v0a3 3 0 0 1-4.5 2.6M5.5 11a6.5 6.5 0 0 0 10.7 5M18.5 11a6.5 6.5 0 0 1-.5 2.5M12 17.5V21M3 3l18 18"/></svg>';

  const SPEAKER_ON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>';
  const SPEAKER_OFF = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>';
  const SPARK = '<svg class="spark" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5l1.9 5.6 5.6 1.9-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9zM19 15l.9 2.1 2.1.9-2.1.9L19 21l-.9-2.1-2.1-.9 2.1-.9z"/></svg>';
  const PRIVACY = 'Your browser’s speech service (Google in Chrome, Apple in Safari) turns your voice into text. Review it before sending.';
  const CONVERSATION_PRIVACY = 'Your browser’s speech service (Google in Chrome, Apple in Safari) processes your audio. Each answer is sent when you pause. Close voice mode to stop.';

  /* Voice conversation: a full-screen layer with the avatar. The host supplies:
     intro() -> text to read first (or ''), send(text) -> Promise<reply text>, onClose(). */
  /* Knowing when the owner has finished. Browsers in continuous mode often never stop on a
     pause, so we decide: a clear ending sends quickly, a trailing "and…" or "um" waits longer,
     words still being transcribed wait a little more. The send button always works too. */
  const DONE = /(\bthat'?s (it|all)|\bi'?m (done|finished)|\bover to you|\bsend it|\bgo ahead)[.!]?$/i;
  const MORE = /((\b(and|but|so|because|or|then|also|like|the|a|an|to|of|with|for|if|when|which|that|um+|uh+|er+|erm|hmm+))|,|-)$/i;
  function pauseFor(text, transcribing) {
    const t = text.trim(), long = t.split(/\s+/).length > 25 ? 400 : 0;
    if (DONE.test(t)) return 600;
    if (MORE.test(t)) return 3000 + long;
    if (transcribing) return 2000 + long;
    if (/[?.!]$/.test(t)) return 1100 + long;
    return 1500 + long;
  }
  const dropSendWord = t => t.replace(/[,\s]*\b(send it|over to you)[.!]?$/i, '').trim() || t;

  function conversation({ title = NAME, role = 'assistant', intro, send, onClose, placeholder = `Message ${NAME}` }) {
    unlock();
    let state = 'idle', muted = !canListen, closed = false, heard = '', interim = '', restarts = 0, reply = '', note = null, endTimer = null;
    // turn: each message gets an id, so a reply to an earlier (corrected) message is never shown or spoken.
    // greeted: the raised-paw welcome shows once, on opening, then Rodo settles to a still pose.
    let turn = 0, slow = false, slowTimer = null, greeted = false, readyNote = '', awaitTap = false;
    const clearEnd = () => { clearTimeout(endTimer); endTimer = null; };
    const clearSlow = () => { clearTimeout(slowTimer); slowTimer = null; slow = false; };
    const layer = document.createElement('div');
    layer.className = 'voice-layer';
    layer.setAttribute('role', 'dialog'); layer.setAttribute('aria-modal', 'true'); layer.setAttribute('aria-label', `Talk with ${title}`);
    const langPick = canListen || canSpeak ? `<label class="rv-lang"><span class="vh">Voice language</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/></svg><select data-rv="lang">${LANGS.map(l => `<option value="${l.id}"${l.id === getLang() ? ' selected' : ''}>${l.label}</option>`).join('')}</select></label>` : '';
    layer.innerHTML = `<button type="button" class="rv-back" data-rv="end"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>Back to chat</button>${langPick}<div class="rv-stage"><div class="rv-orb" aria-hidden="true">${avatar(170, 'wave', role)}</div><p class="rv-name">${title}</p><p class="rv-state" aria-live="polite"></p><p class="rv-heard" dir="auto"></p><div class="rv-reply" dir="auto"></div><button type="button" class="rv-stop" data-rv="stop" hidden>Stop speaking</button><div class="rv-extra"></div></div>
      <form class="rv-bar" novalidate>
        <textarea class="rv-input" rows="1" dir="auto" autocomplete="off" placeholder="${placeholder}" aria-label="${placeholder}"></textarea>
        ${canListen ? `<button type="button" class="rv-btn rv-icon" data-rv="mute" aria-pressed="false" aria-label="Pause the microphone">${MIC}</button>` : ''}
        ${canSpeak || natural ? `<button type="button" class="rv-btn rv-icon" data-rv="voice" aria-pressed="${voiceMuted}" aria-label="${voiceMuted ? 'Turn BaseLattice’s voice on' : 'Mute BaseLattice’s voice'}">${voiceMuted ? SPEAKER_OFF : SPEAKER_ON}</button>` : ''}
        <button type="submit" class="rv-btn rv-icon rv-send" aria-label="Send" disabled>${SEND}</button>
      </form>
      <p class="rv-note">${canListen ? CONVERSATION_PRIVACY : 'Type your message below. Voice availability depends on your browser and device.'}</p>`;
    document.body.appendChild(layer);
    document.body.classList.add('voice-on');
    const $ = s => layer.querySelector(s);
    const input = $('.rv-input');
    const said = () => (heard + ' ' + interim).trim();
    const paint = () => {
      if (state !== 'idle') greeted = true;
      setState(layer, state === 'idle' ? (greeted ? 'idle' : 'wave') : state);
      layer.dataset.mode = state;
      // One status line, announced once per change (not per transcript word).
      const status = { listening: said() ? 'Listening… I’ll send when you pause.' : 'Listening…', thinking: slow ? `${title} is still thinking…` : `${title} is thinking…`, speaking: `${title} is speaking` }[state] || readyNote || (reply && !voiceMuted && !natural && canSpeak && !hasVoice() ? 'This device has no voice for this language. Replies appear as text.' : muted && canListen ? 'Tap the microphone to talk, or type below.' : 'Ready.');
      const st = $('.rv-state'); if (st.textContent !== status) st.textContent = status;
      const stopBtn = $('.rv-stop'); const wasShown = !stopBtn.hidden; stopBtn.hidden = state !== 'speaking';
      if (wasShown && stopBtn.hidden && layer.contains(document.activeElement) && document.activeElement === stopBtn) $('[data-rv=end]').focus({ preventScroll: true });
      $('.rv-heard').textContent = state === 'listening' || state === 'thinking' ? said() : (heard ? `You: ${heard}` : '');
      $('.rv-reply').textContent = state === 'thinking' ? '' : reply;
      const x = $('.rv-extra'); x.innerHTML = note && state !== 'thinking' ? `<span>${note.text}</span>${note.button ? `<button type="button" class="rv-pill" data-rv="review">${note.button}</button>` : ''}` : '';
      // Typing stays open while a reply is pending, so the owner can correct what they said.
      $('.rv-send').disabled = !(input.value.trim() || (state === 'listening' && said()));
      const m = $('[data-rv=mute]'); if (m) { const ask = awaitTap && muted; m.classList.toggle('rv-tap', ask); m.setAttribute('aria-pressed', String(muted && !ask)); m.innerHTML = muted && !ask ? MIC_OFF : MIC; m.setAttribute('aria-label', ask ? 'Tap to answer' : muted ? 'Turn the microphone on' : 'Pause the microphone'); }
      const v = $('[data-rv=voice]'); if (v) { v.setAttribute('aria-pressed', String(voiceMuted)); v.innerHTML = voiceMuted ? SPEAKER_OFF : SPEAKER_ON; v.setAttribute('aria-label', voiceMuted ? 'Turn BaseLattice’s voice on' : 'Mute BaseLattice’s voice'); }
    };
    if (!greeted) setTimeout(() => { if (!closed && !greeted) { greeted = true; paint(); } }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500);
    const hear = () => {
      if (closed || muted) { state = 'idle'; paint(); return; }
      awaitTap = false; hush();
      state = 'listening'; heard = ''; interim = ''; paint();
      listen({
        onText: (f, i) => {
          heard = f; interim = i; paint(); clearEnd();
          const text = said();
          if (text.replace(/[\s.,!?-]/g, '').length < 2) return;
          endTimer = setTimeout(() => { endTimer = null; if (!closed && state === 'listening' && said()) { restarts = 0; go(dropSendWord(said()), true); } }, pauseFor(text, Boolean(i)));
        },
        onEnd: text => {
          clearEnd();
          if (closed || state !== 'listening') return;
          text = dropSendWord(text);
          if (text) { restarts = 0; go(text, true); } else if (!muted && restarts++ < 1) hear(); else { state = 'idle'; muted = true; readyNote = HEARD_NOTHING; paint(); }
        },
        onError: code => { state = 'idle'; muted = true; readyNote = code === 'no-input' ? HEARD_NOTHING : code === 'not-allowed' || code === 'service-not-allowed' ? `Tap the microphone to talk. If nothing happens, allow microphone access for this site${iosOther ? ', or open this page in Safari' : ''}.` : 'The microphone stopped. Tap it to try again, or type below.'; paint(); },
      });
    };
    // After a spoken message Rodo answers aloud and listens again; after a typed one he answers aloud and waits.
    const next = () => {
      if (!tapToTalk || muted) return hear();
      state = 'idle'; muted = true; awaitTap = true; readyNote = 'Tap the microphone to answer.'; paint();
    };
    const say = (text, thenListen) => {
      if (closed) return;
      if (!text || voiceMuted || !(canSpeak || natural)) { if (thenListen) next(); else { state = 'idle'; paint(); } return; }
      const mine = turn;
      state = 'speaking'; paint();
      speak(text, { onEnd: () => { if (!closed && state === 'speaking' && mine === turn) { if (thenListen) next(); else { state = 'idle'; paint(); } } } });
    };
    async function go(text, spoken) {
      clearEnd(); abort(); hush(); clearSlow();
      const mine = ++turn;
      readyNote = '';
      state = 'thinking'; heard = text; interim = ''; note = null; paint();
      slowTimer = setTimeout(() => { if (!closed && mine === turn && state === 'thinking') { slow = true; paint(); } }, 4000);
      try {
        const r = await send(text);
        if (closed || mine !== turn) return;   // a newer message replaced this one: discard the stale reply
        clearSlow();
        const out = typeof r === 'string' ? { text: r } : (r || {});
        reply = String(out.text || '').replace(/\*\*|__|`/g, ''); note = out.note ? { text: out.note, button: out.button } : null;
        say(reply, spoken && !note);
      } catch (e) { if (!closed && mine === turn) { clearSlow(); state = 'idle'; reply = ''; readyNote = e?.message || 'Your message did not send. Try again.'; paint(); } }
    }
    function close(toType) {
      if (closed) return;
      closed = true; clearEnd(); clearSlow(); abort(); hush(); layer.remove(); document.body.classList.remove('voice-on');
      document.removeEventListener('keydown', key, true); document.removeEventListener('visibilitychange', hidden); vv?.removeEventListener('resize', fitLayer); vv?.removeEventListener('scroll', fitLayer);
      onClose?.({ toType, draft: input.value.trim() || (state === 'listening' ? said() : '') });
    }
    const key = e => { if (e.key === 'Escape') { e.preventDefault(); close(false); } };
    document.addEventListener('keydown', key, true);
    // Leaving the tab pauses the microphone and stops speech; returning shows Ready, without listening again by itself.
    // Phone keyboard open: the visible area shrinks. Hide Rodo's figure so the status, reply, Stop speaking
    // and the message bar stay on screen. Layout only; nothing about the microphone changes.
    const vv = window.visualViewport;
    const fitLayer = () => { if (!vv) return; layer.style.height = `${vv.height}px`; layer.style.top = `${vv.offsetTop}px`; layer.classList.toggle('rv-tight', vv.height < 560); };
    vv?.addEventListener('resize', fitLayer); vv?.addEventListener('scroll', fitLayer); fitLayer();
    const hidden = () => { if (!document.hidden || closed) return; clearEnd(); abort(); hush(); if (canListen) muted = true; if (state !== 'thinking') state = 'idle'; paint(); };
    document.addEventListener('visibilitychange', hidden);
    // Typing pauses the microphone so the two don't mix.
    input.addEventListener('focus', () => { clearEnd(); if (state === 'listening') { abort(); heard = ''; interim = ''; state = 'idle'; } if (state === 'speaking') { hush(); state = 'idle'; } if (canListen) muted = true; paint(); });
    // The box grows with the message (up to about five lines). Enter sends on a computer; on a phone
    // Enter adds a new line and the arrow sends.
    // Past one line the text takes the full width and the buttons move to a row underneath (like ChatGPT).
    // It switches back only when the message is short again, so the layout does not flicker.
    const bar = $('.rv-bar');
    const grow = () => {
      const v = input.value;
      input.style.height = 'auto';
      if (!bar.classList.contains('rv-multi') && (input.scrollHeight > 48 || v.includes('\n'))) bar.classList.add('rv-multi');
      else if (bar.classList.contains('rv-multi') && !v.includes('\n') && v.length < 20) bar.classList.remove('rv-multi');
      input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 132)}px`;
    };
    const desktop = matchMedia('(hover: hover) and (pointer: fine)').matches;
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && (e.metaKey || e.ctrlKey || (desktop && !e.shiftKey))) { e.preventDefault(); $('.rv-bar').requestSubmit(); } });
    input.addEventListener('input', () => { grow(); paint(); });
    // Changing the language restarts listening in the new language.
    $('[data-rv=lang]')?.addEventListener('change', e => {
      setLang(e.target.value);
      document.querySelectorAll('[data-voice-lang]').forEach(s => { s.value = getLang(); const c = s.closest('.v-lang'); if (c) { c.title = chipTitle(); c.querySelector('span').textContent = chipShort(); } });
      const wasListening = state === 'listening';
      clearEnd(); abort(); hush(); heard = ''; interim = '';
      if (wasListening || (!muted && state !== 'thinking')) { restarts = 0; hear(); } else { state = 'idle'; paint(); }
    });
    $('.rv-bar').addEventListener('submit', e => {
      e.preventDefault();
      const t = input.value.trim();
      if (t) { input.value = ''; input.style.height = ''; bar.classList.remove('rv-multi'); go(t, false); }
      else if (state === 'listening' && said()) go(said(), true);
    });
    layer.addEventListener('click', e => {
      const b = e.target.closest('[data-rv]'); if (!b) return;
      const k = b.dataset.rv;
      if (k === 'end') close(false);
      else if (k === 'stop') { hush(); state = 'idle'; paint(); input.focus({ preventScroll: true }); }
      else if (k === 'voice') { setVoiceMuted(!voiceMuted); if (state === 'speaking') state = 'idle'; paint(); }
      else if (k === 'review') close(true);
      else if (k === 'mute') { muted = !muted; if (muted) { clearEnd(); abort(); hush(); state = 'idle'; paint(); } else { restarts = 0; readyNote = ''; input.blur(); if (state !== 'thinking') hear(); } }
    });
    const first = typeof intro === 'function' ? intro() : intro;
    reply = first || '';
    paint();
    if (canListen) { $('[data-rv=end]').focus({ preventScroll: true }); hear(); }
    else { input.focus({ preventScroll: true }); say(first, false); }
    return { close };
  }

  window.Voice = { HEARD_NOTHING, iosOther, tapToTalk, NAME, ROLES, getRoleMeta, avatar, portrait, isVoiceMuted, setVoiceMuted, onSpeaking, isSpeaking: () => speakingNow, setState, canListen, canSpeak, listen, stop, abort, speak, hush, conversation, unlock, LANGS, getLang, setLang, langChip, listeningText, PRIVACY, ICONS: { SPARK, SPEAKER_ON, SPEAKER_OFF, MIC, TALK, ATTACH, KEYBOARD, CLOSE, SEND, MIC_OFF } };
})();
