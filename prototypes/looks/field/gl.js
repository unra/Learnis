// 把一片地画到画布上。地形变了才重建顶点；平时不重画，计时中只重画今天那一垄所在的小块。
import { FRAGMENT, VERTEX } from './shader.js';
import { CROPS } from './crops.js';

const FLOATS = 12;
const SEGMENTS = 10; // 一垄弯着画，分几截

/** 三角形：四个角 [x, y, u, v] 拼成一块 */
function quad(out, corners, a, b) {
  for (const i of [0, 1, 2, 0, 2, 3]) out.push(...corners[i], ...a, ...b);
}

/** 一垄的顶点。point(along, across) 给出地面上的位置 */
export function rowVertices(row) {
  const out = [];
  const reach = Math.max(row.done, row.goal) + 2;
  const n = row.straight ? 1 : SEGMENTS;
  const a = [row.done, row.goal, row.width, row.seed];
  const b = [row.crop, row.grow, row.state, 1];
  for (let i = 0; i < n; i++) {
    const [s, t] = [(reach + 2) * (i / n) - 2, (reach + 2) * ((i + 1) / n) - 2];
    const at = (x, y) => [...row.point(x, y), x, y];
    quad(out, [at(s, 0), at(t, 0), at(t, row.width), at(s, row.width)], a, b);
  }
  return out;
}

/** 河和路：沿着一串点铺开的带子 */
function ribbon(out, { points, half, kind }) {
  let length = 0;
  const side = points.map((p, i) => {
    const [q, r] = [points[Math.max(0, i - 1)], points[Math.min(points.length - 1, i + 1)]];
    const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
    if (i) length += Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]);
    const [x, y] = [(-(r[1] - q[1]) / l) * half, ((r[0] - q[0]) / l) * half];
    return [
      [p[0] - x, p[1] - y, length, -1],
      [p[0] + x, p[1] + y, length, 1],
    ];
  });
  for (let i = 1; i < side.length; i++)
    quad(
      out,
      [side[i - 1][0], side[i][0], side[i][1], side[i - 1][1]],
      [half, 0, 0, 0],
      [0, 0, 0, kind],
    );
}

export function createLand(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    preserveDrawingBuffer: true,
  });
  if (!gl) return null;
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      console.error(gl.getShaderInfoLog(shader));
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  gl.useProgram(program);
  const at = (name) => gl.getUniformLocation(program, name);
  const u = Object.fromEntries(['size', 'center', 'turn', 'zoom', 'points'].map((k) => [k, at(k)]));
  gl.uniform3fv(at('crops'), CROPS.flatMap((c) => c.shades).flat());
  gl.enable(gl.BLEND);
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE);

  const layer = () => {
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    [2, 2, 4, 4].reduce((offset, size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, FLOATS * 4, offset);
      return offset + size * 4;
    }, 0);
    return { vao, buffer, count: 0 };
  };
  const [ground, sprites] = [layer(), layer()];
  const fill = (it, data) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, it.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    it.count = data.length / FLOATS;
  };
  let live = 0; // 今天那几垄放在最后，从第几个顶点开始

  return {
    /** land：{ rows, ribbons, sprites }，live 为真的垄之后可以单独更新 */
    build(land) {
      const out = [];
      const base = [-1, -1, 1, -1, 1, 1, -1, 1];
      quad(
        out,
        [0, 2, 4, 6].map((i) => [base[i], base[i + 1], 0, 0]),
        [0, 0, 0, 0],
        [0, 0, 0, -1],
      );
      const add = (list) => {
        for (const v of list) out.push(v);
      };
      for (const r of land.rows) if (!r.live) add(rowVertices(r));
      for (const r of land.ribbons) ribbon(out, r);
      live = out.length / FLOATS;
      for (const r of land.rows) if (r.live) add(rowVertices(r));
      fill(ground, out);
      // 先全部影子，再全部树
      const dots = [];
      for (const s of land.sprites)
        dots.push(s.x, s.y, s.r, 0, s.long ?? 1.5, 0, s.seed, 0, 0, 0, 0, 6);
      for (const s of land.sprites)
        dots.push(s.x, s.y, s.r, 0, 0, s.tint, s.seed, 0, 0, 0, 0, s.kind);
      fill(sprites, dots);
    },
    /** 今天那几垄变了 */
    patch(rows) {
      gl.bindBuffer(gl.ARRAY_BUFFER, ground.buffer);
      gl.bufferSubData(
        gl.ARRAY_BUFFER,
        live * FLOATS * 4,
        new Float32Array(rows.flatMap(rowVertices)),
      );
    },
    /** box：只重画屏幕上这一块 [x, y, 宽, 高]，不给就整张 */
    draw(camera, box) {
      const ratio = canvas.width / camera.width;
      gl.viewport(0, 0, canvas.width, canvas.height);
      if (box) {
        gl.enable(gl.SCISSOR_TEST);
        const [x, y, w, h] = box.map((v) => Math.round(v * ratio));
        gl.scissor(x, canvas.height - y - h, w, h);
      }
      gl.uniform2f(u.size, canvas.width, canvas.height);
      gl.uniform2f(u.center, camera.x, camera.y);
      gl.uniform2f(u.turn, Math.cos(camera.angle), Math.sin(camera.angle));
      gl.uniform1f(u.zoom, camera.zoom * ratio);
      gl.uniform1f(u.points, 0);
      gl.bindVertexArray(ground.vao);
      gl.drawArrays(gl.TRIANGLES, 0, ground.count);
      gl.uniform1f(u.points, 1);
      gl.bindVertexArray(sprites.vao);
      gl.drawArrays(gl.POINTS, 0, sprites.count);
      gl.disable(gl.SCISSOR_TEST);
    },
    lost: () => gl.isContextLost(),
  };
}
