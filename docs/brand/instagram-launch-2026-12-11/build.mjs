import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(out, '../../..');
await fs.mkdir(path.join(out, 'assets'), {recursive:true});
const files = [
  ['public/assets/fonts/geist-latin.woff2', 'geist.woff2'],
  ['public/assets/fonts/geist-mono-latin.woff2', 'geist-mono.woff2'],
  ['public/shared/erica-one-latin.woff2', 'erica-one.woff2'],
  ['work/marketing-video-kit-2026-12-11/brand-assets/baselattice-logo-white-production.png', 'baselattice-white.png'],
  ['docs/brand/instagram-profile-2026-12-11/rodo-instagram-profile.png', 'rodo-portrait.png'],
];
for (const [src,dst] of files) await fs.copyFile(path.join(root,src),path.join(out,'assets',dst));

const posts = [
  {
    id:'01', title:'What is BaseLattice?', file:'01-what-is-baselattice.png',
    hook:'Big ambitions. Clear next steps.',
    caption:`You’ve got a business to build. And a hundred things competing for your attention.

Meet BaseLattice. We build tools that help founders and small-business owners understand their business, plan ahead and organise what happens next.

Our AI business companion, Rodo, starts with a conversation. Talk through a decision, draft a plan and bring your priorities into one workspace.

Big ambitions deserve clear next steps.

Follow along. We’re building for the people building businesses.

#BaseLattice #SmallBusiness #Entrepreneurship`,
    alt:'Black BaseLattice poster with the headline Big ambitions. Clear next steps. Supporting text describes business planning and AI support for founders and small businesses. Three connected lattice squares move from Idea to Plan to Next step, with the last square highlighted in mint.'
  },
  {
    id:'02', title:'Introducing Rodo', file:'02-introducing-rodo.png',
    hook:'Meet Rodo. Get it out of your head.',
    caption:`The idea you haven’t written down. The decision you keep coming back to. The next move you’re still figuring out.

Meet Rodo, your AI business companion from BaseLattice.

Talk through what’s on your mind. Turn a conversation into a draft plan. Organise tasks, responsibilities and dates in your workspace.

Rodo suggests. You review and decide.

What’s the first business question you’d bring to Rodo? Tell us below.

#BaseLattice #MeetRodo #BusinessPlanning`,
    alt:'Black BaseLattice poster introducing Rodo in large white lettering. Text reads Your AI business companion and Get it out of your head. A large portrait shows Rodo, a friendly mint-green plush bear with round glasses and a headset.'
  },
  {
    id:'03', title:'Request early access', file:'03-request-early-access.png',
    hook:'Make room for your next move.',
    caption:`That business decision you keep putting off? The plan you want to get out of your head?

Bring it to Rodo.

Request early access to BaseLattice and try our AI business companion. Talk through your business, review a draft plan and organise the work ahead.

Free during early access. No payment details required.

Tap the link in our bio to request access. We review each request and email an invitation code if approved.

Your next step starts with a conversation.

#BaseLattice #EarlyAccess #SmallBusinessOwners`,
    alt:'Mint-green BaseLattice poster with the black headline Make room for your next move. Supporting text introduces Rodo as an AI business companion. A large black band says Request early access with an arrow. Smaller text states Free during early access. No payment details. Requests reviewed. Invitation by email if approved.'
  }
];
for(const p of posts){
 await fs.writeFile(path.join(out,`${p.id}-caption.txt`),p.caption+'\n');
 await fs.writeFile(path.join(out,`${p.id}-alt-text.txt`),p.alt+'\n');
}
await fs.writeFile(path.join(out,'captions.json'),JSON.stringify(posts,null,2)+'\n');

