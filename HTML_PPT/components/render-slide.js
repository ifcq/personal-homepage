(() => {
  "use strict";

  const kinds = {
    paper: ["papers", "paperV01"],
    figure: ["figures", "figV01"],
    person: ["people", "person"],
  };
  const selector = Object.keys(kinds).map(kind => "[data-" + kind + "]").join(",");

  function renderSlide(root, data, { editor = false, asset = path => path } = {}) {
    for (const host of root.querySelectorAll("[data-lhb-figure]")) {
      if (!data.lhbFigure) throw new Error("缺少图版组件数据 lhbFigure");
      window.renderLHBFigure(host, data.lhbFigure, asset);
    }

    // A fixed local animation. Keep the saved page fragment editable.
    for (const host of root.querySelectorAll("[data-lhb-result-one]")) {
      const frame = document.createElement("iframe");
      frame.title = "慢性应激下的 LHb 转录重塑";
      frame.style.cssText = "width:100%;height:100%;border:0;display:block;max-width:none;max-height:none";
      frame.src = "assets/LHb-Result1-Light.html#slide";
      host.replaceChildren(frame);
    }

    for (const slot of root.querySelectorAll(selector)) {
      const kind = Object.keys(kinds).find(name => slot.hasAttribute("data-" + name));
      const [collection, render] = kinds[kind];
      const key = slot.dataset[kind];
      const entry = data[collection]?.[key];
      if (!entry) throw new Error("缺少组件数据 " + key);
      const node = window.JournalComponents[render](entry, { asset, papers: data.papers });
      if (slot.hasAttribute("style")) node.style.cssText += ";" + slot.getAttribute("style");
      if (editor) {
        node.dataset.editorComponent = key;
        node.dataset.editorKind = kind;
      }
      slot.replaceWith(node);
    }

    for (const image of root.querySelectorAll("img[src]")) {
      const original = image.getAttribute("src");
      const resolved = asset(original);
      if (resolved !== original) image.src = resolved;
      if (image.hasAttribute("data-publication-image")) {
        const anchor = image.closest(".lhb-media");
        const broken = () => {
          anchor?.classList.add("lhb-media-error");
          if (anchor?.dataset.sourcePage) anchor.href = anchor.dataset.sourcePage;
        };
        image.addEventListener("error", broken, { once: true });
        if (image.complete && !image.naturalWidth) broken();
      }
      if (!editor && image.hasAttribute("data-optional-portrait")) {
        const remove = () => image.remove();
        image.addEventListener("error", remove, { once: true });
        if (image.complete && !image.naturalWidth) remove();
      }
    }

    return root;
  }

  // Let arrow keys keep navigating Reveal after a click inside the animation.
  window.addEventListener("message", event => {
    if (event.data?.type !== "lhb-navigate") return;
    const frame = document.querySelector(".reveal section.present [data-lhb-result-one] iframe");
    if (!frame || frame.contentWindow !== event.source) return;
    if (event.data.direction === "prev") window.Reveal.prev();
    if (event.data.direction === "next") window.Reveal.next();
  });

  window.renderJournalSlide = renderSlide;
})();
