/**
 * The only script on the page. Everything here is progressive enhancement: the
 * page is complete and readable without it.
 *
 *   1. A screenshot that fails to load is replaced by a labelled placeholder.
 *   2. "View full size" opens the screenshot in a native modal dialog.
 */

// ---- 1. screenshot fallback -------------------------------------------------

const markMissing = (figure: HTMLElement): void => {
  if (figure.classList.contains('is-missing')) return;
  figure.classList.add('is-missing');
  // Say so in words too, so a placeholder is never mistaken for the game.
  const note = document.querySelector<HTMLElement>('#screenshots-note');
  if (note) {
    note.textContent =
      'The game screenshots are missing from this build, so labelled placeholders are shown instead. ' +
      'Run `bun run shots` in the repository, then rebuild the site.';
  }
};

for (const figure of document.querySelectorAll<HTMLElement>('.shot')) {
  const image = figure.querySelector('img');
  if (!image) continue;
  image.addEventListener('error', () => markMissing(figure), { once: true });
  // An image that already failed before this script ran never fires `error`.
  if (image.complete && image.naturalWidth === 0) markMissing(figure);
}

// ---- 2. full-size view ------------------------------------------------------

const dialog = document.querySelector<HTMLDialogElement>('#lightbox');
const dialogImage = dialog?.querySelector<HTMLImageElement>('#lightbox-image');
const dialogTitle = dialog?.querySelector<HTMLElement>('#lightbox-title');
const closeButton = dialog?.querySelector<HTMLButtonElement>('#lightbox-close');

if (dialog && dialogImage && dialogTitle && closeButton) {
  for (const button of document.querySelectorAll<HTMLButtonElement>('.shot-zoom')) {
    button.addEventListener('click', () => {
      const figure = button.closest<HTMLElement>('.shot');
      const image = figure?.querySelector('img');
      const full = button.dataset.full;
      if (!figure || !image || !full) return;
      dialogImage.src = full;
      dialogImage.alt = image.alt;
      dialogTitle.textContent = figure.dataset.title ?? 'Screenshot';
      // showModal() handles focus trapping, Escape, and returning focus.
      dialog.showModal();
    });
  }

  closeButton.addEventListener('click', () => dialog.close());
  // A click on the dimmed backdrop lands on the dialog element itself.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}
