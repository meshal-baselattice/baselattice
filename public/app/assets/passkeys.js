/* Passkeys on the web (server/passkeys.js): sign in with Face ID, Touch ID or the device's screen lock
   instead of a password, and the Passkeys part of the workspace's Sign-in settings.
   window.BLPasskeys: supported(), signIn(), add(), list(), remove(id), panel(element, toast). */
(() => {
  const enc = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const dec = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), c => c.charCodeAt(0));
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NOT_READY = 'Passkeys aren’t available yet.';

  async function call(path, body) {
    let r;
    try { r = await fetch(path, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); }
    catch { throw new Error('The connection was interrupted. Try again when you are online.'); }
    const data = await r.json().catch(() => ({}));
    if (r.status === 404) throw Object.assign(new Error(NOT_READY), { status: 404 });
    if (!r.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: r.status });
    return data;
  }

  // What the browser says when the person closes the passkey window: not an error to show.
  const cancelled = e => e?.name === 'NotAllowedError' || e?.name === 'AbortError';
  const deviceName = () => {
    const ua = navigator.userAgent;
    const device = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows computer' : 'This device';
    const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
    return browser ? `${device} · ${browser}` : device;
  };

  const supported = () => !!(window.PublicKeyCredential && window.isSecureContext && navigator.credentials?.get);

  /* Signs in. Resolves with the server's answer ({ workspace, slug }), or null when the person closed the window. */
  async function signIn() {
    const { publicKey: o } = await call('/api/session/passkey/options', {});
    let cred;
    try { cred = await navigator.credentials.get({ publicKey: { challenge: dec(o.challenge), rpId: o.rpId, timeout: o.timeout, userVerification: o.userVerification, allowCredentials: [] } }); }
    catch (e) { if (cancelled(e)) return null; throw new Error('That passkey didn’t work. Try again, or use your password.'); }
    if (!cred) return null;
    const r = cred.response;
    return call('/api/session/passkey/verify', { id: enc(cred.rawId), response: { clientDataJSON: enc(r.clientDataJSON), authenticatorData: enc(r.authenticatorData), signature: enc(r.signature), userHandle: r.userHandle ? enc(r.userHandle) : '' } });
  }

  /* Adds a passkey for the signed-in workspace. Resolves with the list, or null when closed. */
  async function add() {
    const { publicKey: o } = await call('/api/pilot/passkeys/options', {});
    let cred;
    try {
      cred = await navigator.credentials.create({ publicKey: { ...o, challenge: dec(o.challenge), user: { ...o.user, id: dec(o.user.id) }, excludeCredentials: (o.excludeCredentials || []).map(c => ({ ...c, id: dec(c.id) })) } });
    } catch (e) {
      if (e?.name === 'InvalidStateError') throw new Error('This device already has a passkey for your workspace.');
      if (cancelled(e)) return null;
      throw new Error('That passkey couldn’t be added. Please try again.');
    }
    if (!cred) return null;
    return call('/api/pilot/passkeys', { name: deviceName(), id: enc(cred.rawId), response: { clientDataJSON: enc(cred.response.clientDataJSON), attestationObject: enc(cred.response.attestationObject) } });
  }

  const list = () => call('/api/pilot/passkeys');
  const remove = id => call(`/api/pilot/passkeys/${encodeURIComponent(id)}/delete`, {});

  const when = iso => { const d = iso ? new Date(iso) : null; return d && !Number.isNaN(d.getTime()) ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(d) : ''; };
  const line = p => p.lastUsedAt ? `Last used ${when(p.lastUsedAt)}` : p.createdAt ? `Added ${when(p.createdAt)}` : '';

  /* The Passkeys part of the Sign-in settings, drawn into `el`. */
  function panel(el, toast = () => {}) {
    let keys = null, busy = false, error = '';
    const draw = () => {
      el.innerHTML = `<h4>Passkeys</h4>
        <p class="ws-muted">Sign in with Face ID, Touch ID or your device’s screen lock. No password to type. Passkeys made on an Apple device are kept in iCloud Keychain.</p>
        ${keys?.length ? `<ul class="ws-passkeys">${keys.map(p => `<li><span><b>${esc(p.name)}</b><br><span class="ws-small">${esc(line(p))}</span></span><button class="ws-link" type="button" data-passkey-remove="${esc(p.id)}" aria-label="Remove passkey ${esc(p.name)}">Remove</button></li>`).join('')}</ul>` : keys ? '<p class="ws-small">No passkeys yet.</p>' : ''}
        ${error ? `<p class="ws-small" role="alert">${esc(error)}</p>` : ''}
        ${supported() ? `<div class="ws-row"><button class="ws-btn" type="button" data-passkey-add ${busy ? 'disabled' : ''}>${busy ? 'Waiting for your device…' : 'Add a passkey'}</button></div>` : '<p class="ws-small">This browser can’t make passkeys.</p>'}`;
    };
    el.addEventListener('click', async e => {
      const target = e.target.closest('[data-passkey-add],[data-passkey-remove]');
      if (!target || busy) return;
      error = '';
      if (target.hasAttribute('data-passkey-add')) {
        busy = true; draw();
        try { const r = await add(); if (r) { keys = r.passkeys; toast('Passkey added. Next time, sign in with it.'); window.blLog?.('pilot_passkey_added'); } }
        catch (err) { error = err.message; }
        busy = false; draw();
      } else {
        const p = keys?.find(k => k.id === target.dataset.passkeyRemove);
        if (!p || !confirm(`Remove the passkey “${p.name}”? It will no longer sign in to this workspace. Remove it from the device’s passwords too.`)) return;
        busy = true;
        try { keys = (await remove(p.id)).passkeys; toast('Passkey removed.'); }
        catch (err) { error = err.message; }
        busy = false; draw();
      }
    });
    draw();
    list().then(r => { keys = r.passkeys; draw(); }).catch(err => { error = err.message; draw(); });
  }

  window.BLPasskeys = { supported, signIn, add, list, remove, panel };
})();
