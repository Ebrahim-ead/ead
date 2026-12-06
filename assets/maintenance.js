/* GitHub Pages is static: this is a visitor-facing notice, not an access-control boundary. */
(() => {
  const endpoint = 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/maintenance';
  const POLL_MS = 2000;
  const style = document.createElement('style');
  style.textContent = `
    html.ead-maintenance-pending body > *, html.ead-maintenance-active body > :not(#ead-maintenance-screen) { display: none !important; }
    #ead-maintenance-screen { position: fixed; inset: 0; z-index: 2147483647; overflow-y: auto; box-sizing: border-box; display: flex; justify-content: center; align-items: center; padding: 32px 20px; background: radial-gradient(ellipse at 50% 0%, #173b3a 0%, #0b2229 42%, #06151c 100%); color: #edf8f5; font-family: 'Noto Sans Bengali', sans-serif; text-align: center; }
    #ead-maintenance-screen *, #ead-maintenance-screen *::before, #ead-maintenance-screen *::after { box-sizing: border-box; }
    #ead-maintenance-screen .maintenance-notice { width: min(100%, 650px); margin: auto; padding: clamp(28px, 6vw, 60px); border: 1px solid rgba(162, 222, 200, .17); border-radius: 28px; background: rgba(11, 32, 37, .88); box-shadow: 0 28px 80px rgba(0, 0, 0, .3); }
    #ead-maintenance-screen .maintenance-symbol { display: grid; place-items: center; width: 70px; height: 70px; margin: 0 auto 24px; border: 1px solid rgba(127, 224, 178, .36); border-radius: 22px; background: rgba(106, 212, 160, .1); color: #a3e9c2; }
    #ead-maintenance-screen .maintenance-symbol svg { width: 32px; height: 32px; }
    #ead-maintenance-screen .maintenance-kicker { margin: 0 0 12px; color: #a7e2bd; font-size: 13px; font-weight: 700; letter-spacing: .08em; }
    #ead-maintenance-screen h1 { margin: 0 0 18px; color: #f1faf6; font-size: clamp(27px, 4.8vw, 38px); line-height: 1.48; }
    #ead-maintenance-screen .maintenance-copy { max-width: 490px; margin: 0 auto; color: #c5d8d4; font-size: clamp(15px, 2vw, 17px); line-height: 1.95; }
    #ead-maintenance-screen .maintenance-reason { margin: 20px 0 0; color: #d5e9df; font-size: 15px; line-height: 1.8; overflow-wrap: anywhere; }
    #ead-maintenance-screen .maintenance-time-box { margin: 28px 0 22px; padding: 17px 16px; border: 1px solid rgba(146, 211, 184, .16); border-radius: 16px; background: rgba(167, 226, 189, .07); }
    #ead-maintenance-screen .maintenance-time-label { display: block; margin-bottom: 5px; color: #a9c5ba; font-size: 13px; }
    #ead-maintenance-screen #ead-maintenance-time { color: #e5f7ed; font-size: 16px; font-weight: 700; line-height: 1.7; }
    #ead-maintenance-screen .maintenance-thanks { margin: 0; color: #a8c4b9; font-size: 14px; line-height: 1.8; }
    @media (max-height: 600px) { #ead-maintenance-screen { align-items: flex-start; } }
  `;
  document.head.appendChild(style);
  const root = document.documentElement;
  root.classList.add('ead-maintenance-pending');
  let active = false;
  let screen;
  let pollTimer;
  let checking = false;
  let refreshPending = false;
  function show(until, reason) {
    const render = () => {
      if (!active) return;
      if (!screen) {
        screen = document.createElement('main');
        screen.id = 'ead-maintenance-screen';
        screen.setAttribute('role', 'status');
        // Fixed markup only; the server-provided time is inserted via textContent below.
        screen.innerHTML = `<div class="maintenance-notice">
          <div class="maintenance-symbol" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><circle cx="16" cy="16" r="12" stroke="currentColor" stroke-width="1.5"/><path d="M16 9v7l5 3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></div>
          <p class="maintenance-kicker">একটু অপেক্ষা, আবার দেখা হবে</p>
          <h1>ওয়েবসাইট সাময়িকভাবে বন্ধ</h1>
          <p class="maintenance-copy">আমাদের ওয়েবসাইটটি এই মুহূর্তে সাময়িকভাবে বন্ধ রাখা হয়েছে। নির্ধারিত সময়ে আমরা আবার ফিরে আসব। ততক্ষণ আপনার অপেক্ষা ও ধৈর্যের জন্য আন্তরিকভাবে কৃতজ্ঞ।</p>
          <p class="maintenance-reason" id="ead-maintenance-reason" hidden></p>
          <div class="maintenance-time-box"><span class="maintenance-time-label">সম্ভাব্য চালুর সময়</span><span id="ead-maintenance-time"></span></div>
          <p class="maintenance-thanks">আমাদের সঙ্গে থাকার জন্য ধন্যবাদ।<br>অনুগ্রহ করে কিছুক্ষণ পর আবার আসুন।</p>
        </div>`;
        document.body.append(screen);
      }
      const reasonNode = screen.querySelector('#ead-maintenance-reason');
      reasonNode.textContent = reason ? 'কারণ: ' + reason : '';
      reasonNode.hidden = !reason;
      screen.querySelector('#ead-maintenance-time').textContent = new Intl.DateTimeFormat('bn-BD', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Dhaka' }).format(new Date(until)) + ' (বাংলাদেশ সময়)';
    };
    if (document.body) render();
    else document.addEventListener('DOMContentLoaded', render, { once: true });
  }
  async function check() {
    if (checking) return;
    checking = true;
    clearTimeout(pollTimer);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const response = await fetch(endpoint, { cache: 'no-store', credentials: 'omit', signal: controller.signal });
      if (!response.ok) throw new Error('status unavailable');
      const data = await response.json();
      if (typeof data.active !== 'boolean' || (data.active && (!data.until || !Number.isFinite(Date.parse(data.until))))) throw new Error('invalid status');
      active = data.active;
      root.classList.toggle('ead-maintenance-active', active);
      if (active) show(data.until, typeof data.reason === 'string' ? data.reason : '');
      else if (screen) { screen.remove(); screen = null; }
    } catch (_) {
      // If the status service is unreachable, keep a known active notice; initially fail open.
    } finally {
      clearTimeout(timeout);
      checking = false;
      root.classList.remove('ead-maintenance-pending');
      if (refreshPending) {
        refreshPending = false;
        check();
      } else if (!document.hidden) pollTimer = setTimeout(check, POLL_MS);
    }
  }
  function requestRefresh() {
    if (document.hidden) return;
    if (checking) refreshPending = true;
    else check();
  }
  document.addEventListener('visibilitychange', requestRefresh);
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const channel = new BroadcastChannel('ead-maintenance-updates');
      channel.onmessage = (event) => { if (event.data === 'changed') requestRefresh(); };
    }
  } catch (_) { /* Polling remains available if browser messaging is blocked. */ }
  check();
})();
