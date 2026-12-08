/* ==========================================================================
   Hzqhmiera - JavaScript Interactive Behaviors
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  
  // 1. Header Scrolled State
  const header = document.querySelector('.header');
  const handleScroll = () => {
    if (window.scrollY > 20) {
      header.classList.add('scrolled');
    } else {
      header.classList.remove('scrolled');
    }
  };
  window.addEventListener('scroll', handleScroll);
  handleScroll(); // Run once at start in case of reload on page middle

  // 2. Mobile Menu Toggle
  const menuToggle = document.querySelector('.menu-toggle');
  const mobileMenu = document.querySelector('.mobile-menu');
  const toggleIcon = menuToggle.querySelector('i');

  if (menuToggle && mobileMenu) {
    menuToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      mobileMenu.classList.toggle('open');
      
      // Toggle icon representation between bars and cross
      if (mobileMenu.classList.contains('open')) {
        toggleIcon.classList.remove('fa-bars');
        toggleIcon.classList.add('fa-xmark');
      } else {
        toggleIcon.classList.remove('fa-xmark');
        toggleIcon.classList.add('fa-bars');
      }
    });

    // Close menu when clicking outside
    document.addEventListener('click', (e) => {
      if (mobileMenu.classList.contains('open') && !mobileMenu.contains(e.target) && !menuToggle.contains(e.target)) {
        mobileMenu.classList.remove('open');
        toggleIcon.classList.remove('fa-xmark');
        toggleIcon.classList.add('fa-bars');
      }
    });

    // Close menu when clicking a link
    const mobileLinks = mobileMenu.querySelectorAll('a');
    mobileLinks.forEach(link => {
      link.addEventListener('click', () => {
        mobileMenu.classList.remove('open');
        toggleIcon.classList.remove('fa-xmark');
        toggleIcon.classList.add('fa-bars');
      });
    });
  }

  // 3. Scroll Spy Navigation Highlight
  const sections = document.querySelectorAll('section[id]');
  const navLinks = document.querySelectorAll('.nav-links .nav-link');

  const scrollSpy = () => {
    const scrollY = window.pageYOffset;

    sections.forEach(current => {
      const sectionHeight = current.offsetHeight;
      const sectionTop = current.offsetTop - 120; // offset for sticky header
      const sectionId = current.getAttribute('id');

      if (scrollY > sectionTop && scrollY <= sectionTop + sectionHeight) {
        navLinks.forEach(link => {
          link.classList.remove('active');
          if (link.getAttribute('href') === `#${sectionId}`) {
            link.classList.add('active');
          }
        });
      }
    });
  };
  window.addEventListener('scroll', scrollSpy);
  scrollSpy(); // Run once at start

  // 4. Scroll pop-up: cards bounce into view one after another
  const popElements = document.querySelectorAll('.section-header, .paper-panel, .stat-card, .about-text-content > .about-heading, .edu-card, .timeline-item, .skill-cat-card, .project-card, .contact-info-block, .contact-form-container');

  const popOnScroll = new IntersectionObserver((entries, observer) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target); // pop only once
      }
    });
  }, {
    threshold: 0.12,
    rootMargin: '0px 0px -40px 0px'
  });

  popElements.forEach(el => {
    // stagger siblings in the same row so they pop in turn
    const siblings = [...el.parentElement.children].filter((s) => s.className === el.className);
    el.style.setProperty('--d', `${Math.min(siblings.indexOf(el), 4) * 110}ms`);
    el.classList.add('pop-item');
    popOnScroll.observe(el);
  });

  // 4b. Card tilt: each card leans toward the mouse while hovered (mouse only)
  const cardSelector = '.paper-panel, .contact-info-block, .contact-form-container, .edu-card, .stat-card, .skill-cat-card, .project-card, .timeline-content';
  const canTilt = matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (canTilt) {
    document.querySelectorAll(cardSelector).forEach((card) => {
      card.classList.add('tilt-card');
      // big panels lean less than small cards
      const max = card.matches('.paper-panel, .contact-info-block, .contact-form-container') ? 3 : 8;
      let frame = 0, last = null;
      const apply = () => {
        frame = 0;
        if (!last) return;
        const r = card.getBoundingClientRect();
        const nx = (last.clientX - r.left) / r.width - 0.5;
        const ny = (last.clientY - r.top) / r.height - 0.5;
        card.style.setProperty('--ry', `${(nx * 2 * max).toFixed(2)}deg`);
        card.style.setProperty('--rx', `${(-ny * 2 * max).toFixed(2)}deg`);
      };
      card.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse') return;
        last = e;
        card.classList.add('is-tilting');
        if (!frame) frame = requestAnimationFrame(apply);
      });
      card.addEventListener('pointerleave', () => {
        last = null;
        card.classList.remove('is-tilting');
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
      });
    });
  }

  // 5. Welcome Preloader Screen Dismissal (an impact burst on the hero title as it lifts)
  const welcomeScreen = document.getElementById('welcome-screen');
  const heroTitle = document.querySelector('.hero-title');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root = document.documentElement;
  // Hide the header and hero cards (behind the welcome screen) so they can pop up when it lifts
  if (welcomeScreen && !reducedMotion) root.classList.add('pop-ready');
  const dismissWelcome = () => {
    if (!welcomeScreen || welcomeScreen.classList.contains('fade-out')) return;
    welcomeScreen.classList.add('fade-out');
    if (root.classList.contains('pop-ready')) {
      setTimeout(() => {
        root.classList.add('popped');
        root.classList.remove('pop-ready');
      }, 150);
    }
    const fx = window.SakugaFX;
    if (fx && heroTitle) {
      setTimeout(() => {
        const p = fx.at(heroTitle, 0.92, 0.1);
        fx.burst(p.x, p.y, { r: 38 });
        fx.ticks(p.x + 24, p.y - 10, { n: 3, r: 22 });
        fx.kira(p.x - 18, p.y - 22, { r: 12 });
      }, 1150); // once the card has popped up
    }
  };
  if (welcomeScreen) {
    window.addEventListener('load', () => setTimeout(dismissWelcome, 1400)); // 1.4s preloader animation
    setTimeout(dismissWelcome, 3000); // safety fallback in case of slow assets
  }

  // 5b. Pop-up tilt: the hero card and photo lean toward the mouse anywhere in the hero
  //     (mouse only: on touch screens the cards stay flat so scrolling isn't jittery)
  const hero = document.querySelector('.hero-section');
  const tilters = [
    { el: document.querySelector('.hero-content'), max: 7 },
    { el: document.querySelector('.visual-wrapper'), max: 10 },
  ].filter((t) => t.el);
  if (hero && tilters.length && !reducedMotion && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let frame = 0, last = null;
    const apply = () => {
      frame = 0;
      if (!last) return;
      for (const { el, max } of tilters) {
        const r = el.getBoundingClientRect();
        // -1..1 from the card's centre, softened so the far side of the hero still leans a little
        const nx = Math.max(-1, Math.min(1, (last.clientX - (r.left + r.width / 2)) / (r.width * 0.9)));
        const ny = Math.max(-1, Math.min(1, (last.clientY - (r.top + r.height / 2)) / (r.height * 0.9)));
        el.style.setProperty('--ry', `${(nx * max).toFixed(2)}deg`);
        el.style.setProperty('--rx', `${(-ny * max).toFixed(2)}deg`);
        el.style.setProperty('--gx', `${((nx + 1) * 50).toFixed(1)}%`);
        el.style.setProperty('--gy', `${((ny + 1) * 50).toFixed(1)}%`);
        el.classList.add('is-tilting');
      }
    };
    hero.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      last = e;
      if (!frame) frame = requestAnimationFrame(apply);
    });
    hero.addEventListener('pointerleave', () => {
      last = null;
      for (const { el } of tilters) {
        el.style.setProperty('--rx', '0deg');
        el.style.setProperty('--ry', '0deg');
        el.classList.remove('is-tilting');
      }
    });
  }

  // 6. Sakuga buttons that navigate: let the impact frame play, then scroll
  document.querySelectorAll('sakuga-button[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.querySelector(btn.dataset.goto);
      if (target) setTimeout(() => target.scrollIntoView({ behavior: 'smooth' }), 320);
    });
  });

  // 7. Contact form: the Sakuga button submits it; confirm with a check and a toast
  const form = document.querySelector('.contact-form');
  const sendBtn = document.getElementById('send-btn');
  const toast = document.getElementById('toast');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (sendBtn && sendBtn.done) sendBtn.done();
      if (toast && toast.show) toast.show('Message sent!');
      else alert('Message sent!');
      form.reset();
    });
  }
});
