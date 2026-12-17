{
const { poll, teams, questions, checks } = DATA, api = SITE.api;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('cc_' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('cc_' + k, JSON.stringify(v)); } catch {} },
};
const teamName = id => teams.find(t => t.id === id).name;
let client = store.get('client');
if (!client) store.set('client', client = Math.random().toString(36).slice(2) + Date.now().toString(36));
let live = { votes: { a: 0, b: 0, c: 0, d: 0 }, messages: [], answers: [] }, loaded = !api, loadError = false;
let team = teams[0].id, question = questions[0].id, filter = '全部', replyTo = null;

/* ---- 和 GAS 溝通；沒有設定網址時改存瀏覽器 ---- */
async function send(body) {
  if (!api) return demo(body);
  const r = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, client }) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error);
  return j;
}
function demo(b) {
  const id = Math.random().toString(36).slice(2), n = new Date(), date = `${n.getFullYear()}/${n.getMonth() + 1}/${n.getDate()}`;
  if (b.action === 'vote') live.votes[b.choice]++;
  if (b.action === 'message') live.messages.push({ ...b, id, date, likes: 0 });
  if (b.action === 'answer') live.answers.push(b);
  if (b.action === 'like') live.messages.find(m => m.id === b.id).likes++;
  store.set('demo', live);
  return { ok: true, votes: live.votes };
}
async function load() {
  if (!api) { live = store.get('demo', live); $('#demo').hidden = false; return drawLive(); }
  try {
    const j = await (await fetch(api)).json();
    if (!j.ok) throw new Error(j.error);
    live = j.data; loadError = false;
  } catch { loadError = true; }
  loaded = true; drawLive();
}
function drawLive() { drawPoll(); drawWall(); drawPeers(); }
const why = e => e instanceof TypeError || e instanceof SyntaxError ? '連線失敗，內容還在，請再按一次。' : e.message;

/* ---- 開場投票 ---- */
function drawPoll() {
  const mine = store.get('vote'), sum = Object.values(live.votes).reduce((a, b) => a + b, 0);
  $('#poll').innerHTML = poll.map(([k, t]) => {
    const p = sum ? Math.round(live.votes[k] / sum * 100) : 0;
    return `<button type="button" data-v="${k}" ${mine ? 'disabled' : ''} class="${mine === k ? 'mine' : ''}">${mine ? `<i style="width:${p}%"></i>` : ''}<span>${t}</span>${mine && sum ? `<span>${p}%</span>` : ''}</button>`;
  }).join('');
  if (mine) $('#pollNote').textContent = `${sum ? `已有 ${sum} 人投票。` : ''}烏魚在冬天隨著寒流來到西南沿海，冬天不冷，牠們就可能不來。把「氣候變遷」換成「餐桌上沒有烏魚子」，會有更多人關心。`;
}
$('#poll').onclick = async e => {
  const b = e.target.closest('button');
  if (!b || store.get('vote')) return;
  $('#poll').querySelectorAll('button').forEach(x => x.disabled = true);
  try {
    const r = await send({ action: 'vote', choice: b.dataset.v });
    live.votes = r.votes; store.set('vote', b.dataset.v); drawPoll();
  } catch (x) { drawPoll(); $('#pollNote').textContent = why(x); }
};

