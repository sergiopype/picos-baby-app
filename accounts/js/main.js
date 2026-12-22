// Starts the test page: real accounts (or the local test database), one phone.
import { connect } from './accounts.js';
import { mount } from './screens.js';
import { firebaseConfig } from './config.js';

const emulator = firebaseConfig.projectId === 'REPLACE' || new URLSearchParams(location.search).has('emu');
const api = connect(firebaseConfig, { emulator });
const codeIn = () => new URLSearchParams(location.hash.slice(1)).get('join') || '';
const ui = mount(document.getElementById('phone'), api, {
  code: codeIn(),
  linkFor: c => `${location.origin}${location.pathname}${location.search}#join=${c}`,
  forget: () => history.replaceState(null, '', location.pathname + location.search),
  share: async (url, baby) => {
    if (navigator.share) { await navigator.share({ title: `Join ${baby}'s log`, url }).catch(() => {}); return ''; }
    await navigator.clipboard.writeText(url); return 'Link copied.';
  },
});
addEventListener('hashchange', () => codeIn() && ui.setCode(codeIn()));
if (emulator) window.lab = { api, ui }; // for the tests only
