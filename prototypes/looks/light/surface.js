// 桌面：整扇窗口是一张高度图，显卡按光的方向一次算好亮面、侧面和影子。
// 界面仍是普通的网页元素，只要带 data-z 并在样式里写高度 --z，就真的有厚度：
//   --z 大于 0 凸起来，小于 0 凹下去，单位是像素，相对于它所在的那一层；--top 是顶面颜色。
//   元素上挂了 relief(pen, z) 的自己画，pen.box 画一块，pen.poly 画一个凸多边形。
// 看的角度是从上往下略微靠前：高 h 的东西，顶面往上移 h，露出 h 高的正面。

const LOW = 48; // 高度存进一个字节，最低 -48
export const HIGH = 200; // 最高 200，再高就存不下了

const SHAPES = `#version 300 es
in vec3 p; in vec3 c; uniform vec2 size; flat out vec4 v;
void main() {
  v = vec4(c, (p.z + ${LOW}.) / 255.);
  gl_Position = vec4(p.xy / size * 2. - 1., 0, 1);
}`;
const COPY = `#version 300 es
precision highp float; flat in vec4 v; out vec4 o; void main() { o = v; }`;
const FULL = `#version 300 es
in vec3 p; void main() { gl_Position = vec4(p.xy, 0, 1); }`;
const TILE = 32;
/*
 * 打光，每个像素做四件事（长度都是设备像素，s 是一个样式像素等于几个设备像素）：
 * 1. 沿视线从附近最高的地方往下找第一个碰到的面：碰到顶是顶面，碰到腰是正面。
 * 2. 定光从哪来：白天平行（dir 是影子方向，k 是影长），夜里从台灯散开，离灯越近、越高越亮。
 * 3. 太阳不是一个点：朝十二个略微不同的方向各走一趟（reach），被更高的东西挡住就是影子，越远边越软。
 * 4. 修饰：正面吃桌面反上来的光；贴着高东西的地方压暗；顶面朝光的边提亮、背光的边压暗，任何时候边界都清楚；
 *    白天有窗户投下来的一片光（两侧是墙的影子，中间一道窗框）；夜里纯白的顶面自己带光，大数字在哪都看得清。
 * tiles 每格记着附近最高的东西，r 挡视线、g 挡光，空地因此不用找。
 */
