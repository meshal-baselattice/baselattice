/* STUDENTS module: reading documents for signed-in students (the portal's Reading page).
   Each reading is trusted HTML written by the BaseLattice team, drawn inside the portal's article
   style. The list (no body) goes out with /api/student/me; the body comes from
   GET /api/student/readings/:id, for signed-in students only. To add a reading, add an entry here.
   tracks: the areas a reading is written for. Students in other areas see it too, marked optional. */

const AI_VIDEO_CASE_STUDY = `
<p class="lead">One small brand made three AI-generated Instagram Reels in one night with a paid video API, and learned that it costs about USD 5–20 per finished Reel. This reading uses that real project as a case study.</p>

<p><b>The case study.</b> BaseLattice's mascot is Rodo, a fluffy beige plush bunny. The team used BytePlus Seedance 2.5, a text-to-video AI model, to make short videos of Rodo for Instagram and YouTube. It then stopped using the service because of cost.</p>

<p><b>What you will learn:</b></p>
<ul>
  <li>What an AI video API is, and the parts of a typical AI platform console</li>
  <li>How a video request works, step by step</li>
  <li>How tokens turn into money, with real numbers</li>
  <li>A production method that keeps a character looking the same in every shot</li>
  <li>What the first second of a Reel does to the skip rate</li>
  <li>How to control cost, keys, copyright and brand risk</li>
  <li>A brief to design your own AI video tool</li>
</ul>
<p class="note">Prices and features are as seen in December 2026. Check the provider's current pages before you rely on them.</p>

<h2 id="platform">1. AI video APIs and the platform behind them</h2>
<p>An AI video API is a web service that turns a text description, and optionally reference pictures, into a video clip. Your program sends a request and the provider's servers do the heavy computing. You pay per use.</p>
<p>The case study used <b>BytePlus ModelArk</b>, an AI model platform, and its video model <b>Seedance 2.5</b>. Other providers offer similar models; the ideas carry over.</p>
<p><b>What the model can do (December 2026):</b></p>
<ul>
  <li>Text to video, guided by reference images</li>
  <li>Clips of 4–30 seconds</li>
  <li>Aspect ratios such as 9:16 (Reels, Shorts) and 16:9 (YouTube)</li>
  <li>480p drafts and 1080p finals</li>
  <li>Generated sound: effects, music and dialogue</li>
</ul>
<p><b>Console modules.</b> A platform console is the website where you manage the service. ModelArk's menu is typical:</p>
<table class="tbl">
  <thead><tr><th>Module</th><th>What it is for</th><th>Why a marketer cares</th></tr></thead>
  <tbody>
    <tr><td>Model catalog</td><td>Lists the models and their prices</td><td>Choose the model that fits budget and quality</td></tr>
    <tr><td>Playground</td><td>Try a model in the browser, no code</td><td>Test ideas before paying for automation</td></tr>
    <tr><td>Model activation</td><td>Switch a model on for your account</td><td>Nothing works until the model is activated</td></tr>
    <tr><td>API keys</td><td>Create, disable and delete secret keys</td><td>The key is what lets software spend your money</td></tr>
    <tr><td>Usage</td><td>Token use per model and day</td><td>See what each video really cost</td></tr>
    <tr><td>Billing</td><td>Bills, payment methods, budgets</td><td>Where charges land; remove the card here</td></tr>
    <tr><td>Documentation</td><td>Parameters, limits, examples</td><td>The rules every request must follow</td></tr>
  </tbody>
</table>

<h2 id="request">2. How a video request works</h2>
<p>Video generation takes minutes, so the API works as a job queue: you submit a task, check on it, then download the result.</p>
<ol>
  <li><b>Create the task.</b> Send a request with your secret key, the model name, the prompt, the reference images and the settings. The reply is a task ID.</li>
  <li><b>Check the status.</b> Ask about the task every 20 seconds or so. It moves from queued to running to succeeded (or failed).</li>
  <li><b>Download the video.</b> A finished task returns a video link that expires after 24 hours, so download it straight away.</li>
</ol>
<p>An individual account can run 3 tasks at the same time; extra tasks wait in a queue.</p>
<table class="tbl">
  <thead><tr><th>Setting</th><th>Example</th><th>What it does</th></tr></thead>
  <tbody>
    <tr><td>model</td><td class="mono">dreamina-seedance-2-5-260628</td><td>Which AI model runs the job</td></tr>
    <tr><td>text</td><td>the prompt</td><td>Describes the scene, action, camera and sound</td></tr>
    <tr><td>image</td><td>Rodo photos</td><td>Reference images the model must stay true to</td></tr>
    <tr><td>ratio</td><td>9:16 or 16:9</td><td>Vertical for Reels, wide for YouTube</td></tr>
    <tr><td>duration</td><td>4–30</td><td>Length in seconds; the biggest cost driver</td></tr>
    <tr><td>resolution</td><td>480p or 1080p</td><td>Picture quality; 1080p costs about 5 times more</td></tr>
    <tr><td>draft</td><td>true</td><td>Makes a cheap 480p preview</td></tr>
    <tr><td>generate_audio</td><td>true</td><td>Adds sound to the clip</td></tr>
  </tbody>
</table>
<p><b>Draft first, final second.</b> A draft is a cheap 480p preview. When it is approved, a final request points at the draft and asks for 1080p. The final keeps the same motion and framing, so what you approved is what you get.</p>
<p><b>Sound in the prompt.</b> Seedance reads sound cues by bracket type: (music), &lt;sound effect&gt; and {dialogue}.</p>

<h2 id="cost">3. Tokens and cost</h2>
<p>One night of experiments used about 5 million tokens, roughly USD 23–58. Cost grows with seconds of video and with resolution.</p>
<p><b>What a token is.</b> The unit the provider counts work in. For video, the number of tokens depends on how many seconds you generate and at what resolution. The price is set per 1,000 tokens.</p>
<p class="formula">cost (USD) = tokens ÷ 1,000 × price per 1,000 tokens</p>
<p>The listed Seedance 2.5 price was USD 0.0047–0.0117 per 1,000 tokens, depending on the tier, so costs below are given as a range.</p>
<table class="tbl">
  <thead><tr><th>Quality</th><th>Tokens per second</th><th>USD per second</th><th>USD for a 16 s Reel</th></tr></thead>
  <tbody>
    <tr><td>480p draft</td><td class="mono">about 9,700</td><td class="mono">0.05–0.11</td><td class="mono">0.73–1.82</td></tr>
    <tr><td>1080p final</td><td class="mono">about 49,000</td><td class="mono">0.23–0.57</td><td class="mono">3.69–9.19</td></tr>
  </tbody>
</table>
<p><b>Worked example.</b> A 4-second 1080p clip used 196,425 tokens: about USD 0.92 at the low price and USD 2.30 at the high one. Four such clips make a 16-second Reel, so USD 3.70–9.20 for the finals alone.</p>
<table class="tbl">
  <thead><tr><th>Video</th><th>Drafts</th><th>Finals</th><th>Tokens</th><th>USD</th></tr></thead>
  <tbody>
    <tr><td>Intro Reel, 18 s</td><td class="mono">9</td><td class="mono">4</td><td class="mono">1,779,994</td><td class="mono">8.40–20.80</td></tr>
    <tr><td>Warehouse Reel, 26 s</td><td class="mono">11</td><td class="mono">6</td><td class="mono">1,750,915</td><td class="mono">8.20–20.50</td></tr>
    <tr><td>Claw machine Reel, 16 s</td><td class="mono">4</td><td class="mono">4</td><td class="mono">941,020</td><td class="mono">4.40–11.00</td></tr>
    <tr><td>Desert film (16:9), not finished</td><td class="mono">5</td><td class="mono">0</td><td class="mono">242,185</td><td class="mono">1.10–2.80</td></tr>
  </tbody>
</table>
<p><b>Where the money really goes.</b></p>
<ul>
  <li><b>Experiments, not finals.</b> The first Reel needed 9 drafts for 4 final clips, because the story changed several times.</li>
  <li><b>Failed ideas still cost.</b> Every draft is billed, including the ones you throw away.</li>
  <li><b>Automatic card billing.</b> The account charged a saved card with no spending cap set by the team.</li>
</ul>
<p>The lesson for a marketing budget: a paid video API suits a few “hero” videos, not daily posting.</p>

<h2 id="workflow">4. Production workflow and prompt rules</h2>
<p>The method that worked: one short clip per story moment, cheap drafts first, then joining the clips on a laptop. Asking for a whole story in one clip failed.</p>
<ol>
  <li><b>Story:</b> write 4–6 moments, each one action (“the claw grabs the toy next to him”).</li>
  <li><b>One clip per moment:</b> 4–5 seconds each.</li>
  <li><b>Drafts:</b> generate every clip at 480p.</li>
  <li><b>Review:</b> pull 4 frames from each draft onto one contact sheet.</li>
  <li><b>Redo:</b> regenerate only the weak clips, at about USD 0.20–0.50 each.</li>
  <li><b>Finals:</b> turn the approved drafts into 1080p.</li>
  <li><b>Edit:</b> join the clips and add the text hook, logo and cover, at no API cost.</li>
  <li><b>Publish:</b> post with a scheduler and add the platform's AI-content label.</li>
</ol>
<p><b>Every prompt has two parts.</b></p>
<ul>
  <li><b>A style block, identical in every clip:</b> the character lock, the setting, the camera and look, and the bans. For example: “Rodo is the fluffy beige plush bunny in @Image1 and @Image2 … his body never blurs, stretches or changes shape” and “No logos, no brand names, no text, no human faces, no music.”</li>
  <li><b>The action, different in each clip:</b> one small, clear action plus its sounds.</li>
</ul>
<table class="tbl">
  <thead><tr><th>What we wrote</th><th>What happened</th><th>Better prompt</th></tr></thead>
  <tbody>
    <tr><td>A 15 s story with 4 moments</td><td>Actions skipped, camera drifted</td><td>One clip per moment</td></tr>
    <tr><td>Rodo jumps and runs fast</td><td>The character blurred</td><td>Small movements only</td></tr>
    <tr><td>Rodo sees the claw</td><td>He just smiled</td><td>Shocked, paws on cheeks, mouth a round “o”, not smiling</td></tr>
    <tr><td>Rodo sneaks away, front view</td><td>Looked flat</td><td>Side view, tiptoe, whole-head turns left and right</td></tr>
    <tr><td>Rodo walks out of the machine</td><td>Turned into a bear for a moment</td><td>Stays upright, both ears always visible</td></tr>
    <tr><td>Car accessories shop</td><td>A real car brand emblem appeared</td><td>All items unbranded, no logos</td></tr>
    <tr><td>Cheerful arcade beep</td><td>Blocked as a copyright risk</td><td>Low mechanical hum</td></tr>
  </tbody>
</table>
<p><b>Music goes on last.</b> Each clip makes its own sound, so music generated in separate clips does not line up across cuts. Generate clips with sound effects only, then add one music track in the edit or in the app.</p>

<h2 id="marketing">5. Marketing lessons</h2>
<p>The first Reel had a 30% skip rate because nothing happened in its first second. The next Reel was built around the first frame.</p>
<p><b>Skip rate</b> is the share of viewers who swipe away in the first moments. A cute but slow opening loses them before the story starts.</p>
<table class="tbl">
  <thead><tr><th></th><th>Intro Reel</th><th>Claw machine Reel</th></tr></thead>
  <tbody>
    <tr><td>First frame</td><td>Rodo arrives slowly from above</td><td>Rodo already shocked, claw dropping</td></tr>
    <tr><td>Text hook</td><td>None</td><td>“He refused to be won” from frame 1 to 3 s</td></tr>
    <tr><td>Length</td><td>18 s</td><td>16 s</td></tr>
    <tr><td>Caption ending</td><td>Statement</td><td>Question: “Would you try to win him?”</td></tr>
  </tbody>
</table>
<ul>
  <li><b>Cover text placement.</b> Keep text off the character's face, and inside the area the profile grid shows when it crops the cover.</li>
  <li><b>One character, many places.</b> A mascot in recognisable local settings (a Dubai warehouse, a mall arcade, the desert) gives a series feel without a logo on screen.</li>
  <li><b>Aspect ratio per platform.</b> 9:16 for Reels and Shorts; 16:9 for a normal YouTube video. Plan it before generating: changing it later means paying again.</li>
  <li><b>AI disclosure.</b> Instagram has an “AI info” label. Some posting tools cannot set it, so turn it on by hand after posting.</li>
  <li><b>Posting tools fail sometimes.</b> Instagram once rejected an upload with a temporary error; a retry seconds later worked. Check that every post actually went live.</li>
</ul>

<h2 id="risks">6. Risks and governance</h2>
<p>The biggest risk was cost without a ceiling: the account billed a card automatically and nothing stopped spending. Every team using a paid AI API needs rules for money, keys, rights and brand safety.</p>
<table class="tbl">
  <thead><tr><th>Risk</th><th>What happened or could happen</th><th>Control</th></tr></thead>
  <tbody>
    <tr><td>Runaway cost</td><td>USD 23–58 in one night of experiments</td><td>Daily and monthly caps; a cost estimate before every run; a cost log per video</td></tr>
    <tr><td>Leaked API key</td><td>Anyone with the key can spend your money</td><td>Keep keys in a secrets file, never in code, chats or screenshots; delete unused keys</td></tr>
    <tr><td>False copyright flag</td><td>Some clips were blocked because the generated sound looked like copyrighted audio</td><td>Reword sound cues and retry; keep music out of generated clips</td></tr>
    <tr><td>Real brands in AI output</td><td>A real car emblem appeared uninvited</td><td>Ban logos and brand names in every prompt; check every frame before posting</td></tr>
    <tr><td>Undisclosed AI content</td><td>Viewers and platforms expect AI labels</td><td>Turn on the platform's AI label for every AI video</td></tr>
    <tr><td>Account clean-up</td><td>A forgotten account keeps a card and live keys</td><td>Delete keys, pay the last bill, remove the card, close the account</td></tr>
  </tbody>
</table>
<p>How the case study ended: the team deleted the API key, removed it from the project's secrets file and began closing the account.</p>

<h2 id="brief">7. Student brief: build us a tool like this</h2>
<p class="callout">Can you build a “Rodo Video Studio” that makes character videos like these at a fraction of the cost? It should turn a one-line idea into a ready-to-post video, with the AI engine as a part that can be swapped.</p>
<p>Training a new video AI model is not part of the brief: it needs very large computing power and data. The value is in the pipeline around the model.</p>
<figure class="diagram">
<svg viewBox="0 0 760 380" role="img" aria-label="Every run passes the budget guard before any engine spends money" font-size="13" font-family="inherit">
  <defs><marker id="rd-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#a89fa2"/></marker></defs>
  <text x="24" y="32" font-size="15" font-weight="600" fill="#1b1416">Every run passes the budget guard before any engine spends money</text>
  <g fill="none" stroke="#a89fa2" stroke-width="1.25">
    <path d="M180 96H202" marker-end="url(#rd-arrow)"/><path d="M358 96H380" marker-end="url(#rd-arrow)"/><path d="M536 96H558" marker-end="url(#rd-arrow)"/>
    <path d="M636 122V172" marker-end="url(#rd-arrow)"/><path d="M100 268V304" marker-end="url(#rd-arrow)"/><path d="M180 304V268" marker-end="url(#rd-arrow)"/>
    <path d="M240 330H272" marker-end="url(#rd-arrow)"/><path d="M488 330H520" marker-end="url(#rd-arrow)"/>
  </g>
  <g fill="none" stroke="#a89fa2" stroke-width="1.25">
    <rect x="24" y="70" width="156" height="52" rx="8"/><rect x="202" y="70" width="156" height="52" rx="8"/><rect x="380" y="70" width="156" height="52" rx="8"/>
    <rect x="24" y="304" width="216" height="52" rx="8"/><rect x="272" y="304" width="216" height="52" rx="8"/><rect x="520" y="304" width="216" height="52" rx="8"/>
  </g>
  <rect x="24" y="172" width="712" height="96" rx="8" fill="#f7f3f4" stroke="#a89fa2" stroke-width="1.25"/>
  <g fill="none" stroke="#a89fa2" stroke-width="1.25"><rect x="40" y="204" width="216" height="48" rx="8" fill="#fff"/><rect x="272" y="204" width="216" height="48" rx="8" fill="#fff"/><rect x="504" y="204" width="216" height="48" rx="8" fill="#fff"/></g>
  <rect x="558" y="70" width="156" height="52" rx="8" fill="#f6e9ec" stroke="#7a1530" stroke-width="2"/>
  <g text-anchor="middle">
    <text x="102" y="92" font-weight="600" fill="#1b1416">One-line idea</text><text x="102" y="110" font-size="11.5" fill="#6f6669">from the marketer</text>
    <text x="280" y="92" font-weight="600" fill="#1b1416">Story planner</text><text x="280" y="110" font-size="11.5" fill="#6f6669">4–6 moments + hook</text>
    <text x="458" y="92" font-weight="600" fill="#1b1416">Prompt builder</text><text x="458" y="110" font-size="11.5" fill="#6f6669">style block + action</text>
    <text x="636" y="92" font-weight="600" fill="#1b1416">Budget guard</text><text x="636" y="110" font-size="11.5" fill="#7a1530">estimate + cap</text>
    <text x="148" y="224" font-weight="600" fill="#1b1416">Free mode</text><text x="148" y="242" font-size="11.5" fill="#6f6669">animate mascot pictures</text>
    <text x="380" y="224" font-weight="600" fill="#1b1416">Rented GPU</text><text x="380" y="242" font-size="11.5" fill="#6f6669">open-weight model, hourly</text>
    <text x="612" y="224" font-weight="600" fill="#1b1416">Paid API</text><text x="612" y="242" font-size="11.5" fill="#6f6669">only behind the guard</text>
    <text x="132" y="326" font-weight="600" fill="#1b1416">Review page</text><text x="132" y="344" font-size="11.5" fill="#6f6669">frames per clip</text>
    <text x="380" y="326" font-weight="600" fill="#1b1416">Editor</text><text x="380" y="344" font-size="11.5" fill="#6f6669">join, hook text, cover, music</text>
    <text x="628" y="326" font-weight="600" fill="#1b1416">Publisher</text><text x="628" y="344" font-size="11.5" fill="#6f6669">caption, title, AI label</text>
    <text x="256" y="320" font-size="11.5" fill="#6f6669">ok</text>
  </g>
  <text x="40" y="192" font-weight="600" fill="#1b1416">Engine switch: one engine per video</text>
  <text x="188" y="290" font-size="11.5" fill="#6f6669">redo</text>
</svg>
<figcaption>Proposed architecture. The budget guard sits between planning and generation, so no engine runs until a cost estimate is approved. A rejected clip loops back to the engine; an approved one moves on to editing.</figcaption>
</figure>
<p><b>What the tool must do:</b></p>
<ol>
  <li><b>Story planner:</b> turn a one-line idea into 4–6 moments plus a text hook for the first second.</li>
  <li><b>Prompt builder:</b> combine a fixed character style block with each moment's action.</li>
  <li><b>Budget guard:</b> estimate the cost before every run, ask for approval, enforce daily and monthly caps, and log the cost per video.</li>
  <li><b>Engine switch:</b> choose between at least two of: free mode (animate existing mascot pictures with motion, backgrounds and text), rented GPU mode (an open-weight video model on a GPU rented by the hour) and paid API mode (only behind the budget guard).</li>
  <li><b>Review page:</b> a contact sheet of frames per clip with approve and redo buttons. Nothing reaches the final stage without approval.</li>
  <li><b>Editor:</b> join clips, add the hook text, logo, cover and one music track, in 9:16 and 16:9.</li>
  <li><b>Publisher:</b> export ready-to-post folders with caption, cover and title, plus a reminder to set the AI label.</li>
</ol>
<p><b>Deliverables:</b></p>
<ul>
  <li>A working prototype with a 5-minute demo video</li>
  <li>One 15–20 second Rodo Reel made with the tool</li>
  <li>A cost sheet comparing your engine with the case study's numbers</li>
  <li>A one-page note on risks: cost, keys, copyright, brand safety, AI disclosure</li>
</ul>
<table class="tbl">
  <thead><tr><th>How entries are judged</th><th>Weight</th></tr></thead>
  <tbody>
    <tr><td>Cost per finished 16 s video</td><td class="mono">30%</td></tr>
    <tr><td>Character looks the same in every shot</td><td class="mono">25%</td></tr>
    <tr><td>Strength of the first second (hook)</td><td class="mono">20%</td></tr>
    <tr><td>Ease of use for a non-programmer marketer</td><td class="mono">15%</td></tr>
    <tr><td>Risk controls built in</td><td class="mono">10%</td></tr>
  </tbody>
</table>

<h2 id="glossary">Glossary</h2>
<table class="tbl">
  <thead><tr><th>Term</th><th>Meaning</th></tr></thead>
  <tbody>
    <tr><td>API</td><td>A way for one program to ask another service to do work, over the internet</td></tr>
    <tr><td>API key</td><td>A secret code that identifies your account to the API and lets it bill you</td></tr>
    <tr><td>Aspect ratio</td><td>Width to height of the video: 9:16 vertical, 16:9 widescreen</td></tr>
    <tr><td>Draft</td><td>A cheap low-resolution preview clip used to check an idea</td></tr>
    <tr><td>Final</td><td>The full-quality clip made from an approved draft</td></tr>
    <tr><td>Hook</td><td>What happens in the first second to stop the viewer scrolling</td></tr>
    <tr><td>Open-weight model</td><td>An AI model whose files are published, so you can run it on your own or rented hardware</td></tr>
    <tr><td>Prompt</td><td>The text description that tells the model what to make</td></tr>
    <tr><td>Reference image</td><td>A picture the model uses to keep a character or object looking right</td></tr>
    <tr><td>Resolution</td><td>Picture detail, such as 480p or 1080p</td></tr>
    <tr><td>Skip rate</td><td>The share of viewers who swipe away early</td></tr>
    <tr><td>Task</td><td>One generation job on the provider's servers, tracked by a task ID</td></tr>
    <tr><td>Token</td><td>The unit an AI provider counts work in, and bills by</td></tr>
  </tbody>
</table>
`;

