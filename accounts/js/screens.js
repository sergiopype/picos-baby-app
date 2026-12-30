// The screens. Draws one phone into `root`, using `api` (accounts.js for real, fake.js for the demo).
import { Say, people, whoIs, initials, cleanCode, showCode } from './shared.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const GOOGLE = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.500 0 6.700 1.200 9.200 3.600l6.900-6.900C35.900 2.400 30.500 0 24 0 14.600 0 6.500 5.400 2.600 13.200l8 6.200C12.400 13.700 17.700 9.500 24 9.500z"/><path fill="#4285F4" d="M47 24.500c0-1.600-.2-3.100-.4-4.500H24v9h12.900c-.6 3-2.200 5.500-4.800 7.200l7.700 6C44.400 38 47 31.800 47 24.500z"/><path fill="#FBBC05" d="M10.500 28.600a14.500 14.500 0 0 1 0-9.200l-8-6.200a24 24 0 0 0 0 21.600z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-5 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z"/></svg>';
const TYPES = { feed: ['🍼', 'Feed'], diaper: ['🧷', 'Diaper'], sleep: ['😴', 'Sleep'] };
const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayClock = t => new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
const day = t => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });

const REMOVED = 'You\'re no longer in this family\'s log. An admin can invite you again.';
const icon24 = d => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const COPY = icon24('<rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5"/>');
const TICK = icon24('<path d="M5 12.5l4.5 4.5L19 7.5"/>');

// Some browsers block the modern way to copy, so there is an older one behind it.
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* try the older way */ }
  const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
  try { return document.execCommand('copy'); } catch { return false; } finally { t.remove(); }
}

