/* GitHub Pages is static: this is a visitor-facing notice, not an access-control boundary. */
(() => {
  const endpoint = 'https://ead-content-admin.www-mdrazu55555.workers.dev/api/public/maintenance';
  const style = document.createElement('style');
  style.textContent = `html.ead-maintenance-pending body > *, html.ead-maintenance-active body > :not(#ead-maintenance-screen) { display: none !important; }
    #ead-maintenance-screen { position: fixed; inset: 0; z-index: 2147483647; display: flex; align-items: center; justify-content: center; box-sizing: border-box; padding: 24px; background: #07151b; color: #edf8f5; text-align: center; font-family: sans-serif; }
    #ead-maintenance-screen div { max-width: 520px; } #ead-maintenance-screen h1 { color: #edf8f5; font-size: clamp(24px, 5vw, 36px); line-height: 1.5; } #ead-maintenance-screen p { color: #b9ccc9; font-size: 17px; line-height: 1.8; }`;
  document.head.appendChild(style);
  const root = document.documentElement;
  root.classList.add('ead-maintenance-pending');
  let active = false;
  let screen;
  function show(until) {
    const render = () => {
      if (!active) return;
      if (!screen) {
        screen = document.createElement('main');
        screen.id = 'ead-maintenance-screen';
        screen.setAttribute('role', 'status');
        const card = document.createElement('div');
        const title = document.createElement('h1');
        title.textContent = 'ওয়েবসাইট সাময়িকভাবে বন্ধ';
        const message = document.createElement('p');
        message.textContent = 'কিছু সময়ের জন্য ওয়েবসাইট বন্ধ রাখা হয়েছে। অনুগ্রহ করে পরে আবার আসুন।';
        const time = document.createElement('p');
        time.id = 'ead-maintenance-time';
        card.append(title, message, time);
        screen.append(card);
        document.body.append(screen);
      }
      screen.querySelector('#ead-maintenance-time').textContent = 'সম্ভাব্য চালুর সময়: ' + new Intl.DateTimeFormat('bn-BD', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Dhaka' }).format(new Date(until)) + ' (বাংলাদেশ সময়)';
    };
    if (document.body) render();
    else document.addEventListener('DOMContentLoaded', render, { once: true });
  }
  async function check() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(endpoint, { cache: 'no-store', credentials: 'omit', signal: controller.signal });
      if (!response.ok) throw new Error('status unavailable');
      const data = await response.json();
      if (typeof data.active !== 'boolean' || (data.active && (!data.until || !Number.isFinite(Date.parse(data.until))))) throw new Error('invalid status');
      active = data.active;
      root.classList.toggle('ead-maintenance-active', active);
      if (active) show(data.until);
      else if (screen) { screen.remove(); screen = null; }
    } catch (_) {
      // If the status service is unreachable, keep a known active notice; initially fail open.
    } finally {
      clearTimeout(timeout);
      root.classList.remove('ead-maintenance-pending');
      setTimeout(check, 30000);
    }
  }
  check();
})();