const LIGHT = `#version 300 es
precision highp float;
#define TILE ${TILE}.
uniform sampler2D scene, tiles;
uniform vec2 size, dir, lamp;
uniform vec3 lit, shade;
uniform float s, k, night;
out vec4 o;
vec4 at(vec2 g) { return texelFetch(scene, ivec2(clamp(g, vec2(0), size - 1.)), 0); }
float z(vec2 g) { return (at(g).a * 255. - ${LOW}.) * s; }
float tile(vec2 g, int i) {
  ivec2 at = ivec2(clamp(g, vec2(0), size - 1.) / (TILE * s));
  return texelFetch(tiles, at, 0)[i] * 255. * s;
}
float rand(vec2 v) { return fract(52.9829189 * fract(dot(v, vec2(.06711056, .00583715)))); }
float reach(vec3 q, vec2 toward, float rise, float roof) {
  float t = 1.;
  for (int i = 0; i < 150; i++) {
    float h = q.z + t * rise;
    if (h > roof) break;
    if (z(q.xy + toward * t) > h + .6) return 0.;
    t += 1. + t * .01;
  }
  return 1.;
}
void main() {
  vec2 px = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  float h = ceil(tile(px, 0));
  for (int i = 0; i < 460; i++) {
    if (z(px + vec2(0, h)) >= h || h <= -${LOW}. * s) break;
    h -= 1.;
  }
  vec2 g = px + vec2(0, h);
  vec4 m = at(g);
  float roof = z(g);
  bool side = roof - h >= 1.;
  vec2 toward = -dir;
  float rise = 1. / k, near = 1.;
  if (night > .5) {
    vec2 d = lamp - g;
    float far = length(d) + 1.;
    toward = d / far;
    rise = max(.42, (230. * s - h) / far);
    near = min(.74, (1. + h / (160. * s)) / (1. + pow(far / (430. * s), 2.)));
  }
  float n = rand(gl_FragCoord.xy), open = 0.;
  vec2 across = vec2(-toward.y, toward.x);
  float cover = tile(g, 1);
  for (int i = 0; i < 12; i++) {
    float a = (float(i) + n) / 12. - .5;
    float b = fract(float(i) * .618) - .5;
    open += reach(vec3(g, h), normalize(toward + across * a * .07), rise * (1. + b * .12), cover);
  }
  open /= 12.;
  float facing = side ? clamp(toward.y, 0., 1.) * .9 : 1.;
  float contact = 1.;
  if (!side) {
    for (int i = 0; i < 8; i++) {
      float a = float(i) * .7854 + n;
      vec2 e = vec2(cos(a), sin(a));
      contact -= clamp((z(g + e * 3. * s) - roof) / (9. * s), 0., 1.) * .035;
      contact -= clamp((z(g + e * 8. * s) - roof) / (30. * s), 0., 1.) * .03;
    }
    for (int i = 0; i < 4; i++) {
      vec2 e = vec2(i == 0 ? 1 : i == 1 ? -1 : 0, i == 2 ? 1 : i == 3 ? -1 : 0);
      if (z(g + e) < roof - .9 * s) contact += dot(e, toward) > 0. ? .05 * open : -.1;
    }
  } else {
    contact = mix(1., 1.1, clamp((roof - h) / (60. * s), 0., 1.));
    if (z(px + vec2(0, h - 1.)) < h - 1.) contact = .86;
  }
  float pane = 1.;
  if (night < .5) {
    vec2 c = g / size - .5;
    float lean = dir.x / max(.45, abs(dir.y));
    float u = abs(c.x * size.x / s - c.y * size.y / s * lean);
    float half_ = size.x / s * .47;
    pane = .8 + .2 * smoothstep(4., 30., u) * (1. - smoothstep(half_ - 50., half_ + 50., u));
  }
  vec3 dim = side ? mix(shade, vec3(1), night > .5 ? .04 : .3) * vec3(.97, .96, .95) : shade;
  vec3 light = dim + (lit - dim) * open * facing * near * (night > .5 ? 1. : pane);
  if (night > .5) {
    light += lit * .16 * near;
    float white = min(m.r, min(m.g, m.b));
    if (!side && white > .975) light = max(light, mix(vec3(.5, .49, .47), vec3(.96, .91, .82), step(.995, white)));
  }
  vec3 c = m.rgb * light * contact * (1. + (n - .5) * .012);
  o = vec4(c, 1);
}`;

// 没刷颜色的面。夜里压暗，灯开亮，刷了颜色的东西才跳得出来
const PLAIN = [0.965, 0.966, 0.966];
const PLAIN_NIGHT = [0.6, 0.6, 0.63];

