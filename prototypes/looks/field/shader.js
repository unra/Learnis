// 俯拍的地面：全部用噪声算出来，没有图片。光从屏幕左上照过来（傍晚，影子长）。
// 每个顶点带：位置、uv、a、b。b.w 是种类，含义见各段注释；长度单位都是「一分钟的垄长」。
export const VERTEX = `#version 300 es
layout(location=0) in vec2 pos; layout(location=1) in vec2 uv;
layout(location=2) in vec4 a; layout(location=3) in vec4 b;
uniform vec2 size, center, turn; uniform float zoom, points;
out vec2 vW, vUv; out vec4 vA, vB;
void main() {
  vW = pos; vUv = uv; vA = a; vB = b;
  vec2 d = (pos - center) * zoom;
  vec2 p = vec2(d.x * turn.x - d.y * turn.y, d.x * turn.y + d.y * turn.x);
  // 树和影子是点：uv.x 是半径；影子往右下挪
  if (points > .5) {
    gl_PointSize = uv.x * zoom * (b.w > 5.5 ? 5. : 2.2);
    if (b.w > 5.5) p += vec2(.8, .6) * uv.x * zoom * a.x;
  }
  gl_Position = vec4(p / size * 2. * vec2(1, -1), 0, 1);
  if (b.w < -.5) { gl_Position = vec4(pos, 0, 1); vec2 q = pos * vec2(.5, -.5) * size;
    vW = center + vec2(q.x * turn.x + q.y * turn.y, q.y * turn.x - q.x * turn.y) / zoom; }
}`;

export const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vW, vUv; in vec4 vA, vB; out vec4 color;
uniform float zoom, points; uniform vec2 turn; uniform vec3 crops[12];
const vec2 SUN = vec2(-.8, .6); // 屏幕坐标，y 朝上
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
// 细到不足一个像素的花纹淡成平均值，缩小时不闪
float keep(float f) { return 1. - smoothstep(.25, .75, f / zoom); }
float n(vec2 p, float f) { return mix(.5, noise(p * f), keep(f)); }
float fbm(vec2 p, float f) { return n(p, f) * .5 + n(p + 7.3, f * 2.1) * .27 + n(p + 3.1, f * 4.3) * .15 + n(p + 9.7, f * 9.) * .08; }
/** 庄稼的高度和一个随机数。麦子是一片细穗，绿苗是一丛丛叶子，紫云英和荞麦是密密的碎花 */
vec2 plants(vec2 q, float step1, int k) {
  float crest = cos(q.y / step1 * 6.283) * keep(1. / step1);
  if (k == 0) return vec2(.42 + .2 * crest + (n(q * vec2(.5, 1.4), 1.2) - .5) * .5 + (n(q * vec2(.8, 1.5), 3.3) - .5) * .7, n(q, 2.3));
  if (k > 1) return vec2(.48 + .16 * crest + (n(q, .9) - .5) * .5 + (n(q + 5., 2.4) - .5) * .9, n(q + 9., 1.9));
  vec2 g = q / vec2(2.5, step1), i = floor(g); float best = 0., id = 0.;
  for (int x = -1; x <= 1; x++) { vec2 c = i + vec2(x, 0); float r = hash(c + 5.);
    vec2 d = (g - c - .5 - (vec2(hash(c), r) - .5) * vec2(.8, .4)) * vec2(1., .92);
    float h = 1. - dot(d, d) * (2.1 + r) + .26 * cos(atan(d.y, d.x) * (4. + floor(r * 3.)) + r * 20.) * smoothstep(0., .4, length(d)) + (n(q + r * 9., 2.4) - .5) * .6;
    if (h > best) { best = h; id = hash(c + 17.); } }
  return vec2(best, id);
}
const vec3 SOIL = vec3(.60, .255, .14), SOILD = vec3(.25, .085, .055);

