(() => {
  "use strict";

  const button = document.getElementById("presentation-fullscreen");
  const icon = button.querySelector("[aria-hidden]");
  const status = document.getElementById("presentation-fullscreen-status");
  let hideStatus;

  function update() {
    const fullscreen = Boolean(document.fullscreenElement);
    const label = fullscreen ? "退出全屏" : "全屏";
    button.setAttribute("aria-pressed", String(fullscreen));
    button.setAttribute("aria-label", label);
    button.title = label;
    icon.textContent = fullscreen ? "×" : "⛶";
    if (window.Reveal?.isReady()) Reveal.layout();
  }

  function showStatus() {
    status.textContent = "当前容器未开放全屏。请用浏览器直接打开幻灯片网址。";
    status.hidden = false;
    clearTimeout(hideStatus);
    hideStatus = setTimeout(() => { status.hidden = true; }, 6000);
  }

  button.addEventListener("click", async () => {
    status.hidden = true;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (document.fullscreenEnabled && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else {
        showStatus();
      }
    } catch {
      showStatus();
    }
  });
  document.addEventListener("fullscreenchange", update);
  update();
})();
