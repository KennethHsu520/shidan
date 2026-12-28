(() => {
  const K = 'gaoqian.mkt';
  const here = /\/tw(\.html)?$/.test(location.pathname) ? 'tw' : 'crypto';
  const get = () => { try { return localStorage.getItem(K); } catch (e) { return null; } };
  const set = (v) => { try { localStorage.setItem(K, v); } catch (e) { return; } };
  if (/[?&](runner|demo)=/.test(location.search)) return;
  if (here === 'crypto' && get() === 'tw' && !location.hash) return location.replace('tw.html' + location.search);
  set(here);
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('.mkt a[data-m]');
    if (a) set(a.dataset.m);
  }, true);
})();
