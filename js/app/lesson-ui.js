const FIG = {
  candle: '<svg viewBox="0 0 220 170" role="img" aria-label="一根上漲 K 線的四個價格"><g fill="none" stroke="var(--up)" stroke-width="1.5"><line x1="60" y1="14" x2="60" y2="156"/></g><rect x="44" y="50" width="32" height="74" fill="var(--up)"/><g font-size="11" fill="var(--ink2)" font-family="inherit"><text x="96" y="18">最高</text><text x="96" y="54">收盤</text><text x="96" y="128">開盤</text><text x="96" y="160">最低</text><text x="150" y="91" fill="var(--muted)">實體</text><text x="150" y="34" fill="var(--muted)">上影線</text><text x="150" y="146" fill="var(--muted)">下影線</text></g><g stroke="var(--line)"><line x1="66" y1="14" x2="92" y2="14"/><line x1="78" y1="50" x2="92" y2="50"/><line x1="78" y1="124" x2="92" y2="124"/><line x1="66" y1="156" x2="92" y2="156"/></g></svg>'
};
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function openLesson(id) {
  const l = LESSONS.find((x) => x.id === id);
  if (!l) return;
  if (!(lessonOpen(l) || lessonDone(id))) { toast('第 ' + id + ' 關還沒解鎖'); return; }
  const st = state.lessons[id] || {};
  let phase = 'cards';
  if (st.read && !st.done) phase = l.task ? 'task' : 'quiz';
  S.lesson = { l, phase, i: 0, quiz: null, wrong: 0, picked: null };
  if (phase === 'quiz') S.lesson.quiz = buildQuiz(l);
  $('#page').hidden = false;
  renderLesson();
}
function closePage() {
  S.lesson = null;
  $('#page').hidden = true;
  $('#pageBody').innerHTML = '';
  render();
  setTimeout(flushQueue, 50);
}
function renderLesson() {
  const L = S.lesson;
  if (!L) return;
  const l = L.l;
  const total = l.cards.length + (l.task ? 1 : 0) + l.quiz.length;
  let pos, body, foot;
  if (L.phase === 'cards') {
    const c = l.cards[L.i];
    pos = L.i + 1;
    body = '<div class="card"><small>第 ' + l.id + ' 關　' + esc(l.title) + '</small><h2>' + esc(c.h) + '</h2><p>' + rich(c.p) + '</p>' + (c.fig ? '<div class="fig">' + FIG[c.fig] + '</div>' : '') + '</div>';
    foot = (L.i > 0 ? '<button class="btn quiet" data-act="lprev">上一頁</button>' : '') + '<button class="btn solid" data-act="lnext">' + (L.i === l.cards.length - 1 ? (lessonDone(l.id) ? '完成' : l.task ? '看任務' : '開始測驗') : '下一頁') + '</button>';
  } else if (L.phase === 'task') {
    pos = l.cards.length + 1;
    const done = !!state.flags[l.task.flag];
    let form = '';
    if (l.task.form === 'rules') {
      const cur = state.rules || { risk: 0.02, day: 0.05, rr: 2 };
      const sel = (id, label, arr, val, f) => '<div class="field"><label for="' + id + '"><span>' + label + '</span></label><select id="' + id + '">' + arr.map((v) => '<option value="' + v + '"' + (Math.abs(v - val) < 1e-9 ? ' selected' : '') + '>' + f(v) + '</option>').join('') + '</select></div>';
      form = sel('rRisk', '每筆最多賠掉總資產的', [0.01, 0.02, 0.03], cur.risk, (v) => v * 100 + '%') + sel('rDay', '一天最多賠掉總資產的', [0.03, 0.05, 0.08], cur.day, (v) => v * 100 + '%') + sel('rRr', '盈虧比最低要', [1.5, 2, 3], cur.rr, (v) => v) + '<div class="cta"><button class="btn" data-act="saveRules">' + (done ? '更新我的規則' : '訂下我的規則') + '</button></div>';
    }
    body = '<div class="card"><small>第 ' + l.id + ' 關　任務</small><h2>' + (done ? '任務完成' : '動手做一次') + '</h2><p>' + esc(l.task.text) + '</p>' + form + (done || l.task.form ? '' : '<p style="margin-top:18px;font-size:14px;color:var(--muted)">完成後回到這一關，就可以開始測驗。</p>') + '</div>';
    foot = done ? '<button class="btn solid" data-act="lquiz">開始測驗</button>' : l.task.form ? '' : '<button class="btn solid" data-act="ltrade">去交易頁</button>';
  } else if (L.phase === 'quiz') {
    const q = L.quiz[L.i];
    pos = l.cards.length + (l.task ? 1 : 0) + L.i + 1;
    const picked = L.picked;
    body = '<div class="card"><small>測驗　' + (L.i + 1) + ' / ' + L.quiz.length + '</small><h2 style="font-size:20px;line-height:1.6">' + esc(q.q) + '</h2><div class="opts">' + q.opts.map((o, i) => '<button class="opt' + (picked != null ? (o.ok ? ' right' : i === picked ? ' wrong' : '') : '') + '" data-act="pick" data-id="' + i + '"' + (picked != null ? ' disabled' : '') + '>' + esc(o.t) + '</button>').join('') + '</div>' + (picked != null ? '<p class="why"><b>' + (q.opts[picked].ok ? '答對了。' : '答錯了。') + '</b>' + esc(q.why) + '</p>' : '') + '</div>';
    foot = picked != null ? '<button class="btn solid" data-act="qnext">' + (L.i === L.quiz.length - 1 ? '看結果' : '下一題') + '</button>' : '';
  } else {
    pos = total;
    const pass = L.wrong === 0;
    const ns = pass ? nextStep() : null;
    body = '<div class="card"><small>第 ' + l.id + ' 關</small><h2>' + (pass ? '過關' : '答錯 ' + L.wrong + ' 題') + '</h2><p>' + (pass ? (ns && ns.lesson ? '下一關是「' + esc(LESSONS.find((x) => x.id === ns.lesson).title) + '」。' : '到「學習」頁看看升段的條件還差什麼。') : '全部答對才算過關。題目裡的價格會換成當下的行情，再試一次。') + '</p></div>';
    foot = pass ? '<button class="btn solid" data-act="ldone">好</button>' : '<button class="btn quiet" data-act="lreview">重看內容</button><button class="btn solid" data-act="lretry">再測一次</button>';
  }
  $('#pageBar').style.width = Math.round((pos / total) * 100) + '%';
  $('#pageBody').innerHTML = body;
  $('#pageFoot').innerHTML = foot;
  $('#pageFoot').hidden = !foot;
  $('#pageBody').scrollTop = 0;
}
function lessonAct(act, id) {
  const L = S.lesson;
  if (!L) return;
  const l = L.l;
  const mark = (k) => { state.lessons[l.id] = Object.assign({ read: false, done: false }, state.lessons[l.id], k); save(); };
  if (act === 'lprev') L.i = Math.max(0, L.i - 1);
  else if (act === 'lnext') {
    if (L.i < l.cards.length - 1) L.i++;
    else if (lessonDone(l.id)) return closePage();
    else { mark({ read: true }); L.i = 0; if (l.task) L.phase = 'task'; else { L.phase = 'quiz'; L.quiz = buildQuiz(l); L.wrong = 0; L.picked = null; } }
  } else if (act === 'ltrade') { closePage(); return go('trade'); }
  else if (act === 'lquiz' || act === 'lretry') { L.phase = 'quiz'; L.i = 0; L.quiz = buildQuiz(l); L.wrong = 0; L.picked = null; }
  else if (act === 'lreview') { L.phase = 'cards'; L.i = 0; }
  else if (act === 'pick') { if (L.picked != null) return; L.picked = id; if (!L.quiz[L.i].opts[id].ok) L.wrong++; }
  else if (act === 'qnext') {
    if (L.i < L.quiz.length - 1) { L.i++; L.picked = null; }
    else { L.phase = 'end'; if (L.wrong === 0) mark({ read: true, done: true }); }
  } else if (act === 'ldone') { const nx = nextStep(); closePage(); return go(nx && nx.lesson && LESSONS.find((x) => x.id === nx.lesson).task ? 'learn' : 'trade'); }
  else if (act === 'saveRules') {
    const risk = parseFloat($('#rRisk').value), day = parseFloat($('#rDay').value), rr = parseFloat($('#rRr').value);
    if (![0.01, 0.02, 0.03].includes(risk) || ![0.03, 0.05, 0.08].includes(day) || ![1.5, 2, 3].includes(rr)) return;
    state.rules = { risk, day, rr };
    state.flags.rules = true;
    save();
    toast('規則已儲存');
  }
  renderLesson();
}
function openGloss() {
  S.lesson = null;
  $('#page').hidden = false;
  $('#pageBar').style.width = '0%';
  $('#pageBody').innerHTML = '<div style="padding-top:8px"><h2>名詞小辭典</h2><dl class="gl">' + Object.keys(GLOSSARY).map((k) => '<dt>' + esc(k) + '</dt><dd>' + esc(GLOSSARY[k]) + '</dd>').join('') + '</dl></div>';
  $('#pageFoot').innerHTML = '';
  $('#pageFoot').hidden = true;
}
