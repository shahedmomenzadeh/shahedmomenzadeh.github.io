(function () {
  var DRAFT_KEY = 'resume_admin_draft';
  var GH_CONFIG_KEY = 'resume_admin_gh_config';

  var state = {
    mode: 'github', // 'local' | 'github'
    pdfEngine: 'none',
    data: null,
    serverJson: '',
    dirty: false,
    activeSection: 'profile', // 'profile' | 'skills' | 'projects' | 'experience' | 'education' | 'custom:<id>'
    editLang: 'both', // 'both' | 'en' | 'fa'
    previewLang: 'en', // 'en' | 'fa'
    previewVisible: true,
    previewZoom: 0.62,
  };

  var previewTimer = null;

  // ---------- Utilities ----------
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function uid(prefix) {
    return prefix + '-' + Math.random().toString(36).slice(2, 8);
  }

  function utf8ToBase64(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    var chunkSize = 0x8000;
    for (var i = 0; i < bytes.length; i += chunkSize) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
    }
    return btoa(bin);
  }

  function normalizeResumeData(raw) {
    var d = raw && typeof raw === 'object' ? JSON.parse(JSON.stringify(raw)) : {};
    d.profile = d.profile && typeof d.profile === 'object' ? d.profile : {};
    d.profile.email = d.profile.email || '';
    d.profile.github = d.profile.github || '';
    d.profile.githubLabel = d.profile.githubLabel || '';
    d.profile.phone = d.profile.phone || '';
    d.profile.showPhoneInPdf = Boolean(d.profile.showPhoneInPdf);
    d.profile.extraLinks = Array.isArray(d.profile.extraLinks) ? d.profile.extraLinks : [];
    d.profile.en = Object.assign({ name: '', headline: '', location: '', summary: '' }, d.profile.en || {});
    d.profile.fa = Object.assign({ name: '', headline: '', location: '', summary: '' }, d.profile.fa || {});
    d.skills = Array.isArray(d.skills) ? d.skills : [];
    d.projects = Array.isArray(d.projects) ? d.projects : [];
    d.experience = Array.isArray(d.experience) ? d.experience : [];
    d.education = Array.isArray(d.education) ? d.education : [];
    d.customSections = Array.isArray(d.customSections) ? d.customSections : [];
    return d;
  }

  function showToast(htmlMsg, type, durationMs) {
    var container = document.getElementById('toast-container');
    if (!container) return;
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.innerHTML = htmlMsg;
    container.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, durationMs || 4500);
  }

  function moveArrayItem(arr, index, delta) {
    var target = index + delta;
    if (target < 0 || target >= arr.length) return false;
    var tmp = arr[index];
    arr[index] = arr[target];
    arr[target] = tmp;
    return true;
  }

  // ---------- Draft & Dirty Tracking ----------
  function markDirty() {
    var currentStr = JSON.stringify(state.data, null, 2) + '\n';
    state.dirty = currentStr !== state.serverJson;
    updateStatusUi();
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ data: state.data, savedAt: Date.now() }));
    } catch (e) {
      // ignore quota errors
    }
    schedulePreview();
  }

  function clearDraft() {
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch (e) {}
  }

  function updateStatusUi() {
    var dirtyBadge = document.getElementById('dirty-badge');
    var discardBtn = document.getElementById('btn-discard-draft');
    if (dirtyBadge) dirtyBadge.classList.toggle('hidden', !state.dirty);
    if (discardBtn) discardBtn.classList.toggle('hidden', !state.dirty);
  }

  // ---------- Mode Detection & Initial Load ----------
  async function detectMode() {
    var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 1500) : null;
    try {
      var res = await fetch('/api/health', {
        cache: 'no-store',
        signal: controller ? controller.signal : undefined,
      });
      if (timer) clearTimeout(timer);
      if (res.ok) {
        var info = await res.json();
        if (info && info.ok && info.mode === 'local') {
          state.mode = 'local';
          state.pdfEngine = info.pdfEngine || 'none';
          return;
        }
      }
    } catch (e) {
      if (timer) clearTimeout(timer);
    }
    state.mode = 'github';
    state.pdfEngine = 'none';
  }

  function applyModeUi() {
    var modeBadge = document.getElementById('mode-badge');
    var tip = document.getElementById('mode-tip');
    var isLocal = state.mode === 'local';

    document.getElementById('btn-local-save').classList.toggle('hidden', !isLocal);
    document.getElementById('btn-local-build').classList.toggle('hidden', !isLocal);
    document.getElementById('btn-gh-settings').classList.toggle('hidden', isLocal);
    document.getElementById('btn-gh-publish').classList.toggle('hidden', isLocal);

    if (modeBadge) {
      modeBadge.textContent = isLocal ? 'Local Server' : 'GitHub Pages';
      modeBadge.className = 'badge ' + (isLocal ? 'badge-ok' : 'badge-info');
    }
    if (tip) {
      if (isLocal) {
        tip.textContent = 'Local mode active (PDF engine: ' + state.pdfEngine + '). Save writes data/resume.json to disk; Build PDFs regenerates EN & FA PDFs.';
      } else {
        tip.textContent = 'GitHub Pages mode. Publishing commits data/resume.json to GitHub, triggering automatic EN & FA PDF builds via GitHub Actions.';
      }
    }
  }

  async function loadInitialData() {
    var url = state.mode === 'local' ? '/api/resume?v=' + Date.now() : '../data/resume.json?v=' + Date.now();
    var res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('Failed to load resume data (' + res.status + ')');
    var raw = await res.json();
    var normalized = normalizeResumeData(raw);
    state.serverJson = JSON.stringify(normalized, null, 2) + '\n';
    state.data = normalized;
    state.dirty = false;

    // Check for unsaved local draft
    try {
      var draftRaw = localStorage.getItem(DRAFT_KEY);
      if (draftRaw) {
        var draft = JSON.parse(draftRaw);
        if (draft && draft.data) {
          var draftNorm = normalizeResumeData(draft.data);
          var draftJson = JSON.stringify(draftNorm, null, 2) + '\n';
          if (draftJson !== state.serverJson) {
            state.data = draftNorm;
            state.dirty = true;
            showToast('Restored unsaved local draft. Click "Discard Draft" to revert.', 'ok');
          }
        }
      }
    } catch (e) {}

    updateStatusUi();
  }

  // ---------- Sidebar & Navigation ----------
  function renderSidebar() {
    document.querySelectorAll('#core-nav .nav-tab').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-section') === state.activeSection);
    });

    var customNav = document.getElementById('custom-nav');
    if (customNav) {
      var list = state.data.customSections || [];
      if (!list.length) {
        customNav.innerHTML = '<div class="sidebar-tip" style="padding:0.25rem 0.45rem;">No custom sections yet.</div>';
      } else {
        customNav.innerHTML = list
          .map(function (sec) {
            var key = 'custom:' + sec.id;
            var title = (sec.en && sec.en.title) || (sec.fa && sec.fa.title) || 'Untitled Section';
            var hiddenTag = sec.visible === false ? '<span class="nav-tab-badge">hidden</span>' : '';
            return (
              '<button type="button" class="nav-tab' + (state.activeSection === key ? ' active' : '') + '" data-section="' + esc(key) + '">' +
              '<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(title) + '</span>' +
              hiddenTag +
              '</button>'
            );
          })
          .join('');
      }
    }
  }

  function setActiveSection(secKey) {
    state.activeSection = secKey;
    renderSidebar();
    renderEditor();
  }

  // ---------- Editor Helpers ----------
  function langPanelClass() {
    return state.editLang === 'both' ? 'bilingual-grid' : 'bilingual-grid single-col';
  }

  function showEn() {
    return state.editLang === 'both' || state.editLang === 'en';
  }

  function showFa() {
    return state.editLang === 'both' || state.editLang === 'fa';
  }

  function renderTagsEditor(items, pathAttr) {
    var chips = (items || [])
      .map(function (tag, idx) {
        return (
          '<span class="tag-chip">' +
          '<span>' + esc(tag) + '</span>' +
          '<button type="button" data-action="remove-tag" data-path="' + esc(pathAttr) + '" data-index="' + idx + '" aria-label="Remove">&times;</button>' +
          '</span>'
        );
      })
      .join('');

    return (
      '<div class="tags-box">' + chips + '</div>' +
      '<div class="inline-add-row">' +
      '<input type="text" data-tag-input="' + esc(pathAttr) + '" placeholder="Type tag and press Enter (or comma-separated)…" />' +
      '<button type="button" class="btn btn-secondary btn-sm" data-action="add-tag" data-path="' + esc(pathAttr) + '">Add</button>' +
      '</div>'
    );
  }

  function renderBulletsEditor(bullets, pathAttr, isRtl) {
    var dirAttr = isRtl ? ' dir="rtl"' : '';
    var rows = (bullets || [])
      .map(function (b, idx) {
        return (
          '<div class="bullet-row">' +
          '<textarea' + dirAttr + ' data-bullet-path="' + esc(pathAttr) + '" data-index="' + idx + '">' + esc(b) + '</textarea>' +
          '<div class="bullet-controls">' +
          '<button type="button" class="icon-mini-btn" data-action="move-bullet" data-path="' + esc(pathAttr) + '" data-index="' + idx + '" data-delta="-1" title="Move up">&uarr;</button>' +
          '<button type="button" class="icon-mini-btn" data-action="move-bullet" data-path="' + esc(pathAttr) + '" data-index="' + idx + '" data-delta="1" title="Move down">&darr;</button>' +
          '<button type="button" class="icon-mini-btn danger" data-action="remove-bullet" data-path="' + esc(pathAttr) + '" data-index="' + idx + '" title="Delete">&times;</button>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<div class="bullets-list">' + rows + '</div>' +
      '<div style="margin-top:0.35rem;">' +
      '<button type="button" class="btn btn-secondary btn-sm" data-action="add-bullet" data-path="' + esc(pathAttr) + '">+ Add Bullet</button>' +
      '</div>'
    );
  }

  // ---------- Section Renderers ----------
  function renderProfileEditor() {
    var p = state.data.profile;
    var extraLinksHtml = (p.extraLinks || [])
      .map(function (lk, i) {
        return (
          '<div class="field-grid-3" style="align-items:end;">' +
          '<label class="field"><span>Label</span><input type="text" data-bind="profile.extraLinks.' + i + '.label" value="' + esc(lk.label || '') + '" placeholder="LinkedIn" /></label>' +
          '<label class="field"><span>URL</span><input type="url" data-bind="profile.extraLinks.' + i + '.url" value="' + esc(lk.url || '') + '" placeholder="https://linkedin.com/in/..." /></label>' +
          '<div style="display:flex;gap:0.3rem;">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-action="move-item" data-list="profile.extraLinks" data-index="' + i + '" data-delta="-1">&uarr;</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-action="move-item" data-list="profile.extraLinks" data-index="' + i + '" data-delta="1">&darr;</button>' +
          '<button type="button" class="btn btn-danger-ghost" data-action="remove-item" data-list="profile.extraLinks" data-index="' + i + '">Delete</button>' +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    return (
      '<div class="card">' +
      '  <div class="card-header"><span class="card-title">Contact &amp; Links</span></div>' +
      '  <div class="field-grid-2">' +
      '    <label class="field"><span>Email</span><input type="email" data-bind="profile.email" value="' + esc(p.email || '') + '" /></label>' +
      '    <label class="field"><span>Phone (optional)</span><input type="text" data-bind="profile.phone" value="' + esc(p.phone || '') + '" placeholder="+98..." /></label>' +
      '  </div>' +
      '  <div class="field-grid-2">' +
      '    <label class="field"><span>GitHub URL</span><input type="url" data-bind="profile.github" value="' + esc(p.github || '') + '" /></label>' +
      '    <label class="field"><span>GitHub Display Label</span><input type="text" data-bind="profile.githubLabel" value="' + esc(p.githubLabel || '') + '" /></label>' +
      '  </div>' +
      '  <label class="checkbox-field"><input type="checkbox" data-bind="profile.showPhoneInPdf"' + (p.showPhoneInPdf ? ' checked' : '') + ' /> Include phone number in EN &amp; FA PDFs</label>' +
      '  <div style="border-top:1px solid var(--border);padding-top:0.75rem;display:flex;flex-direction:column;gap:0.6rem;">' +
      '    <div style="display:flex;align-items:center;justify-content:space-between;">' +
      '      <span style="font-size:0.8rem;font-weight:600;color:var(--text-secondary);">Extra Links (LinkedIn, Google Scholar, Website…)</span>' +
      '      <button type="button" class="btn btn-secondary btn-sm" data-action="add-extra-link">+ Add Link</button>' +
      '    </div>' +
      (extraLinksHtml || '<span style="font-size:0.8rem;color:var(--text-muted);">No extra links added.</span>') +
      '  </div>' +
      '</div>' +
      '<div class="card">' +
      '  <div class="card-header"><span class="card-title">Bilingual Profile &amp; Summary</span></div>' +
      '  <div class="' + langPanelClass() + '">' +
      (showEn()
        ? '<div class="lang-panel">' +
          '  <span class="lang-tag">English (LTR)</span>' +
          '  <label class="field"><span>Full Name</span><input type="text" data-bind="profile.en.name" value="' + esc(p.en.name || '') + '" /></label>' +
          '  <label class="field"><span>Headline</span><input type="text" data-bind="profile.en.headline" value="' + esc(p.en.headline || '') + '" /></label>' +
          '  <label class="field"><span>Location</span><input type="text" data-bind="profile.en.location" value="' + esc(p.en.location || '') + '" /></label>' +
          '  <label class="field"><span>Professional Summary</span><textarea rows="5" data-bind="profile.en.summary">' + esc(p.en.summary || '') + '</textarea></label>' +
          '</div>'
        : '') +
      (showFa()
        ? '<div class="lang-panel rtl">' +
          '  <span class="lang-tag">Farsi (RTL)</span>' +
          '  <label class="field"><span>نام و نام خانوادگی</span><input dir="rtl" type="text" data-bind="profile.fa.name" value="' + esc(p.fa.name || '') + '" /></label>' +
          '  <label class="field"><span>عنوان حرفه‌ای</span><input dir="rtl" type="text" data-bind="profile.fa.headline" value="' + esc(p.fa.headline || '') + '" /></label>' +
          '  <label class="field"><span>موقعیت مکانی</span><input dir="rtl" type="text" data-bind="profile.fa.location" value="' + esc(p.fa.location || '') + '" /></label>' +
          '  <label class="field"><span>خلاصه حرفه‌ای</span><textarea dir="rtl" rows="5" data-bind="profile.fa.summary">' + esc(p.fa.summary || '') + '</textarea></label>' +
          '</div>'
        : '') +
      '  </div>' +
      '</div>'
    );
  }

  function renderSkillsEditor() {
    var list = state.data.skills;
    var cards = list
      .map(function (sk, i) {
        var en = sk.en || { category: '', items: [] };
        var fa = sk.fa || { category: '', items: [] };
        return (
          '<div class="card">' +
          '  <div class="card-header">' +
          '    <span class="card-title">' + esc(en.category || fa.category || 'Skill Category #' + (i + 1)) + '</span>' +
          '    <div class="card-actions">' +
          '      <button type="button" class="btn btn-secondary btn-sm" data-action="move-item" data-list="skills" data-index="' + i + '" data-delta="-1">&uarr;</button>' +
          '      <button type="button" class="btn btn-secondary btn-sm" data-action="move-item" data-list="skills" data-index="' + i + '" data-delta="1">&darr;</button>' +
          '      <button type="button" class="btn btn-danger-ghost" data-action="remove-item" data-list="skills" data-index="' + i + '">Delete</button>' +
          '    </div>' +
          '  </div>' +
          '  <div class="' + langPanelClass() + '">' +
          (showEn()
            ? '<div class="lang-panel">' +
              '  <span class="lang-tag">English</span>' +
              '  <label class="field"><span>Category Name</span><input type="text" data-bind="skills.' + i + '.en.category" value="' + esc(en.category || '') + '" /></label>' +
              '  <div class="field"><span>Skills</span>' + renderTagsEditor(en.items, 'skills.' + i + '.en.items') + '</div>' +
              '</div>'
            : '') +
          (showFa()
            ? '<div class="lang-panel rtl">' +
              '  <span class="lang-tag">Farsi</span>' +
              '  <label class="field"><span>عنوان دسته</span><input dir="rtl" type="text" data-bind="skills.' + i + '.fa.category" value="' + esc(fa.category || '') + '" /></label>' +
              '  <div class="field"><span>مهارت‌ها</span>' + renderTagsEditor(fa.items, 'skills.' + i + '.fa.items') + '</div>' +
              '</div>'
            : '') +
          '  </div>' +
          '</div>'
        );
      })
      .join('');

    return cards + '<div class="add-entry-bar"><button type="button" class="btn btn-primary" data-action="add-skill">+ Add Skill Category</button></div>';
  }

  function renderProjectsEditor() {
    var list = state.data.projects;
    var cards = list
      .map(function (pr, i) {
        var en = pr.en || { title: '', subtitle: '', description: '', technologies: [] };
        var fa = pr.fa || { title: '', subtitle: '', description: '', technologies: [] };
        return (
          '<div class="card">' +
          '  <div class="card-header">' +
          '    <span class="card-title">' + esc(en.title || fa.title || 'Project #' + (i + 1)) + '</span>' +
          '    <div class="card-actions">' +
          '      <button type="button" class="btn btn-secondary btn-sm" data-action="move-item" data-list="projects" data-index="' + i + '" data-delta="-1">&uarr;</button>' +
          '      <button type="button" class="btn btn-secondary btn-sm" data-action="move-item" data-list="projects" data-index="' + i + '" data-delta="1">&darr;</button>' +
          '      <button type="button" class="btn btn-danger-ghost" data-action="remove-item" data-list="projects" data-index="' + i + '">Delete</button>' +
          '    </div>' +
          '  </div>' +
          '  <div class="field-grid-2">' +
          '    <label class="field"><span>Repository / Project URL</span><input type="url" data-bind="projects.' + i + '.url" value="' + esc(pr.url || '') + '" /></label>' +
          '    <label class="field"><span>URL Display Label (for PDF)</span><input type="text" data-bind="projects.' + i + '.urlLabel" value="' + esc(pr.urlLabel || '') + '" /></label>' +
          '  </div>' +
          '  <div class="' + langPanelClass() + '">' +
          (showEn()
            ? '<div class="lang-panel">' +
              '  <span class="lang-tag">English</span>' +
              '  <label class="field"><span>Title</span><input type="text" data-bind="projects.' + i + '.en.title" value="' + esc(en.title || '') + '" /></label>' +
              '  <label class="field"><span>Subtitle</span><input type="text" data-bind="projects.' + i + '.en.subtitle" value="' + esc(en.subtitle || '') + '" /></label>' +
              '  <label class="field"><span>Description</span><textarea rows="4" data-bind="projects.' + i + '.en.description">' + esc(en.description || '') + '</textarea></label>' +
              '  <div class="field"><span>Technologies</span>' + renderTagsEditor(en.technologies, 'projects.' + i + '.en.technologies') + '</div>' +
              '</div>'
            : '') +
          (showFa()
            ? '<div class="lang-panel rtl">' +
              '  <span class="lang-tag">Farsi</span>' +
              '  <label class="field"><span>عنوان</span><input dir="rtl" type="text" data-bind="projects.' + i + '.fa.title" value="' + esc(fa.title || '') + '" /></label>' +
              '  <label class="field"><span>زیرعنوان</span><input dir="rtl" type="text" data-bind="projects.' + i + '.fa.subtitle" value="' + esc(fa.subtitle || '') + '" /></label>' +
              '  <label class="field"><span>توضیحات</span><textarea dir="rtl" rows="4" data-bind="projects.' + i + '.fa.description">' + esc(fa.description || '') + '</textarea></label>' +
              '  <div class="field"><span>فناوری‌ها</span>' + renderTagsEditor(fa.technologies, 'projects.' + i + '.fa.technologies') + '</div>' +
              '</div>'
            : '') +
          '  </div>' +
          '</div>'
        );
      })
      .join('');

    return cards + '<div class="add-entry-bar"><button type="button" class="btn btn-primary" data-action="add-project">+ Add Project</button></div>';
  }

  function renderExperienceEditor() {
    var list = state.data.experience;
    var cards = list
      .map(function (ex, i) {
        var en = ex.en || { role: '', organization: '', dates: '', bullets: [] };
        var fa = ex.fa || { role: '', organization: '', dates: '', bullets: [] };
        return (
          '<div class="card">' +
          '  <div class="card-header">' +
          '    <span class="card-title">' + esc(en.role || fa.role || 'Experience #' + (i + 1)) + '</span>' +
          '    <div class="card-actions">' +
          '      <button type="button" class="btn btn-secondary btn-sm" data-action="move-item" data-list="experience" data-index="' + i + '" data-delta="-1">&uarr;</button>' +
          '      <button type="button" class="btn btn-secondary btn-sm" data-action="move-item" data-list="experience" data-index="' + i + '" data-delta="1">&darr;</button>' +
          '      <button type="button" class="btn btn-danger-ghost" data-action="remove-item" data-list="experience" data-index="' + i + '">Delete</button>' +
          '    </div>' +
          '  </div>' +
          '  <div class="' + langPanelClass() + '">' +
          (showEn()
            ? '<div class="lang-panel">' +
              '  <span class="lang-tag">English</span>' +
              '  <label class="field"><span>Role / Position</span><input type="text" data-bind="experience.' + i + '.en.role" value="' + esc(en.role || '') + '" /></label>' +
              '  <label class="field"><span>Organization</span><input type="text" data-bind="experience.' + i + '.en.organization" value="' + esc(en.organization || '') + '" /></label>' +
              '  <label class="field"><span>Dates</span><input type="text" data-bind="experience.' + i + '.en.dates" value="' + esc(en.dates || '') + '" /></label>' +
              '  <div class="field"><span>Bullets</span>' + renderBulletsEditor(en.bullets, 'experience.' + i + '.en.bullets', false) + '</div>' +
              '</div>'
            : '') +
          (showFa()
            ? '<div class="lang-panel rtl">' +
              '  <span class="lang-tag">Farsi</span>' +
              '  <label class="field"><span>سمت</span><input dir="rtl" type="text" data-bind="experience.' + i + '.fa.role" value="' + esc(fa.role || '') + '" /></label>' +
              '  <label class="field"><span>سازمان / دانشگاه</span><input dir="rtl" type="text" data-bind="experience.' + i + '.fa.organization" value="' + esc(fa.organization || '') + '" /></label>' +
              '  <label class="field"><span>بازه زمانی</span><input dir="rtl" type="text" data-bind="experience.' + i + '.fa.dates" value="' + esc(fa.dates || '') + '" /></label>' +
              '  <div class="field"><span>موارد شرح وظایف</span>' + renderBulletsEditor(fa.bullets, 'experience.' + i + '.fa.bullets', true) + '</div>' +
              '</div>'
            : '') +
          '  </div>' +
          '</div>'
        );
      })
      .join('');

    return cards + '<div class="add-entry-bar"><button type="button" class="btn btn-primary" data-action="add-experience">+ Add Experience</button></div>';
  }

  function renderEducationEditor() {
    var list = state.data.education;
    var cards = list
      .map(function (ed, i) {
        var en = ed.en || { school: '', degree: '', dates: '' };
        var fa = ed.fa || { school: '', degree: '', dates: '' };
        return (
          '<div class="card">' +
          '  <div class="card-header">' +
          '    <span class="card-title">' + esc(en.school || fa.school || 'Education #' + (i + 1)) + '</span>' +
          '    <div class="card-actions">' +
          '      <button type="button" class="btn btn-secondary btn-sm" data-action="move-item" data-list="education" data-index="' + i + '" data-delta="-1">&uarr;</button>' +
          '      <button type="button" class="btn btn-secondary btn-sm" data-action="move-item" data-list="education" data-index="' + i + '" data-delta="1">&darr;</button>' +
          '      <button type="button" class="btn btn-danger-ghost" data-action="remove-item" data-list="education" data-index="' + i + '">Delete</button>' +
          '    </div>' +
          '  </div>' +
          '  <div class="' + langPanelClass() + '">' +
          (showEn()
            ? '<div class="lang-panel">' +
              '  <span class="lang-tag">English</span>' +
              '  <label class="field"><span>University / School</span><input type="text" data-bind="education.' + i + '.en.school" value="' + esc(en.school || '') + '" /></label>' +
              '  <label class="field"><span>Degree</span><input type="text" data-bind="education.' + i + '.en.degree" value="' + esc(en.degree || '') + '" /></label>' +
              '  <label class="field"><span>Dates</span><input type="text" data-bind="education.' + i + '.en.dates" value="' + esc(en.dates || '') + '" /></label>' +
              '</div>'
            : '') +
          (showFa()
            ? '<div class="lang-panel rtl">' +
              '  <span class="lang-tag">Farsi</span>' +
              '  <label class="field"><span>دانشگاه / موسسه</span><input dir="rtl" type="text" data-bind="education.' + i + '.fa.school" value="' + esc(fa.school || '') + '" /></label>' +
              '  <label class="field"><span>مقطع و رشته</span><input dir="rtl" type="text" data-bind="education.' + i + '.fa.degree" value="' + esc(fa.degree || '') + '" /></label>' +
              '  <label class="field"><span>تاریخ</span><input dir="rtl" type="text" data-bind="education.' + i + '.fa.dates" value="' + esc(fa.dates || '') + '" /></label>' +
              '</div>'
            : '') +
          '  </div>' +
          '</div>'
        );
      })
      .join('');

    return cards + '<div class="add-entry-bar"><button type="button" class="btn btn-primary" data-action="add-education">+ Add Education</button></div>';
  }

  function renderCustomSectionEditor(secId) {
    var sections = state.data.customSections || [];
    var secIdx = sections.findIndex(function (s) { return s.id === secId; });
    if (secIdx === -1) {
      return '<div class="card"><p>Section not found.</p></div>';
    }
    var sec = sections[secIdx];
    var enTitle = (sec.en && sec.en.title) || '';
    var faTitle = (sec.fa && sec.fa.title) || '';
    var items = Array.isArray(sec.items) ? sec.items : [];

    var metaCard =
      '<div class="card">' +
      '  <div class="card-header">' +
      '    <span class="card-title">Section Settings</span>' +
      '    <div class="card-actions">' +
      '      <button type="button" class="btn btn-secondary btn-sm" data-action="move-item" data-list="customSections" data-index="' + secIdx + '" data-delta="-1">&uarr; Move Up</button>' +
      '      <button type="button" class="btn btn-secondary btn-sm" data-action="move-item" data-list="customSections" data-index="' + secIdx + '" data-delta="1">&darr; Move Down</button>' +
      '      <button type="button" class="btn btn-danger-ghost" data-action="delete-custom-section" data-index="' + secIdx + '">Delete Section</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="field-grid-2">' +
      '    <label class="field"><span>Section Title (English)</span><input type="text" data-bind="customSections.' + secIdx + '.en.title" value="' + esc(enTitle) + '" placeholder="Publications / Certifications / Awards" /></label>' +
      '    <label class="field"><span>عنوان بخش (فارسی)</span><input dir="rtl" type="text" data-bind="customSections.' + secIdx + '.fa.title" value="' + esc(faTitle) + '" placeholder="مقالات / گواهینامه‌ها / افتخارات" /></label>' +
      '  </div>' +
      '  <label class="checkbox-field"><input type="checkbox" data-bind="customSections.' + secIdx + '.visible"' + (sec.visible !== false ? ' checked' : '') + ' /> Visible on public site and in EN/FA PDFs</label>' +
      '</div>';

    var itemCards = items
      .map(function (it, i) {
        var en = it.en || { title: '', subtitle: '', dates: '', description: '', bullets: [] };
        var fa = it.fa || { title: '', subtitle: '', dates: '', description: '', bullets: [] };
        var basePath = 'customSections.' + secIdx + '.items.' + i;
        return (
          '<div class="card">' +
          '  <div class="card-header">' +
          '    <span class="card-title">' + esc(en.title || fa.title || 'Item #' + (i + 1)) + '</span>' +
          '    <div class="card-actions">' +
          '      <button type="button" class="btn btn-secondary btn-sm" data-action="move-item" data-list="customSections.' + secIdx + '.items" data-index="' + i + '" data-delta="-1">&uarr;</button>' +
          '      <button type="button" class="btn btn-secondary btn-sm" data-action="move-item" data-list="customSections.' + secIdx + '.items" data-index="' + i + '" data-delta="1">&darr;</button>' +
          '      <button type="button" class="btn btn-danger-ghost" data-action="remove-item" data-list="customSections.' + secIdx + '.items" data-index="' + i + '">Delete</button>' +
          '    </div>' +
          '  </div>' +
          '  <label class="field"><span>Optional Link URL</span><input type="url" data-bind="' + basePath + '.url" value="' + esc(it.url || '') + '" placeholder="https://..." /></label>' +
          '  <div class="' + langPanelClass() + '">' +
          (showEn()
            ? '<div class="lang-panel">' +
              '  <span class="lang-tag">English</span>' +
              '  <label class="field"><span>Title</span><input type="text" data-bind="' + basePath + '.en.title" value="' + esc(en.title || '') + '" /></label>' +
              '  <label class="field"><span>Subtitle / Venue / Issuer</span><input type="text" data-bind="' + basePath + '.en.subtitle" value="' + esc(en.subtitle || '') + '" /></label>' +
              '  <label class="field"><span>Date</span><input type="text" data-bind="' + basePath + '.en.dates" value="' + esc(en.dates || '') + '" /></label>' +
              '  <label class="field"><span>Description (optional)</span><textarea rows="2" data-bind="' + basePath + '.en.description">' + esc(en.description || '') + '</textarea></label>' +
              '  <div class="field"><span>Bullets (optional)</span>' + renderBulletsEditor(en.bullets, basePath + '.en.bullets', false) + '</div>' +
              '</div>'
            : '') +
          (showFa()
            ? '<div class="lang-panel rtl">' +
              '  <span class="lang-tag">Farsi</span>' +
              '  <label class="field"><span>عنوان</span><input dir="rtl" type="text" data-bind="' + basePath + '.fa.title" value="' + esc(fa.title || '') + '" /></label>' +
              '  <label class="field"><span>زیرعنوان / ناشر / محل</span><input dir="rtl" type="text" data-bind="' + basePath + '.fa.subtitle" value="' + esc(fa.subtitle || '') + '" /></label>' +
              '  <label class="field"><span>تاریخ</span><input dir="rtl" type="text" data-bind="' + basePath + '.fa.dates" value="' + esc(fa.dates || '') + '" /></label>' +
              '  <label class="field"><span>توضیحات (اختیاری)</span><textarea dir="rtl" rows="2" data-bind="' + basePath + '.fa.description">' + esc(fa.description || '') + '</textarea></label>' +
              '  <div class="field"><span>نکات کلیدی (اختیاری)</span>' + renderBulletsEditor(fa.bullets, basePath + '.fa.bullets', true) + '</div>' +
              '</div>'
            : '') +
          '  </div>' +
          '</div>'
        );
      })
      .join('');

    return metaCard + itemCards + '<div class="add-entry-bar"><button type="button" class="btn btn-primary" data-action="add-custom-item" data-sec-index="' + secIdx + '">+ Add Item</button></div>';
  }

  function renderEditor() {
    var heading = document.getElementById('editor-heading');
    var container = document.getElementById('editor-content');
    if (!container || !state.data) return;

    var sec = state.activeSection;
    var titles = {
      profile: 'Profile & Summary',
      skills: 'Skills',
      projects: 'Projects',
      experience: 'Experience',
      education: 'Education',
    };

    if (sec.indexOf('custom:') === 0) {
      var secId = sec.slice(7);
      var found = (state.data.customSections || []).find(function (s) { return s.id === secId; });
      if (heading) {
        heading.textContent = (found && ((found.en && found.en.title) || (found.fa && found.fa.title))) || 'Custom Section';
      }
      container.innerHTML = renderCustomSectionEditor(secId);
    } else {
      if (heading) heading.textContent = titles[sec] || sec;
      if (sec === 'profile') container.innerHTML = renderProfileEditor();
      else if (sec === 'skills') container.innerHTML = renderSkillsEditor();
      else if (sec === 'projects') container.innerHTML = renderProjectsEditor();
      else if (sec === 'experience') container.innerHTML = renderExperienceEditor();
      else if (sec === 'education') container.innerHTML = renderEducationEditor();
    }
  }

  // ---------- Path Access Helpers ----------
  function getByPath(obj, path) {
    return path.split('.').reduce(function (acc, key) {
      return acc && acc[key] !== undefined ? acc[key] : undefined;
    }, obj);
  }

  function setByPath(obj, path, value) {
    var parts = path.split('.');
    var cur = obj;
    for (var i = 0; i < parts.length - 1; i++) {
      var k = parts[i];
      if (cur[k] === undefined || cur[k] === null) cur[k] = {};
      cur = cur[k];
    }
    cur[parts[parts.length - 1]] = value;
  }

  // ---------- Live A4 Preview ----------
  function applyPreviewZoom() {
    var zoom = state.previewZoom || 0.62;
    var scaler = document.getElementById('preview-scaler');
    var iframe = document.getElementById('preview-iframe');
    if (!scaler || !iframe) return;
    var w = 820;
    var h = iframe.offsetHeight || 1160;
    scaler.style.transform = 'scale(' + zoom + ')';
    scaler.style.width = w + 'px';
    scaler.style.height = Math.round(h * zoom) + 'px';
  }

  function updatePreviewNow() {
    if (!state.previewVisible || !state.data || !window.ResumePdfTemplate) return;
    var iframe = document.getElementById('preview-iframe');
    if (!iframe) return;

    var html = window.ResumePdfTemplate.renderResumePdfHtml(state.data, state.previewLang);
    iframe.onload = function () {
      try {
        var doc = iframe.contentDocument;
        var page = doc && doc.querySelector('.page');
        if (page) {
          var scrollH = page.scrollHeight;
          iframe.style.height = Math.max(1160, scrollH + 36) + 'px';
          applyPreviewZoom();
          var fitBadge = document.getElementById('page-fit-badge');
          if (fitBadge) {
            if (scrollH <= 1138) {
              fitBadge.textContent = 'Fits 1 page';
              fitBadge.className = 'badge badge-ok';
            } else {
              var pages = Math.ceil((scrollH - 12) / 1122);
              fitBadge.textContent = '~' + pages + ' pages';
              fitBadge.className = 'badge badge-warn';
            }
          }
        }
      } catch (e) {}
    };
    iframe.srcdoc = html;
  }

  function schedulePreview() {
    if (previewTimer) clearTimeout(previewTimer);
    previewTimer = setTimeout(updatePreviewNow, 150);
  }

  // ---------- Local Server Save & PDF Build ----------
  async function saveLocal() {
    var btn = document.getElementById('btn-local-save');
    if (btn) btn.disabled = true;
    try {
      var res = await fetch('/api/resume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(state.data),
      });
      var out = await res.json();
      if (!res.ok || !out.ok) throw new Error(out.error || 'Failed to save resume');
      state.serverJson = JSON.stringify(state.data, null, 2) + '\n';
      state.dirty = false;
      clearDraft();
      updateStatusUi();
      showToast('Saved <code>data/resume.json</code> to disk.', 'ok');
    } catch (err) {
      showToast('Save failed: ' + esc(err.message), 'err');
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function buildLocalPdfs() {
    var btn = document.getElementById('btn-local-build');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Building…';
    }
    try {
      if (state.dirty) {
        await saveLocal();
      }
      var res = await fetch('/api/build-pdfs', { method: 'POST' });
      var out = await res.json();
      if (!res.ok || !out.ok) {
        throw new Error(out.stderr || out.error || 'PDF build failed');
      }
      showToast('Built EN &amp; FA PDFs successfully.', 'ok');
    } catch (err) {
      showToast('PDF build failed: ' + esc(err.message), 'err', 7000);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Build PDFs';
      }
    }
  }

  // ---------- GitHub API Publishing ----------
  function loadGhConfig() {
    var defaults = {
      owner: 'shahedmomenzadeh',
      repo: 'shahedmomenzadeh.github.io',
      branch: 'main',
      token: '',
    };
    try {
      var raw = localStorage.getItem(GH_CONFIG_KEY);
      if (raw) return Object.assign(defaults, JSON.parse(raw));
    } catch (e) {}
    return defaults;
  }

  function saveGhConfig(cfg) {
    localStorage.setItem(GH_CONFIG_KEY, JSON.stringify(cfg));
  }

  function openGhModal() {
    var cfg = loadGhConfig();
    document.getElementById('gh-owner').value = cfg.owner || '';
    document.getElementById('gh-repo').value = cfg.repo || '';
    document.getElementById('gh-branch').value = cfg.branch || 'main';
    document.getElementById('gh-token').value = cfg.token || '';
    document.getElementById('gh-modal').classList.remove('hidden');
  }

  function closeGhModal() {
    document.getElementById('gh-modal').classList.add('hidden');
  }

  function readGhModalToConfig() {
    var cfg = {
      owner: document.getElementById('gh-owner').value.trim() || 'shahedmomenzadeh',
      repo: document.getElementById('gh-repo').value.trim() || 'shahedmomenzadeh.github.io',
      branch: document.getElementById('gh-branch').value.trim() || 'main',
      token: document.getElementById('gh-token').value.trim(),
    };
    saveGhConfig(cfg);
    return cfg;
  }

  async function publishToGithub(commitMsg) {
    var cfg = loadGhConfig();
    if (!cfg.token) {
      openGhModal();
      showToast('Please enter your GitHub Personal Access Token first.', 'err');
      return;
    }

    var pubBtn = document.getElementById('btn-gh-publish');
    if (pubBtn) {
      pubBtn.disabled = true;
      pubBtn.textContent = 'Publishing…';
    }

    try {
      var apiUrl =
        'https://api.github.com/repos/' +
        encodeURIComponent(cfg.owner) +
        '/' +
        encodeURIComponent(cfg.repo) +
        '/contents/data/resume.json';

      var headers = {
        Authorization: 'Bearer ' + cfg.token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      };

      var currentSha = null;
      var getRes = await fetch(apiUrl + '?ref=' + encodeURIComponent(cfg.branch), { headers: headers });
      if (getRes.ok) {
        var meta = await getRes.json();
        currentSha = meta.sha;
      } else if (getRes.status !== 404) {
        var errBody = await getRes.json().catch(function () { return {}; });
        throw new Error(errBody.message || 'GitHub GET failed (' + getRes.status + ')');
      }

      var prettyJson = JSON.stringify(state.data, null, 2) + '\n';
      var payload = {
        message: commitMsg || 'Update resume via Admin Panel',
        content: utf8ToBase64(prettyJson),
        branch: cfg.branch,
      };
      if (currentSha) payload.sha = currentSha;

      var putRes = await fetch(apiUrl, {
        method: 'PUT',
        headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
        body: JSON.stringify(payload),
      });
      var putData = await putRes.json();
      if (!putRes.ok) {
        throw new Error(putData.message || 'GitHub PUT failed (' + putRes.status + ')');
      }

      state.serverJson = prettyJson;
      state.dirty = false;
      clearDraft();
      updateStatusUi();

      var commitUrl = putData.commit && putData.commit.html_url ? putData.commit.html_url : '';
      var actionsUrl = 'https://github.com/' + encodeURIComponent(cfg.owner) + '/' + encodeURIComponent(cfg.repo) + '/actions';
      showToast(
        'Published to GitHub! ' +
          (commitUrl ? '<a href="' + esc(commitUrl) + '" target="_blank" rel="noopener">View commit</a> &middot; ' : '') +
          '<a href="' + esc(actionsUrl) + '" target="_blank" rel="noopener">Watch PDF build</a>',
        'ok',
        8000
      );
    } catch (err) {
      showToast('GitHub publish error: ' + esc(err.message), 'err', 7000);
    } finally {
      if (pubBtn) {
        pubBtn.disabled = false;
        pubBtn.textContent = 'Publish to GitHub';
      }
    }
  }

  // ---------- Event Delegation ----------
  function bindEvents() {
    // Theme toggle
    document.getElementById('theme-toggle').addEventListener('click', function () {
      var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      if (isDark) {
        document.documentElement.removeAttribute('data-theme');
        localStorage.setItem('theme', 'light');
      } else {
        document.documentElement.setAttribute('data-theme', 'dark');
        localStorage.setItem('theme', 'dark');
      }
    });

    // Sidebar clicks
    document.querySelector('.sidebar').addEventListener('click', function (e) {
      var tab = e.target.closest('.nav-tab');
      if (tab) {
        setActiveSection(tab.getAttribute('data-section'));
      }
    });

    // Add Custom Section
    document.getElementById('btn-add-custom-section').addEventListener('click', function () {
      var newSec = {
        id: uid('sec'),
        visible: true,
        en: { title: 'Publications' },
        fa: { title: 'مقالات و انتشارات' },
        items: [],
      };
      state.data.customSections.push(newSec);
      markDirty();
      setActiveSection('custom:' + newSec.id);
    });

    // Language edit mode switcher
    document.querySelectorAll('[data-edit-lang]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.editLang = btn.getAttribute('data-edit-lang');
        document.querySelectorAll('[data-edit-lang]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        renderEditor();
      });
    });

    // Preview language switcher
    document.querySelectorAll('[data-preview-lang]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.previewLang = btn.getAttribute('data-preview-lang');
        document.querySelectorAll('[data-preview-lang]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        updatePreviewNow();
      });
    });

    // Preview zoom
    document.getElementById('preview-zoom').addEventListener('change', function (e) {
      state.previewZoom = parseFloat(e.target.value) || 0.62;
      applyPreviewZoom();
    });

    // Toggle preview pane
    document.getElementById('btn-toggle-preview').addEventListener('click', function () {
      state.previewVisible = !state.previewVisible;
      document.getElementById('workspace').classList.toggle('no-preview', !state.previewVisible);
      this.textContent = state.previewVisible ? 'Hide Preview' : 'Show Preview';
      if (state.previewVisible) updatePreviewNow();
    });

    // Print preview
    document.getElementById('btn-print-preview').addEventListener('click', function () {
      var iframe = document.getElementById('preview-iframe');
      if (iframe && iframe.contentWindow) {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      }
    });

    // Editor live input binding
    var editor = document.getElementById('editor-content');
    editor.addEventListener('input', function (e) {
      var el = e.target;
      var bindPath = el.getAttribute('data-bind');
      if (bindPath) {
        var val = el.type === 'checkbox' ? el.checked : el.value;
        setByPath(state.data, bindPath, val);
        markDirty();
        if (/\.title$|\.category$|\.role$|\.school$/.test(bindPath)) {
          renderSidebar();
          var card = el.closest('.card');
          var titleSpan = card && card.querySelector('.card-title');
          if (titleSpan && !bindPath.startsWith('profile') && !bindPath.startsWith('customSections.' ) || /\.en\.title$|\.fa\.title$/.test(bindPath)) {
            if (state.activeSection.indexOf('custom:') === 0 && /^customSections\.\d+\.(en|fa)\.title$/.test(bindPath)) {
              var heading = document.getElementById('editor-heading');
              if (heading) heading.textContent = val || 'Custom Section';
            } else if (titleSpan && val) {
              titleSpan.textContent = val;
            }
          }
        }
        return;
      }

      var bulletPath = el.getAttribute('data-bullet-path');
      if (bulletPath) {
        var idx = Number(el.getAttribute('data-index'));
        var arr = getByPath(state.data, bulletPath);
        if (Array.isArray(arr)) {
          arr[idx] = el.value;
          markDirty();
        }
      }
    });

    // Tag Enter key support
    editor.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.hasAttribute('data-tag-input')) {
        e.preventDefault();
        addTagsFromInput(e.target);
      }
    });

    // Editor button clicks
    editor.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-action]');
      if (!btn) return;
      var action = btn.getAttribute('data-action');

      if (action === 'add-extra-link') {
        state.data.profile.extraLinks.push({ id: uid('link'), label: '', url: '' });
        markDirty();
        renderEditor();
      } else if (action === 'add-skill') {
        state.data.skills.push({
          id: uid('skill'),
          en: { category: 'New Category', items: [] },
          fa: { category: 'دسته جدید', items: [] },
        });
        markDirty();
        renderEditor();
      } else if (action === 'add-project') {
        state.data.projects.push({
          id: uid('proj'),
          url: '',
          urlLabel: '',
          en: { title: 'New Project', subtitle: '', description: '', technologies: [] },
          fa: { title: 'پروژه جدید', subtitle: '', description: '', technologies: [] },
        });
        markDirty();
        renderEditor();
      } else if (action === 'add-experience') {
        state.data.experience.push({
          id: uid('exp'),
          en: { role: 'New Role', organization: '', dates: '', bullets: [''] },
          fa: { role: 'سمت جدید', organization: '', dates: '', bullets: [''] },
        });
        markDirty();
        renderEditor();
      } else if (action === 'add-education') {
        state.data.education.push({
          id: uid('edu'),
          en: { school: 'University Name', degree: '', dates: '' },
          fa: { school: 'نام دانشگاه', degree: '', dates: '' },
        });
        markDirty();
        renderEditor();
      } else if (action === 'add-custom-item') {
        var secIdx = Number(btn.getAttribute('data-sec-index'));
        var sec = state.data.customSections[secIdx];
        if (sec) {
          sec.items = sec.items || [];
          sec.items.push({
            id: uid('item'),
            url: '',
            en: { title: 'New Item', subtitle: '', dates: '', description: '', bullets: [] },
            fa: { title: 'مورد جدید', subtitle: '', dates: '', description: '', bullets: [] },
          });
          markDirty();
          renderEditor();
        }
      } else if (action === 'delete-custom-section') {
        var sIdx = Number(btn.getAttribute('data-index'));
        if (confirm('Delete this entire custom section and its items?')) {
          state.data.customSections.splice(sIdx, 1);
          markDirty();
          setActiveSection('profile');
        }
      } else if (action === 'move-item') {
        var list = getByPath(state.data, btn.getAttribute('data-list'));
        var idx = Number(btn.getAttribute('data-index'));
        var delta = Number(btn.getAttribute('data-delta'));
        if (Array.isArray(list) && moveArrayItem(list, idx, delta)) {
          markDirty();
          renderSidebar();
          renderEditor();
        }
      } else if (action === 'remove-item') {
        var rList = getByPath(state.data, btn.getAttribute('data-list'));
        var rIdx = Number(btn.getAttribute('data-index'));
        if (Array.isArray(rList)) {
          rList.splice(rIdx, 1);
          markDirty();
          renderEditor();
        }
      } else if (action === 'add-tag') {
        var path = btn.getAttribute('data-path');
        var input = editor.querySelector('[data-tag-input="' + path + '"]');
        if (input) addTagsFromInput(input);
      } else if (action === 'remove-tag') {
        var tArr = getByPath(state.data, btn.getAttribute('data-path'));
        var tIdx = Number(btn.getAttribute('data-index'));
        if (Array.isArray(tArr)) {
          tArr.splice(tIdx, 1);
          markDirty();
          renderEditor();
        }
      } else if (action === 'add-bullet') {
        var bPath = btn.getAttribute('data-path');
        var bArr = getByPath(state.data, bPath);
        if (!Array.isArray(bArr)) {
          setByPath(state.data, bPath, []);
          bArr = getByPath(state.data, bPath);
        }
        bArr.push('');
        markDirty();
        renderEditor();
      } else if (action === 'remove-bullet') {
        var rbArr = getByPath(state.data, btn.getAttribute('data-path'));
        var rbIdx = Number(btn.getAttribute('data-index'));
        if (Array.isArray(rbArr)) {
          rbArr.splice(rbIdx, 1);
          markDirty();
          renderEditor();
        }
      } else if (action === 'move-bullet') {
        var mbArr = getByPath(state.data, btn.getAttribute('data-path'));
        var mbIdx = Number(btn.getAttribute('data-index'));
        var mbDelta = Number(btn.getAttribute('data-delta'));
        if (Array.isArray(mbArr) && moveArrayItem(mbArr, mbIdx, mbDelta)) {
          markDirty();
          renderEditor();
        }
      }
    });

    // Topbar actions
    document.getElementById('btn-local-save').addEventListener('click', saveLocal);
    document.getElementById('btn-local-build').addEventListener('click', buildLocalPdfs);
    document.getElementById('btn-gh-settings').addEventListener('click', openGhModal);
    document.getElementById('btn-gh-publish').addEventListener('click', function () {
      var msg = document.getElementById('gh-commit-msg').value.trim() || 'Update resume via Admin Panel';
      publishToGithub(msg);
    });

    document.getElementById('btn-gh-close').addEventListener('click', closeGhModal);
    document.getElementById('btn-gh-save-only').addEventListener('click', function () {
      readGhModalToConfig();
      closeGhModal();
      showToast('GitHub settings saved in browser.', 'ok');
    });
    document.getElementById('btn-gh-save-publish').addEventListener('click', function () {
      readGhModalToConfig();
      var msg = document.getElementById('gh-commit-msg').value.trim() || 'Update resume via Admin Panel';
      closeGhModal();
      publishToGithub(msg);
    });

    // Export JSON
    document.getElementById('btn-export-json').addEventListener('click', function () {
      var blob = new Blob([JSON.stringify(state.data, null, 2) + '\n'], { type: 'application/json' });
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'resume.json';
      a.click();
      URL.revokeObjectURL(a.href);
    });

    // Import JSON
    document.getElementById('input-import-json').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var parsed = JSON.parse(String(reader.result));
          state.data = normalizeResumeData(parsed);
          markDirty();
          renderSidebar();
          renderEditor();
          showToast('Imported <code>' + esc(file.name) + '</code>.', 'ok');
        } catch (err) {
          showToast('Invalid JSON file: ' + esc(err.message), 'err');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    // Discard draft
    document.getElementById('btn-discard-draft').addEventListener('click', async function () {
      if (!confirm('Discard all unsaved changes and reload from server?')) return;
      clearDraft();
      await loadInitialData();
      renderSidebar();
      renderEditor();
      updatePreviewNow();
      showToast('Reloaded from saved resume.json.', 'ok');
    });
  }

  function addTagsFromInput(input) {
    var path = input.getAttribute('data-tag-input');
    var raw = input.value.trim();
    if (!raw) return;
    var arr = getByPath(state.data, path);
    if (!Array.isArray(arr)) {
      setByPath(state.data, path, []);
      arr = getByPath(state.data, path);
    }
    raw.split(/[,،]/).forEach(function (part) {
      var clean = part.trim();
      if (clean) arr.push(clean);
    });
    input.value = '';
    markDirty();
    renderEditor();
    var nextInput = document.querySelector('[data-tag-input="' + path + '"]');
    if (nextInput) nextInput.focus();
  }

  // ---------- Bootstrap ----------
  async function init() {
    bindEvents();
    await detectMode();
    applyModeUi();
    try {
      await loadInitialData();
      renderSidebar();
      renderEditor();
      updatePreviewNow();
    } catch (err) {
      showToast('Failed to initialize admin: ' + esc(err.message), 'err', 10000);
    }
  }

  init();
})();