/** 一垄。uv：沿垄、横过来各走了多远；a：耕到哪、目标、垄宽、随机数；b：作物、长了多久 0–1、状态 */
vec4 row() {
  float x = vUv.x, y = vUv.y, done = vA.x, goal = vA.y, width = vA.z, seed = vA.w, state = vB.z;
  vec2 gx = vec2(dFdx(x), dFdy(x)) , gy = vec2(dFdx(y), dFdy(y));
  vec2 sun = vec2(dot(normalize(gx), SUN), dot(normalize(gy), SUN)); // 光在这垄自己坐标里的方向
  vec2 q = vec2(x, y) + seed * vec2(37., 0.);
  float ragged = (noise(q * vec2(.9, 1.3)) - .5) * 2.2 + (noise(q * 3.) - .5) * .8;
  float px = 1. / zoom;
  float slim = min(1., width / 13.); // 窄垄的边沟也窄
  float edge = (min(y, width - y) + ragged * .22 * slim) / slim - .25;
  float side = smoothstep(-px * .5, px * .8 + .2, edge * slim);
  float tilled = smoothstep(px, -px, x - done + ragged * .6) * step(.01, done);
  float lanes = max(2., floor(width / 2.3 + .5)), step1 = width / lanes;
  float tone = .9 + .2 * hash(vec2(seed, 3.)) + (fbm(vW, .045) - .5) * .5;

  // 没耕的：去年的茬和干草，还看得出旧垄
  float old = mix(0., cos(y / step1 * 6.283), keep(1. / step1)) * .05;
  float tuft = n(q * vec2(.5, 1.), 1.6) * .6 + n(vW, .5) * .4;
  vec3 wild = mix(vec3(.40, .32, .175), vec3(.66, .545, .33), tuft + old * 2.) * (tone * .95 + old);
  wild = mix(wild, vec3(.33, .33, .16), smoothstep(.52, .75, n(vW, .11)) * .5);
  float flat_ = .94 + .06 * sin(y / width * 6.283);
  vec3 c = wild * flat_;

  if (tilled > 0. || state > 3.5) {
    float e = max(.28, px * .8);
    // 翻开的土：垄沟加土块
    float k1 = keep(1. / step1);
    #define soilH(P) (.5 + .5 * cos((P.y + (noise(P * vec2(.3, .5)) - .5) * .5) / step1 * 6.283)) * k1 + n(P, 1.7) * .5 + n(P, 4.) * .25
    vec2 s = q + sun * e;
    float h0 = soilH(q), h1 = soilH(s);
    float lit = clamp((h0 - h1) * .34 / e + .46, 0., 1.);
    vec3 soil = mix(SOILD, SOIL, lit * .85 + h0 * .2) * (tone + .1);
    soil = mix(soil, vec3(.84, .47, .29), smoothstep(.6, 1., lit) * .6);
    soil = mix(soil, soil * vec3(.72, .66, .72), smoothstep(.45, .7, n(vW, .16)) * .6);
    c = mix(c, soil, tilled);
    // 长起来的庄稼
    if (state > 1.5 && state < 2.5) {
      int kind = int(vB.x), k = kind * 3; float grow = vB.y, green = fract(vB.x);
      vec2 p0 = plants(q, step1, kind), p1 = plants(q + sun * .42, step1, kind);
      float leaf = n(q, 3.5) - .5, k2 = keep((kind == 1 ? 2.6 : 1.6) / step1);
      float h = mix(.62, p0.x + leaf * .35, k2), shade = mix(.55, clamp(.55 + (p0.x - p1.x) * 1.1 + leaf * .5, 0., 1.), k2);
      float lush = clamp(shade * .75 + h * .3, 0., 1.);
      vec3 plant = mix(crops[k], crops[k + 1], lush);
      plant = mix(plant, crops[k + 2], smoothstep(.55, .95, shade) * smoothstep(.1, .8, p0.y + leaf) * .85 * k2 + (1. - k2) * .28);
      plant = mix(plant, mix(crops[3], mix(crops[4], crops[5], .3 + .4 * p0.y), lush), green);
      float cover = mix(.9, smoothstep(.02, mix(.5, .18, grow), h), k2);
      c = mix(c, mix(soil * .62, plant * (tone + .06), cover), tilled);
    }
    // 耕头后面一小段是刚翻的湿土
    if (state > 3.5) c *= 1. - .28 * tilled * smoothstep(60., 0., done - x);
  }
  c *= mix(.62, 1., smoothstep(0., .9 + px, edge)); // 垄边的浅沟
  return vec4(c, side * smoothstep(px, -px, x - max(done, goal) + ragged * .5) * smoothstep(-px, px, x + ragged * .4));
}

/** 河：uv.y 从 -1 到 1 横过河面，uv.x 沿着河；a.x 是半宽 */
vec4 river() {
  float y = vUv.y * 1.35, flow = vUv.x;
  float d = abs(y + (noise(vec2(flow * .011, 2.)) - .5) * .5) + (fbm(vW, .07) - .5) * .5;
  float band = fbm(vec2(flow * .03, y * 1.9) + fbm(vW, .03), 1.);
  vec3 c = mix(vec3(.10, .155, .15), vec3(.27, .32, .26), smoothstep(.1, .85, d + (band - .5) * .8));
  c = mix(c, vec3(.72, .55, .45), smoothstep(.5, .74, band) * .42 * smoothstep(1., .2, d)); // 天光
  c += (n(vW, 1.2) - .5) * .05;
  c = mix(c, vec3(.36, .29, .19), smoothstep(.76, .9, d));
  c = mix(c, vec3(.64, .49, .33) * (.82 + .36 * n(vW, 1.3)), smoothstep(.88, .96, d));
  return vec4(c, smoothstep(1.16, 1.02, d));
}

