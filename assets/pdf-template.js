(function (root) {
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    if (!url) return '#';
    var trimmed = String(url).trim();
    if (/^(https?:|mailto:)/i.test(trimmed)) return trimmed;
    return 'https://' + trimmed;
  }

  function stripProtocol(url) {
    return String(url || '')
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/+$/, '');
  }

  function toPersianDigits(str) {
    var map = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
    return String(str == null ? '' : str).replace(/[0-9]/g, function (d) {
      return map[Number(d)];
    });
  }

  /**
   * Formats mixed Farsi/English text for clean RTL rendering by wrapping
   * parenthesized Latin runs in .nowrap + <bdi class="inline-ltr" dir="ltr">
   * and standalone Latin/technical tokens in <bdi class="inline-ltr" dir="ltr">.
   */
  function formatFaText(raw) {
    var text = String(raw == null ? '' : raw);
    if (!text) return '';

    // Tokenize unescaped text first so HTML entities never confuse regexes
    var pattern = /\(([A-Za-z0-9][A-Za-z0-9\s.,/+:;–—\-&'"]*?[A-Za-z0-9+#])?\)|([A-Za-z0-9]+(?:[+#]+|[\s./+\-–—_:&,]+[A-Za-z0-9]+[+#]*)*)/g;
    var out = '';
    var lastIndex = 0;
    var match;

    while ((match = pattern.exec(text)) !== null) {
      var full = match[0];
      var parenInner = match[1];
      var latinRun = match[2];

      // Skip matches that don't contain any ASCII letter (e.g., standalone digits)
      if (!/[A-Za-z]/.test(full)) {
        continue;
      }

      if (match.index > lastIndex) {
        out += esc(text.slice(lastIndex, match.index));
      }

      if (parenInner !== undefined) {
        out += '<span class="nowrap">(<bdi class="inline-ltr" dir="ltr">' + esc(parenInner) + '</bdi>)</span>';
      } else if (latinRun !== undefined) {
        out += '<bdi class="inline-ltr" dir="ltr">' + esc(latinRun) + '</bdi>';
      }

      lastIndex = pattern.lastIndex;
    }

    if (lastIndex < text.length) {
      out += esc(text.slice(lastIndex));
    }

    return out;
  }

  function formatFaTag(raw) {
    var text = String(raw == null ? '' : raw).trim();
    if (!text) return '';
    if (!/[\u0600-\u06FF]/.test(text) && /[A-Za-z0-9]/.test(text)) {
      return '<bdi class="inline-ltr" dir="ltr">' + esc(text) + '</bdi>';
    }
    return formatFaText(text);
  }

  function renderFaPdfHtml(data) {
    var p = data.profile || {};
    var pl = p.fa || p.en || {};
    var name = pl.name || '';
    var location = pl.location || '';
    var email = p.email || '';
    var github = p.github || '';
    var githubLabel = p.githubLabel || stripProtocol(github);
    var phone = p.showPhoneInPdf && p.phone ? String(p.phone).trim() : '';
    var extraLinks = Array.isArray(p.extraLinks) ? p.extraLinks.filter(function (lk) { return lk && (lk.url || lk.label); }) : [];

    var contactParts = [];
    if (location) contactParts.push('<span>' + esc(location) + '</span>');
    if (phone) contactParts.push('<bdi dir="ltr">' + esc(toPersianDigits(phone)) + '</bdi>');
    if (email) contactParts.push('<a class="link ltr" dir="ltr" href="mailto:' + esc(email) + '">' + esc(email) + '</a>');
    if (github) contactParts.push('<a class="link ltr" dir="ltr" href="' + esc(safeUrl(github)) + '">' + esc(githubLabel) + '</a>');
    extraLinks.forEach(function (lk) {
      var lbl = lk.label || stripProtocol(lk.url || '');
      contactParts.push('<a class="link ltr" dir="ltr" href="' + esc(safeUrl(lk.url || '')) + '">' + esc(lbl) + '</a>');
    });

    var contactHtml = contactParts.join('<span class="sep">|</span>');

    var summaryHtml = pl.summary
      ? '<section class="section">' +
        '<h2 class="section-title">خلاصه حرفه‌ای</h2>' +
        '<p class="summary">' + formatFaText(pl.summary) + '</p>' +
        '</section>'
      : '';

    var skills = Array.isArray(data.skills) ? data.skills : [];
    var skillsHtml = skills.length
      ? '<section class="section">' +
        '<h2 class="section-title">مهارت‌ها</h2>' +
        '<ul class="skills-list">' +
        skills.map(function (sk) {
          var s = sk.fa || sk.en || {};
          var items = Array.isArray(s.items) ? s.items.filter(Boolean) : [];
          return (
            '<li class="skill-row">' +
            '<span class="skill-label">' + formatFaText(s.category || '') + ': </span>' +
            items.map(formatFaTag).join('<span class="dot">·</span>') +
            '</li>'
          );
        }).join('') +
        '</ul></section>'
      : '';

    var projects = Array.isArray(data.projects) ? data.projects : [];
    var projectsHtml = projects.length
      ? '<section class="section">' +
        '<h2 class="section-title">پروژه‌ها</h2>' +
        projects.map(function (pr) {
          var item = pr.fa || pr.en || {};
          var url = pr.url ? safeUrl(pr.url) : '';
          var urlLabel = pr.urlLabel || stripProtocol(pr.url || '');
          var techs = Array.isArray(item.technologies) ? item.technologies.filter(Boolean) : [];
          return (
            '<article class="entry">' +
            '<div class="entry-header"><div class="entry-main">' +
            '<span class="entry-title">' + formatFaText(item.title || '') + '</span>' +
            (url ? '<span class="entry-sep">|</span><a class="link ltr" dir="ltr" href="' + esc(url) + '">' + esc(urlLabel) + '</a>' : '') +
            '</div></div>' +
            (item.description ? '<ul class="bullets"><li>' + formatFaText(item.description) + '</li></ul>' : '') +
            (techs.length ? '<div class="tech-line"><span class="tech-label">فناوری‌ها: </span>' + techs.map(formatFaTag).join('<span class="dot">·</span>') + '</div>' : '') +
            '</article>'
          );
        }).join('') +
        '</section>'
      : '';

    var experience = Array.isArray(data.experience) ? data.experience : [];
    var expHtml = experience.length
      ? '<section class="section">' +
        '<h2 class="section-title">سوابق پژوهشی و کاری</h2>' +
        experience.map(function (ex) {
          var item = ex.fa || ex.en || {};
          var bullets = Array.isArray(item.bullets) ? item.bullets.filter(Boolean) : [];
          return (
            '<article class="entry">' +
            '<div class="entry-header">' +
            '<div class="entry-main">' +
            '<span class="entry-title">' + formatFaText(item.role || '') + '</span>' +
            (item.organization ? '<span class="entry-sep">|</span><span class="entry-sub">' + formatFaText(item.organization) + '</span>' : '') +
            '</div>' +
            (item.dates ? '<span class="entry-date">' + formatFaText(item.dates) + '</span>' : '') +
            '</div>' +
            (bullets.length ? '<ul class="bullets">' + bullets.map(function (b) { return '<li>' + formatFaText(b) + '</li>'; }).join('') + '</ul>' : '') +
            '</article>'
          );
        }).join('') +
        '</section>'
      : '';

    var education = Array.isArray(data.education) ? data.education : [];
    var eduHtml = education.length
      ? '<section class="section">' +
        '<h2 class="section-title">تحصیلات</h2>' +
        education.map(function (ed) {
          var item = ed.fa || ed.en || {};
          return (
            '<div class="edu-row">' +
            '<div class="entry-main">' +
            '<span class="entry-title">' + formatFaText(item.school || '') + '</span>' +
            (item.degree ? '<span class="entry-sep">|</span><span class="entry-sub">' + formatFaText(item.degree) + '</span>' : '') +
            '</div>' +
            (item.dates ? '<span class="entry-date">' + formatFaText(item.dates) + '</span>' : '') +
            '</div>'
          );
        }).join('') +
        '</section>'
      : '';

    var customSections = Array.isArray(data.customSections) ? data.customSections.filter(function (s) { return s && s.visible !== false; }) : [];
    var customHtml = customSections.map(function (sec) {
      var s = sec.fa || sec.en || {};
      var secTitle = s.title || (sec.en && sec.en.title) || '';
      var items = Array.isArray(sec.items) ? sec.items : [];
      if (!secTitle && !items.length) return '';
      return (
        '<section class="section">' +
        '<h2 class="section-title">' + formatFaText(secTitle) + '</h2>' +
        items.map(function (it) {
          var item = it.fa || it.en || {};
          var url = it.url ? safeUrl(it.url) : '';
          var urlLabel = stripProtocol(it.url || '');
          var bullets = Array.isArray(item.bullets) ? item.bullets.filter(Boolean) : [];
          return (
            '<article class="entry">' +
            '<div class="entry-header">' +
            '<div class="entry-main">' +
            '<span class="entry-title">' + formatFaText(item.title || '') + '</span>' +
            (item.subtitle ? '<span class="entry-sep">|</span><span class="entry-sub">' + formatFaText(item.subtitle) + '</span>' : '') +
            (url ? '<span class="entry-sep">|</span><a class="link ltr" dir="ltr" href="' + esc(url) + '">' + esc(urlLabel) + '</a>' : '') +
            '</div>' +
            (item.dates ? '<span class="entry-date">' + formatFaText(item.dates) + '</span>' : '') +
            '</div>' +
            (item.description ? '<p class="summary">' + formatFaText(item.description) + '</p>' : '') +
            (bullets.length ? '<ul class="bullets">' + bullets.map(function (b) { return '<li>' + formatFaText(b) + '</li>'; }).join('') + '</ul>' : '') +
            '</article>'
          );
        }).join('') +
        '</section>'
      );
    }).join('');

    return [
      '<!DOCTYPE html>',
      '<html lang="fa" dir="rtl">',
      '<head>',
      '  <meta charset="UTF-8" />',
      '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
      '  <title>رزومه ' + esc(name) + '</title>',
      '  <link rel="preconnect" href="https://fonts.googleapis.com" />',
      '  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />',
      '  <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700&display=swap" rel="stylesheet" />',
      '  <style>',
      '    :root { --navy: #1B365D; --text: #222222; --muted: #4A5568; --sep: #94A3B8; --border: #1B365D; --bg-page: #FFFFFF; --bg-outer: #F1F5F9; }',
      '    @page { size: A4 portrait; margin: 8.5mm 11mm; }',
      '    * { box-sizing: border-box; margin: 0; padding: 0; }',
      '    html { direction: rtl; unicode-bidi: isolate; }',
      '    body { font-family: "Vazirmatn", "IRYekan", "Tahoma", "Segoe UI", sans-serif; color: var(--text); background-color: var(--bg-outer); font-size: 8.1pt; line-height: 1.44; -webkit-font-smoothing: antialiased; -webkit-print-color-adjust: exact; print-color-adjust: exact; }',
      '    bdi[dir="ltr"], .ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; }',
      '    bdi.inline-ltr { direction: ltr; unicode-bidi: isolate; display: inline; font-size: 0.96em; letter-spacing: 0; white-space: nowrap; }',
      '    .nowrap { white-space: nowrap; }',
      '    .dot { color: var(--sep); margin: 0 2.2pt; font-weight: 400; }',
      '    .page { width: 210mm; min-height: 297mm; margin: 16px auto; padding: 8.5mm 11mm; background: var(--bg-page); box-shadow: 0 4px 24px rgba(15, 23, 42, 0.08); }',
      '    .header { text-align: center; margin-bottom: 4.5pt; }',
      '    .name { font-size: 16.5pt; font-weight: 700; color: var(--navy); line-height: 1.25; margin-bottom: 2pt; }',
      '    .contact { font-size: 8.1pt; color: var(--muted); display: flex; justify-content: center; align-items: center; flex-wrap: wrap; gap: 0 6pt; }',
      '    .contact .sep { color: var(--sep); }',
      '    a.link { color: var(--navy); text-decoration: none; font-weight: 500; }',
      '    a.link:hover { text-decoration: underline; }',
      '    .section { margin-top: 5.5pt; }',
      '    .section-title { font-size: 9.8pt; font-weight: 700; color: var(--navy); border-bottom: 1.15pt solid var(--border); padding-bottom: 1pt; margin-bottom: 3pt; }',
      '    .summary { text-align: justify; line-height: 1.46; color: var(--text); }',
      '    .skills-list { list-style: none; }',
      '    .skill-row { margin-bottom: 1.5pt; line-height: 1.42; }',
      '    .skill-row:last-child { margin-bottom: 0; }',
      '    .skill-label { font-weight: 700; color: var(--text); }',
      '    .entry { margin-bottom: 3.8pt; }',
      '    .entry:last-child { margin-bottom: 0; }',
      '    .entry-header { display: flex; justify-content: space-between; align-items: baseline; gap: 8pt; margin-bottom: 1pt; }',
      '    .entry-main { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 4.5pt; }',
      '    .entry-title { font-size: 8.8pt; font-weight: 700; color: var(--text); }',
      '    .entry-sep { color: var(--muted); font-size: 8.1pt; }',
      '    .entry-sub { font-size: 8.2pt; color: var(--muted); font-weight: 500; }',
      '    .entry-date { font-size: 8pt; color: var(--muted); font-weight: 500; white-space: nowrap; flex-shrink: 0; }',
      '    .bullets { list-style: none; padding-right: 9pt; margin-bottom: 1pt; }',
      '    .bullets li { position: relative; margin-bottom: 1pt; line-height: 1.42; text-align: justify; }',
      '    .bullets li:last-child { margin-bottom: 0; }',
      '    .bullets li::before { content: "•"; position: absolute; right: -8.5pt; top: 0; color: var(--navy); font-weight: 700; }',
      '    .tech-line { font-size: 7.75pt; color: var(--muted); padding-right: 9pt; line-height: 1.36; }',
      '    .tech-label { font-weight: 600; color: var(--muted); }',
      '    .edu-row { display: flex; justify-content: space-between; align-items: baseline; gap: 8pt; margin-bottom: 2pt; }',
      '    .edu-row:last-child { margin-bottom: 0; }',
      '    @media print { body { background: none; } .page { width: 100%; min-height: auto; margin: 0; padding: 0; box-shadow: none; } }',
      '  </style>',
      '</head>',
      '<body>',
      '  <main class="page">',
      '    <header class="header">',
      '      <h1 class="name">' + esc(name) + '</h1>',
      '      <div class="contact">' + contactHtml + '</div>',
      '    </header>',
      summaryHtml,
      skillsHtml,
      projectsHtml,
      expHtml,
      eduHtml,
      customHtml,
      '  </main>',
      '</body>',
      '</html>',
    ].join('\n');
  }

  function renderEnPdfHtml(data) {
    var p = data.profile || {};
    var pl = p.en || p.fa || {};
    var name = pl.name || '';
    var location = pl.location || '';
    var email = p.email || '';
    var github = p.github || '';
    var githubLabel = p.githubLabel || stripProtocol(github);
    var phone = p.showPhoneInPdf && p.phone ? String(p.phone).trim() : '';
    var extraLinks = Array.isArray(p.extraLinks) ? p.extraLinks.filter(function (lk) { return lk && (lk.url || lk.label); }) : [];

    var contactParts = [];
    if (location) contactParts.push('<span>' + esc(location) + '</span>');
    if (phone) contactParts.push('<span>' + esc(phone) + '</span>');
    if (email) contactParts.push('<a class="link" href="mailto:' + esc(email) + '">' + esc(email) + '</a>');
    if (github) contactParts.push('<a class="link" href="' + esc(safeUrl(github)) + '">' + esc(githubLabel) + '</a>');
    extraLinks.forEach(function (lk) {
      var lbl = lk.label || stripProtocol(lk.url || '');
      contactParts.push('<a class="link" href="' + esc(safeUrl(lk.url || '')) + '">' + esc(lbl) + '</a>');
    });

    var contactHtml = contactParts.join('<span class="sep">|</span>');

    var summaryHtml = pl.summary
      ? '<section class="section">' +
        '<h2 class="section-title">SUMMARY</h2>' +
        '<p class="summary">' + esc(pl.summary) + '</p>' +
        '</section>'
      : '';

    var skills = Array.isArray(data.skills) ? data.skills : [];
    var skillsHtml = skills.length
      ? '<section class="section">' +
        '<h2 class="section-title">TECHNICAL SKILLS</h2>' +
        '<ul class="skills-list">' +
        skills.map(function (sk) {
          var s = sk.en || sk.fa || {};
          var items = Array.isArray(s.items) ? s.items.filter(Boolean) : [];
          return (
            '<li class="skill-row">' +
            '<span class="skill-label">' + esc(s.category || '') + ': </span>' +
            items.map(esc).join(', ') +
            '</li>'
          );
        }).join('') +
        '</ul></section>'
      : '';

    var projects = Array.isArray(data.projects) ? data.projects : [];
    var projectsHtml = projects.length
      ? '<section class="section">' +
        '<h2 class="section-title">PROJECTS</h2>' +
        projects.map(function (pr) {
          var item = pr.en || pr.fa || {};
          var url = pr.url ? safeUrl(pr.url) : '';
          var urlLabel = pr.urlLabel || stripProtocol(pr.url || '');
          var techs = Array.isArray(item.technologies) ? item.technologies.filter(Boolean) : [];
          return (
            '<article class="entry">' +
            '<div class="entry-header"><div class="entry-main">' +
            '<span class="entry-title">' + esc(item.title || '') + '</span>' +
            (url ? '<span class="entry-sep">|</span><a class="link" href="' + esc(url) + '">' + esc(urlLabel) + '</a>' : '') +
            '</div></div>' +
            (item.description ? '<ul class="bullets"><li>' + esc(item.description) + '</li></ul>' : '') +
            (techs.length ? '<div class="tech-line"><span class="tech-label">Technologies: </span>' + techs.map(esc).join(' &middot; ') + '</div>' : '') +
            '</article>'
          );
        }).join('') +
        '</section>'
      : '';

    var experience = Array.isArray(data.experience) ? data.experience : [];
    var expHtml = experience.length
      ? '<section class="section">' +
        '<h2 class="section-title">EXPERIENCE</h2>' +
        experience.map(function (ex) {
          var item = ex.en || ex.fa || {};
          var bullets = Array.isArray(item.bullets) ? item.bullets.filter(Boolean) : [];
          return (
            '<article class="entry">' +
            '<div class="entry-header">' +
            '<div class="entry-main">' +
            '<span class="entry-title">' + esc(item.role || '') + '</span>' +
            (item.organization ? '<span class="entry-sep">|</span><span class="entry-sub">' + esc(item.organization) + '</span>' : '') +
            '</div>' +
            (item.dates ? '<span class="entry-date">' + esc(item.dates) + '</span>' : '') +
            '</div>' +
            (bullets.length ? '<ul class="bullets">' + bullets.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>' : '') +
            '</article>'
          );
        }).join('') +
        '</section>'
      : '';

    var education = Array.isArray(data.education) ? data.education : [];
    var eduHtml = education.length
      ? '<section class="section">' +
        '<h2 class="section-title">EDUCATION</h2>' +
        education.map(function (ed) {
          var item = ed.en || ed.fa || {};
          return (
            '<div class="edu-row">' +
            '<div class="entry-main">' +
            '<span class="entry-title">' + esc(item.school || '') + '</span>' +
            (item.degree ? '<span class="entry-sep">|</span><span class="entry-sub">' + esc(item.degree) + '</span>' : '') +
            '</div>' +
            (item.dates ? '<span class="entry-date">' + esc(item.dates) + '</span>' : '') +
            '</div>'
          );
        }).join('') +
        '</section>'
      : '';

    var customSections = Array.isArray(data.customSections) ? data.customSections.filter(function (s) { return s && s.visible !== false; }) : [];
    var customHtml = customSections.map(function (sec) {
      var s = sec.en || sec.fa || {};
      var secTitle = (s.title || (sec.fa && sec.fa.title) || '').toUpperCase();
      var items = Array.isArray(sec.items) ? sec.items : [];
      if (!secTitle && !items.length) return '';
      return (
        '<section class="section">' +
        '<h2 class="section-title">' + esc(secTitle) + '</h2>' +
        items.map(function (it) {
          var item = it.en || it.fa || {};
          var url = it.url ? safeUrl(it.url) : '';
          var urlLabel = stripProtocol(it.url || '');
          var bullets = Array.isArray(item.bullets) ? item.bullets.filter(Boolean) : [];
          return (
            '<article class="entry">' +
            '<div class="entry-header">' +
            '<div class="entry-main">' +
            '<span class="entry-title">' + esc(item.title || '') + '</span>' +
            (item.subtitle ? '<span class="entry-sep">|</span><span class="entry-sub">' + esc(item.subtitle) + '</span>' : '') +
            (url ? '<span class="entry-sep">|</span><a class="link" href="' + esc(url) + '">' + esc(urlLabel) + '</a>' : '') +
            '</div>' +
            (item.dates ? '<span class="entry-date">' + esc(item.dates) + '</span>' : '') +
            '</div>' +
            (item.description ? '<p class="summary">' + esc(item.description) + '</p>' : '') +
            (bullets.length ? '<ul class="bullets">' + bullets.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>' : '') +
            '</article>'
          );
        }).join('') +
        '</section>'
      );
    }).join('');

    return [
      '<!DOCTYPE html>',
      '<html lang="en" dir="ltr">',
      '<head>',
      '  <meta charset="UTF-8" />',
      '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
      '  <title>' + esc(name) + ' — Resume</title>',
      '  <link rel="preconnect" href="https://fonts.googleapis.com" />',
      '  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />',
      '  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />',
      '  <style>',
      '    :root { --navy: #1B365D; --text: #1F2937; --muted: #4B5563; --sep: #94A3B8; --border: #1B365D; --bg-page: #FFFFFF; --bg-outer: #F1F5F9; }',
      '    @page { size: A4 portrait; margin: 8mm 11mm; }',
      '    * { box-sizing: border-box; margin: 0; padding: 0; }',
      '    body { font-family: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: var(--text); background-color: var(--bg-outer); font-size: 8.2pt; line-height: 1.34; -webkit-font-smoothing: antialiased; -webkit-print-color-adjust: exact; print-color-adjust: exact; }',
      '    .page { width: 210mm; min-height: 297mm; margin: 16px auto; padding: 8mm 11mm; background: var(--bg-page); box-shadow: 0 4px 24px rgba(15, 23, 42, 0.08); }',
      '    .header { text-align: center; margin-bottom: 4pt; }',
      '    .name { font-size: 16.5pt; font-weight: 700; color: var(--navy); letter-spacing: -0.02em; line-height: 1.2; margin-bottom: 2pt; }',
      '    .contact { font-size: 8pt; color: var(--muted); display: flex; justify-content: center; align-items: center; flex-wrap: wrap; gap: 0 6pt; }',
      '    .contact .sep { color: var(--sep); }',
      '    a.link { color: var(--navy); text-decoration: none; font-weight: 500; }',
      '    a.link:hover { text-decoration: underline; }',
      '    .section { margin-top: 5pt; }',
      '    .section-title { font-size: 9pt; font-weight: 700; color: var(--navy); letter-spacing: 0.05em; border-bottom: 1.15pt solid var(--border); padding-bottom: 1pt; margin-bottom: 3pt; }',
      '    .summary { text-align: left; line-height: 1.36; color: var(--text); }',
      '    .skills-list { list-style: none; }',
      '    .skill-row { margin-bottom: 1.3pt; line-height: 1.34; }',
      '    .skill-row:last-child { margin-bottom: 0; }',
      '    .skill-label { font-weight: 700; color: var(--text); }',
      '    .entry { margin-bottom: 3.4pt; }',
      '    .entry:last-child { margin-bottom: 0; }',
      '    .entry-header { display: flex; justify-content: space-between; align-items: baseline; gap: 8pt; margin-bottom: 1pt; }',
      '    .entry-main { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 4.5pt; }',
      '    .entry-title { font-size: 8.6pt; font-weight: 700; color: var(--text); }',
      '    .entry-sep { color: var(--muted); font-size: 8pt; }',
      '    .entry-sub { font-size: 8.2pt; color: var(--muted); font-weight: 500; }',
      '    .entry-date { font-size: 7.9pt; color: var(--muted); font-weight: 500; white-space: nowrap; flex-shrink: 0; }',
      '    .bullets { list-style: none; padding-left: 10pt; margin-bottom: 1pt; }',
      '    .bullets li { position: relative; margin-bottom: 1pt; line-height: 1.34; }',
      '    .bullets li:last-child { margin-bottom: 0; }',
      '    .bullets li::before { content: "•"; position: absolute; left: -8.5pt; top: 0; color: var(--navy); font-weight: 700; }',
      '    .tech-line { font-size: 7.65pt; color: var(--muted); padding-left: 10pt; line-height: 1.32; }',
      '    .tech-label { font-weight: 600; color: var(--muted); }',
      '    .edu-row { display: flex; justify-content: space-between; align-items: baseline; gap: 8pt; margin-bottom: 1.8pt; }',
      '    .edu-row:last-child { margin-bottom: 0; }',
      '    @media print { body { background: none; } .page { width: 100%; min-height: auto; margin: 0; padding: 0; box-shadow: none; } }',
      '  </style>',
      '</head>',
      '<body>',
      '  <main class="page">',
      '    <header class="header">',
      '      <h1 class="name">' + esc(name) + '</h1>',
      '      <div class="contact">' + contactHtml + '</div>',
      '    </header>',
      summaryHtml,
      skillsHtml,
      projectsHtml,
      expHtml,
      eduHtml,
      customHtml,
      '  </main>',
      '</body>',
      '</html>',
    ].join('\n');
  }

  function renderResumePdfHtml(data, lang) {
    if (!data || typeof data !== 'object') {
      data = {};
    }
    return lang === 'fa' ? renderFaPdfHtml(data) : renderEnPdfHtml(data);
  }

  root.ResumePdfTemplate = {
    renderResumePdfHtml: renderResumePdfHtml,
    formatFaText: formatFaText,
  };
})(typeof window !== 'undefined' ? window : globalThis);
