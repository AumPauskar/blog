import * as params from '@params';

(() => {
  const html = document.documentElement;
  const toggleBtn = document.getElementById('theme-toggle');
  const systemQuery = window.matchMedia('(prefers-color-scheme: dark)');
  const modes = ['light', 'dark', 'system'];
  const labels = {
    light: 'Theme: Light (Alt + T)',
    dark: 'Theme: Dark (Alt + T)',
    system: 'Theme: System (Alt + T)'
  };

  const getPreference = () => {
    const stored = localStorage.getItem('pref-theme');
    return stored === 'light' || stored === 'dark' ? stored : 'system';
  };

  const applyTheme = (mode) => {
    if (mode === 'light' || mode === 'dark') {
      localStorage.setItem('pref-theme', mode);
      html.dataset.theme = mode;
    } else {
      localStorage.removeItem('pref-theme');
      html.dataset.theme = systemQuery.matches ? 'dark' : 'light';
    }
    html.dataset.themeMode = mode;
    if (toggleBtn) {
      toggleBtn.title = labels[mode];
      toggleBtn.setAttribute('aria-label', labels[mode]);
    }
  };

  applyTheme(getPreference());

  toggleBtn?.addEventListener('click', () => {
    const current = getPreference();
    const next = modes[(modes.indexOf(current) + 1) % modes.length];
    applyTheme(next);
  });

  systemQuery.addEventListener('change', () => {
    if (getPreference() === 'system') {
      applyTheme('system');
    }
  });

  // Aceternity card pointer spotlight tracking
  document.querySelectorAll('.ac-card').forEach((card) => {
    card.addEventListener('pointermove', (event) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mouse-x', `${event.clientX - rect.left}px`);
      card.style.setProperty('--mouse-y', `${event.clientY - rect.top}px`);
    });
  });

  // Tracing beam reading progress
  const beamFill = document.querySelector('.ac-tracing-fill');
  const beamDot = document.querySelector('.ac-tracing-dot');
  const article = document.querySelector('.ac-article-layout');
  if (beamFill && article) {
    let ticking = false;
    const updateBeam = () => {
      ticking = false;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      let progress = 1;
      if (maxScroll > 20) {
        const articleTop = article.getBoundingClientRect().top + window.scrollY;
        const start = Math.max(0, articleTop - 104);
        const rawEnd = articleTop + article.offsetHeight - window.innerHeight * 0.65;
        const end = Math.max(start + 1, Math.min(maxScroll, rawEnd));
        progress = Math.min(1, Math.max(0, (window.scrollY - start) / (end - start)));
      }
      const pct = `${(progress * 100).toFixed(2)}%`;
      beamFill.style.height = pct;
      if (beamDot) {
        beamDot.style.top = pct;
      }
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(updateBeam);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    updateBeam();
  }

  // Scroll to top button
  const topBtn = document.getElementById('top-link');
  if (topBtn) {
    window.addEventListener('scroll', () => {
      topBtn.classList.toggle('visible', window.scrollY > 360);
    }, { passive: true });
    topBtn.addEventListener('click', (event) => {
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // Copy code buttons
  document.querySelectorAll('.ac-prose pre > code').forEach((code) => {
    const container = code.closest('.highlight') || code.parentElement;
    if (!container || container.querySelector('.copy-code')) {
      return;
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'copy-code';
    btn.textContent = 'Copy';
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(code.textContent || '');
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = 'Copy'; }, 1800);
      } catch {
        btn.textContent = 'Failed';
      }
    });
    container.appendChild(btn);
  });

  // Client-side Topic & Post Search (used by inline search, /search/, and Cmd+K modal)
  let indexPromise = null;
  const loadIndex = () => {
    if (!indexPromise) {
      indexPromise = fetch(params.indexURL || '/index.json')
        .then((res) => (res.ok ? res.json() : []))
        .catch(() => []);
    }
    return indexPromise;
  };

  const scoreItem = (item, tokens) => {
    const title = (item.title || '').toLowerCase();
    const topic = (item.topic || '').toLowerCase();
    const tags = Array.isArray(item.tags) ? item.tags.join(' ').toLowerCase() : String(item.tags || '').toLowerCase();
    const desc = (item.description || '').toLowerCase();
    const summary = (item.summary || '').toLowerCase();
    const content = (item.content || '').toLowerCase();

    let total = 0;
    for (const token of tokens) {
      let s = 0;
      if (title.includes(token)) s += 12;
      if (topic.includes(token)) s += 10;
      if (tags.includes(token)) s += 8;
      if (desc.includes(token)) s += 5;
      if (summary.includes(token)) s += 3;
      if (content.includes(token)) s += 1;
      if (s === 0) return 0;
      total += s;
    }
    return total;
  };

  const renderSearchResults = (listEl, results) => {
    listEl.innerHTML = '';
    if (!results.length) return;
    const frag = document.createDocumentFragment();
    for (const item of results) {
      const li = document.createElement('li');
      li.className = 'ac-search-item';

      const meta = document.createElement('div');
      meta.className = 'ac-search-item-meta';

      const title = document.createElement('span');
      title.className = 'ac-search-item-title';
      title.textContent = item.title;

      const sub = document.createElement('span');
      sub.className = 'ac-search-item-sub';
      sub.textContent = item.description || item.summary || item.permalink;

      meta.appendChild(title);
      meta.appendChild(sub);
      li.appendChild(meta);

      if (item.topic && item.topic !== 'posts') {
        const badge = document.createElement('span');
        badge.className = 'ac-badge';
        badge.textContent = item.topic.replace(/_/g, ' ');
        li.appendChild(badge);
      }

      const link = document.createElement('a');
      link.className = 'entry-link';
      link.href = item.permalink;
      link.setAttribute('aria-label', item.title);
      li.appendChild(link);

      frag.appendChild(li);
    }
    listEl.appendChild(frag);
  };

  const attachSearch = (inputEl, listEl, limit = 12, chipsContainer = null, readUrlQuery = false) => {
    if (!inputEl || !listEl) return;
    let timer = null;

    const run = async () => {
      const q = inputEl.value.trim().toLowerCase();
      if (!q) {
        listEl.innerHTML = '';
        return;
      }
      const tokens = q.split(/\s+/).filter(Boolean);
      const data = await loadIndex();
      const ranked = data
        .map((item) => ({ item, score: scoreItem(item, tokens) }))
        .filter((entry) => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map((entry) => entry.item);
      renderSearchResults(listEl, ranked);
    };

    inputEl.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(run, 120);
    });

    chipsContainer?.querySelectorAll('[data-topic-query]').forEach((chip) => {
      chip.addEventListener('click', () => {
        inputEl.value = chip.dataset.topicQuery || '';
        inputEl.focus();
        run();
      });
    });

    inputEl.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        const first = listEl.querySelector('a.entry-link');
        if (first) {
          event.preventDefault();
          first.click();
        }
      }
    });

    if (readUrlQuery) {
      const q = new URLSearchParams(window.location.search).get('q');
      if (q) {
        inputEl.value = q;
        run();
      }
    }
  };

  attachSearch(
    document.getElementById('searchInput'),
    document.getElementById('searchResults'),
    20,
    document.getElementById('topicChips'),
    true
  );

  const modal = document.getElementById('ac-cmdk');
  const modalInput = document.getElementById('cmdkInput');
  const modalResults = document.getElementById('cmdkResults');
  attachSearch(modalInput, modalResults, 10, document.getElementById('cmdkChips'));

  const openModal = () => {
    if (!modal) return;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    loadIndex();
    setTimeout(() => modalInput?.focus(), 20);
  };

  const closeModal = () => {
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  };

  document.getElementById('cmdkTrigger')?.addEventListener('click', openModal);
  modal?.addEventListener('click', (event) => {
    if (event.target === modal) closeModal();
  });

  document.addEventListener('keydown', (event) => {
    const active = document.activeElement;
    const isTyping = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.isContentEditable);

    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      modal?.classList.contains('open') ? closeModal() : openModal();
      return;
    }

    if (event.key === '/' && !isTyping) {
      event.preventDefault();
      const pageInput = document.getElementById('searchInput');
      if (pageInput) {
        pageInput.focus();
      } else {
        openModal();
      }
      return;
    }

    if (event.key === 'Escape' && modal?.classList.contains('open')) {
      closeModal();
    }
  });
})();