const MODULES_BEGINNERS = `
<p class="lead">In a BaseLattice workspace, almost everything the business keeps lives in <b>modules</b>. Rodo makes them for each business, with no code. This guide explains what a module is, how one is made, and how to use it, step by step.</p>

<p><b>What you will learn:</b></p>
<ul>
  <li>What a module, a record and a field are</li>
  <li>How Rodo makes modules: after the interview, and later from the chat</li>
  <li>How to add, find, change and share records</li>
  <li>How to change a module, by asking Rodo</li>
  <li>What the owner can do and what a teammate can do</li>
  <li>One short exercise for your area</li>
</ul>
<p class="note">As the workspace works in December 2026. Words in quotes are the words you see on the screen.</p>

<h2 id="what">1. What a module is</h2>
<p>Think of a module as a <b>notebook made for one job</b> in the business. A small sweets business might have a Buyers module, an Orders module and a Stock module. A tailoring shop might have Customers, Measurements and Deliveries instead. Every business gets different ones, because Rodo makes them from what the owner told him.</p>
<table class="tbl">
  <thead><tr><th>Word</th><th>What it means</th><th>Example (sweets business)</th></tr></thead>
  <tbody>
    <tr><td>Module</td><td>A notebook for one job</td><td>Orders</td></tr>
    <tr><td>Record</td><td>One page in that notebook: one thing the business keeps</td><td>One order from Bake Land</td></tr>
    <tr><td>Field</td><td>One line to fill in on that page</td><td>Buyer, date, items, amount</td></tr>
  </tbody>
</table>
<p>Only <b>Team</b> and <b>Tasks</b> are built into every new workspace. Everything else is a module Rodo made.</p>

<h2 id="made">2. How a module is made</h2>
<p><b>At the start.</b> The owner does the onboarding interview with Rodo and talks about how the business works. When the interview ends, the workspace is created straight away, and Rodo starts making the modules he heard about. You see “Preparing your modules” while he works. There is no form to fill in and nothing to approve.</p>
<p><b>Later, from the chat.</b> When the owner needs to keep something new, they tell Rodo in their own words, for example:</p>
<ul>
  <li>“I want to keep my buyers and what each one usually orders.”</li>
  <li>“I need to track which orders are paid.”</li>
</ul>
<p>Rodo answers with a suggestion card. The owner taps <b>Add</b>, and the new module is ready in <b>Modules</b> in about a minute.</p>
<p><b>When a module needs the team.</b> Most modules switch on at once. If one needs something the platform does not do yet, it shows “Review needed” and the team checks it first. Some can be tried first in “Test mode”, with sample records that never touch the real ones.</p>

<h2 id="use">3. Using a module, step by step</h2>
<ol>
  <li><b>Open Modules.</b> You see a card for each module Rodo made. Use “Find a module” to search.</li>
  <li><b>Open a module.</b> You see its records as a list. Use the search box at the top to find one.</li>
  <li><b>Add a record.</b> Press the “New …” button (for example “New buyer”), fill in the fields and save. Some fields fill themselves: choose a buyer and their details come in; type quantities and the total works itself out. The figures come from the server, so they are the same on the web and on the iPhone.</li>
  <li><b>Open a record.</b> Tap it to see all its fields. Change what you need and save.</li>
  <li><b>Read its story.</b> Under the record is its <b>Story</b>: who added it, what changed, and notes. Write a note with “Add a note or paste a link…”.</li>
  <li><b>Share it.</b> Some records, such as an order or a quote, can be shared as a PDF with “Share”.</li>
  <li><b>Bring in old data.</b> The owner can import a list from Excel or CSV (up to 3 MB) instead of typing it, and undo the import if it went wrong.</li>
</ol>

<h2 id="change">4. Changing a module</h2>
<p>A module is never fixed. On a module's details page, under “Change or add something”, the owner tells Rodo what to change and presses “Ask Rodo to change it”, for example:</p>
<ul>
  <li>“Add a field for the buyer’s WhatsApp number.”</li>
  <li>“Make the delivery date required.”</li>
</ul>
<p>Rodo changes the module, and the records already in it are kept. Small changes go live straight away, and the owner can go back to the previous version. Bigger ones wait for the owner to preview them, and anything new is checked by the team first.</p>

<h2 id="who">5. Owner and teammates</h2>
<p>The owner can invite people from <b>Team</b>. What each one can do:</p>
<table class="tbl">
  <thead><tr><th>Action</th><th>Owner</th><th>Teammate</th></tr></thead>
  <tbody>
    <tr><td>See records in the modules</td><td>Yes</td><td>Yes</td></tr>
    <tr><td>Add and change records</td><td>Yes</td><td>Yes</td></tr>
    <tr><td>Change the status of their own tasks</td><td>Yes</td><td>Yes</td></tr>
    <tr><td>Delete records</td><td>Yes</td><td>No</td></tr>
    <tr><td>Import a file</td><td>Yes</td><td>No</td></tr>
    <tr><td>Chat with Rodo, make or change modules</td><td>Yes</td><td>No</td></tr>
  </tbody>
</table>
<p class="note">Testing as a teammate? Open the teammate's invite link in a different browser or a private window. Joining in the owner's own browser signs the owner out.</p>

<h2 id="try">6. Try it in your area</h2>
<p><b>QA.</b> Make a test business with “Get my onboarding link” and do the interview. Then: (1) open Modules and check that each module fits what you told Rodo; (2) add, change and search records in one module; (3) ask Rodo in the chat for a new module and time how long it takes to appear; (4) ask Rodo to add one field; (5) invite a teammate and check the table above is true. Log anything that does not match as a bug, with steps.</p>
<p><b>Content.</b> Pick one module from a test business (ask a QA teammate or the team to show you one). Write a 30-second Reel script that shows a business owner asking Rodo for it and using it the next day. Use the real words on the screen.</p>
<p><b>Tech.</b> Watch “Tech lesson 6: Understand how Rodo builds a module”. Then explain in your notes, in three sentences, why adding a module needs no code and no deploy: the module is data that one renderer draws.</p>

<h2 id="glossary">Glossary</h2>
<table class="tbl">
  <thead><tr><th>Term</th><th>Meaning</th></tr></thead>
  <tbody>
    <tr><td>Module</td><td>A list Rodo makes for one job in the business, such as Buyers or Orders</td></tr>
    <tr><td>Record</td><td>One entry in a module, such as one buyer or one order</td></tr>
    <tr><td>Field</td><td>One piece of information on a record, such as a phone number or a date</td></tr>
    <tr><td>Story</td><td>A record's history: who added it, what changed, and notes</td></tr>
    <tr><td>Import</td><td>Bringing many records in at once from an Excel or CSV file</td></tr>
    <tr><td>Test mode</td><td>Trying a module with sample records that do not touch real ones</td></tr>
    <tr><td>Review needed</td><td>The team checks a module before it switches on</td></tr>
    <tr><td>Teammate</td><td>A person the owner invited from Team; adds and changes records</td></tr>
  </tbody>
</table>
`;

export const READINGS = [
  {
    id: 'modules-for-beginners',
    title: 'Modules for beginners: how a BaseLattice workspace works',
    short: 'Modules',
    summary: 'What a module, a record and a field are, how Rodo makes modules from the interview and the chat, how to add, find, change and share records, who can do what, and one exercise for your area.',
    minutes: 8,
    published: '2026-12-23',
    html: MODULES_BEGINNERS,
  },
  {
    id: 'ai-video-apis-case-study',
    title: 'AI video APIs for digital marketing: a case study',
    short: 'Case study',
    summary: 'How a small brand made three AI Reels with a paid video API: the platform, requests, token costs, prompt rules, the skip-rate lesson, risks, and a brief to build our own tool.',
    minutes: 15,
    published: '2026-12-17',
    tracks: ['content'],
    html: AI_VIDEO_CASE_STUDY,
  },
];

/* The list sent with /api/student/me: everything except the body. own: written for their area. */
export const readingList = track => READINGS.map(({ html, ...r }) => ({ ...r, own: !r.tracks || r.tracks.includes(track) }));
export const readingById = id => READINGS.find(r => r.id === id) || null;