const brand=`<img class="brand" src="assets/baselattice-white.png" alt="BaseLattice — Strategy & Research">`;
const footer=(end)=>`<footer><span>baselattice.com</span><span>${end}</span></footer>`;
const arrow=`<svg viewBox="0 0 70 70" fill="none" aria-hidden="true"><path d="M12 35H57M37 15L58 35L37 55" stroke="currentColor" stroke-width="4" stroke-linecap="square"/></svg>`;
await fs.writeFile(path.join(out,'artwork.html'),`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>BaseLattice · Launch artwork</title>
<style>
@font-face{font-family:Geist;src:url(assets/geist.woff2);font-weight:100 900}
@font-face{font-family:Mono;src:url(assets/geist-mono.woff2);font-weight:100 900}
@font-face{font-family:Erica;src:url(assets/erica-one.woff2);font-weight:400}
*{box-sizing:border-box}html,body{margin:0;background:#222}body{display:grid;gap:40px;width:1080px;font-family:Geist,Arial,sans-serif}
.post{width:1080px;height:1350px;position:relative;overflow:hidden;background:#000;color:#f8f8f4;isolation:isolate}
.brand{position:absolute;top:72px;left:80px;width:316px;height:auto}
.issue{position:absolute;right:80px;top:99px;font:20px Mono,monospace;letter-spacing:.04em;color:#a9b5b0}
h1,p{margin:0}h1{font-weight:600;letter-spacing:-.062em;line-height:1.015}
.eyebrow{font:22px Mono,monospace;letter-spacing:.07em;text-transform:uppercase;color:#bddfd3}
footer{position:absolute;left:80px;right:80px;bottom:65px;display:flex;justify-content:space-between;align-items:center;font-size:24px;letter-spacing:-.02em;color:#c4c6c3}
footer span:last-child{font:17px Mono,monospace;letter-spacing:.035em}
.one .eyebrow{position:absolute;top:232px;left:80px}
.one h1{position:absolute;left:72px;top:293px;font-size:137px}
.one h1 span{color:#c5e9dc}
.one .definition{position:absolute;top:767px;left:80px;font-size:36px;line-height:1.38;letter-spacing:-.025em;color:#c5c8c5}
.one .lattice{position:absolute;left:70px;top:918px;width:940px;height:282px}
.one .lattice text{font-family:Geist,sans-serif;font-size:26px;letter-spacing:-.025em}
.two h1{position:absolute;left:72px;top:234px;font-size:142px;line-height:1.12;white-space:nowrap}
.two h1 .rodo{font-family:Erica,Geist,sans-serif;font-weight:400;font-size:166px;letter-spacing:-.025em}
.two .sub{position:absolute;top:440px;left:80px;font-size:38px;line-height:1.35;letter-spacing:-.035em}
.two .tagline{position:absolute;top:499px;left:80px;font-size:32px;letter-spacing:-.025em;color:#b9dace}
.two .portrait{position:absolute;width:740px;height:740px;object-fit:contain;left:170px;top:543px;z-index:-1}
.three{background:#c5e9dc;color:#07150f}
.three .brand{filter:brightness(0)}
.three .issue{color:#4c685c}
.three .eyebrow{position:absolute;top:232px;left:80px;color:#355547}
.three h1{position:absolute;top:294px;left:72px;font-size:144px;line-height:.99}
.three .sub{position:absolute;top:784px;left:80px;font-size:36px;line-height:1.35;letter-spacing:-.025em;color:#284b3c}
.three .cta{position:absolute;left:80px;right:80px;top:928px;height:126px;background:#07150f;color:#f8fbf8;display:flex;align-items:center;justify-content:space-between;padding:0 35px;font-size:43px;letter-spacing:-.04em;font-weight:500}
.three .cta svg{width:60px;height:60px}
.three .access{position:absolute;top:1090px;left:80px;font-size:29px;line-height:1.45;letter-spacing:-.025em;color:#284b3c}
.three .access .review{display:block;font-size:24px;margin-top:6px;color:#3b5c4c}
.three footer{color:#284b3c}
</style></head><body>
<article class="post one" id="post-01" aria-label="What is BaseLattice?">
 ${brand}<span class="issue">01 / 03</span>
 <p class="eyebrow">Meet BaseLattice</p>
 <h1>Big ambitions.<br><span>Clear next<br>steps.</span></h1>
 <p class="definition">Business planning and AI support<br>for founders and small businesses.</p>
 <svg class="lattice" viewBox="0 0 940 282" fill="none" aria-label="Idea to plan to next step">
  <path d="M108 136H832" stroke="#32473e" stroke-width="2"/>
  <path d="M108 38L206 136L108 234L10 136Z" fill="#000" stroke="#51685c" stroke-width="2"/>
  <path d="M470 38L568 136L470 234L372 136Z" fill="#000" stroke="#829f90" stroke-width="2"/>
  <path d="M832 38L930 136L832 234L734 136Z" fill="#c5e9dc" stroke="#c5e9dc" stroke-width="2"/>
  <text x="108" y="145" text-anchor="middle" fill="#a8bcb1">Idea</text>
  <text x="470" y="145" text-anchor="middle" fill="#e6eee9">Plan</text>
  <text x="832" y="145" text-anchor="middle" fill="#07150f">Next step</text>
  <path d="M277 126L287 136L277 146M639 126L649 136L639 146" stroke="#9db4a7" stroke-width="2"/>
 </svg>
 ${footer('BIG AMBITIONS. CLEAR NEXT STEPS.')}
</article>
<article class="post two" id="post-02" aria-label="Introducing Rodo">
 ${brand}<span class="issue">02 / 03</span>
 <h1>Meet <span class="rodo">Rodo.</span></h1>
 <p class="sub">Your AI business companion.</p>
 <p class="tagline">Get it out of your head.</p>
 <img class="portrait" src="assets/rodo-portrait.png" alt="Rodo, the mint-green bear with round glasses and a headset">
 ${footer('A LITTLE HELP. A LITTLE HEADSPACE.')}
</article>
<article class="post three" id="post-03" aria-label="Request early access">
 ${brand}<span class="issue">03 / 03</span>
 <p class="eyebrow">For the people building businesses</p>
 <h1>Make room<br>for your<br>next move.</h1>
 <p class="sub">Try Rodo, your AI business companion.<br>Built by BaseLattice.</p>
 <div class="cta"><span>Request early access</span>${arrow}</div>
 <p class="access">Free during early access. No payment details.<span class="review">Requests reviewed. Invitation by email if approved.</span></p>
 ${footer('START WITH A CONVERSATION.')}
</article>
</body></html>`);

