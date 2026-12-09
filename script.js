(function () {
  var currentLang = localStorage.getItem('resume_lang') === 'fa' ? 'fa' : 'en';
  var resumeData = null;

  var UI_TEXT = {
    en: {
      summary: 'Summary',
      skills: 'Skills',
      projects: 'Projects',
      experience: 'Experience',
      education: 'Education',
      nav: {
        summary: 'Summary',
        skills: 'Skills',
        projects: 'Projects',
        experience: 'Experience',
        education: 'Education',
      },
      email: 'Email',
      github: 'GitHub',
      resumeEn: 'Resume (EN)',
      resumeFa: 'Resume (FA)',
      admin: 'Admin',
      langBtn: 'FA',
    },
    fa: {
      summary: 'خلاصه حرفه‌ای',
      skills: 'مهارت‌ها',
      projects: 'پروژه‌ها',
      experience: 'سوابق پژوهشی و کاری',
      education: 'تحصیلات',
      nav: {
        summary: 'خلاصه',
        skills: 'مهارت‌ها',
        projects: 'پروژه‌ها',
        experience: 'سوابق',
        education: 'تحصیلات',
      },
      email: 'ایمیل',
      github: 'گیت‌هاب',
      resumeEn: 'رزومه انگلیسی',
      resumeFa: 'رزومه فارسی',
      admin: 'مدیریت',
      langBtn: 'EN',
    },
  };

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

  function renderResume(lang) {
    if (!resumeData) return;
    var t = UI_TEXT[lang];
    var p = resumeData.profile || {};
    var pl = p[lang] || p.en || {};

    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';

    var langToggle = document.getElementById('lang-toggle');
    if (langToggle) langToggle.textContent = t.langBtn;

    // Nav labels
    var navContainer = document.querySelector('.nav-links');
    if (navContainer) {
      navContainer.querySelectorAll('a[data-custom-nav="true"]').forEach(function (el) {
        el.remove();
      });
      navContainer.querySelectorAll('a:not([data-custom-nav="true"])').forEach(function (a) {
        var key = a.getAttribute('href').replace('#', '');
        if (t.nav[key]) a.textContent = t.nav[key];
      });
      if (Array.isArray(resumeData.customSections)) {
        resumeData.customSections.forEach(function (sec) {
          if (sec.visible === false) return;
          var s = sec[lang] || sec.en || {};
          var title = s.title || (sec.en && sec.en.title) || (sec.fa && sec.fa.title) || '';
          if (!title) return;
          var a = document.createElement('a');
          a.href = '#custom-' + (sec.id || '');
          a.setAttribute('data-custom-nav', 'true');
          a.textContent = title;
          navContainer.appendChild(a);
        });
      }
    }

    // Section titles
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var k = el.getAttribute('data-i18n');
      if (t[k]) el.textContent = t[k];
    });

    // Hero
    var headlineEl = document.getElementById('hero-headline');
    var nameEl = document.getElementById('hero-name');
    var contactsEl = document.getElementById('hero-contacts');
    if (headlineEl) headlineEl.textContent = pl.headline || '';
    if (nameEl) nameEl.textContent = pl.name || '';
    if (contactsEl) {
      var email = esc(p.email || '');
      var ghUrl = esc(safeUrl(p.github || ''));
      var ghLabel = esc(p.githubLabel || 'github.com');
      var loc = esc(pl.location || '');
      var extraLinksHtml = (Array.isArray(p.extraLinks) ? p.extraLinks : [])
        .filter(function (lk) { return lk && (lk.url || lk.label); })
        .map(function (lk) {
          var href = esc(safeUrl(lk.url || ''));
          var label = esc(lk.label || lk.url || '');
          return (
            '<a href="' + href + '" target="_blank" rel="noopener noreferrer" class="contact-item contact-link" dir="ltr">' +
            '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>' +
            label +
            '</a>'
          );
        })
        .join('');
      contactsEl.innerHTML =
        '<span class="contact-item">' +
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>' +
        loc +
        '</span>' +
        '<a href="mailto:' + email + '" class="contact-item contact-link" dir="ltr">' +
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>' +
        email +
        '</a>' +
        '<a href="' + ghUrl + '" target="_blank" rel="noopener noreferrer" class="contact-item contact-link" dir="ltr">' +
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22"/></svg>' +
        ghLabel +
        '</a>' +
        extraLinksHtml;
    }

    // Summary
    var summaryEl = document.getElementById('summary-text');
    if (summaryEl) summaryEl.textContent = pl.summary || '';

    // Skills
    var skillsEl = document.getElementById('skills-grid');
    if (skillsEl && Array.isArray(resumeData.skills)) {
      skillsEl.innerHTML = resumeData.skills
        .map(function (sk) {
          var s = sk[lang] || sk.en || {};
          var tags = (s.items || [])
            .map(function (item) {
              return '<span>' + esc(item) + '</span>';
            })
            .join('');
          return (
            '<div class="skill-row">' +
            '<div class="skill-label">' + esc(s.category || '') + '</div>' +
            '<div class="skill-tags">' + tags + '</div>' +
            '</div>'
          );
        })
        .join('');
    }

    // Projects
    var projEl = document.getElementById('projects-grid');
    if (projEl && Array.isArray(resumeData.projects)) {
      projEl.innerHTML = resumeData.projects
        .map(function (pr) {
          var item = pr[lang] || pr.en || {};
          var tech = (item.technologies || [])
            .map(function (tk) {
              return '<span>' + esc(tk) + '</span>';
            })
            .join('');
          var url = pr.url ? safeUrl(pr.url) : '';
          var titleHtml = url
            ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' +
              esc(item.title || '') +
              '<svg class="ext-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>' +
              '</a>'
            : esc(item.title || '');
          return (
            '<article class="project-card">' +
            '<div class="project-head">' +
            '<h3>' + titleHtml + '</h3>' +
            '<span class="project-subtitle">' + esc(item.subtitle || '') + '</span>' +
            '</div>' +
            '<p class="project-desc">' + esc(item.description || '') + '</p>' +
            '<div class="tech-list">' + tech + '</div>' +
            '</article>'
          );
        })
        .join('');
    }

    // Experience
    var expEl = document.getElementById('experience-timeline');
    if (expEl && Array.isArray(resumeData.experience)) {
      expEl.innerHTML = resumeData.experience
        .map(function (ex) {
          var item = ex[lang] || ex.en || {};
          var bullets = (item.bullets || [])
            .map(function (b) {
              return '<li>' + esc(b) + '</li>';
            })
            .join('');
          return (
            '<article class="exp-item">' +
            '<div class="exp-header">' +
            '<div><h3>' + esc(item.role || '') + '</h3>' +
            '<p class="exp-org">' + esc(item.organization || '') + '</p></div>' +
            '<span class="exp-date">' + esc(item.dates || '') + '</span>' +
            '</div>' +
            '<ul class="exp-bullets">' + bullets + '</ul>' +
            '</article>'
          );
        })
        .join('');
    }

    // Education
    var eduEl = document.getElementById('education-list');
    if (eduEl && Array.isArray(resumeData.education)) {
      eduEl.innerHTML = resumeData.education
        .map(function (ed) {
          var item = ed[lang] || ed.en || {};
          return (
            '<div class="edu-item">' +
            '<div><h3>' + esc(item.school || '') + '</h3>' +
            '<p class="edu-degree">' + esc(item.degree || '') + '</p></div>' +
            '<span class="exp-date">' + esc(item.dates || '') + '</span>' +
            '</div>'
          );
        })
        .join('');
    }

    // Custom Sections
    var customEl = document.getElementById('custom-sections');
    if (customEl) {
      var customList = Array.isArray(resumeData.customSections) ? resumeData.customSections : [];
      customEl.innerHTML = customList
        .filter(function (sec) { return sec && sec.visible !== false; })
        .map(function (sec) {
          var s = sec[lang] || sec.en || {};
          var secTitle = s.title || (sec.en && sec.en.title) || (sec.fa && sec.fa.title) || '';
          var itemsHtml = (Array.isArray(sec.items) ? sec.items : [])
            .map(function (it) {
              var item = it[lang] || it.en || {};
              var itemUrl = it.url ? safeUrl(it.url) : '';
              var titleHtml = itemUrl
                ? '<a href="' + esc(itemUrl) + '" target="_blank" rel="noopener noreferrer">' +
                  esc(item.title || '') +
                  ' <svg class="ext-arrow" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>' +
                  '</a>'
                : esc(item.title || '');
              var subtitleHtml = item.subtitle ? '<p class="exp-org">' + esc(item.subtitle) + '</p>' : '';
              var datesHtml = item.dates ? '<span class="exp-date">' + esc(item.dates) + '</span>' : '';
              var descHtml = item.description ? '<p class="summary-text" style="margin-top:0.35rem;font-size:0.92rem;">' + esc(item.description) + '</p>' : '';
              var bulletsArr = Array.isArray(item.bullets) ? item.bullets.filter(Boolean) : [];
              var bulletsHtml = bulletsArr.length
                ? '<ul class="exp-bullets" style="margin-top:0.4rem;">' +
                  bulletsArr.map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') +
                  '</ul>'
                : '';
              return (
                '<article class="exp-item">' +
                '<div class="exp-header"><div><h3>' + titleHtml + '</h3>' + subtitleHtml + '</div>' + datesHtml + '</div>' +
                descHtml +
                bulletsHtml +
                '</article>'
              );
            })
            .join('');
          return (
            '<section id="custom-' + esc(sec.id || '') + '" class="section">' +
            '<h2 class="section-title">' + esc(secTitle) + '</h2>' +
            '<div class="timeline">' + itemsHtml + '</div>' +
            '</section>'
          );
        })
        .join('');
    }

    // Footer
    var footerName = document.getElementById('footer-name');
    var footerLinks = document.getElementById('footer-links');
    if (footerName) footerName.textContent = pl.name || '';
    if (footerLinks) {
      var footerExtra = (Array.isArray(p.extraLinks) ? p.extraLinks : [])
        .filter(function (lk) { return lk && (lk.url || lk.label); })
        .map(function (lk) {
          return '<a href="' + esc(safeUrl(lk.url || '')) + '" target="_blank" rel="noopener noreferrer">' + esc(lk.label || lk.url || '') + '</a>';
        })
        .join('');
      footerLinks.innerHTML =
        '<a href="mailto:' + esc(p.email || '') + '">' + t.email + '</a>' +
        '<a href="' + esc(safeUrl(p.github || '')) + '" target="_blank" rel="noopener noreferrer">' + t.github + '</a>' +
        footerExtra +
        '<a href="Shahed_Momenzadeh_Resume.pdf" download>' + t.resumeEn + '</a>' +
        '<a href="Shahed_Momenzadeh_Resume_FA.pdf" download>' + t.resumeFa + '</a>' +
        '<a href="admin/">' + t.admin + '</a>';
    }
    setupSectionObserver();
  }

  // Theme toggle
  var toggle = document.getElementById('theme-toggle');
  if (toggle) {
    toggle.addEventListener('click', function () {
      var isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      if (isDark) {
        document.documentElement.removeAttribute('data-theme');
        localStorage.setItem('theme', 'light');
      } else {
        document.documentElement.setAttribute('data-theme', 'dark');
        localStorage.setItem('theme', 'dark');
      }
    });
  }

  // Language toggle
  var langBtn = document.getElementById('lang-toggle');
  if (langBtn) {
    langBtn.addEventListener('click', function () {
      currentLang = currentLang === 'en' ? 'fa' : 'en';
      localStorage.setItem('resume_lang', currentLang);
      renderResume(currentLang);
    });
  }

  // Active section highlight
  var sectionObserver = null;
  function setupSectionObserver() {
    if (sectionObserver) {
      sectionObserver.disconnect();
      sectionObserver = null;
    }
    var sections = document.querySelectorAll('main section[id]');
    var navLinks = document.querySelectorAll('.nav-links a');
    if ('IntersectionObserver' in window && sections.length && navLinks.length) {
      sectionObserver = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              var id = entry.target.getAttribute('id');
              navLinks.forEach(function (link) {
                link.classList.toggle('active', link.getAttribute('href') === '#' + id);
              });
            }
          });
        },
        { rootMargin: '-25% 0px -65% 0px' }
      );
      sections.forEach(function (sec) {
        sectionObserver.observe(sec);
      });
    }
  }
  setupSectionObserver();

  // Load resume.json dynamically
  fetch('data/resume.json?v=' + Date.now())
    .then(function (res) {
      if (!res.ok) throw new Error('Failed to load resume.json');
      return res.json();
    })
    .then(function (data) {
      resumeData = data;
      renderResume(currentLang);
    })
    .catch(function () {
      // Static fallback markup remains visible if offline/file://
    });
})();
