/**
 * Phone header (Base.astro, under the NARROW width). The nav moves into a
 * side drawer behind a menu button, and the header search hides behind a
 * search button. The drawer is a modal <dialog>: the browser traps focus in
 * it and Escape closes it; a click on the backdrop closes it too, and focus
 * goes back to the menu button. The search button shows the same search box
 * as on desktop (lib/search.ts runs it), below the bar; Escape on an empty
 * box closes it again.
 */

/** Keep in step with the max-width in Base.astro's styles. */
const NARROW = '(max-width: 860px)';

export function initMenu() {
  const narrow = matchMedia(NARROW);

  const menu = document.querySelector<HTMLDialogElement>('[data-menu]');
  const menuBtn = document.querySelector<HTMLButtonElement>('[data-menu-toggle]');
  if (menu && menuBtn) {
    menuBtn.addEventListener('click', () => {
      menu.showModal();
      menuBtn.setAttribute('aria-expanded', 'true');
    });
    menu.addEventListener('close', () => {
      menuBtn.setAttribute('aria-expanded', 'false');
      menuBtn.focus();
    });
    menu.querySelector('[data-menu-close]')?.addEventListener('click', () => menu.close());
    // The drawer's content fills the dialog, so a click on the dialog itself is on the backdrop.
    menu.addEventListener('click', (e) => {
      if (e.target === menu) menu.close();
    });
    narrow.addEventListener('change', (e) => {
      if (!e.matches && menu.open) menu.close();
    });
  }

  const box = document.querySelector<HTMLElement>('[data-search]');
  const searchBtn = document.querySelector<HTMLButtonElement>('[data-search-toggle]');
  if (box && searchBtn) {
    const input = box.querySelector<HTMLInputElement>('input')!;
    const list = box.querySelector<HTMLElement>('[data-results]')!;
    const isOpen = () => box.hasAttribute('data-open');
    const setOpen = (on: boolean, refocus = false) => {
      box.toggleAttribute('data-open', on);
      searchBtn.setAttribute('aria-expanded', String(on));
      if (on) input.focus();
      else if (refocus) searchBtn.focus();
    };
    searchBtn.addEventListener('click', () => setOpen(!isOpen(), true));
    // Before search.ts sees it: Escape on an empty box with no results closes the box.
    box.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && isOpen() && list.hidden && !input.value) {
          e.stopPropagation();
          setOpen(false, true);
        }
      },
      true,
    );
    document.addEventListener('click', (e) => {
      const t = e.target as Node;
      if (isOpen() && !box.contains(t) && !searchBtn.contains(t)) setOpen(false);
    });
    // "/" opens the box on a phone (search.ts focuses the input, which is hidden there).
    document.addEventListener('keydown', (e) => {
      const t = e.target as HTMLElement;
      if (e.key === '/' && narrow.matches && !isOpen() && !e.metaKey && !e.ctrlKey && !t.closest('input, textarea, select, [contenteditable]')) setOpen(true);
    });
    narrow.addEventListener('change', (e) => {
      if (!e.matches && isOpen()) setOpen(false);
    });
  }
}
