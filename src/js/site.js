(function () {
  'use strict';

  var root = document.documentElement;
  var nav = document.querySelector('.nav');
  var burger = document.querySelector('.burger');
  var progress = document.querySelector('.progress');
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  function all(selector, scope) {
    return Array.prototype.slice.call((scope || document).querySelectorAll(selector));
  }

  /* Mobile menu */
  function setMenu(open) {
    nav.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', String(open));
  }
  burger.addEventListener('click', function () { setMenu(!nav.classList.contains('open')); });
  nav.addEventListener('click', function (event) { if (event.target.closest('a')) setMenu(false); });
  document.addEventListener('click', function (event) {
    if (!nav.contains(event.target) && !burger.contains(event.target)) setMenu(false);
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); burger.focus(); }
  });

  /* Progress bar and current menu item */
  var links = all('.menu > a, .drop > a');
  var stops = ['divisions', 'contactus'].map(function (id) {
    return { section: document.getElementById(id), link: nav.querySelector('[href="#' + id + '"]') };
  });
  var ticking = false;

  function onScroll() {
    ticking = false;
    var max = root.scrollHeight - innerHeight;
    progress.style.transform = 'scaleX(' + (max > 0 ? scrollY / max : 0) + ')';

    var current = links[0];
    stops.forEach(function (stop) {
      if (scrollY > 60 && stop.section.getBoundingClientRect().top < innerHeight * 0.35) current = stop.link;
    });
    if (max > 0 && scrollY >= max - 4) current = links[links.length - 1];
    links.forEach(function (link) { link.classList.toggle('active', link === current); });
  }
  function queue() { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  onScroll();

  /* Ripple on buttons */
  if (!calm) {
    all('.btn').forEach(function (button) {
      button.addEventListener('pointerdown', function (event) {
        var box = button.getBoundingClientRect();
        var dot = document.createElement('span');
        dot.className = 'ripple';
        dot.style.left = event.clientX - box.left + 'px';
        dot.style.top = event.clientY - box.top + 'px';
        dot.addEventListener('animationend', function () { dot.remove(); });
        button.appendChild(dot);
      });
    });
  }

  /* Enquiry: there is no backend, so this opens an email to the company */
  var form = document.getElementById('enquiry');
  all('a[data-division]').forEach(function (link) {
    link.addEventListener('click', function () { form.elements.division.value = link.dataset.division; });
  });
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    location.href = 'mailto:info@technoprobh.com?subject=' + encodeURIComponent('Enquiry: ' + form.elements.division.value);
  });

  document.getElementById('year').textContent = new Date().getFullYear();

  /* Animations (GSAP) */
  window.siteReady = true;
  if (!window.gsap || !window.ScrollTrigger || !window.SplitText) {
    root.classList.remove('js');
    return;
  }
  gsap.registerPlugin(ScrollTrigger, SplitText);

  /* The line on screen where text is being read: mid-screen, or below the model on upright screens */
  function readLine(edge) {
    return function () {
      var box = document.querySelector('.stage').getBoundingClientRect();
      var upright = matchMedia('(orientation: portrait)').matches;
      var head = document.querySelector('.topbar').offsetHeight;
      return edge + ' ' + Math.round(upright ? (head + box.height + innerHeight) / 2 : head + box.height / 2) + 'px';
    };
  }

  var mm = gsap.matchMedia();

  mm.add('(prefers-reduced-motion: reduce)', function () {
    root.classList.remove('js');
  });

  mm.add('(prefers-reduced-motion: no-preference)', function () {
    /* Whole words only, so Arabic letters stay joined */
    function words(el) {
      return SplitText.create(el, { type: 'words', mask: 'words', wordsClass: 'gs-word', aria: 'none' });
    }

    /* Opening sequence; the 3D model puts itself together at the same time (scene.js) */
    var title = words('.hero h1');
    var titleAr = words('.hero-ar');
    gsap.timeline({ defaults: { ease: 'power3.out', duration: 0.9 } })
      .set('.hero > *', { autoAlpha: 1 })
      .from('.logo, .company, .burger', { y: -24, opacity: 0, stagger: 0.1, clearProps: 'all' })
      .from(title.words, { yPercent: 120, stagger: 0.08 }, 0.3)
      .from(titleAr.words, { yPercent: 120, stagger: 0.08 }, 0.7)
      .from('.hero-lead span', { y: 20, opacity: 0, stagger: 0.12 }, 1)
      .from('.hero .btn', { y: 20, opacity: 0, clearProps: 'all' }, 1.3);

    /* Division list comes in from the edge */
    gsap.from('.division', { x: -60, opacity: 0, duration: 0.8, stagger: 0.12, ease: 'power3.out', clearProps: 'all', scrollTrigger: { trigger: '.divisions', start: 'top 70%' } });

    /* Section headings rise word by word */
    all('[data-split]').forEach(function (el) {
      if (el.closest('.hero')) return;
      gsap.from(words(el).words, { yPercent: 120, duration: 0.8, stagger: 0.05, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 92%' } });
    });

    /* The pipe beside each division's services fills as they are read */
    all('.services').forEach(function (list) {
      gsap.fromTo(list, { '--fill': 0 }, { '--fill': 1, ease: 'none', scrollTrigger: { trigger: list, start: readLine('top'), end: readLine('bottom'), scrub: 0.4, invalidateOnRefresh: true } });
    });
    all('.step').forEach(function (step) {
      ScrollTrigger.create({ trigger: step, start: readLine('center'), endTrigger: '.footer', end: 'bottom top', toggleClass: 'on' });
    });

    ScrollTrigger.batch('.reveal', {
      start: 'top 95%',
      once: true,
      onEnter: function (batch) { gsap.from(batch, { y: 30, opacity: 0, duration: 0.8, stagger: 0.12, ease: 'power3.out', clearProps: 'all' }); }
    });
  });
}());
