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
  // Opens the phone's own share menu (WhatsApp, email...). Where there is none, or it fails, the link is copied.
  share: async (url, baby, code) => {
    if (navigator.share) {
      try { await navigator.share({ title: `Join ${baby}'s log`, text: `Join ${baby}'s log on Picos. Code: ${code}`, url }); return ''; }
      catch (e) { if (e.name === 'AbortError') return ''; } // closed the menu without picking an app
    }
    try { await navigator.clipboard.writeText(url); return 'Link copied. Paste it in a message.'; }
    catch { return 'Sharing is not available here. Tell them the code instead.'; }
  },
});
addEventListener('hashchange', () => codeIn() && ui.setCode(codeIn()));
if (emulator) window.lab = { api, ui }; // for the tests only
