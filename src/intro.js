(() => {
  "use strict";

  const dialog = document.getElementById("intro-dialog");
  if (!dialog || typeof dialog.showModal !== "function") return;

  const body = dialog.querySelector(".intro-body");
  const openers = Array.from(document.querySelectorAll("[data-intro-open]"));
  let opener = null;
  let savedScroll = 0;
  let active = false;

  function focusableItems() {
    return Array.from(dialog.querySelectorAll("button, a[href], [tabindex]:not([tabindex='-1'])"))
      .filter((item) => !item.hasAttribute("disabled") && item.getClientRects().length > 0);
  }

  function openDialog(event) {
    if (dialog.open) return;
    opener = event && event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    savedScroll = window.scrollY;
    dialog.showModal();
    active = true;
    document.documentElement.classList.add("intro-open");
    if (body) {
      body.scrollTop = 0;
      body.focus({ preventScroll: true });
    }
  }

  function closeDialog() {
    if (!dialog.open) return;
    dialog.close();
    restorePage();
  }

  function restorePage() {
    if (!active) return;
    active = false;
    document.documentElement.classList.remove("intro-open");
    const trigger = opener;
    opener = null;
    if (trigger && trigger.isConnected) trigger.focus({ preventScroll: true });
    window.scrollTo(0, savedScroll);
  }

  openers.forEach((trigger) => trigger.addEventListener("click", openDialog));

  dialog.querySelectorAll("[data-intro-close]").forEach((button) => {
    button.addEventListener("click", closeDialog);
  });

  // A click that lands on the dialog element itself is on the backdrop: the panel is fully covered by its children.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeDialog();
  });

  // Esc fires "cancel"; handle it ourselves so the scroll lock and focus return run through one close path.
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeDialog();
  });

  // The native top layer traps focus in current browsers; keep the loop explicit for older engines too.
  dialog.addEventListener("keydown", (event) => {
    if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;
    const items = focusableItems();
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !dialog.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  });

  // Covers browser-initiated closes too (for example a future form[method=dialog]).
  dialog.addEventListener("close", restorePage);
})();
