// Injected only into the temporary copy of the built web app used for rendering.
// The app itself owns all markup, theme, navigation and demo data.
(() => {
  const params = new URLSearchParams(location.search);
  const routes = { now: '/', timetable: '/timetable', friends: '/friends', shared: '/compare', meetups: '/meetups' };
  const view = params.get('trailerView') || 'now';
  history.replaceState(null, '', (routes[view] || '/') + location.search);
  const cardSelector = params.get('trailerCard');
  const cardIndex = Number(params.get('cardIndex') || 0);
  const style = document.createElement('style');
  style.textContent = `
    *, *::before, *::after { animation: none !important; transition: none !important; }
    html, body { overflow: hidden !important; scrollbar-width: none !important; }
    .trailer-cutout { position: absolute !important; top: 0 !important; left: 0 !important; opacity: 1 !important;
      margin: 0 !important; max-width: none !important; visibility: visible !important;
      transform-origin: top left !important; }
  `;
  document.head.appendChild(style);
  let ready = false, pieces = [], cutout, opened = false;
  const tell = data => parent.postMessage(data, '*');
  function prepare() {
    if (ready || !document.querySelector('.tempo-route-view')) return;
    if (!getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-surface').trim()) return;
    if (view === 'shared') {
      const together = [...document.querySelectorAll('.tempo-segmented-btn')].find(el => el.textContent.trim() === 'Together');
      if (!opened && together) { opened = true; together.click(); return; }
      const free = [...document.querySelectorAll('.tempo-timeline > div')]
        .filter(el => el.textContent.includes('Free together'))
        .sort((a, b) => Number(b.textContent.match(/\((\d+)m\)/)?.[1] || 0) - Number(a.textContent.match(/\((\d+)m\)/)?.[1] || 0))[0];
      if (!free) return;
      free.setAttribute('data-trailer-free', '');
    }
    if (cardSelector) {
      const matches = [...document.querySelectorAll(cardSelector)].filter(el => {
        const r = el.getBoundingClientRect(); return r.width > 100 && r.height > 40;
      });
      const source = matches[cardIndex] || matches[0];
      if (!source) return;
      const rect = source.getBoundingClientRect();
      cutout = source.cloneNode(true);
      cutout.classList.add('trailer-cutout');
      cutout.style.setProperty('width', `${rect.width}px`, 'important');
      if (view === 'shared') {
        cutout.style.background = 'var(--md-sys-color-surface-container-high)';
        cutout.style.color = 'var(--md-sys-color-on-surface)';
        cutout.style.padding = '16px';
        cutout.style.borderRadius = '20px';
      }
      document.body.appendChild(cutout);
      document.querySelector('#root').style.visibility = 'hidden';
      for (const el of [document.documentElement, document.body]) {
        el.style.setProperty('background', 'transparent', 'important');
      }
      ready = true;
      const bounds = cutout.getBoundingClientRect();
      tell({ type: 'tempo-ready', width: Math.ceil(bounds.width), height: Math.ceil(bounds.height) });
      return;
    }
    pieces = [...document.querySelectorAll('.tempo-route-view .tempo-bento-card, .tempo-route-view .tempo-block, .tempo-route-view .tempo-timeline > div')]
      .filter(el => { const r = el.getBoundingClientRect(); return r.width > 80 && r.height > 28 && r.top < innerHeight; })
      .slice(0, 10);
    ready = true;
    tell({ type: 'tempo-ready' });
  }
  const timer = setInterval(() => { prepare(); if (ready) clearInterval(timer); }, 35);
  addEventListener('message', event => {
    if (event.source !== parent || event.data?.type !== 'tempo-frame' || !ready) return;
    const { frame, assemble, duration } = event.data;
    if (view === 'shared' && !cardSelector) {
      const sheet = document.querySelector('.tempo-timeline');
      if (sheet) {
        const t = Math.max(0, Math.min(1, frame / 24));
        const e = t * t * (3 - 2 * t);
        sheet.style.setProperty('transform', `translateY(${(1 - e) * 180}px)`, 'important');
        sheet.style.setProperty('border-radius', `${24 + (1 - e) * 30}px`, 'important');
      }
    }
    if (!cardSelector) pieces.forEach((el, i) => {
      const t = Math.max(0, Math.min(1, (frame - i * 3) / 24));
      const eased = t * t * (3 - 2 * t);
      const leave = duration ? Math.max(0, Math.min(1, (frame - duration + 24) / 24)) : 0;
      const k = ((1 - eased) + leave * leave * .65) * assemble;
      const dx = (i % 2 ? 1 : -1) * (70 + (i % 3) * 24) * k;
      const dy = (28 + i * 9) * k;
      el.style.setProperty('transform', `translate(${dx}px,${dy}px) scale(${1 - .09 * k})`, 'important');
      el.style.setProperty('opacity', `${1 - .65 * k}`, 'important');
      el.style.setProperty('transform-origin', 'center center', 'important');
    });
    requestAnimationFrame(() => requestAnimationFrame(() => tell({ type: 'tempo-frame-done', frame })));
  });
})();