const escape=(s)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
await fs.writeFile(path.join(out,'index.html'),`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BaseLattice · Instagram launch</title><style>
@font-face{font-family:Geist;src:url(assets/geist.woff2);font-weight:100 900}*{box-sizing:border-box}body{margin:0;background:#111;color:#eee;font:16px/1.6 Geist,Arial,sans-serif}main{max-width:1440px;margin:auto;padding:52px 28px 70px}h1{font-size:clamp(32px,5vw,58px);line-height:1.06;letter-spacing:-.055em;margin:10px 0 18px}h2{font-size:24px;letter-spacing:-.03em;margin:0 0 8px}p{margin:0 0 20px;color:#bfc3bf}.kicker{font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#c5e9dc}.lead{max-width:750px}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:26px;margin-top:38px}article{min-width:0}article img{width:100%;height:auto;display:block;border:1px solid #333;margin-bottom:22px}a{color:#c5e9dc;text-underline-offset:4px}a:focus-visible,button:focus-visible{outline:3px solid #c5e9dc;outline-offset:4px}.actions{display:flex;gap:10px;flex-wrap:wrap;margin:12px 0 22px}button,.button{font:500 14px Geist,sans-serif;background:#c5e9dc;color:#07150f;border:0;border-radius:5px;padding:11px 16px;cursor:pointer;text-decoration:none}pre{font:15px/1.7 Geist,Arial,sans-serif;white-space:pre-wrap;overflow-wrap:anywhere;margin:0;padding:20px;background:#191919;border:1px solid #333;border-radius:6px}details{margin-top:18px}summary{cursor:pointer;color:#c5e9dc}.alt{font-size:14px;margin:12px 0 0}.note{margin-top:36px;max-width:820px;padding-top:24px;border-top:1px solid #333;font-size:14px}.status{font-size:13px;min-height:22px;color:#c5e9dc}.links{display:flex;gap:20px;flex-wrap:wrap}@media(max-width:900px){.grid{grid-template-columns:1fr;max-width:560px;margin-left:auto;margin-right:auto;gap:48px}main{padding:32px 18px}article img{max-width:540px}.lead{font-size:16px}}
</style></head><body><main><p class="kicker">BaseLattice · Instagram launch · 11 December 2026</p><h1>Big ambitions.<br>Clear next steps.</h1><p class="lead">Three connected launch posts for the BaseLattice page. Download each PNG and copy its matching caption. Each artwork is 1080 × 1350 pixels.</p><p class="links"><a href="BaseLattice-Instagram-Launch.zip" download>Download the complete kit</a><a href="all-captions.txt" download>All captions &amp; alt text</a><a href="artwork.html">Editable artwork source</a></p><div class="grid">
${posts.map(p=>`<article><img src="${p.file}" alt="${escape(p.alt)}"><h2>${p.id}. ${p.title}</h2><div class="actions"><a class="button" href="${p.file}" download>Download PNG</a><button type="button" data-copy="${p.id}">Copy caption</button><a class="button" href="${p.id}-caption.txt" download>Caption TXT</a></div><p class="status" id="status-${p.id}" role="status"></p><pre id="caption-${p.id}">${escape(p.caption)}</pre><details><summary>Instagram alt text</summary><p class="alt">${escape(p.alt)}</p></details></article>`).join('\n')}
</div><p class="note">Publish order: 01 → 02 → 03. Captions are ready to paste. For the early-access post, set the profile’s website link to <a href="https://baselattice.com/start">baselattice.com/start</a>. Upload the supplied alt text in Instagram’s accessibility settings. Early access is reviewed; approved requests receive an invitation code by email. These files are local deliverables; no posts have been published.</p></main><script>
for(const button of document.querySelectorAll('[data-copy]'))button.addEventListener('click',async()=>{const id=button.dataset.copy;const content=document.querySelector('#caption-'+id).textContent;try{await navigator.clipboard.writeText(content);document.querySelector('#status-'+id).textContent='Caption copied.';}catch{const range=document.createRange();range.selectNodeContents(document.querySelector('#caption-'+id));const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);document.querySelector('#status-'+id).textContent='Caption selected. Press Command+C or Ctrl+C to copy.';}});
</script></body></html>`);
await fs.writeFile(path.join(out,'all-captions.txt'),`BASELATTICE — THREE-POST INSTAGRAM LAUNCH\nCreated 11 December 2026\nFormat: 1080 × 1350 PNG (portrait 4:5).\nPublish in order: 01, 02, 03.\nProfile website for early access: https://baselattice.com/start\n\n`+posts.map(p=>`${p.id}. ${p.title.toUpperCase()}\nArtwork: ${p.file}\n\n${p.caption}\n\nALT TEXT\n${p.alt}\n\n`).join('\n'));
console.log(JSON.stringify({output:out,posts:posts.map(p=>({file:p.file,captionCharacters:p.caption.length}))}));
