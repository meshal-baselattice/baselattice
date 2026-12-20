/* Students portal: the internship documents, opened from a private link in an email
   (students.baselattice.com/?doc=<token>). Works on any device, needs no sign-in, and prints to A4
   (the certificate in landscape) so the student can save it as a PDF.
     offer        the internship letter: role, dates, hours, rate, estimated stipend and the terms the
                  student accepted. Given by the founder personally (BaseLattice is not yet registered).
     certificate  the experience certificate
     report       the contribution report Rodo wrote from the student's standups, notes, tasks and log
   Server: GET /api/student/doc/:token (server/students-docs.js). */
(() => {
  const token = new URLSearchParams(location.search).get('doc');
  if (!token) return;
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

  const DRAW = { offer, certificate, report };
  const NAMES = { offer: 'Internship letter', certificate: 'Experience certificate', report: 'Contribution report' };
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
