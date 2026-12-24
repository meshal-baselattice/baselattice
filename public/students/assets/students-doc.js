/* Students portal: the internship documents, opened from a private link in an email
   (students.baselattice.com/?doc=<token>). Works on any device, needs no sign-in, and prints to A4
   (the certificate in landscape) so the student can save it as a PDF.
     offer        the internship letter: role, dates, hours, rate, estimated stipend and the terms the
                  student accepted. Given by the founder personally (BaseLattice is not yet registered).
     certificate  the experience certificate
     course       the free course's certificate: every test passed, and the average mark
     report       the contribution report Rodo wrote from the student's standups, notes, tasks and log
     receipt      a stipend payment: amount, day, how, reference, the stipend so far, and whether the
                  student confirmed it reached them (or that the team cancelled it)
   Server: GET /api/student/doc/:token (server/students-docs.js).
   Also the public certificate check (?verify=<certificate no.>): anyone types the number printed on
   a certificate and sees whether it is genuine (GET /api/student/verify/:no). */
(() => {
  const params = new URLSearchParams(location.search), token = params.get('doc');
  if (!token && !params.has('verify')) return;
  const root = document.getElementById('doc');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // A plain date (2027-01-04) as it is; a moment (issued_at) in the student's own time.
  let TZ = 'Asia/Kolkata';
  const day = (d, o = { day: 'numeric', month: 'long', year: 'numeric' }) => !d ? '' : String(d).length > 10
    ? new Intl.DateTimeFormat('en-GB', { ...o, timeZone: TZ }).format(new Date(d))
    : new Intl.DateTimeFormat('en-GB', { ...o, timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`));
  const hours = h => `${Number.isInteger(h) ? h : Number(h).toFixed(1)} ${h === 1 ? 'hour' : 'hours'}`;
  const LOGO = '/students/assets/bl-wordmark.webp', MARK = '/students/assets/bl-b-icon-180.png';

  // Parisienne, the logo's script, for the name on the certificate.
  const font = document.createElement('link');
  font.rel = 'stylesheet'; font.href = 'https://fonts.googleapis.com/css2?family=Parisienne&display=swap';
  document.head.appendChild(font);

  const bar = (title, landscape) => `<div class="doc-bar"><span>${esc(title)}</span>
    <button type="button" class="btn wine" id="doc-print">Print or save as PDF</button></div>
    ${landscape ? '<style>@page{size:A4 landscape;margin:0}</style>' : '<style>@page{size:A4;margin:0}</style>'}`;
  const sign = d => `<div class="doc-sign"><div class="doc-sign-line"></div><b>${esc(d.signer.name || 'BaseLattice')}</b><span>${esc(d.signer.title)}</span></div>`;

  function offer(d) {
    const o = d.offer, first = d.name.split(' ')[0];
    const lunch = o.lunch_minutes ? `, with a ${o.lunch_minutes}-minute lunch break` : '';
    const acc = d.accepted ? `on ${esc(day(d.accepted.at, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }))} (${esc(d.zone || 'local time')}), when setting up the students portal` : 'when setting up the students portal';
    return `${bar('Internship letter')}
    <article class="sheet">
      <header class="doc-head"><img src="${LOGO}" alt="Baselattice" width="1400" height="270"><div class="doc-meta"><span>Internship letter</span><span>${esc(o.ref)}</span><span>${esc(day(o.issued_at))}</span></div></header>
      <h1 class="doc-title">Internship letter</h1>
      <p class="doc-issuer">From ${esc(d.signer.name)}, ${esc(d.signer.title)}. ${esc(d.issuer_status || '')}</p>
      <p>Dear ${esc(first)},</p>
      <p>I am glad to offer you a place in the <b>BaseLattice student internship programme</b> as a <b>${esc(o.role)}</b>. BaseLattice builds Rodo, an AI business assistant for small businesses. You will learn by working with Rodo and with me every day. This is an internship for learning, not a job.</p>
      <table class="doc-terms">
        <tr><th>Role</th><td>${esc(o.role)}</td></tr>
        <tr><th>Area</th><td>${esc(o.track)}</td></tr>
        <tr><th>Dates</th><td>${esc(day(o.join_date))} to ${esc(day(o.end_date))}</td></tr>
        <tr><th>Working days</th><td>${esc(o.working_days)} ${o.working_days === 1 ? 'day' : 'days'}, ${[0, 6].includes(new Date(`${o.join_date}T12:00:00Z`).getUTCDay()) ? 'your joining day, then Monday to Friday' : 'Monday to Friday'}</td></tr>
        <tr><th>Daily hours</th><td>${esc(o.start_time)} to ${esc(o.end_time)}${esc(lunch)}: ${esc(hours(o.daily_hours))} a day</td></tr>
        <tr><th>Stipend rate</th><td>${esc(o.money.hourly_rate)} an hour</td></tr>
        <tr><th>Stipend for a full day</th><td>${esc(o.money.daily_pay)} for ${esc(hours(o.daily_hours))}</td></tr>
        <tr class="total"><th>Estimated stipend</th><td>${esc(o.money.estimated_total)} for ${esc(hours(o.total_hours))}, if every working day is clocked in full</td></tr>
      </table>
      <p class="doc-small">The stipend is paid only for the hours you clock in the students portal. The estimate is not a fixed amount.</p>
      <h2>Your day</h2>
      <p>Clock in, do a short standup with Rodo, take your lunch, send your end-of-day note by 4:30 pm (your local time) and clock out. Your week's tasks and the onboarding videos are in the portal.</p>
      ${d.skills.length ? `<h2>What you will learn</h2><ul>${d.skills.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
      ${(d.terms || []).length ? `<h2>The internship terms</h2>${d.accepted ? '' : '<p class="doc-small">These terms were added on 20 December 2026 and are not yet accepted. Read and accept them in the students portal.</p>'}<ol class="doc-terms-list">${d.terms.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : ''}
      <p>I am glad to have you with us, ${esc(first)}, and look forward to working together.</p>
      <footer class="doc-foot">${sign(d)}<div class="doc-accept"><span>${d.accepted ? 'Read and accepted by' : 'Place accepted by'}</span><b>${esc(d.name)}</b><span>${d.accepted ? acc : 'when setting up the students portal (the terms are not yet accepted)'}</span></div></footer>
      <p class="doc-site">${esc(d.company)} · ${esc(d.site)}</p>
    </article>`;
  }

  function certificate(d) {
    const c = d.completion;
    return `${bar('Experience certificate', true)}
    <article class="cert">
      <div class="cert-frame">
        <img class="cert-logo" src="${LOGO}" alt="Baselattice" width="1400" height="270">
        <p class="cert-kicker">Certificate of experience</p>
        <p class="cert-line">This is to certify that</p>
        <p class="cert-name">${esc(d.name)}</p>
        <p class="cert-line">has completed the BaseLattice student internship programme as a</p>
        <p class="cert-role">${esc(c.role)}</p>
        <p class="cert-line">from ${esc(day(c.from))} to ${esc(day(c.to))}${c.stats.hours ? `, contributing ${esc(hours(c.stats.hours))} over ${esc(c.stats.days_present)} working ${c.stats.days_present === 1 ? 'day' : 'days'}` : ''}.</p>
        ${c.report.skills.length ? `<p class="cert-skills">${c.report.skills.slice(0, 4).map(esc).join('<i>·</i>')}</p>` : ''}
        <div class="cert-foot">
          <div class="cert-meta"><span>Certificate no.</span><b>${esc(c.certificate_no)}</b><span>Issued ${esc(day(c.issued_at))}</span></div>
          <img class="cert-seal" src="${MARK}" alt="" width="180" height="180">
          ${sign(d)}
        </div>
        <p class="cert-check">Check this certificate at ${esc(d.site)}/students?verify=${esc(c.certificate_no)}</p>
        ${d.issuer_status ? `<p class="cert-issuer">Issued by ${esc(d.signer.name)}, ${esc(d.signer.title)}. ${esc(d.issuer_status)}</p>` : ''}
      </div>
    </article>`;
  }

  /* The free course (24 Dec 2026): passed the test after every video. */
  function course(d) {
    const c = d.course;
    return `${bar('Course certificate', true)}
    <article class="cert">
      <div class="cert-frame">
        <img class="cert-logo" src="${LOGO}" alt="Baselattice" width="1400" height="270">
        <p class="cert-kicker">Certificate of completion</p>
        <p class="cert-line">This is to certify that</p>
        <p class="cert-name">${esc(d.name)}</p>
        <p class="cert-line">has completed the BaseLattice course</p>
        <p class="cert-role">${esc(c.course)}</p>
        <p class="cert-line">passing the test after each of its ${esc(c.videos)} videos, with an average mark of ${esc(c.average)} out of ${esc(c.total)}.</p>
        ${(c.skills || []).length ? `<p class="cert-skills">${c.skills.slice(0, 4).map(esc).join('<i>·</i>')}</p>` : ''}
        <div class="cert-foot">
          <div class="cert-meta"><span>Certificate no.</span><b>${esc(c.certificate_no)}</b><span>Issued ${esc(day(c.issued_at))}</span></div>
          <img class="cert-seal" src="${MARK}" alt="" width="180" height="180">
          ${sign(d)}
        </div>
        <p class="cert-check">Check this certificate at ${esc(d.site)}/students?verify=${esc(c.certificate_no)}</p>
        ${d.issuer_status ? `<p class="cert-issuer">Issued by ${esc(d.signer.name)}, ${esc(d.signer.title)}. ${esc(d.issuer_status)}</p>` : ''}
      </div>
    </article>`;
  }

  function report(d) {
    const c = d.completion, r = c.report, s = c.stats;
    const nums = [[s.days_present, 'Days present'], [hours(s.hours), 'Worked'], [s.notes, 'End-of-day notes'], [s.tasks_done, 'Tasks finished'], [s.log_entries, s.log_label]];
    return `${bar('Contribution report')}
    <article class="sheet">
      <header class="doc-head"><img src="${LOGO}" alt="Baselattice" width="1400" height="270"><div class="doc-meta"><span>Contribution report</span><span>${esc(c.certificate_no)}</span><span>${esc(day(c.issued_at))}</span></div></header>
      <h1 class="doc-title">${esc(d.name)}</h1>
      <p class="doc-sub">${esc(c.role)} · ${esc(day(c.from))} to ${esc(day(c.to))}</p>
      <p class="doc-lead">${esc(r.summary)}</p>
      <div class="doc-nums">${nums.map(([v, l]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('')}</div>
      ${r.highlights.length ? `<h2>What ${esc(d.name.split(' ')[0])} contributed</h2><ul>${r.highlights.map(h => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
      ${r.skills.length ? `<h2>Skills built with AI</h2><div class="doc-chips">${r.skills.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
      <p class="doc-thanks">${esc(r.thanks)}</p>
      <p class="doc-small">Written by Rodo, the AI teammate at BaseLattice, from ${esc(d.name.split(' ')[0])}'s daily standups, end-of-day notes, tasks and work log, and checked by ${esc(d.signer.name)}.</p>
      <footer class="doc-foot">${sign(d)}</footer>
      ${d.issuer_status ? `<p class="doc-small" style="margin-top:14px">${esc(d.issuer_status)} This report is given by ${esc(d.signer.name)}, its founder, personally.</p>` : ''}
      <p class="doc-site">${esc(d.company)} · ${esc(d.site)}</p>
    </article>`;
  }

  function receipt(d) {
    const r = d.receipt, m = r.money, first = d.name.split(' ')[0];
    const when = t => esc(day(t, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
    return `${bar('Stipend receipt')}
    <article class="sheet">
      <header class="doc-head"><img src="${LOGO}" alt="Baselattice" width="1400" height="270"><div class="doc-meta"><span>Stipend receipt</span><span>${esc(r.no)}</span><span>${esc(day(r.created_at))}</span></div></header>
      <h1 class="doc-title">Stipend receipt</h1>
      <p class="doc-issuer">Paid by ${esc(d.signer.name)}, ${esc(d.signer.title)}, personally. ${esc(d.issuer_status || '')}</p>
      ${r.cancelled_at ? `<div class="doc-void"><b>Cancelled on ${esc(day(r.cancelled_at))}</b><span>${r.cancel_reason ? `${esc(r.cancel_reason)}. ` : ''}This receipt is not valid. Questions: ${esc(d.contact)}.</span></div>` : ''}
      <div class="doc-amount"><span>Amount paid</span><b>${esc(m.amount)}</b><span>to ${esc(d.name)} on ${esc(day(r.paid_on))}</span></div>
      <table class="doc-terms">
        <tr><th>Paid to</th><td>${esc(d.name)}</td></tr>
        <tr><th>For</th><td>Stipend for the BaseLattice student internship as ${esc(r.role)}${r.from ? `, ${esc(day(r.from))} to ${esc(day(r.to))}` : ''}</td></tr>
        <tr><th>Paid on</th><td>${esc(day(r.paid_on))}</td></tr>
        <tr><th>How</th><td>${esc(r.method)}</td></tr>
        ${r.reference ? `<tr><th>Reference</th><td class="mono">${esc(r.reference)}</td></tr>` : ''}
        ${r.note ? `<tr><th>Note</th><td>${esc(r.note)}</td></tr>` : ''}
        <tr><th>Receipt no.</th><td class="mono">${esc(r.no)}</td></tr>
      </table>
      <h2>Your stipend up to this payment</h2>
      <table class="doc-terms">
        <tr><th>Hours clocked</th><td>${esc(hours(r.hours))} at ${esc(m.hourly_rate)} an hour</td></tr>
        <tr><th>Stipend earned</th><td>${esc(m.earned)}</td></tr>
        ${r.first ? '' : `<tr><th>Paid before</th><td>${esc(m.paid_before)}</td></tr>`}
        <tr><th>This payment</th><td>${esc(m.amount)}</td></tr>
        <tr class="total"><th>${r.due > 0 ? 'Still to pay' : 'Total paid'}</th><td>${r.due > 0 ? `${esc(m.due)} <span class="doc-small">(paid ${esc(m.paid_total)} so far)</span>` : `${esc(m.paid_total)}`}</td></tr>
      </table>
      <p class="doc-small">The stipend is for the hours clocked in the students portal, inside the paid hours. This is a stipend for a learning internship, not a salary.</p>
      <footer class="doc-foot">${sign(d)}${r.cancelled_at && !r.received_at ? '' : `<div class="doc-accept"><span>${r.received_at ? 'Received and confirmed by' : 'To be confirmed by'}</span><b>${esc(d.name)}</b><span>${r.received_at ? `on ${when(r.received_at)} (${esc(d.zone || 'local time')}), in the students portal` : `${esc(first)} presses “I received this” in the students portal when the money arrives`}</span></div>`}</footer>
      <p class="doc-site">${esc(d.company)} · ${esc(d.site)}</p>
    </article>`;
  }

  /* ---------- the public certificate check ---------- */
  function verifyPage(start) {
    document.title = 'Check a certificate | BaseLattice';
    root.hidden = false;
    root.innerHTML = `<div class="verify"><img class="verify-logo" src="${LOGO}" alt="BaseLattice" width="1400" height="270">
      <p class="eyebrow">Students programme</p><h1>Check a certificate</h1>
      <p class="sub">Type the certificate number printed on a BaseLattice certificate, for example BL-INT-2026-ABC123 (an internship) or BL-CRS-2026-ABC123 (a course).</p>
      <form id="v-form" class="verify-form"><label class="sr" for="v-no">Certificate number</label><input id="v-no" name="no" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" placeholder="BL-INT-2026-… or BL-CRS-2026-…" required value="${esc(start || '')}"><button class="btn wine" type="submit">Check</button></form>
      <div id="v-out" aria-live="polite"></div></div>`;
    const out = document.getElementById('v-out'), input = document.getElementById('v-no');
    const row = (k, v) => v ? `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>` : '';
    async function check(no) {
      out.innerHTML = '<p class="sub">Checking…</p>';
      history.replaceState(null, '', `${location.pathname}?verify=${encodeURIComponent(no)}`);
      try {
        const r = await fetch(`/api/student/verify/${encodeURIComponent(no)}`), j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'The check did not work. Try again.');
        const c = j.certificate;
        if (!c.valid) {
          out.innerHTML = `<div class="verify-res bad"><b>${c.reason === 'format' ? 'This is not a BaseLattice certificate number' : 'No certificate has this number'}</b>
            <p>${c.reason === 'format' ? 'A certificate number looks like BL-INT-2026-ABC123 or BL-CRS-2026-ABC123. Check what you typed.' : `Check the number and try again. If it still does not match, the certificate is not one BaseLattice issued. Questions: hello@baselattice.com.`}</p></div>`;
          return;
        }
        TZ = 'UTC';
        if (c.kind === 'course') {
          out.innerHTML = `<div class="verify-res ok"><b>✓ Genuine certificate</b><p>BaseLattice issued this course certificate to ${esc(c.name)}.</p>
            <dl>${row('Name', c.name)}${row('Course', c.course)}${row('Result', `Passed all ${c.videos} tests, average mark ${c.average} out of ${c.total}`)}${row('Issued', day(c.issued_at))}${row('Certificate no.', c.certificate_no)}</dl>
            <p class="sub">Issued by ${esc(c.issuer.name)}, ${esc(c.issuer.title)}. ${esc(c.issuer_status || '')}</p></div>`;
          return;
        }
        out.innerHTML = `<div class="verify-res ok"><b>✓ Genuine certificate</b><p>BaseLattice issued this certificate to ${esc(c.name)}.</p>
          <dl>${row('Name', c.name)}${row('Role', c.role)}${row('Area', c.track)}${row('Dates', `${day(c.from)} to ${day(c.to)}`)}${c.hours ? row('Worked', `${hours(c.hours)} over ${c.days} working ${c.days === 1 ? 'day' : 'days'}`) : ''}${row('Issued', day(c.issued_at))}${row('Certificate no.', c.certificate_no)}</dl>
          <p class="sub">Issued by ${esc(c.issuer.name)}, ${esc(c.issuer.title)}. ${esc(c.issuer_status || '')}</p></div>`;
      } catch (e) { out.innerHTML = `<div class="verify-res bad"><b>Could not check</b><p>${esc(e.message)}</p></div>`; }
    }
    document.getElementById('v-form').addEventListener('submit', e => { e.preventDefault(); const no = input.value.trim(); if (no) check(no); });
    if (start) check(start); else input.focus();
  }
  if (!token) return verifyPage(params.get('verify'));

  const DRAW = { offer, certificate, course, report, receipt };
  const NAMES = { offer: 'Internship letter', certificate: 'Experience certificate', course: 'Course certificate', report: 'Contribution report', receipt: 'Stipend receipt' };
  root.hidden = false;
  root.innerHTML = '<p class="doc-wait">Opening your document…</p>';
  fetch(`/api/student/doc/${encodeURIComponent(token)}`).then(async r => {
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'This document could not be opened.');
    const d = j.document;
    if (d.time_zone) TZ = d.time_zone;
    document.title = `${NAMES[d.kind]} · ${d.name} | BaseLattice`;
    root.innerHTML = DRAW[d.kind](d);
    document.getElementById('doc-print').addEventListener('click', () => window.print());
  }).catch(e => {
    root.innerHTML = `<div class="doc-error"><img src="${MARK}" width="64" height="64" alt=""><h1>Document not found</h1><p>${esc(e.message)}</p></div>`;
  });
})();
