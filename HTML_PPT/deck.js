(() => {
  "use strict";

  const data = JSON.parse(document.getElementById("deck-data").textContent);
  const components = window.JournalComponents;
  const sections = [...document.querySelectorAll(".reveal .slides > section")];
  for (const [index, section] of sections.entries()) {
    window.renderJournalSlide(section, data[section.dataset.slide] ?? {});
    const previous = section.querySelector('[data-nav="prev"]');
    const next = section.querySelector('[data-nav="next"]');
    const count = section.querySelector("[data-slide-number]");
    if (previous) previous.disabled = index === 0;
    if (next) next.disabled = index === sections.length - 1;
    if (count) {
      count.textContent = String(index + 1).padStart(2, "0") + " / " + String(sections.length).padStart(2, "0");
    }
  }

  document.querySelector(".reveal").addEventListener("click", event => {
    const detailed = event.target.closest("button[data-result-open]");
    if (detailed) {
      const slide = detailed.closest("section[data-slide]");
      const dialog = [...slide.querySelectorAll("dialog[data-result-notes]")]
        .find(node => node.dataset.resultNotes === detailed.dataset.resultOpen);
      dialog?.showModal();
      return;
    }
    const button = event.target.closest("button[data-nav]");
    if (!button || button.disabled) return;
    if (button.dataset.nav === "prev") Reveal.prev();
    else Reveal.next();
  });

  Reveal.on("slidechanged", event => {
    event.previousSlide?.querySelector("[data-lhb-figure]")?.dispatchEvent(new Event("lhb-reset"));
    components.closeDialog();
    document.querySelectorAll("dialog.jc-result-notes[open]").forEach(dialog => dialog.close());
  });
  const reveal = document.querySelector(".reveal");
  const portrait = matchMedia("(pointer: coarse) and (orientation: portrait)");
  const landscapeSize = { width: 1280, height: 720 };
  const portraitSize = { width: 600, height: 1040 };

  function updateFigureLayout() {
    const usePortrait = portrait.matches && Boolean(Reveal.getCurrentSlide()?.querySelector("[data-lhb-figure]"));
    if (reveal.hasAttribute("data-lhb-portrait") === usePortrait) return;
    reveal.toggleAttribute("data-lhb-portrait", usePortrait);
    Reveal.configure(usePortrait ? portraitSize : landscapeSize);
  }

  Reveal.on("ready", updateFigureLayout);
  Reveal.on("slidechanged", updateFigureLayout);
  portrait.addEventListener("change", updateFigureLayout);
  Reveal.initialize({
    ...landscapeSize,
    margin: 0,
    minScale: 0.1,
    maxScale: 3,
    center: false,
    controls: false,
    scrollActivationWidth: null,
    progress: true,
    hash: true,
    transition: matchMedia("(prefers-reduced-motion: reduce)").matches ? "none" : "fade",
    keyboardCondition: event => {
      const figureOpen = document.querySelector(".reveal section.present .lf-detail:not([hidden])");
      if (figureOpen && (
        ["ArrowLeft", "ArrowRight", "Escape"].includes(event.key) ||
        (event.target instanceof Element && event.target.closest(".lf-script, .lf-zoomed"))
      )) return false;
      if (components.dialogIsOpen() || document.querySelector("dialog.jc-result-notes[open]")) return false;
      return !(
        (event.key === "Enter" || event.key === " ") &&
        event.target instanceof Element &&
        event.target.closest("button, a, summary")
      );
    },
  });
})();
