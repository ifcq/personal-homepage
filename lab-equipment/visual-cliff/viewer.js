const stage = document.querySelector("#model-stage");
const poster = stage.querySelector(".model-poster");
const message = document.querySelector("#model-message");
const resetButton = document.querySelector("#reset-view");
const modes = document.querySelector("#model-modes");
const parts = document.querySelector("#model-parts");

function showPoster(text) {
  message.textContent = text;
  message.hidden = false;
  poster.hidden = false;
  resetButton.disabled = true;
  modes.disabled = true;
  parts.disabled = true;
}

async function startViewer() {
  showPoster("正在加载 3D 模型…");

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2", { antialias: true, alpha: false });
  if (!context) {
    showPoster("此浏览器无法启动 WebGL 2，当前显示总装效果图。");
    return;
  }

  const {
    AgXToneMapping, Box3, Color, DirectionalLight, GLTFLoader, HemisphereLight, OrbitControls,
    OrthographicCamera, PMREMGenerator, RoomEnvironment, Scene, Sphere, Vector3, WebGLRenderer,
  } = await import("./three-0.188.0.js");

  const { scene: model } = await new GLTFLoader().loadAsync(
    new URL("./visual-cliff-v7.glb", import.meta.url).href,
  );
  const modeButtons = [...modes.querySelectorAll("button")];
  const components = [...parts.querySelectorAll("input")].map((input) => ({
    input,
    group: model.getObjectByName(input.value)?.parent,
  }));
  // These three V7 panels are hidden in the original Blender cutaway.
  const cutawayPanels = ["W01_2", "W02_1", "Q02_2"].map((name) => model.getObjectByName(name));
  if (components.some(({ group }) => !group) || cutawayPanels.some((panel) => !panel)) {
    throw new Error("The V7 model is missing components.");
  }

  // The printed patterns sit 0.02 mm off the panels in Blender.
  // Bias their WebGL depth so the two surfaces render cleanly at grazing angles.
  model.traverse((object) => {
    if (object.isMesh && object.material.name.startsWith("UV ")) {
      object.material.polygonOffset = true;
      object.material.polygonOffsetFactor = -1;
      object.material.polygonOffsetUnits = -4;
    }
  });

  const renderer = new WebGLRenderer({ canvas, context });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = AgXToneMapping;
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "视觉悬崖装置交互式模型");
  canvas.setAttribute("aria-describedby", "model-help");
  canvas.hidden = true;
  stage.prepend(canvas);

  const scene = new Scene();
  scene.background = new Color("#26313f");
  const environment = new RoomEnvironment();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(environment).texture;
  scene.environmentIntensity = 0.65;
  environment.dispose();
  pmrem.dispose();

  scene.add(model, new HemisphereLight(0xeaf3ff, 0x465a71, 1.25));
  const key = new DirectionalLight(0xfff2e2, 1.35);
  key.position.set(1.3, 2, 0.9);
  scene.add(key);

  const bounds = new Box3().setFromObject(model).getBoundingSphere(new Sphere());
  const camera = new OrthographicCamera(-1, 1, 1, -1, bounds.radius * 2.9, bounds.radius * 5.1);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minZoom = 0.75;
  controls.maxZoom = 4;

  const keyboardControls = new Map([
    ["ArrowLeft", () => controls.rotateLeft(Math.PI / 18)],
    ["ArrowRight", () => controls.rotateLeft(-Math.PI / 18)],
    ["ArrowUp", () => controls.rotateUp(Math.PI / 18)],
    ["ArrowDown", () => controls.rotateUp(-Math.PI / 18)],
    ["+", () => controls.dollyIn(0.9)],
    ["=", () => controls.dollyIn(0.9)],
    ["-", () => controls.dollyOut(0.9)],
  ]);
  canvas.addEventListener("keydown", (event) => {
    const action = keyboardControls.get(event.key);
    if (!action || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    action();
  });

  let framePending = false;
  function render() {
    if (framePending) return;
    framePending = true;
    requestAnimationFrame(() => {
      framePending = false;
      renderer.render(scene, camera);
    });
  }

  let view = "assembled";
  function resetView() {
    const offset = view === "cutaway" ? new Vector3(1.2, 1.02, 1.55) : new Vector3(1.15, 1.55, 1.55);
    controls.target.copy(bounds.center);
    camera.position.copy(bounds.center).add(offset.setLength(bounds.radius * 4));
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    controls.update();
    render();
  }

  function updateVisibility() {
    for (const { input, group } of components) {
      group.visible = input.checked;
    }
    for (const panel of cutawayPanels) {
      panel.visible = view !== "cutaway";
    }
    const allComponents = components.every(({ input }) => input.checked);
    for (const button of modeButtons) {
      button.setAttribute("aria-pressed", String(allComponents && view === button.dataset.view));
    }
    render();
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = stage;
    if (!width || !height) return;
    const aspect = width / height;
    const halfHeight = bounds.radius * 1.10 / Math.min(aspect, 1);
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    render();
  }

  function revealViewer() {
    message.hidden = true;
    poster.hidden = true;
    canvas.hidden = false;
    resetButton.disabled = false;
    modes.disabled = false;
    parts.disabled = false;
    resize();
  }

  controls.addEventListener("change", render);
  parts.addEventListener("change", updateVisibility);
  resetButton.addEventListener("click", resetView);
  for (const button of modeButtons) {
    button.addEventListener("click", () => {
      view = button.dataset.view;
      for (const { input } of components) {
        input.checked = true;
      }
      updateVisibility();
      resetView();
    });
  }

  canvas.addEventListener("webglcontextlost", () => {
    canvas.hidden = true;
    showPoster("3D 渲染已中断，当前显示总装效果图。");
  });
  canvas.addEventListener("webglcontextrestored", revealViewer);
  new ResizeObserver(resize).observe(stage);
  resetView();
  updateVisibility();
  revealViewer();
}

startViewer().catch((error) => {
  console.error("Visual Cliff viewer failed to load.", error);
  stage.querySelector("canvas")?.remove();
  showPoster("3D 模型加载失败，当前显示总装效果图。");
});
