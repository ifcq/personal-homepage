(() => {
  "use strict";

  const button = document.getElementById("presentation-fullscreen");
  const label = button.querySelector("[data-fullscreen-label]");
  const status = document.getElementById("presentation-fullscreen-status");
  let hideStatus;

  function update() {
    const fullscreen = Boolean(document.fullscreenElement);
    button.setAttribute("aria-pressed", String(fullscreen));
    label.textContent = fullscreen ? "退出全屏" : "全屏";
    if (window.Reveal?.isReady()) Reveal.layout();
  }

  function showStatus() {
    status.textContent = "当前浏览器或页面容器没有开放全屏。请在 Android Chrome 中直接打开幻灯片网址。";
    status.hidden = false;
    clearTimeout(hideStatus);
    hideStatus = setTimeout(() => { status.hidden = true; }, 7000);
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