/** 在 canvas 上打光；root 里带 data-z 的元素就是桌上的东西 */
export function createSurface(canvas, root) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    preserveDrawingBuffer: true, // 只重画变了的一块
    powerPreference: 'low-power',
  });
  if (!gl) return { draw() {}, setLight() {} }; // 没有显卡时只剩平的界面，仍然能用
  const program = (vertex, fragment) => {
    const it = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(it, shader);
    }
    gl.bindAttribLocation(it, 0, 'p');
    gl.bindAttribLocation(it, 1, 'c');
    gl.linkProgram(it);
    if (!gl.getProgramParameter(it, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(gl.getProgramInfoLog(it) || '着色器没有编译成功');
    const names = {};
    return { it, at: (name) => (names[name] ??= gl.getUniformLocation(it, name)) };
  };

  let shapes, light, frame, texture, buffer;
  let [width, height, scale] = [0, 0, 1];
  function setup() {
    shapes = program(SHAPES, COPY);
    light = program(FULL, LIGHT);
    buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.enableVertexAttribArray(0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
    frame = gl.createFramebuffer();
    const nearest = (unit) => {
      gl.activeTexture(unit);
      const it = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, it);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      return it;
    };
    nearest(gl.TEXTURE1);
    texture = nearest(gl.TEXTURE0);
    gl.enable(gl.SCISSOR_TEST);
    width = 0;
  }
  function resize() {
    scale = devicePixelRatio || 1;
    width = Math.round(innerWidth * scale);
    height = Math.round(innerHeight * scale);
    canvas.width = width;
    canvas.height = height;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  }

  // ---------- 桌上有什么 ----------
  let points = [];
  let cols = 0;
  let tall = new Uint8Array();
  let plain = PLAIN;
  let lamp = [0, 0];
  const colors = new Map();
  const colorOf = (text) => {
    if (!colors.has(text)) {
      const [r, g, b, a = 1] =
        text[0] === '#'
          ? [1, 3, 5].map((i) => parseInt(text.slice(i, i + 2), 16))
          : (text.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0]);
      colors.set(text, a ? [r / 255, g / 255, b / 255] : null);
    }
    return colors.get(text);
  };
  /** 一块东西挡得到视线和光的那些格子，记下它有多高；别处打光时就不用找 */
  const mark = (x0, y0, x1, y1, z, channel) => {
    const rows = tall.length / cols / 2;
    for (let r = Math.max(0, Math.floor(y0 / TILE)); r < rows && r * TILE <= y1; r++)
      for (let c = Math.max(0, Math.floor(x0 / TILE)); c < cols && c * TILE <= x1; c++) {
        const i = (r * cols + c) * 2 + channel;
        tall[i] = Math.max(tall[i], Math.ceil(z));
      }
  };
  const poly = (corners, height, color) => {
    const z = Math.min(height, HIGH);
    if (z > 0) {
      const xs = corners.map((c) => c[0]);
      const ys = corners.map((c) => c[1]);
      const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      mark(x0, y0 - z - 2, x1, y1, z, 0);
      const ends = sun.night
        ? [
            [x0, y0],
            [x1, y0],
            [x0, y1],
            [x1, y1],
          ].map(([x, y]) => {
            const far = Math.hypot(x - lamp[0], y - lamp[1]) + 1;
            return [x + ((x - lamp[0]) / far) * z * 2.6, y + ((y - lamp[1]) / far) * z * 2.6];
          })
        : [
            [x0 + sun.dir[0] * z * sun.k * 1.1, y0 + sun.dir[1] * z * sun.k * 1.1],
            [x1 + sun.dir[0] * z * sun.k * 1.1, y1 + sun.dir[1] * z * sun.k * 1.1],
          ];
      const soft = 2 + z * 0.15;
      mark(
        Math.min(x0, ...ends.map((c) => c[0])) - soft,
        Math.min(y0, ...ends.map((c) => c[1])) - soft,
        Math.max(x1, ...ends.map((c) => c[0])) + soft,
        Math.max(y1, ...ends.map((c) => c[1])) + soft,
        z,
        1,
      );
    }
    for (let i = 2; i < corners.length; i++)
      for (const [x, y] of [corners[0], corners[i - 1], corners[i]])
        points.push(x, y, z, ...(color ?? plain));
  };
  const rect = (x, y, w, d, z, color) =>
    w > 0 &&
    d > 0 &&
    poly(
      [
        [x, y],
        [x + w, y],
        [x + w, y + d],
        [x, y + d],
      ],
      z,
      color,
    );

  function collect() {
    points = [];
    const pole = root.querySelector('[data-pole]')?.getBoundingClientRect();
    const [px, py] = pole
      ? [pole.left + pole.width / 2, pole.top + pole.height / 2]
      : [innerWidth * 0.45, innerHeight * 0.45];
    lamp = [px - sun.dir[0] * 330, py - sun.dir[1] * 330];
    cols = Math.ceil(innerWidth / TILE);
    tall = new Uint8Array(cols * Math.ceil(innerHeight / TILE) * 2).fill(1); // 至少有桌面自己，坑里才有影子
    const level = new Map([[root, 0]]); // 每个元素自己在多高
    const clips = new Map();
    const clipOf = (el) => {
      const box = el.parentElement.closest('[data-clip]');
      if (box && !clips.has(box)) clips.set(box, box.getBoundingClientRect());
      return box && clips.get(box);
    };
    for (const el of root.querySelectorAll('[data-z]')) {
      const style = getComputedStyle(el);
      const z = Number(style.getPropertyValue('--z'));
      const base = level.get(el.parentElement.closest('[data-z]') ?? root) ?? 0;
      const box = el.getBoundingClientRect();
      const clip = clipOf(el);
      level.set(el, el.relief ? base : base + z);
      const color = colorOf(style.getPropertyValue('--top'));
      let { left, top: up, right, bottom } = box;
      if (clip) {
        left = Math.max(left, clip.left);
        up = Math.max(up, clip.top);
        right = Math.min(right, clip.right);
        bottom = Math.min(bottom, clip.bottom);
      }
      if (right <= left || bottom <= up) continue;
      if (el.relief) {
        const pen = {
          w: box.width,
          h: box.height,
          color,
          box: (x, y, w, d, high, c) =>
            rect(
              box.left + x,
              box.top + y + base,
              w,
              d,
              base + high,
              typeof c === 'string' ? colorOf(c) : c,
            ),
          poly: (list, high, c) =>
            poly(
              list.map(([x, y]) => [box.left + x, box.top + y + base]),
              base + high,
              typeof c === 'string' ? colorOf(c) : c,
            ),
        };
        el.relief(pen, z);
      } else if (z || color) {
        // 元素的位置就是顶面；凹下去的，位置是开口
        rect(left, up + Math.max(base, base + z), right - left, bottom - up, base + z, color);
      }
    }
  }

  // ---------- 打光 ----------
  let sun = null;
  let dirty = null;
  let waiting = 0;
  const moving = new Map(); // 正在变高变低的元素 → 最晚到什么时候

  function paint() {
    waiting = 0;
    if (document.hidden || !sun || gl.isContextLost()) return;
    const now = performance.now();
    for (const [el, until] of moving) {
      addRegion(el);
      if (until < now || !el.isConnected) moving.delete(el);
    }
    if (!dirty) return;
    if (
      width !== Math.round(innerWidth * devicePixelRatio) ||
      height !== Math.round(innerHeight * devicePixelRatio)
    ) {
      resize();
      dirty = [0, 0, innerWidth, innerHeight];
    }
    const [x0, y0, x1, y1] = [
      Math.max(0, Math.floor(dirty[0] * scale)),
      Math.max(0, Math.floor(dirty[1] * scale)),
      Math.min(width, Math.ceil(dirty[2] * scale)),
      Math.min(height, Math.ceil(dirty[3] * scale)),
    ];
    dirty = null;
    if (x1 > x0 && y1 > y0) {
      plain = sun.night ? PLAIN_NIGHT : PLAIN;
      collect();
      const count = points.length / 6;
      points.push(-1, -1, 0, 0, 0, 0, 3, -1, 0, 0, 0, 0, -1, 3, 0, 0, 0, 0); // 盖满画布的三角形
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.DYNAMIC_DRAW);
      gl.activeTexture(gl.TEXTURE1);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RG8,
        cols,
        tall.length / cols / 2,
        0,
        gl.RG,
        gl.UNSIGNED_BYTE,
        tall,
      );
      gl.activeTexture(gl.TEXTURE0);
      gl.viewport(0, 0, width, height);

      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(...plain, LOW / 255);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(shapes.it);
      gl.uniform2f(shapes.at('size'), width / scale, height / scale);
      gl.drawArrays(gl.TRIANGLES, 0, count);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(x0, height - y1, x1 - x0, y1 - y0);
      gl.useProgram(light.it);
      const u = light.at;
      gl.uniform2f(u('size'), width, height);
      gl.uniform2f(u('dir'), ...sun.dir);
      gl.uniform2f(u('lamp'), lamp[0] * scale, lamp[1] * scale);
      gl.uniform1i(u('tiles'), 1);
      gl.uniform3f(u('lit'), ...sun.lit);
      gl.uniform3f(u('shade'), ...sun.shade);
      gl.uniform1f(u('s'), scale);
      gl.uniform1f(u('k'), sun.k);
      gl.uniform1f(u('night'), sun.night ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, count, 3);
    }
    if (moving.size) schedule();
  }
  const schedule = () => (waiting ||= requestAnimationFrame(paint));
  /** 一个元素变高变低会影响多大一片 */
  function addRegion(el) {
    const r = el.getBoundingClientRect();
    const pad = el.relief ? 150 : 24;
    add([r.left - pad, r.top - pad, r.right + pad, r.bottom + pad]);
  }
  function add(box) {
    dirty = dirty
      ? [
          Math.min(dirty[0], box[0]),
          Math.min(dirty[1], box[1]),
          Math.max(dirty[2], box[2]),
          Math.max(dirty[3], box[3]),
        ]
      : box;
  }
  const draw = () => {
    add([0, 0, innerWidth, innerHeight]);
    schedule();
  };

  root.addEventListener('transitionrun', (e) => {
    if (e.propertyName !== '--z' && e.propertyName !== '--top') return;
    moving.set(e.target, performance.now() + 400);
    addRegion(e.target);
    schedule();
  });
  root.addEventListener('scroll', draw, { capture: true, passive: true });
  addEventListener('resize', draw);
  document.addEventListener('visibilitychange', () => document.hidden || draw());
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => {
    setup();
    draw();
  });
  // 界面结构一变就重画；秒数只改文字内容，不会触发
  new MutationObserver(draw).observe(root, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'data-on', 'aria-pressed', 'aria-selected'],
  });

  setup();
  return {
    draw,
    setLight(next) {
      sun = next;
      draw();
    },
  };
}
