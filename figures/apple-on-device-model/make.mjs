// Builds the post's figures from its measurements: node figures/apple-on-device-model/make.mjs
import fs from 'node:fs';
import path from 'node:path';
const DIR = path.dirname(new URL(import.meta.url).pathname);
const save = (name, html) => fs.writeFileSync(path.join(DIR, `${name}.html`), html.replace(/\n\s*/g, '') + '\n');
const n = v => v.toLocaleString('en-US');
const pct = (a, b) => `${Math.round(a / b * 100)}%`;

const legend = items => `<ul class="fig-legend">${items.map(([name, c]) => `<li><i ${c === 'free' ? 'class="free"' : `style="--c:var(--${c})"`}></i>${name}</li>`).join('')}</ul>`;
const table = (head, rows, label = 'Show the numbers') => `<details><summary>${label}</summary><div class="scroll"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
const figure = ({ title, sub, body, caption = '', cls = '', attrs = '' }) => `<figure class="fig ${cls}" ${attrs}><p class="fig-title">${title}</p>${sub ? `<p class="fig-sub">${sub}</p>` : ''}${body}${caption ? `<figcaption>${caption}</figcaption>` : ''}</figure>`;
const bar = (v, label, tip, c = 's1') => `<div class="bar" tabindex="0" data-tip="${tip}"><i style="--v:${v};--c:var(--${c})"></i><b>${label}</b></div>`;
const row = (name, small, bars) => `<div class="row"><div class="name">${name}${small ? `<small>${small}</small>` : ''}</div><div class="set">${bars}</div></div>`;
const stack = (cap, right, parts) => `<div><div class="cap"><span>${cap}</span><span>${right}</span></div><div class="parts">${parts.filter(p => p.v).map(p => `<i tabindex="0" class="${p.c === 'free' ? 'free' : ''}${p.label ? '' : ' thin'}" style="--v:${p.v};--c:var(--${p.c})" data-tip="${p.tip}">${p.label || ''}</i>`).join('')}</div></div>`;

save('flow', figure({
  title: 'What happens to one message',
  body: `<ol class="flow">
    <li class="app"><b>Route</b>Plain Swift finds the topics: weather, dates, a recall.</li>
    <li class="app"><b>Attach</b>Only those topics’ tools and one line of advice each.</li>
    <li class="model"><b>Model</b>Reads the question and fills in the tool’s arguments.</li>
    <li class="app"><b>Tool</b>Swift looks it up or works it out, and returns a short text.</li>
    <li class="model"><b>Reply</b>The model puts the result into words, and Swift watches for loops.</li></ol>`,
  caption: 'Green outlines are ordinary code, blue is the model. It is asked to do two things: understand a question and phrase an answer.',
}));

save('budget', figure({
  title: 'What is gone before the first word',
  sub: 'Tokens of an 8,192-token context window',
  body: legend([['Tool definitions', 's1'], ['Instructions', 's2'], ['Left for the conversation', 'free']]) + `<div class="stack">`
    + stack('All 31 tools', '4,783 used', [
      { v: 3867, c: 's1', label: '3,867', tip: '3,867 tokens|Definitions of 31 tools' },
      { v: 916, c: 's2', label: '916', tip: '916 tokens|Instructions, with a line for every tool' },
      { v: 3409, c: 'free', label: '3,409 left', tip: '3,409 tokens|Left for the conversation' }])
    + stack('“Will I need an umbrella in Portland on Thursday?”', '345 used', [
      { v: 165, c: 's1', tip: '165 tokens|Definition of getWeather' },
      { v: 180, c: 's2', tip: '180 tokens|Instructions, with a line about the weather' },
      { v: 7847, c: 'free', label: '7,847 left', tip: '7,847 tokens|Left for the conversation' }]) + `</div>`
    + table(['', 'Tools', 'Instructions', 'Left'], [['All 31 tools', '3,867', '916', '3,409'], ['Routed, umbrella question', '165', '180', '7,847']]),
  caption: 'Counted with <code>tokenCount(for:)</code>. A model with 4,096 tokens could not even load the first setup.',
}));

const router = JSON.parse(fs.readFileSync(path.join(DIR, 'router.json'), 'utf8'));
save('router', figure({
  title: 'Try the router',
  sub: 'The app’s own keyword rules as of December 8, carried over to JavaScript. Nothing is sent anywhere.',
  cls: 'router', attrs: 'data-router',
  body: `<label>Ask something<input type="text" value="Will I need an umbrella in Portland on Thursday?" autocomplete="off"></label>
    <div class="try"><button type="button">Split a $142.80 check four ways with a 20% tip</button><button type="button">Can I take ibuprofen with Tylenol?</button><button type="button">Explain recursion to a ten-year-old</button><button type="button">Write a haiku about the first snow</button></div>
    <div class="out" aria-live="polite"><div class="chips"></div></div>
    ${legend([['Tool definitions', 's1'], ['Instructions', 's2'], ['Left', 'free']])}
    <div class="stack"><div><div class="cap"><span>Context window</span><span data-total></span></div><div class="parts"><i class="thin" style="--v:1;--c:var(--s1)"></i><i class="thin" style="--v:1;--c:var(--s2)"></i><i class="free thin" style="--v:1"></i></div></div></div>
    <script type="application/json">${JSON.stringify(router)}</script>`,
  caption: 'Keywords are not clever: the haiku gets the weather tool because of the word “snow”. <span data-verdict></span>',
}));

save('speed', figure({
  title: 'Time until the model calls its first tool',
  sub: 'Median over 40 questions, 3 runs each, in a new session',
  body: `<div class="bars">${row('All 31 tools', '', bar(1, '4.27 s', '4.27 s|All 31 tools; most runs 4.0 to 4.8 s'))}${row('Routed', '1 to 3 tools', bar(0.75 / 4.27, '0.75 s', '0.75 s|Routed; most runs 0.6 to 1.0 s'))}</div>`,
}));

const choice = [['Called the right tool', '40 questions that need one', [120, 120], [117, 120]], ['Called nothing', '8 requests that need no tool', [6, 24], [24, 24]]];
save('choice', figure({
  title: 'Did it do the right thing?',
  sub: 'Share of runs, 3 runs per question',
  body: legend([['All 31 tools', 's2'], ['Routed, with the hint', 's1']]) + `<div class="bars">${choice.map(([a, b, x, y]) => row(a, b, bar(x[0] / x[1], pct(...x), `${x[0]} of ${x[1]} runs|All 31 tools`, 's2') + bar(y[0] / y[1], pct(...y), `${y[0]} of ${y[1]} runs|Routed, with the hint`))).join('')}</div>`
    + table(['', 'All 31 tools', 'Routed', 'Routed + hint', 'Routed + .required'], [['Right tool', '120/120', '116/120', '117/120', '117/120'], ['No tool when none is needed', '6/24', '24/24', '24/24', '24/24']]),
}));

// Seconds until text appears, by tokens in the prompt: [tokens, new session, second message]
const size = [[254, .6, .52], [1182, 1.46, 1.07], [2206, 2.19, 1.18], [3358, 3.22, 1.69], [4382, 4.93, 2.36], [5406, 6.7, 2.95], [6558, 8.79, 3.36], [7582, 10.42, 3.86]];
function line(W, H, cls) {
  const L = 34, R = 16, T = 12, B = 42, x = v => L + v / 8000 * (W - L - R), y = v => H - B - v / 12 * (H - T - B);
  const path = k => size.map((p, i) => `${i ? 'L' : 'M'}${x(p[0]).toFixed(1)} ${y(p[k]).toFixed(1)}`).join('');
  const grid = [0, 4, 8, 12].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--${v ? 'grid' : 'axis'})"/><text x="${L - 8}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  const ticks = [0, 2000, 4000, 6000, 8000].map(v => `<text x="${x(v)}" y="${H - B + 18}" text-anchor="${v === 8000 ? 'end' : 'middle'}">${n(v)}</text>`).join('');
  const dots = size.map(p => `<circle class="dot" r="5" cx="${x(p[0])}" cy="${y(p[1])}" fill="var(--s2)"/><circle class="dot" r="5" cx="${x(p[0])}" cy="${y(p[2])}" fill="var(--s1)"/>`).join('');
  const w = (W - L - R) / 8;
  const hits = size.map(p => `<rect class="hit" tabindex="0" x="${x(p[0]) - w / 2}" y="${T}" width="${w}" height="${H - T - B}" data-tip="${p[1].toFixed(1)} s new, ${p[2].toFixed(1)} s next|${n(p[0])} tokens in the prompt"/>`).join('');
  const last = size.at(-1);
  return `<svg class="${cls}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Seconds until text appears, by prompt length. A new session goes from 0.6 to 10.4 seconds; the next message in it from 0.5 to 3.9 seconds.">${grid}${ticks}<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">Tokens in the prompt</text>
    <path d="${path(1)}" fill="none" stroke="var(--s2)" stroke-width="2" stroke-linejoin="round"/><path d="${path(2)}" fill="none" stroke="var(--s1)" stroke-width="2" stroke-linejoin="round"/>${dots}
    <text class="strong" x="${x(last[0]) - 10}" y="${y(last[1]) - 2}" text-anchor="end">10.4 s</text><text class="strong" x="${x(last[0])}" y="${y(last[2]) - 12}" text-anchor="middle">3.9 s</text>${hits}</svg>`;
}
save('latency', figure({
  title: 'Every token is paid for in waiting',
  sub: 'Seconds until text appears, median of 5 runs',
  body: legend([['First message of a session', 's2'], ['Next message, same instructions', 's1']]) + line(680, 320, 'wide') + line(340, 290, 'narrow')
    + table(['Tokens', 'First message', 'Next message'], size.map(p => [n(p[0]), `${p[1].toFixed(2)} s`, `${p[2].toFixed(2)} s`])),
}));

const exact = [['Arithmetic', '“What’s 4,318 * 276?”', [24, 36], [35, 36]], ['Dates', '“How many days until July 4, 2027?”', [5, 30], [30, 30]], ['Counting words', 'Sentences of 23 to 27 words', [0, 24], [24, 24]]];
save('exact', figure({
  title: 'Correct answers, with and without tools',
  sub: '30 questions, 3 runs each',
  body: legend([['Model alone', 's2'], ['With the app’s tools', 's1']]) + `<div class="bars">${exact.map(([a, b, x, y]) => row(a, b, bar(x[0] / x[1], pct(...x), `${x[0]} of ${x[1]} correct|${a}, model alone`, 's2') + bar(y[0] / y[1], pct(...y), `${y[0]} of ${y[1]} correct|${a}, with tools`))).join('')}</div>`
    + table(['', 'Model alone', 'With tools'], exact.map(([a, , x, y]) => [a, x.join('/'), y.join('/')])),
}));

const lang = [['Nothing extra', 'Only the general instruction', 42, 60], ['In the tool’s result', 'Before and after the text', 43, 58], ['In the question', '“(Reply in German.)”', 51, 34], ['In both', '', 53, 35]];
save('language', figure({
  title: 'Where to put “reply in German”',
  sub: '20 questions in 5 languages, English lookup result, 3 runs each',
  body: legend([['Replied in the user’s language', 's1'], ['Looked the answer up', 's3']]) + `<div class="bars">${lang.map(([a, b, x, y]) => row(a, b, bar(x / 60, pct(x, 60), `${x} of 60 runs|Replied in the user’s language`) + bar(y / 60, pct(y, 60), `${y} of 60 runs|Called the lookup tool`, 's3'))).join('')}</div>`
    + table(['Reminder', 'Right language', 'Tool called'], lang.map(([a, , x, y]) => [a, `${x}/60`, `${y}/60`])),
}));

const guards = [['Default guardrails', 2, 0, 28], ['Permissive, for transforming content', 24, 6, 0], ['Permissive, and told these are books', 28, 2, 0]];
save('guards', figure({
  title: 'Translating 15 dark or sweary passages into Spanish',
  sub: 'Poe, Stoker, Dostoevsky, Shakespeare and others, 2 runs each',
  body: legend([['Translated', 's1'], ['Came back in English', 's2'], ['Blocked', 'free']]) + `<div class="stack">${guards.map(([a, t, e, b]) => stack(a, '', [
    { v: t, c: 's1', label: t > 2 ? t : '', tip: `${t} of 30|Translated` }, { v: e, c: 's2', label: e > 2 ? e : '', tip: `${e} of 30|Came back in English` }, { v: b, c: 'free', label: `${b} blocked`, tip: `${b} of 30|Blocked by the guardrails` }])).join('')}</div>`
    + table(['', 'Translated', 'In English', 'Blocked'], guards),
}));

const ctx = [['The word alone', '', 6, 60], ['The word and its sentence', '', 31, 60], ['Apple’s Translate, word alone', '1 run per word', 4, 20]];
save('context', figure({
  title: 'Picking the right sense of an ambiguous word',
  sub: '20 English words into Spanish, 3 runs each',
  body: `<div class="bars">${ctx.map(([a, b, x, y]) => row(a, b, bar(x / y, pct(x, y), `${x} of ${y} right|${a}`))).join('')}</div>` + table(['', 'Right'], ctx.map(([a, , x, y]) => [a, `${x}/${y}`])),
}));
const senses = [['The watchmaker lifted out the broken <b>spring</b>', 'primavera', 'muelle', 'Right'], ['The judge read the <b>sentence</b>', 'frase', 'sentencia', 'Right'], ['A <b>bolt</b> split the sky', 'tornillo', 'un rayo', 'Right'], ['Sat down on the <b>bank</b> to watch the river', 'banco', 'banco', 'Still where money lives'], ['The dog sank its teeth into his <b>calf</b>', 'ternero', 'cuello', 'Now a neck'], ['The elephant lifted the hat with its <b>trunk</b>', 'tronco', 'trébol', 'Now a clover; in another run, a tripod']];
save('senses', `<div class="words"><table><thead><tr><th>In the book</th><th>Word alone</th><th>With the sentence</th><th>Verdict</th></tr></thead><tbody>${senses.map(([a, b, c, d]) => `<tr><td>${a}</td><td lang="es" data-h="Word alone">${b}</td><td lang="es" data-h="With the sentence">${c}</td><td data-h="Verdict">${d}</td></tr>`).join('')}</tbody></table></div>`);

save('receipt', `<figure class="shot"><img src="/blog/images/apple-on-device-model-receipt.jpg" width="1600" height="1000" alt="Familiar Chat on a Mac: a photo of a restaurant receipt for $124.92 with the message Split this three ways with a 20% tip, and the reply that each person pays $49.97"><figcaption>The model reads the receipt and the question. The division is done by a tool.</figcaption></figure>`);
save('talewood', `<figure class="shot"><img src="/blog/images/apple-on-device-model-talewood.jpg" width="1600" height="1200" loading="lazy" alt="Talewood on an iPad: the word boatman is selected in a book, and a card explains it as a person who works on a boat, here someone unloading flour and lamp oil on the jetty"><figcaption>An explanation in Talewood. The last part, about flour and lamp oil, comes from the sentence around the word.</figcaption></figure>`);
const data = [['Wikipedia lookup', 'Golden Gate Bridge', 1600, 183], ['Weather for a week', 'Seattle', 1635, 480], ['Web page', 'An Apple press release', 5773, 523]];
save('data', figure({
  title: 'What the service sends and what the model gets',
  sub: 'Tokens',
  body: legend([['Raw: JSON, or all the text of the page', 's2'], ['What the tool returns', 's1']]) + `<div class="bars">${data.map(([a, b, x, y]) => row(a, b, bar(x / 5773, n(x), `${n(x)} tokens|${a}, raw`, 's2') + bar(y / 5773, n(y), `${n(y)} tokens|${a}, prepared`))).join('')}</div>`
    + table(['', 'Raw', 'Prepared'], data.map(([a, , x, y]) => [a, n(x), n(y)])),
}));

save('small', figure({
  title: 'Seven tools on macOS 26',
  sub: 'Tokens of a 4,096-token context window',
  body: legend([['Tool definitions', 's1'], ['Instructions', 's2'], ['Left for the conversation', 'free']]) + `<div class="stack">`
    + stack('Seven tools, web lookups on', '1,477 used', [{ v: 1055, c: 's1', label: '1,055', tip: '1,055 tokens|Definitions of seven tools' }, { v: 422, c: 's2', label: '422', tip: '422 tokens|Instructions' }, { v: 2619, c: 'free', label: '2,619 left', tip: '2,619 tokens|Left for the conversation' }]) + `</div>`,
  caption: 'Counted on macOS 27 with the same tools and instructions, so the count on macOS 26 may differ a little.',
}));

const weight = [['Name and one argument', 'No explanations', 86], ['With short explanations', '“Gets the weather for a week.”', 104], ['As it is in the app', 'A long description and a long hint', 165]];
save('weight', figure({
  title: 'The weather tool, three ways',
  sub: 'Tokens, counted on its own',
  body: `<div class="bars">${weight.map(([a, b, x]) => row(a, b, bar(x / 165, x, `${x} tokens|${a}`))).join('')}</div>`,
  caption: 'About 46 of these tokens are paid once per request, however many tools there are.',
}));

save('sessions', figure({
  title: 'One chat, three kinds of sessions',
  body: `<ul class="jobs">
    <li><b>Chat</b><span>Lives as long as the chat fits</span>Tools for each message, recent messages, a note about the older ones.</li>
    <li><b>Title</b><span>Once, after the first reply</span>One question and answer in, up to 24 tokens out.</li>
    <li><b>Note</b><span>When old messages stop fitting</span>Old messages in, up to 80 words out, which go to the next chat session.</li></ul>`,
}));

const windows = [['On the device, macOS 26', '', 4096], ['On the device, macOS 27', 'AFM 3 Core Advanced', 8192], ['Private Cloud Compute', 'macOS 27', 32768]];
save('windows', figure({
  title: 'Three windows',
  sub: 'Context size in tokens',
  body: `<div class="bars">${windows.map(([a, b, x]) => row(a, b, bar(x / 32768, n(x), `${n(x)} tokens|${a}`))).join('')}</div>`,
}));

const cloud = [['On the device', 'AFM 3 Core Advanced', 88, 98], ['Private Cloud Compute', '', 101, 103]];
save('cloud', figure({
  title: '104 questions, on the device and in the cloud',
  sub: 'Right answers, one run per question',
  body: legend([['First run', 's2'], ['After fixing the tools', 's1']]) + `<div class="bars">${cloud.map(([a, b, x, y]) => row(a, b, bar(x / 104, x, `${x} of 104 right|${a}, first run`, 's2') + bar(y / 104, y, `${y} of 104 right|${a}, after the fixes`))).join('')}</div>`
    + table(['', 'First run', 'After the fixes'], cloud.map(([a, , x, y]) => [a, `${x}/104`, `${y}/104`])),
  caption: 'The last few fixes are only in the device’s score: by then the cloud’s daily limit was used up.',
}));
console.log('figures written');