export function mount(root, api, { code = '', icon = 'icon-192.png', share, linkFor = c => c, forget = () => {} } = {}) {
  // user, fid: undefined = still finding out. page: which screen when there's a choice.
  const S = { user: undefined, fid: undefined, fam: null, baby: null, recs: [], page: '', code: cleanCode(code), inv: null, sent: null, busy: false, err: '', note: '', typed: {} };
  let stops = [], stopMine = null;
  const stopAll = () => { stops.forEach(f => f?.()); stops = []; };

  const onUser = u => {
    const same = u?.uid === S.user?.uid && u;
    S.user = u || null;
    if (same) return draw();
    stopAll(); stopMine?.(); stopMine = null;
    Object.assign(S, { fid: u ? undefined : null, fam: null, baby: null, recs: [], page: '', err: '' });
    if (u) stopMine = api.watchMyFamily(openFamily);
    draw();
  };

  function openFamily(fid) {
    if (fid === S.fid && fid) return;
    stopAll(); Object.assign(S, { fid, fam: null, baby: null, recs: [] });
    if (fid) stops = [
      api.watchFamily(fid, f => { if (f === false) return S.leaving ? undefined : run(async () => { await api.removed(); S.note = REMOVED; openFamily(null); }); if (f) S.fam = f; draw(); }), api.watchBaby(fid, b => { S.baby = b; draw(); }), api.watchRecords(fid, r => { S.recs = r; draw(); })];
    draw();
  }
  async function look(c) {
    S.inv = { state: 'looking' }; draw();
    try { S.inv = await api.lookup(c); } catch (e) { S.inv = null; S.err = e.message; }
    draw();
  }
  const dropInvite = () => { S.code = ''; S.inv = null; forget(); };

  // ---------- Pieces ----------
  const top = (t, back = 'home') => `<div class="topbar"><button class="iconbtn" data-go="${back}" aria-label="Back">←</button><div class="grow"><h1>${t}</h1></div></div>`;
  const err = () => (S.err ? `<p class="ac-err" role="alert">${esc(S.err)}</p>` : '') + (S.note ? `<p class="ac-note" role="status">${esc(S.note)}</p>` : '');
  const field = (id, label, o = {}) => `<label class="field"><span>${label}</span><input id="${id}" value="${esc(S.typed[id] ?? o.value ?? '')}" type="${o.type || 'text'}" ${o.more || ''}></label>`;
  const btn = (act, label, cls = '') => `<button class="btn wide ${cls}" data-do="${act}" ${S.busy ? 'disabled' : ''}>${label}</button>`;
  const tag = admin => `<em class="ac-tag${admin ? ' ac-admin' : ''}">${admin ? 'Admin' : 'Member'}</em>`;
  const me = () => people(S.fam).find(m => m.uid === S.user.uid);
  const who = () => people(S.fam).find(m => m.uid === S.who);
  const babyName = () => esc(S.baby?.name || 'the baby');
  const pick = (on, act, e, t, s) => `<button type="button" class="ac-role" role="radio" aria-checked="${on}" data-do="${act}" ${S.busy ? 'disabled' : ''}><i>${e}</i><span><b>${t}</b><small>${s}</small></span><u></u></button>`;
  const person = (m, i, sub, more = '') => `<div class="ac-p"><span class="acct-av" style="background:${['var(--pump)', 'var(--sergio)', 'var(--diaper)', 'var(--feed)'].at(i % 4)}">${esc(initials(m.name))}</span><span><b>${esc(m.name)}</b><small>${sub}</small></span>${more}</div>`;
  const signIns = () => `${btn('google', `${GOOGLE}Continue with Google`, 'ac-g')}<button class="btn wide ac-gap" data-go="signup">Use email and password</button>`;
  const first = () => (S.user?.name || '').split(' ')[0];

  // ---------- Screens ----------
  const V = {
    loading: () => '<div class="setup ac-mid"><p>One moment…</p></div>',
    welcome: () => `<div class="setup ac-mid"><img class="ac-ic" src="${icon}" alt=""><h1>Welcome to Picos</h1><p>One log for your baby, shared by both of you.</p>${err()}${signIns()}
      <p class="fine center ac-gap2">Your account keeps your records safe if you lose or change your phone.</p></div>`,
    invited: () => `<div class="setup ac-mid"><img class="ac-ic" src="${icon}" alt=""><h1>Join ${esc(S.inv.babyName)}'s log</h1><p>${esc(S.inv.fromName)} invited you. You'll see and add the same records.</p>${err()}${signIns()}</div>`,
    ended: () => `<div class="setup ac-mid"><div class="ac-em">⏳</div><h1>${S.inv.state === 'wrong' ? 'That code isn\'t right' : 'This invite has ended'}</h1>
      <p>${S.inv.state === 'wrong' ? 'Check it with whoever sent it, or ask them for a new one.' : 'Invites work once, for 48 hours. Ask for a new one from Settings → Family &amp; sharing.'}</p>${btn('again', S.user ? 'Enter another code' : 'OK', 'primary')}</div>`,
    signup: () => emailPage('Create your account', 'signup', 'Create account', 'new-password', '<button class="ac-link" data-go="signin">I already have an account</button>', '<p class="fine">At least 8 characters. We\'ll send a link to confirm your email.</p>'),
    signin: () => emailPage('Sign in', 'signin', 'Sign in', 'current-password', '<button class="ac-link" data-do="reset">Forgot my password</button><button class="ac-link" data-go="signup">Create an account</button>'),
    choose: () => `<div class="setup"><h1>Hi${first() ? ' ' + esc(first()) : ''}</h1><p>What would you like to do?</p>${err()}
      <button class="ac-big" data-go="new"><i>👶</i><span><b>Start a new baby log</b><small>You're the first one here</small></span></button>
      <button class="ac-big" data-go="code"><i>🔑</i><span><b>Join with a code</b><small>Your family already has a log</small></span></button>
      <button class="ac-link" data-do="signout">Use a different account</button></div>`,
    new: () => `<form class="screen" data-form="create">${top('New baby log')}${field('me', 'Your name', { value: first(), more: 'maxlength="40" autocomplete="given-name"' })}${field('baby', 'Baby\'s name or nickname', { more: 'maxlength="60" autocomplete="off"' })}
      ${field('birth', 'Birth date (or due date)', { type: 'date' })}<p class="fine">You can change all of this later in Settings.</p>${err()}<button class="btn primary wide" ${S.busy ? 'disabled' : ''}>Create</button></form>`,
    code: () => `<form class="screen" data-form="code">${top('Join with a code')}${field('code', 'Code from your family', { more: 'autocomplete="off" autocapitalize="characters" spellcheck="false" class="ac-codein" placeholder="K7M4 QXPT" maxlength="12"' })}
      <p class="fine">They find it in Settings → Family &amp; sharing → Add a family member.</p>${err()}<button class="btn primary wide" ${S.busy ? 'disabled' : ''}>Next</button></form>`,
    name: () => `<form class="screen" data-form="join">${top(`Join ${esc(S.inv.babyName)}'s log`, 'drop')}${person({ name: S.inv.fromName }, 0, 'Invited you')}<div class="ac-gap2"></div>${field('me', 'Your name', { value: first(), more: 'maxlength="40" autocomplete="given-name"' })}
      <p class="fine">It shows as initials on what you log.</p>${err()}<button class="btn primary wide" ${S.busy ? 'disabled' : ''}>Join</button></form>`,
    home: () => `<div class="screen"><div class="topbar"><div class="grow"><h1>${esc(S.baby?.name || 'Baby')}</h1></div><button class="iconbtn" data-go="family" aria-label="Family and sharing">👨‍👩‍👧</button></div>${err()}
      <div class="ac-acts">${Object.entries(TYPES).map(([k, [e, n]]) => `<button class="btn" data-add="${k}"><i>${e}</i>${n}</button>`).join('')}</div>
      <div class="section-label">Records</div>${S.recs.length ? `<div class="panel ac-recs">${S.recs.filter(r => !r.deleted).slice(0, 12).map(r => `<div><span>${(TYPES[r.type] || ['•', r.type]).map(esc).join(' ')}</span><small>${r.waiting ? 'waiting for signal · ' : ''}${clock(r.start)}</small><em title="${esc(whoIs(r.by, S.fam))}">${esc(initials(whoIs(r.by, S.fam)))}</em></div>`).join('')}</div>` : '<p class="fine">Nothing yet. Tap a button above, then look at the other phone.</p>'}</div>`,
    family: () => { const all = people(S.fam), mine = me(), others = all.length > 1;
      return `<div class="screen">${top('Family &amp; sharing')}<div class="section-label">${esc(S.baby?.name || 'Baby')}'s family</div>
      <div class="panel">${all.map((m, i) => { const self = m.uid === S.user.uid, open = mine?.admin && (!self || all.some(x => x.admin && x !== m)), sub = `${self ? 'You · joined' : 'Joined'} ${day(m.joinedAt)}`;
        return open ? `<button class="ac-row1" data-go="person" data-who="${esc(m.uid)}">${person(m, i, sub, tag(m.admin) + '<i class="ac-ch">›</i>')}</button>` : person(m, i, sub, tag(m.admin) + (mine?.admin ? '<i class="ac-ch"></i>' : '')); }).join('<hr>')}</div>${err()}
      ${mine?.admin ? '<button class="btn primary wide" data-go="invite">+ Add a family member</button>' : '<p class="fine">Only admins can add or remove people.</p>'}
      <div class="section-label">Your account</div><div class="panel"><div class="ac-row"><span><b>${esc(mine?.name)}</b>${S.user.google ? 'Signed in with Google' : 'Signed in with email'}<br><small>${esc(S.user.email)}</small></span><button class="btn" data-go="myname">Edit name</button></div>
        ${S.user.verified || S.user.google ? '' : '<p class="ac-note">Please confirm your email: open the link we sent. Without it you can\'t reset a forgotten password. <span class="ac-pair"><button type="button" class="ac-link" data-do="confirm">Send it again</button> <button type="button" class="ac-link" data-do="confirmed">I did it</button></span></p>'}</div>
      ${btn('signout', 'Sign out of this phone')}<p class="fine center ac-gap">Records stay safe in your account.</p>
      ${others ? '<button class="dellink ac-leave" data-go="leave">Leave this family</button>' : ''}</div>`; },
    myname: () => `<form class="screen" data-form="rename">${top('Your name', 'family')}${field('newname', 'Your name', { value: me()?.name, more: 'maxlength="40" autocomplete="given-name"' })}<p class="fine">Records you already logged show the new name too.</p>${err()}
      <div class="btn-row"><button type="button" class="btn" data-go="family">Cancel</button><button class="btn primary" ${S.busy ? 'disabled' : ''}>Save</button></div></form>`,
    invite: () => `<div class="screen">${top('Add a family member', S.fresh ? 'home' : 'family')}${S.sent ? `<div class="panel ac-inv"><p>Joins as ${tag(S.sent.role === 'admin')}</p><div class="ac-coderow"><b class="ac-code">${showCode(S.sent.code)}</b><button type="button" class="btn" data-do="copy" aria-label="${S.copied ? 'Copied' : 'Copy the code'}">${S.copied ? TICK : COPY}</button></div><p class="fine">Works once · until ${dayClock(S.sent.expiresAt)}</p>
      <p class="ac-gap2">or send a link that opens ${babyName()}'s log</p>${btn('share', 'Share the link', 'primary')}${err()}</div><button class="btn wide" data-go="${S.fresh ? 'home' : 'family'}">Done</button>`
      : `<p class="ac-q">Who are you adding?</p><div role="radiogroup">${pick(S.role === 'admin', 'asAdmin', '👩‍🍼', 'Parent', 'Admin: can also add and remove people')}${pick(S.role !== 'admin', 'asMember', '👵', 'Family or helper', 'Member: sees and logs everything, can\'t change people')}</div>${err()}
        ${btn('invite', 'Make an invite', 'primary')}<p class="fine center ac-gap">${S.role === 'admin' ? 'Parents are equal: neither can remove the other.' : 'You can make them an admin later.'}</p>${S.fresh ? '<button class="btn wide" data-go="home">Later</button>' : ''}`}</div>`,
    person: () => { const m = who(), self = m.uid === S.user.uid, i = people(S.fam).findIndex(x => x.uid === m.uid), n = esc(m.name);
      const ask = S.ask && `<div class="panel"><p>${self ? `You'll still see and log everything, but only another admin can make you an admin again.` : `${n} will be able to add and remove people, and edit ${babyName()}'s details. After this, only ${n} can stop being an admin.`}</p>
        <div class="btn-row"><button class="btn" data-do="unask">Cancel</button>${btn(self ? 'stepDown' : 'makeAdmin', self ? 'Stop being admin' : 'Make admin', 'primary')}</div></div>`;
      return `<div class="screen">${top(self ? 'Your role' : n, 'family')}<div class="panel">${person(m, i, `Joined ${day(m.joinedAt)}`, tag(m.admin))}</div>${err()}
      ${m.admin && !self ? `<p class="fine">Admins can't change or remove each other. Only ${n} can stop being an admin, or leave.</p>`
        : `<p class="ac-q">Role</p><div role="radiogroup">${pick(m.admin !== !!S.ask, self ? 'unask' : 'ask', '👩‍🍼', 'Admin', `Can add and remove people, and edit ${babyName()}'s details`)}${pick(m.admin === !!S.ask, self ? 'ask' : 'unask', '👵', 'Member', 'Sees and logs everything, can\'t change people')}</div>${ask || ''}
          ${self || S.ask ? '' : '<button class="dellink ac-leave" data-go="remove">Remove from family</button>'}`}</div>`; },
    remove: () => { const n = esc(who().name); return `<div class="screen">${top(`Remove ${n}?`, 'person')}<div class="panel"><p>${n} won't be able to open ${babyName()}'s log any more.</p><p>Everything ${n} logged stays, with their name on it. To come back, they need a new invite.</p>${err()}
      <div class="btn-row"><button class="btn" data-go="person">Keep</button><button class="btn danger" data-do="remove" ${S.busy ? 'disabled' : ''}>Remove</button></div></div></div>`; },
    leave: () => { const stuck = me()?.admin && !people(S.fam).some(m => m.admin && m.uid !== S.user.uid);
      return `<div class="screen">${top('Leave this family?', 'family')}<div class="panel">${stuck ? `<p>You're the only admin. Make someone else an admin first, so the family can still add people.</p><button class="btn primary wide" data-go="family">Choose an admin</button>`
        : `<p>You won't see ${babyName()}'s records any more. They stay with the family, including what you logged. To come back you need a new invite.</p>${err()}
      <div class="btn-row"><button class="btn" data-go="family">Stay</button><button class="btn danger" data-do="leave" ${S.busy ? 'disabled' : ''}>Leave</button></div>`}</div></div>`; },
  };
  const emailPage = (title, form, label, auto, links, hint = '') => `<form class="screen" data-form="${form}">${top(title, 'start')}${field('email', 'Email', { type: 'email', more: 'autocomplete="email" inputmode="email"' })}
    ${field('pw', 'Password', { type: 'password', more: `autocomplete="${auto}"` })}${hint}${err()}<button class="btn primary wide" ${S.busy ? 'disabled' : ''}>${label}</button><div class="ac-links">${links}</div></form>`;

  function which() {
    const p = S.page;
    if (S.user === undefined || (S.user && S.fid === undefined) || S.inv?.state === 'looking') return 'loading';
    if (S.fid && !S.fam) return 'loading';
    if (S.fid) {
      if (['person', 'remove', 'invite'].includes(p) && !me()?.admin) return 'family'; // stopped being an admin meanwhile
      if (['person', 'remove'].includes(p) && (!who() || (p === 'remove' && who().admin))) return 'family'; // that person left or became an admin meanwhile
      return ['family', 'myname', 'invite', 'person', 'remove', 'leave'].includes(p) ? p : 'home';
    }
    if (S.inv && S.inv.state !== 'ok') return 'ended';
    if (!S.user) return ['signup', 'signin'].includes(p) ? p : S.inv ? 'invited' : 'welcome';
    if (S.inv) return 'name';
    return ['new', 'code'].includes(p) ? p : 'choose';
  }
  let shown = '';
  function draw() {
    const v = which(), f = root.contains(document.activeElement) && document.activeElement.id;
    if (v === shown) root.querySelectorAll('input').forEach(i => { if (i.type !== 'password' || i.value) S.typed[i.id] = i.value; }); // a live update never wipes what's being typed
    root.innerHTML = V[v](); root.dataset.screen = v;
    if (v !== shown) { shown = v; root.scrollTop = 0; } else if (f) root.querySelector('#' + CSS.escape(f))?.focus();
  }
  const go = p => { S.err = S.note = ''; S.typed = {}; S.page = p; shown = ''; draw(); };

  async function run(fn) {
    if (S.busy) return;
    S.busy = true; S.err = S.note = ''; draw();
    try { await fn(); } catch (e) { S.err = e instanceof Say ? e.message : 'That didn\'t work. Try again in a moment.'; if (!(e instanceof Say)) console.error(e); }
    S.busy = false; draw();
  }
  const val = id => (root.querySelector('#' + id)?.value || '').trim();
  const need = (v, msg) => { if (!v) throw new Say(msg); return v; };
  const forms = {
    signup: () => api.signUp(need(val('email'), 'Type your email.'), root.querySelector('#pw').value),
    signin: () => api.signIn(need(val('email'), 'Type your email.'), root.querySelector('#pw').value),
    create: async () => { const me = need(val('me'), 'Add your name.'), baby = need(val('baby'), 'Add the baby\'s name or nickname.'), birth = need(val('birth'), 'Add the birth or due date.');
      const fid = await api.create({ me, baby, birth }); S.page = 'invite'; S.fresh = true; S.role = 'admin'; S.sent = null; S.typed = {}; openFamily(fid); },
    code: async () => { const c = cleanCode(need(val('code'), 'Type the code.')); await look(c); if (S.inv?.state === 'ok') S.code = c; S.typed = {}; },
    join: async () => { const fid = await api.join(S.code, need(val('me'), 'Add your name.')); dropInvite(); S.page = ''; S.typed = {}; openFamily(fid); },
    rename: async () => { await api.rename(S.fid, need(val('newname'), 'Add your name.')); go('family'); },
  };
  const acts = {
    google: () => api.google(),
    reset: async () => { await api.resetPassword(need(val('email'), 'Type your email first.')); S.note = 'If that email has an account, a link to set a new password is on its way.'; },
    confirm: async () => { await api.confirmEmailAgain(); S.note = 'Sent. Check the spam folder too.'; },
    confirmed: async () => { if (await api.checkConfirmed()) S.user = { ...S.user, verified: true }; else S.err = 'Not confirmed yet. Open the link in the email first.'; },
    signout: () => api.signOut(),
    leave: async () => { S.leaving = true; try { await api.leave(S.fid, S.fam); } finally { S.leaving = false; } S.page = ''; S.sent = null; openFamily(null); },
    invite: async () => { S.sent = await api.invite(S.fid, { babyName: S.baby?.name || 'Baby', fromName: me()?.name || 'A parent', role: S.role }); },
    asAdmin: () => { S.role = 'admin'; }, asMember: () => { S.role = 'member'; },
    ask: () => { S.ask = true; }, unask: () => { S.ask = false; },
    makeAdmin: async () => { await api.makeAdmin(S.fid, S.who); S.ask = false; },
    stepDown: async () => { await api.stepDown(S.fid); go('family'); },
    remove: async () => { await api.remove(S.fid, S.fam, S.who); go('family'); },
    copy: async () => { if (!await copyText(showCode(S.sent.code))) throw new Say("Couldn't copy. Hold your finger on the code to copy it."); S.copied = true; setTimeout(() => { S.copied = false; draw(); }, 2500); },
    share: async () => { const url = linkFor(S.sent.code); if (share) S.note = (await share(url, S.baby?.name || 'the baby', showCode(S.sent.code), S.sent.role)) || ''; },
    again: () => { const to = S.user ? 'code' : ''; dropInvite(); S.page = to; },
  };
  root.addEventListener('click', e => {
    const b = e.target.closest('[data-go],[data-do],[data-add]'); if (!b || b.disabled) return;
    if (b.dataset.add) return void api.add(S.fid, b.dataset.add);
    if (b.dataset.do) return void run(acts[b.dataset.do]);
    if (b.dataset.go === 'drop') dropInvite();
    // The first person added is almost always the other parent.
    if (b.dataset.go === 'invite') Object.assign(S, { sent: null, fresh: false, role: people(S.fam).length > 1 ? 'member' : 'admin' });
    if (b.dataset.who) S.who = b.dataset.who;
    S.ask = false; go(b.dataset.go);
  });
  root.addEventListener('submit', e => { e.preventDefault(); run(forms[e.target.dataset.form]); });
  if (api.wasRemoved?.()) S.note = REMOVED;
  api.onUser(onUser); // last, once everything above exists: it may answer at once
  if (S.code) look(S.code); else draw();
  return { state: S, setCode: c => { S.code = cleanCode(c); look(S.code); } };
}
