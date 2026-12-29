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
    nav.classList.toggle('stuck', scrollY > 90);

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

  var mm = gsap.matchMedia();

  mm.add('(prefers-reduced-motion: reduce)', function () {
    root.classList.remove('js');
  });

  mm.add('(prefers-reduced-motion: no-preference)', function () {
    /* Whole words only, so Arabic letters stay joined */
    function words(el) {
      return SplitText.create(el, { type: 'words', mask: 'words', wordsClass: 'gs-word', aria: 'none' });
    }

    /* Opening sequence */
    var title = words('.hero h1');
    var titleAr = words('.hero-ar');
    gsap.timeline({ defaults: { ease: 'power3.out', duration: 0.9 } })
      .set('.hero-inner', { autoAlpha: 1 })
      .from('.logo, .company, .top-contact, .burger', { y: -40, opacity: 0, stagger: 0.12, clearProps: 'all' })
      .fromTo('.hero-photo img', { autoAlpha: 0, scale: 1.25 }, { autoAlpha: 1, scale: 1, duration: 1.6 }, 0.2)
      .from('.hero-photo', { clipPath: 'inset(0% 0% 0% 100%)', duration: 1.4, ease: 'power3.inOut', clearProps: 'clipPath' }, 0.2)
      .from(title.words, { yPercent: 120, rotation: 6, stagger: 0.08 }, 0.5)
      .from(titleAr.words, { yPercent: 120, stagger: 0.1 }, 0.9)
      .from('.hero-lead span', { y: 30, opacity: 0, stagger: 0.15 }, 1.2)
      .from('.hero .btn', { scale: 0.6, opacity: 0, ease: 'back.out(2)' }, 1.4);

    /* Hero drifts apart as the visitor scrolls away */
    gsap.timeline({ scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 0.6 } })
      .fromTo('.hero-photo img', { yPercent: 0 }, { yPercent: 14, ease: 'none', immediateRender: false }, 0)
      .to('.hero-sky', { y: 80, ease: 'none' }, 0);

    /* Division cards swing up, then their badges pop in */
    gsap.timeline({ scrollTrigger: { trigger: '.divisions', start: 'top 92%' }, delay: 0.5 })
      .from('.division', { y: 110, opacity: 0, rotationX: -35, transformOrigin: 'center bottom', duration: 1, stagger: 0.16, ease: 'power3.out' })
      .from('.division .badge', { scale: 0, rotation: -180, duration: 0.8, stagger: 0.16, ease: 'back.out(2)' }, 0.5)
      .from('.division-photo img', { scale: 1.4, duration: 1.6, stagger: 0.16, ease: 'power2.out' }, 0);

    /* Headings rise word by word */
    all('[data-split]').forEach(function (el) {
      if (el.closest('.hero')) return;
      gsap.from(words(el).words, { yPercent: 120, rotation: 4, duration: 0.8, stagger: 0.05, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 88%' } });
    });

    /* General reveals */
    var reveals = all('.reveal');
    gsap.set(reveals, { y: 44, opacity: 0 });
    ScrollTrigger.batch(reveals, {
      start: 'top 92%',
      once: true,
      onEnter: function (batch) { gsap.to(batch, { y: 0, opacity: 1, duration: 0.9, stagger: 0.12, ease: 'power3.out', overwrite: 'auto' }); }
    });

    /* Service rows slide in; the row being read is marked in blue */
    all('.slide').forEach(function (row) {
      gsap.from(row, { x: (innerWidth > 960 ? 120 : 40), opacity: 0, rotation: innerWidth > 960 ? 2 : 0, duration: 0.9, ease: 'power3.out', scrollTrigger: { trigger: row, start: 'top 92%' } });
      ScrollTrigger.create({ trigger: row, start: 'top 72%', end: 'bottom 30%', toggleClass: 'on' });
    });
  });

  /* Mouse effects: cards tilt in 3D, buttons lean towards the pointer */
  mm.add('(prefers-reduced-motion: no-preference) and (hover: hover) and (pointer: fine)', function () {
    var undo = [];
    function follow(el, move, leave) {
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerleave', leave);
      undo.push(function () {
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerleave', leave);
      });
    }

    all('.tilt').forEach(function (card) {
      function tilt(x, y) { gsap.to(card, { rotationY: x, rotationX: y, duration: 0.5, ease: 'power2.out', overwrite: 'auto' }); }
      follow(card, function (event) {
        var box = card.getBoundingClientRect();
        var x = (event.clientX - box.left) / box.width;
        var y = (event.clientY - box.top) / box.height;
        tilt((x - 0.5) * 14, (0.5 - y) * 14);
      }, function () { tilt(0, 0); });
    });

    all('.btn').forEach(function (button) {
      var xTo = gsap.quickTo(button, 'x', { duration: 0.4, ease: 'power3' });
      var yTo = gsap.quickTo(button, 'y', { duration: 0.4, ease: 'power3' });
      follow(button, function (event) {
        var box = button.getBoundingClientRect();
        xTo((event.clientX - box.left - box.width / 2) * 0.2);
        yTo((event.clientY - box.top - box.height / 2) * 0.3);
      }, function () { xTo(0); yTo(0); });
    });

    return function () { undo.forEach(function (fn) { fn(); }); };
  });
}());