/** 土路：两道车辙，中间留草。a.x 是半宽 */
vec4 road() {
  float y = vUv.y * vA.x, d = abs(y) + (n(vW, .5) - .5) * 1.1 + (n(vW, 1.9) - .5) * .5, half_ = vA.x - .8;
  vec3 c = vec3(.62, .44, .29) * (.84 + .3 * fbm(vW, .6));
  float rut = smoothstep(.9, .2, abs(abs(y) - half_ * .48)) * keep(.6);
  c = mix(c, vec3(.77, .59, .41), rut * .6);
  c = mix(c, vec3(.40, .33, .17), smoothstep(.75, .2, abs(y)) * .55 * smoothstep(.35, .65, n(vW, .35)) * keep(.5));
  return vec4(c, smoothstep(0., -.7 - 1. / zoom, d - half_) * .94);
}

/** 树冠上的叶团：几层转了角度的噪声，看不出格子 */
float leaves(vec2 q, float seed) {
  const mat2 T = mat2(.8, .6, -.6, .8); vec2 o = vec2(seed * 91., seed * 47.);
  return noise(q * 2.3 + o) * .5 + noise(T * q * 4.7 + o) * .3 + n(T * T * q * vUv.x + o, 1.3) * .2;
}

void main() {
  float kind = vB.w; vec3 c; float alpha = 1.;
  if (points > .5) {
    vec2 p = (gl_PointCoord * 2. - 1.) * vec2(1, -1); float seed = vA.z, r = length(p);
    if (kind > 5.5) { // 影子：顺着光拉长的一团
      vec2 q = vec2(dot(p, -SUN), dot(p, vec2(.6, .8))) * 2.5;
      q.x = q.x / (1. + vA.x * .55); q += (noise(q * 2.2 + seed * 31.) - .5) * .5;
      color = vec4(.055, .02, .05, smoothstep(1.02, .72, length(q)) * .46); return;
    }
    vec2 q = p * 1.1;
    if (kind > 4.5) { // 草捆：横躺的一卷
      float t = seed * 6.283; q = vec2(q.x * cos(t) - q.y * sin(t), q.x * sin(t) + q.y * cos(t));
      float e = max(abs(q.x) - .82, abs(q.y) - .6);
      c = mix(vec3(.42, .27, .13), vec3(.93, .75, .45), clamp(.55 + dot(p, SUN) * .6 + .18 * sin(q.x * 16.) * keep(.8), 0., 1.));
      alpha = smoothstep(.06, -.06, e);
    } else if (kind > 3.5) { // 屋顶
      float t = seed * 6.283; q = vec2(q.x * cos(t) - q.y * sin(t), q.x * sin(t) + q.y * cos(t));
      vec2 nrm = vec2(-sin(t), cos(t)) * sign(q.y);
      c = vA.y * vec3(.70, .47, .38) * (.72 + .5 * dot(nrm, SUN)) * (.92 + .08 * sin(q.x * 40.)) ;
      alpha = step(max(abs(q.x) - .88, abs(q.y) - .5), 0.);
    } else { // 树冠：圆丘加几团叶子
      float lump = leaves(q, seed), lump2 = leaves(q + SUN * .13, seed);
      float R = .8 + (noise(normalize(p + 1e-4) * 1.7 + seed * 13.) - .5) * .34 + (lump - .5) * .22;
      float lit = clamp(.44 + dot(q, SUN) * .40 + (lump - lump2) * 1.5 + (lump - .5) * .55, 0., 1.);
      vec3 lo = mix(vec3(.065, .075, .035), vec3(.16, .07, .03), vA.y), hi = mix(vec3(.40, .41, .17), vec3(.76, .41, .15), vA.y);
      c = mix(lo, hi, lit * lit * .6 + lit * .4);
      alpha = smoothstep(R, R - .08 - 1.4 / (vUv.x * zoom), r);
    }
  } else if (kind < -.5) { // 草地
    float big = fbm(vW, .012), mid = fbm(vW + 40., .06);
    c = mix(vec3(.24, .245, .115), vec3(.54, .46, .24), smoothstep(.25, .75, big * .55 + mid * .45));
    c = mix(c, vec3(.52, .31, .19), smoothstep(.60, .74, mid) * smoothstep(.45, .7, big) * .6); // 露土
    c *= .76 + .48 * (n(vW, .8) * .42 + n(vW, 2.2) * .34 + n(vW * vec2(1., 1.9), 5.) * .24);
  } else {
    vec4 r = kind < 1.5 ? row() : kind < 2.5 ? river() : road(); c = r.rgb; alpha = r.a;
  }
  // 云影，所有东西一起暗下去
  c *= mix(.74, 1.1, smoothstep(.32, .62, noise(vW * .0052 + 3.7) * .7 + noise(vW * .013) * .3));
  color = vec4(c, alpha);
}`;
