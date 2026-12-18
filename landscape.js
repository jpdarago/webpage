const landscape = (() => {
  const sky = document.querySelector(".sky");
  const orbit = sky.querySelector(".orbit");
  const sun = orbit.querySelector(".sun");
  const stars = document.querySelector("#stars");
  const terrain = document.querySelector("#terrain");
  const gl = terrain.getContext("webgl2", { antialias: true });
  let scene = 0,
    elapsed = 0,
    mobile,
    pointer = 0,
    target = 0;

  function drawStars() {
    const ctx = stars.getContext("2d");
    const { width, height } = stars;
    let seed = 521;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < (width * height) / 950; i++) {
      const x = rand() * width,
        y = rand() * height,
        r = rand() ** 5 * 1.1 + 0.32;
      ctx.fillStyle = "rgba(222,202,255," + (0.17 + rand() * 0.69) + ")";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      if (i % 75 === 0) {
        ctx.fillRect(x - 0.5, y - 5, 1, 10);
        ctx.fillRect(x - 4, y - 0.5, 8, 1);
      }
    }
    for (const [x, y, size] of [
      [0.55, 0.21, 0.075],
      [0.92, 0.3, 0.045],
      [0.46, 0.58, 0.04],
      [0.2, 0.16, 0.03],
    ]) {
      const a = x * width,
        b = y * height,
        len = size * width;
      const streak = ctx.createLinearGradient(a, b, a + len, b - len * 0.45);
      streak.addColorStop(0, "#e5c2ff");
      streak.addColorStop(1, "#b888ff00");
      ctx.fillStyle = streak;
      ctx.beginPath();
      ctx.moveTo(a, b);
      ctx.lineTo(a + len, b - len * 0.45);
      ctx.lineTo(a, b + 1.4);
      ctx.fill();
    }
  }

  // Draw the mesh back to front so nearer folds hide distant ones.
  function createMesh() {
    const program = gl.createProgram();
    function attach(type, source) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    attach(
      gl.VERTEX_SHADER,
      `#version 300 es
      in vec2 grid;
      uniform float t, scene, mobile, mouse;
      out vec2 uv;
      out float elevation;
      float bump(float x,float w){return exp(-x*x/(w*w));}
      void main(){
        float z=grid.y/144.;
        float x=(grid.x/180.-.5)*(1.+z*1.6)+.5;
        float u=x + .018*sin(9.*z+t)+mouse*z*.04+scene*.11;
        float v=z+.024*t;
        float ridge=.5+.25*sin(u*17.+t*.5)+.14*sin(34.*u+1.4)+.05*sin(70.*u);
        float detail=sin(53.*u+11.*v)*.009+sin(94.*u-31.*v)*.004;
        float hills=.21*bump(x-.74,.19)+.24*bump(x-1.,.135)+.105*bump(x,.15);
        float height=hills*(.5+ridge)*bump(z-.14,.19)+detail;
        height+=.11*sin(13.*u-10.*v+t*.4)*bump(z-.49,.24);
        height+=.043*sin(24.*u+14.*v)+.022*sin(44.*u-21.*v);
        height+=.045*sin(z*18.+u*6.+t);
        if(scene==1.) height=.09*sin(13.*u+11.*v)+.046*cos(32.*u-8.*v)+hills*.73;
        if(scene==2.) height=hills*.75+.09*cos(20.*length(vec2(u-.74,z-.21))-t*3.);
        height*=mix(.5,.82,smoothstep(.38,.68,x));
        float y=.742+z*z*.52-height;
        y+=.085*bump(x-.18,.32);
        y=mix(y,.815+(y-.68)*.62,mobile);
        gl_Position=vec4(x*2.-1.,1.-y*2.,0.,1.);
        elevation=height;
        uv=grid*vec2(1.-.5*mobile,.5);
      }`,
    );
    attach(
      gl.FRAGMENT_SHADER,
      `#version 300 es
      precision highp float;
      in vec2 uv;
      in float elevation;
      out vec4 color;
      void main(){
        vec2 d=abs(fract(uv-.5)-.5)/max(fwidth(uv),vec2(.001));
        float lines=min(d.x,d.y);
        float z=uv.y/72.;
        float light=clamp(.38+elevation*2.3-z*.32,.06,1.);
        vec3 wire=mix(vec3(.38,.15,1.),vec3(1.,.32,.91),light);
        float power=.84*exp(-lines*lines*2.7)+.23*exp(-lines*.65);
        float point=exp(-dot(d,d)*1.6);
        vec3 base=vec3(.032,.018,.093)+vec3(.17,.036,.29)*light*light;
        color=vec4(base+wire*power*light+point*vec3(.59,.57,1.)*light,1.);
      }`,
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const vertices = [];
    for (let z = 0; z < 144; z++) {
      for (let i = 0; i <= 180; i++) {
        const x = z % 2 ? 180 - i : i;
        vertices.push(x, z, x, z + 1);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.STATIC_DRAW);
    const attr = gl.getAttribLocation(program, "grid");
    gl.enableVertexAttribArray(attr);
    gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);
    const uniforms = ["t", "scene", "mobile", "mouse"].map((name) =>
      gl.getUniformLocation(program, name),
    );
    return () => {
      gl.clear(gl.COLOR_BUFFER_BIT);
      [elapsed, scene, mobile, pointer].forEach((value, i) => gl.uniform1f(uniforms[i], value));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, vertices.length / 2);
    };
  }
  let render;
  if (gl) {
    try {
      render = createMesh();
    } catch (error) {
      console.warn(error);
    }
  }
  function resize() {
    mobile = Number(innerWidth <= 740);
    const scale = Math.min(devicePixelRatio, 1.6, 2200 / sky.clientWidth);
    stars.width = terrain.width = sky.clientWidth * scale;
    stars.height = terrain.height = sky.clientHeight * scale;
    drawStars();
    if (render) {
      gl.viewport(0, 0, terrain.width, terrain.height);
      render();
    } else {
      const ctx = stars.getContext("2d");
      ctx.scale(stars.width / 1000, stars.height / 600);
      for (let i = 0; i < 85; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 600);
        for (let x = 0; x <= 1000; x += 4) {
          const y =
            435 + i * 2.7 + Math.sin(x * 0.012 + i * 0.065) * 32 + Math.sin(x * 0.019 - i * 0.03) * 20;
          ctx.lineTo(x, mobile ? 495 + (y - 420) * 0.6 : y);
        }
        ctx.lineTo(1000, 600);
        ctx.fillStyle = "#100922";
        ctx.fill();
        ctx.strokeStyle = "#944dff99";
        ctx.stroke();
      }
    }
  }
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", (e) => (target = e.clientX / innerWidth - 0.5));
  resize();
  let last = 0,
    frame;
  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (now - last < 32 || scrollY > sky.clientHeight) return;
    elapsed += Math.min(now - last, 80) * 0.00026;
    last = now;
    pointer += (target - pointer) * 0.05;
    render?.();
    stars.style.transform = "translateY(" + Math.sin(elapsed) * 5 + "px)";
    // The stripe mask is 25% taller than the disc. An 18.4% shift moves it one stripe.
    sun.style.setProperty("--scan", ((elapsed * 2.4) % 1) * 18.4 + "%");
    sun.style.setProperty("--rise", -2.4 * Math.sin(elapsed * 2) + "%");
    orbit.style.setProperty("--orbit-angle", elapsed * 36 - 21 + "deg");
  }
  return {
    play(enabled) {
      cancelAnimationFrame(frame);
      if (enabled) frame = requestAnimationFrame(tick);
    },
    change(index) {
      scene = index;
      sky.style.filter = "hue-rotate(" + [0, -75, 55][scene] + "deg)";
      render?.();
    },
  };
})();
