import './styles/base.css';
import './styles/sections.css';
import './styles/responsive.css';

/**
 * Progressive enhancements for the LUMENVALE site.
 * The page is fully readable without JavaScript; this module only adds the
 * sticky-header state, mobile navigation, scroll reveal, section highlighting
 * and the native-dialog screenshot lightbox.
 */

const doc = document.documentElement;

/* ── Header state on scroll ──────────────────────────────────────────────── */

const header = document.querySelector<HTMLElement>('[data-header]');

if (header) {
  const updateHeader = (): void => {
    header.classList.toggle('is-scrolled', window.scrollY > 8);
  };
  window.addEventListener('scroll', updateHeader, { passive: true });
  updateHeader();
}

/* ── Mobile navigation disclosure ────────────────────────────────────────── */

const navToggle = document.querySelector<HTMLButtonElement>('[data-nav-toggle]');
const nav = document.getElementById('primary-nav');
let navOpen = false;

function setNavOpen(open: boolean, returnFocus = false): void {
  if (!navToggle || !nav) return;
  navOpen = open;
  navToggle.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('is-open', open);
  if (returnFocus) navToggle.focus();
}

if (navToggle && nav) {
  navToggle.addEventListener('click', () => setNavOpen(!navOpen));

  nav.addEventListener('click', (event) => {
    const target = event.target;
    if (target instanceof Element && target.closest('a') && navOpen) setNavOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && navOpen) setNavOpen(false, true);
  });

  document.addEventListener('pointerdown', (event) => {
    if (!navOpen) return;
    const target = event.target;
    if (target instanceof Node && (nav.contains(target) || navToggle.contains(target))) return;
    setNavOpen(false);
  });

  window.addEventListener('resize', () => {
    if (navOpen && window.innerWidth > 1040) setNavOpen(false);
  });
}

/* ── Highlight the section currently in view ─────────────────────────────── */

interface NavSection {
  link: HTMLAnchorElement;
  section: HTMLElement;
}

const navSections: NavSection[] = [];

for (const link of document.querySelectorAll<HTMLAnchorElement>('.nav-list a[href^="#"]')) {
  const id = link.hash.slice(1);
  const section = id ? document.getElementById(id) : null;
  if (section) navSections.push({ link, section });
}

if (navSections.length > 0 && 'IntersectionObserver' in window) {
  const visibility = new Map<string, boolean>();
  const updateCurrent = (): void => {
    let active: string | null = null;
    for (const { section } of navSections) {
      if (visibility.get(section.id)) {
        active = section.id;
        break;
      }
    }
    for (const { link } of navSections) {
      if (active && link.hash === `#${active}`) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  };

  const spy = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) visibility.set(entry.target.id, entry.isIntersecting);
      updateCurrent();
    },
    { rootMargin: '-40% 0px -55% 0px', threshold: 0 },
  );

  for (const { section } of navSections) spy.observe(section);
}

/* ── Scroll reveal (skipped for reduced-motion users) ────────────────────── */

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const revealTargets = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));

if (!prefersReducedMotion && revealTargets.length > 0 && 'IntersectionObserver' in window) {
  doc.classList.add('reveal-ready');

  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    },
    { rootMargin: '0px 0px -6% 0px', threshold: 0.05 },
  );

  for (const target of revealTargets) revealObserver.observe(target);
}

/* ── Screenshot lightbox (native <dialog>, anchors fall back to raw PNGs) ── */

const lightbox = document.getElementById('lightbox');

if (lightbox instanceof HTMLDialogElement) {
  const lbImg = lightbox.querySelector<HTMLImageElement>('[data-lightbox-img]');
  const lbTitle = document.getElementById('lightbox-title');
  const lbCaption = lightbox.querySelector<HTMLElement>('[data-lightbox-caption]');
  const closeButton = lightbox.querySelector<HTMLButtonElement>('[data-lightbox-close]');
  let lastTrigger: HTMLElement | null = null;

  const closeLightbox = (): void => {
    if (lightbox.open) lightbox.close();
  };

  for (const trigger of document.querySelectorAll<HTMLAnchorElement>('a[data-lightbox]')) {
    trigger.addEventListener('click', (event) => {
      const img = trigger.querySelector<HTMLImageElement>('img');
      if (!img || !lbImg || typeof lightbox.showModal !== 'function') return;

      event.preventDefault();
      lastTrigger = trigger;
      lbImg.src = img.currentSrc || img.src;
      lbImg.alt = img.alt;
      if (lbTitle) lbTitle.textContent = trigger.dataset.title ?? 'Screenshot';
      if (lbCaption) lbCaption.textContent = trigger.dataset.caption ?? '';
      // Lock background scroll and compensate for the vanished scrollbar so
      // the page behind the dialog does not jump sideways.
      doc.style.setProperty('--scrollbar-w', `${window.innerWidth - doc.clientWidth}px`);
      lightbox.showModal();
      doc.classList.add('modal-open');
    });
  }

  closeButton?.addEventListener('click', closeLightbox);

  lightbox.addEventListener('click', (event) => {
    if (event.target === lightbox) closeLightbox();
  });

  lightbox.addEventListener('close', () => {
    doc.classList.remove('modal-open');
    lastTrigger?.focus();
    lastTrigger = null;
  });
}
