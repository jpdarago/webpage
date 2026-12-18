// tools/pack.py emits classic scripts that call window.loadInterest with packed buffers.
type Mesh = {
  POSITION: string;
  NORMAL: string;
  TEXCOORD_0: string;
  indices: string;
  texture: string;
};

const poses = {
  bjj: [0.15, 0.09, 0, 0.83],
  lifting: [0.48, 0.24, 0.25, 0.98],
  bass: [-0.2, 0.04, -0.46, 0.96],
} as const;
type Model = keyof typeof poses;

declare global {
  interface Window {
    loadInterest: (name: Model, mesh: Mesh) => void;
  }
}
export {};

const canvases = new Map<Model, HTMLCanvasElement>();
const animations = new Map<HTMLCanvasElement, (running: boolean) => void>();
const visible = new Set<HTMLCanvasElement>();
const pauseButton = document.querySelector<HTMLButtonElement>("#pause")!;

function updateAnimation(canvas: HTMLCanvasElement) {
  const enabled = pauseButton.getAttribute("aria-pressed") !== "true";
  animations.get(canvas)?.(enabled && visible.has(canvas));
}
new MutationObserver(() => visible.forEach(updateAnimation)).observe(pauseButton, {
  attributes: true,
  attributeFilter: ["aria-pressed"],
});

const observer = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      const canvas = entry.target.querySelector("canvas")!;
      if (entry.isIntersecting) visible.add(canvas);
      else visible.delete(canvas);
      updateAnimation(canvas);
      if (!entry.isIntersecting || canvas.dataset.started) continue;
      canvas.dataset.started = "true";
      const script = document.createElement("script");
      script.src = canvas.dataset.model + ".mesh.js";
      document.head.append(script);
    }
  },
  { rootMargin: "120px" },
);

for (const model of Object.keys(poses) as Model[]) {
  const canvas = document.querySelector<HTMLCanvasElement>(`[data-model="${model}"]`)!;
  canvases.set(model, canvas);
  observer.observe(canvas.parentElement!);
}

window.loadInterest = (model, mesh) => {
  const canvas = canvases.get(model)!;
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: true });
  if (!gl) return;
  render(canvas, gl, model, mesh).catch((error) => console.warn("Using poster for", model, error));
};

async function render(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, name: Model, mesh: Mesh) {
  const image = new Image();
  image.src = "data:image/webp;base64," + mesh.texture;
  await image.decode();
  const program = gl.createProgram()!;
  function shader(type: number, source: string) {
    const part = gl.createShader(type)!;
    gl.shaderSource(part, source);
    gl.compileShader(part);
    if (!gl.getShaderParameter(part, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(part) ?? "Shader compilation failed");
    gl.attachShader(program, part);
  }
  shader(
    gl.VERTEX_SHADER,
    `#version 300 es
    in vec3 position, normal;
    in vec2 texcoord;
    uniform vec2 scale;
    uniform vec3 angles;
    out vec2 uv;
    out vec3 n;
    void rotate(inout vec2 v, float a) {
      float c=cos(a), s=sin(a);
      v=mat2(c,s,-s,c)*v;
    }
    vec3 transform(vec3 v) {
      rotate(v.xz,angles.x);
      rotate(v.yz,angles.y);
      rotate(v.xy,angles.z);
      return v;
    }
    void main(){
      vec3 p=transform(position);
      gl_Position=vec4(p.xy*scale,-p.z*.5,1.);
      n=transform(normal);
      uv=texcoord;
    }`,
  );
  shader(
    gl.FRAGMENT_SHADER,
    `#version 300 es
    precision highp float;
    in vec3 n;
    in vec2 uv;
    uniform sampler2D albedo;
    out vec4 color;
    void main(){
      vec3 N=normalize(n);
      float key=max(0.,dot(N,normalize(vec3(-.5,.7,1.))));
      float rim=pow(1.-abs(N.z),2.);
      vec3 neon=mix(vec3(.48,.52,1.),vec3(1.,.31,.62),N.x*.5+.5);
      color=vec4(texture(albedo,uv).rgb*(.76+.65*key)+rim*neon*.68,1.);
    }`,
  );
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program) ?? "Program linking failed");
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  function buffer(target: number, data: string) {
    gl.bindBuffer(target, gl.createBuffer());
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    gl.bufferData(target, bytes, gl.STATIC_DRAW);
    return bytes.length;
  }
  for (const [attr, data, size] of [
    ["position", mesh.POSITION, 3],
    ["normal", mesh.NORMAL, 3],
    ["texcoord", mesh.TEXCOORD_0, 2],
  ] as const) {
    buffer(gl.ARRAY_BUFFER, data);
    const index = gl.getAttribLocation(program, attr);
    gl.enableVertexAttribArray(index);
    gl.vertexAttribPointer(index, size, gl.SHORT, true, 0, 0);
  }
  const count = buffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indices) / 2;
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.generateMipmap(gl.TEXTURE_2D);
  const angles = gl.getUniformLocation(program, "angles");
  const scale = gl.getUniformLocation(program, "scale");
  const [initial, pitch, tilt, zoom] = poses[name];
  let yaw: number = initial;
  let drag: number | undefined;
  let frame = 0,
    last = 0;
  function draw() {
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3f(angles, yaw, pitch, tilt);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
  }
  new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio, 2);
    canvas.width = canvas.clientWidth * ratio;
    canvas.height = canvas.clientHeight * ratio;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(scale, (zoom * canvas.height) / canvas.width, zoom);
    draw();
  }).observe(canvas.parentElement!);

  function animate(now: number) {
    frame = requestAnimationFrame(animate);
    if (now - last < 33) return;
    last = now;
    yaw = initial + 0.32 * Math.sin(now * 0.00065);
    draw();
  }
  function turn(delta: number) {
    animations.delete(canvas);
    cancelAnimationFrame(frame);
    yaw += delta;
    draw();
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = e.clientX;
    turn(0);
  };
  canvas.onpointermove = (e) => {
    if (drag === undefined) return;
    turn((e.clientX - drag) * 0.015);
    drag = e.clientX;
  };
  canvas.onlostpointercapture = () => {
    drag = undefined;
  };
  canvas.onkeydown = (e) => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    turn(e.key === "ArrowLeft" ? -0.25 : 0.25);
  };
  const poster = canvas.previousElementSibling as HTMLImageElement;
  canvas.addEventListener("webglcontextlost", () => {
    cancelAnimationFrame(frame);
    animations.delete(canvas);
    poster.hidden = false;
    canvas.hidden = true;
  });
  document.querySelector<HTMLElement>("#rotate-help")!.hidden = false;
  canvas.setAttribute("aria-describedby", "rotate-help");
  canvas.tabIndex = 0;
  canvas.hidden = false;
  poster.hidden = true;
  animations.set(canvas, (running) => {
    cancelAnimationFrame(frame);
    if (running) frame = requestAnimationFrame(animate);
  });
  updateAnimation(canvas);
}