/* ---- 四隊作品 ---- */
function drawWork(focus) {
  const t = teams.find(x => x.id === team), y = SITE.youtube?.[team];
  $('#tabs').innerHTML = teams.map(x => `<button type="button" role="tab" id="tab-${x.id}" aria-controls="work" aria-selected="${x.id === team}" tabindex="${x.id === team ? 0 : -1}" data-t="${x.id}"><small>${x.award}</small>${x.name}</button>`).join('');
  $('#work').setAttribute('aria-labelledby', 'tab-' + team);
  $('#work').innerHTML = `<div class="row"><div>${y
    ? `<iframe class="player" src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(y)}?rel=0" title="${t.name}決賽報告影片" allow="fullscreen; picture-in-picture" allowfullscreen loading="lazy"></iframe>`
    : `<video class="player" controls playsinline preload="none" poster="images/${t.id}.jpg" src="videos/${t.id}.mp4" aria-label="${t.name}決賽報告影片，中英雙語字幕"></video>`}</div>
    <div class="facts">${t.facts.map(([n, d]) => `<div><b>${n}</b>${d}</div>`).join('')}</div></div>
    <div class="story"><div><h3>想解決什麼</h3><p>${t.why}</p></div><div><h3>${t.work}</h3><p>${t.how}</p></div><div><h3>卡在哪裡</h3><p>${t.stuck}</p></div></div>
    <div class="acts"><button type="button" class="go" data-ask="我想問學長姐">問這一隊</button><button type="button" class="alt" data-q="${questions.find(q => q.team === team).id}">回答評審問他們的題目</button></div>`;
  if (focus) $('#tab-' + team).focus();
}
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (b) { team = b.dataset.t; drawWork(true); } };
$('#tabs').onkeydown = e => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (d) { team = teams[(teams.findIndex(t => t.id === team) + d + teams.length) % teams.length].id; drawWork(true); }
};
$('#work').onclick = e => {
  if (e.target.dataset.ask) openForm(e.target.dataset.ask, teamName(team), '');
  if (e.target.dataset.q) { question = e.target.dataset.q; drawQuiz(); $('#judge').scrollIntoView(); }
};

/* ---- 評審問你 ---- */
function drawQuiz() {
  const done = store.get('answers', {}), q = questions.find(x => x.id === question), a = done[question];
  $('#qlist').innerHTML = questions.map(x => `<button type="button" data-q="${x.id}" aria-pressed="${x.id === question}"><small>${teamName(x.team)}${done[x.id] ? '（已回答）' : ''}</small>${x.q}</button>`).join('');
  $('#qbox').innerHTML = `<small>評審問${teamName(q.team)}</small><h3>${q.q}</h3><p>${q.hint}</p>` + (a
    ? `<div class="mine-a"><h4>你的答案</h4>${esc(a)}</div><div class="reveal"><div><h4>當時的回答</h4>${q.then}</div><div class="tip"><h4>可以怎麼改進</h4>${q.next}</div><div id="peers"></div></div>
       <div class="acts"><button type="button" class="go" id="nextQ">下一題</button><button type="button" class="alt" id="again">重新回答</button></div>`
    : `<textarea id="answer" rows="5" maxlength="300" aria-label="你的答案" placeholder="如果是你站在台上，你會怎麼說？"></textarea><button type="button" class="go" id="sendA">送出，看學長姐怎麼答</button><p id="qStatus" role="status"></p>`);
  drawPeers();
}
function drawPeers() {
  const el = $('#peers');
  if (!el) return;
  const mine = store.get('answers', {})[question];
  const list = live.answers.filter(x => x.qid === question && x.text !== mine).slice(-5).reverse();
  el.hidden = !list.length;
  el.innerHTML = '<h4>其他人的答案</h4>' + list.map(x => `<div class="peer">${esc(x.text)}<br><small>${esc(x.nick)}（${esc(x.role)}）</small></div>`).join('');
}
$('#qlist').onclick = e => {
  const b = e.target.closest('button');
  if (b) { question = b.dataset.q; drawQuiz(); if (innerWidth <= 900) $('#qbox').scrollIntoView(); }
};
$('#qbox').onclick = async e => {
  const all = store.get('answers', {}), qid = question;
  if (e.target.id === 'nextQ') {
    question = questions[(questions.findIndex(x => x.id === question) + 1) % questions.length].id;
    drawQuiz(); $('#qbox').scrollIntoView({ block: 'nearest' });
  }
  if (e.target.id === 'again') { delete all[question]; store.set('answers', all); drawQuiz(); $('#answer').focus(); }
  if (e.target.id === 'sendA') {
    const text = $('#answer').value.trim(), s = $('#qStatus');
    if (text.length < 10) { s.textContent = '再多寫一點，至少 10 個字。'; return $('#answer').focus(); }
    e.target.disabled = true; s.textContent = '送出中…';
    try {
      await send({ action: 'answer', qid, question: questions.find(x => x.id === qid).q, text, nick: store.get('nick', '匿名'), role: store.get('role', '學生') });
      store.set('answers', { ...store.get('answers', {}), [qid]: text });
      if (question === qid) drawQuiz();
    } catch (x) { e.target.disabled = false; s.textContent = why(x); }
  }
};

/* ---- 題目健檢 ---- */
const ticked = store.get('checks', []);
$('#checks').innerHTML = checks.map(([t], i) => `<label><input type="checkbox" id="c${i}" ${ticked[i] ? 'checked' : ''}><span>${t}</span></label>`).join('');
function drawCheck() {
  const v = checks.map((_, i) => $('#c' + i).checked), n = v.filter(Boolean).length, todo = checks.filter((_, i) => !v[i]);
  store.set('checks', v);
  $('#result').innerHTML = `<b>${n} / ${checks.length}</b>` + (n === checks.length
    ? '<p>準備得很完整！找一位不熟悉題目的人當評審，請他問你三個問題。</p>'
    : `<p>${n ? '接下來可以先做：' : '從這幾件事開始：'}</p><ul>${todo.slice(0, 3).map(c => `<li>${c[1]}</li>`).join('')}</ul>`);
}
$('#checks').onchange = drawCheck;

/* ---- 接下一棒 ---- */
$('#relay').innerHTML = teams.map(t => `<div><h3>${t.name}</h3>${t.next.map(n => `<button type="button" data-t="${t.name}" data-n="${n}">${n}<span>我想接著做</span></button>`).join('')}</div>`).join('');
$('#relay').onclick = e => { const b = e.target.closest('button'); if (b) openForm('我想接著做', b.dataset.t, `我想接著做「${b.dataset.n}」，我打算`); };

/* ---- 留言牆 ---- */
$('#team').insertAdjacentHTML('beforeend', teams.map(t => `<option>${t.name}</option>`).join(''));
$('#nick').value = store.get('nick', '');
$('#role').value = store.get('role', '學生');
const count = () => { $('#count').textContent = `${$('#text').value.length} / 300 字`; };
$('#text').oninput = count;
let prefill = '';
function openForm(type, t, text) {
  setReply(null);
  $('#type').value = type; $('#team').value = t;
  if (!$('#text').value || $('#text').value === prefill) $('#text').value = prefill = text;   // 不蓋掉已經打好的內容
  count(); $('#form').scrollIntoView(); $('#text').focus({ preventScroll: true });
}
function setReply(m) {
  replyTo = m;
  $('#replying').hidden = !m;
  $('#type').disabled = $('#team').disabled = !!m;
  $('#formTitle').textContent = m ? '寫下回覆' : '寫下留言';
  if (m) { $('#replying span').textContent = `回覆 ${m.nick}：${m.text.slice(0, 24)} `; $('#team').value = m.team || ''; }
}
$('#cancelReply').onclick = () => setReply(null);
$('#form').onsubmit = async e => {
  e.preventDefault();
  const s = $('#status'), b = $('#form button[type=submit]'), nick = $('#nick').value.trim(), text = $('#text').value.trim(), role = $('#role').value;
  s.className = 'bad';
  if (!nick) { s.textContent = '請填寫暱稱。'; return $('#nick').focus(); }
  if (text.length < 2) { s.textContent = '請寫下留言內容。'; return $('#text').focus(); }
  b.disabled = true; s.className = ''; s.textContent = '送出中…';
  try {
    await send({ action: 'message', type: replyTo ? '回覆' : $('#type').value, team: $('#team').value, replyTo: replyTo?.id || '', nick, role, text, website: $('#website').value });
    store.set('nick', nick); store.set('role', role);
    $('#text').value = ''; count(); setReply(null);
    s.textContent = api ? '已送出，老師確認後就會出現在留言牆。' : '已加入留言牆（示範模式）。';
    drawWall();
  } catch (x) { s.className = 'bad'; s.textContent = why(x); }
  b.disabled = false;
};
const kinds = ['全部', '給學弟妹一句話', '我想問學長姐', '我的新點子', '我想接著做'];
const by = m => `<small>${esc(m.nick)}（${esc(m.role)}） ${esc(m.date)}</small>`;
function drawWall() {
  const liked = store.get('liked', []), list = live.messages.filter(m => m.type !== '回覆' && (filter === '全部' || m.type === filter)).reverse();
  $('#filters').innerHTML = kinds.map(k => `<button type="button" aria-pressed="${k === filter}">${k}</button>`).join('');
  $('#messages').innerHTML = !loaded ? '<p class="empty">留言載入中…</p>'
    : loadError ? '<p class="empty">目前讀不到留言。<button type="button" class="link" id="retry">重新載入</button></p>'
    : !list.length ? '<p class="empty">這裡還沒有留言，來寫第一則吧。</p>'
    : list.map(m => `<article class="msg"><span class="kind">${esc(m.type)}</span>${m.team ? `｜${esc(m.team)}` : ''}<p>${esc(m.text)}</p>
      <div class="bar">${by(m)}<button type="button" class="link" data-like="${esc(m.id)}" ${liked.includes(m.id) ? 'disabled' : ''}>${liked.includes(m.id) ? '已按讚' : '按讚'} ${+m.likes || ''}</button><button type="button" class="link" data-reply="${esc(m.id)}">回覆</button></div>
      ${live.messages.filter(r => r.replyTo === m.id).map(r => `<div class="reply"><p>${esc(r.text)}</p>${by(r)}</div>`).join('')}</article>`).join('');
}
$('#filters').onclick = e => { if (e.target.tagName === 'BUTTON') { filter = e.target.textContent; drawWall(); } };
$('#messages').onclick = async e => {
  const { like, reply } = e.target.dataset;
  if (e.target.id === 'retry') { loaded = false; drawWall(); load(); }
  if (reply) { setReply(live.messages.find(m => m.id === reply)); $('#form').scrollIntoView(); $('#text').focus({ preventScroll: true }); }
  if (like) {
    e.target.disabled = true;
    try {
      await send({ action: 'like', id: like });
      if (api) live.messages.find(m => m.id === like).likes++;
      store.set('liked', [...store.get('liked', []), like]); drawWall();
    } catch { e.target.disabled = false; e.target.textContent = '沒有成功，再按一次'; }
  }
};

drawWork(); drawQuiz(); drawCheck(); drawLive(); load();
}
