/* Lumen live wallpapers: GPU fragment-shader scenes rendered on a WebGL canvas. */
(function () {
  const PRELUDE = [
    'precision highp float;',
    'uniform vec2 u_res; uniform float u_time; uniform vec2 u_mouse; uniform float u_intensity;',
    'uniform vec3 u_c0; uniform vec3 u_c1; uniform vec3 u_c2; uniform vec3 u_c3; uniform vec3 u_c4;',
    'float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x*p.y); }',
    'float vnoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f); float a = hash21(i); float b = hash21(i+vec2(1.0,0.0)); float c = hash21(i+vec2(0.0,1.0)); float d = hash21(i+vec2(1.0,1.0)); return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }',
    'float fbm(vec2 p){ float v = 0.0; float a = 0.5; mat2 m = mat2(1.6,1.2,-1.2,1.6); for(int i=0;i<4;i++){ v += a*vnoise(p); p = m*p; a *= 0.5; } return v; }',
    'float smin(float a, float b, float k){ float h = clamp(0.5 + 0.5*(b-a)/k, 0.0, 1.0); return mix(b,a,h) - k*h*(1.0-h); }'
  ].join('\n');

  const SHADERS = {
    'liquid-aurora': `
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*u_res)/u_res.y;
  vec2 p = uv*1.35 + (u_mouse-0.5)*0.28;
  float t = u_time*0.74;
  vec2 q = vec2(fbm(p*1.1 + vec2(0.0, t*0.62)), fbm(p*1.1 + vec2(5.2, 3.1) - vec2(t*0.45, t*0.32)));
  vec2 r = vec2(fbm(p*1.25 + 2.6*q + vec2(1.7, 9.2) + t*0.42), fbm(p*1.25 + 2.8*q + vec2(8.3, 2.8) - t*0.34));
  float f = fbm(p*1.45 + 3.2*r);
  float e = 0.6 + 0.4*u_intensity;
  vec3 col = mix(u_c0*0.85, u_c1, smoothstep(0.18, 0.82, f + 0.28*q.x));
  col = mix(col, u_c2, smoothstep(0.34, 0.9, f*0.9 + 0.45*r.x) * 0.9);
  col = mix(col, u_c3, smoothstep(0.46, 0.96, q.y*0.7 + r.y*0.65) * 0.72);
  col = mix(col, u_c4, smoothstep(0.6, 0.98, f*0.6 + q.x*0.55) * 0.55);
  col = pow(col, vec3(1.06));
  float ridge1 = exp(-abs(fract(f*2.6 + q.x*1.2) - 0.5)*18.0);
  float ridge2 = exp(-abs(fract(q.y*2.2 + r.x*1.6) - 0.5)*24.0);
  col += vec3(1.0, 0.96, 1.0) * (ridge1*0.10 + ridge2*0.06) * e;
  col += mix(u_c3, vec3(1.0), 0.45) * exp(-dot(uv,uv)*1.5) * 0.12 * e;
  col *= 1.0 - 0.5*dot(uv*vec2(0.72, 0.9), uv*vec2(0.72, 0.9));
  col *= 0.86 + 0.26*e;
  gl_FragColor = vec4(col, 1.0);
}`,
    'ink-bloom': `
vec2 blobPos(float i, float t, float sp){
  return vec2(sin(t*0.5*sp + i*2.1)*0.95 + cos(t*0.31*sp + i)*0.25, cos(t*0.43*sp + i*1.7)*0.5 + sin(t*0.27*sp + i*2.0)*0.17);
}
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*u_res)/u_res.y;
  vec2 p = uv*1.45 + (u_mouse-0.5)*0.24;
  float t = u_time*1.1 + 2.0;
  float sp = 0.65 + 0.55*u_intensity;
  float f = 0.8;
  f = smin(f, length(p - blobPos(0.0,t,sp)) - 0.42, 0.36);
  f = smin(f, length(p - blobPos(1.0,t,sp)) - 0.33, 0.34);
  f = smin(f, length(p - blobPos(2.0,t,sp)) - 0.30, 0.32);
  f = smin(f, length(p - blobPos(3.0,t,sp)) - 0.27, 0.30);
  f = smin(f, length(p - blobPos(4.0,t,sp)) - 0.24, 0.30);
  float inside = smoothstep(0.02, -0.02, f);
  vec3 bg = mix(u_c0*0.5, u_c0*1.35, smoothstep(-0.85, 0.85, p.y + 0.25*sin(p.x*1.4 + t*0.2)));
  bg += u_c1*0.2*exp(-dot(p-vec2(-0.7,0.45),p-vec2(-0.7,0.45))*0.9);
  bg += u_c4*0.1*exp(-dot(p-vec2(0.8,-0.4),p-vec2(0.8,-0.4))*1.3);
  float depth = smoothstep(0.12, -0.55, f);
  float flow = 0.5 + 0.5*sin(p.x*2.3 + p.y*1.6 + t*0.45 + 2.2*sin(p.y*1.7 - t*0.3));
  vec3 blob = mix(u_c1, u_c2, flow);
  blob = mix(blob, u_c3, clamp(depth*1.15 + 0.18*sin(p.x*3.0 - t*0.5), 0.0, 1.0));
  blob += u_c4 * 0.3 * smoothstep(0.34, 0.0, depth) * (0.5 + 0.5*flow);
  blob += mix(u_c4, vec3(1.0), 0.5) * exp(-pow((f + 0.075)/0.038, 2.0)) * 0.7;
  blob *= 0.72 + 0.4*smoothstep(0.0, -0.45, f);
  vec3 col = mix(bg, blob, inside);
  col += vec3(1.0) * exp(-abs(f)*130.0) * 0.55 * (0.45 + 0.55*u_intensity);
  vec2 gp = p - vec2(-0.28, 0.34);
  float gl = exp(-dot(gp*vec2(1.0, 2.4), gp*vec2(1.0, 2.4))*11.0);
  col += vec3(1.0) * gl * inside * 0.36;
  col *= 1.0 - 0.42*dot(uv*vec2(0.75, 0.95), uv*vec2(0.75, 0.95));
  gl_FragColor = vec4(col, 1.0);
}`,
    'nebula': `
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*u_res)/u_res.y;
  vec2 p = uv*1.55 + (u_mouse-0.5)*0.2;
  float t = u_time*0.36;
  vec2 q = vec2(fbm(p*0.95 + vec2(t*0.35, -t*0.22)), fbm(p*0.95 + vec2(5.2, 1.3) + vec2(-t*0.28, t*0.3)));
  vec2 r = vec2(fbm(p*1.15 + 2.4*q + vec2(1.7, 9.2) + t*0.16), fbm(p*1.15 + 2.4*q + vec2(8.3, 2.8) - t*0.13));
  float f = fbm(p*1.3 + 2.8*r);
  float dens = smoothstep(0.2, 0.86, f*0.72 + q.x*0.34 + r.x*0.22);
  vec3 col = mix(u_c0*0.6, u_c1, smoothstep(0.16, 0.78, f*0.7 + q.y*0.45));
  col = mix(col, u_c2, dens * smoothstep(0.3, 0.95, r.x*0.8 + q.x*0.4));
  col = mix(col, u_c3, smoothstep(0.5, 0.98, q.y*0.65 + r.y*0.55) * 0.72);
  vec2 cp = p - vec2(0.1, 0.02);
  float core = exp(-dot(cp*vec2(0.75, 1.0), cp*vec2(0.75, 1.0))*2.2);
  col += u_c4 * core * (0.2 + 0.52*dens) * (0.55 + 0.55*u_intensity);
  vec2 sp = gl_FragCoord.xy / u_res.y;
  vec2 sOff = (u_mouse-0.5)*0.02;
  for(int i=0;i<3;i++){
    float fi = float(i);
    float scale = 34.0 + fi*24.0;
    vec2 g = (sp + vec2(t*0.003, t*0.0015) + sOff*(fi+1.0)*0.5) * scale;
    vec2 id = floor(g);
    vec2 fr = fract(g) - 0.5;
    float rnd = hash21(id + fi*17.3);
    vec2 pos = (vec2(hash21(id+3.1), hash21(id+7.7)) - 0.5) * 0.7;
    float d = length(fr - pos);
    float bright = smoothstep(0.07, 0.0, d) * step(0.8, rnd);
    float tw = 0.55 + 0.45*sin(u_time*(0.9 + fi*0.5) + rnd*45.0);
    col += vec3(0.85, 0.92, 1.0) * bright * tw * (0.55 + 0.45*dens) * (1.0 - fi*0.18);
  }
  col *= 1.0 - 0.45*dot(uv*vec2(0.72, 0.92), uv*vec2(0.72, 0.92));
  gl_FragColor = vec4(col, 1.0);
}`,
    'chrome-silk': `
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*u_res)/u_res.y;
  vec2 p = uv*1.3 + (u_mouse-0.5)*0.3;
  float t = u_time*0.8;
  vec2 w = p + 0.24*vec2(sin(p.y*2.6 + t*0.6), cos(p.x*2.2 - t*0.5));
  float v1 = sin(w.x*2.7 + 1.55*sin(w.y*2.2 + t*0.7) + t*0.6);
  float v2 = sin(w.y*3.4 - 1.45*sin(w.x*2.5 - t*0.5) - t*0.5);
  float v3 = sin((w.x + w.y)*2.4 + 1.2*sin(w.x*1.9 + w.y*1.2 + t*0.4) - t*0.4);
  float v = v1*0.4 + v2*0.35 + v3*0.25;
  float sheen = 0.5 + 0.5*v;
  vec3 col = mix(u_c0, u_c1, smoothstep(0.1, 0.55, sheen));
  col = mix(col, u_c2, smoothstep(0.42, 0.82, sheen + 0.18*sin(w.x*3.4 + t*0.6)));
  col = mix(col, u_c3, smoothstep(0.66, 0.95, 0.5 + 0.5*sin(w.y*4.2 - w.x*1.3 - t*0.8)));
  float spec = pow(max(0.0, 1.0 - abs(v)), 16.0);
  float spec2 = pow(max(0.0, 1.0 - abs(v1 - v2)*0.85), 22.0);
  col += vec3(1.0) * (spec*0.72 + spec2*0.32) * (0.6 + 0.55*u_intensity);
  col *= 0.7 + 0.38*smoothstep(-0.9, 0.55, v);
  col += u_c4 * 0.16 * pow(max(0.0, 1.0 - abs(uv.y + 0.1)), 3.0);
  col *= 1.0 - 0.48*dot(uv*vec2(0.75, 0.95), uv*vec2(0.75, 0.95));
  gl_FragColor = vec4(col, 1.0);
}`,
    'synth-horizon': `
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*u_res)/u_res.y;
  float hz = -0.07;
  float t = u_time;
  vec3 col;
  if (uv.y > hz) {
    float h = clamp((uv.y - hz) / (0.5 - hz), 0.0, 1.0);
    col = mix(u_c2*0.85 + u_c1*0.35, u_c1, smoothstep(0.0, 0.36, h));
    col = mix(col, u_c0, smoothstep(0.24, 1.0, h));
    vec2 sp = (uv - vec2(0.0, hz)) * 64.0;
    vec2 id = floor(sp); vec2 fr = fract(sp) - 0.5;
    float rnd = hash21(id);
    float st = smoothstep(0.06, 0.0, length(fr - (vec2(hash21(id+2.0), hash21(id+5.0)) - 0.5)*0.6)) * step(0.86, rnd) * smoothstep(0.12, 0.5, h);
    col += vec3(0.85, 0.9, 1.0) * st * (0.55 + 0.45*sin(t*1.8 + rnd*40.0));
    vec2 sunPos = vec2(0.0, hz + 0.16);
    vec2 d = uv - sunPos;
    float sd = length(d);
    float R = 0.2;
    float sun = smoothstep(R, R - 0.008, sd);
    float cutPhase = clamp((d.y + R) / (2.0*R), 0.0, 1.0);
    float cut = smoothstep(0.36, 0.0, cutPhase) * step(0.42, fract(cutPhase*11.0 + 0.03*sin(t*0.5)));
    sun *= 1.0 - cut;
    vec3 sunCol = mix(u_c3, u_c4, smoothstep(-R, R, d.y));
    col = mix(col, sunCol, sun);
    col += sunCol * 0.26 * exp(-sd*7.5) * (0.55 + 0.5*u_intensity);
    col += u_c2 * 0.42 * exp(-abs(uv.y - hz)*16.0);
    float r1 = hz + 0.085 + 0.065*sin(uv.x*7.5 + 0.6) + 0.028*sin(uv.x*19.0 + 1.3) + 0.012*sin(uv.x*43.0 + 2.0);
    float r2 = hz + 0.042 + 0.042*sin(uv.x*11.0 + 2.0) + 0.018*sin(uv.x*27.0 + 0.4);
    col = mix(col, vec3(0.035, 0.012, 0.10), smoothstep(0.005, 0.0, uv.y - r1));
    col = mix(col, vec3(0.018, 0.006, 0.06), smoothstep(0.005, 0.0, uv.y - r2));
    col += u_c3 * 0.4 * exp(-abs(uv.y - r2)*150.0);
  } else {
    float depth = hz - uv.y;
    float z = 1.0 / (depth + 0.012);
    float gx = uv.x * z * 0.42;
    float gz = z * 0.30 - u_time*0.55;
    float fx = abs(fract(gx + 0.5) - 0.5);
    float fz = abs(fract(gz + 0.5) - 0.5);
    float thrX = clamp(0.008 * z * 0.42, 0.0, 0.5);
    float thrZ = clamp(0.008 * z * z * 0.30, 0.0, 0.5);
    float lineX = 1.0 - smoothstep(0.0, thrX, fx);
    float lineZ = 1.0 - smoothstep(0.0, thrZ, fz);
    float grid = max(lineX, lineZ);
    col = mix(u_c0*0.5, u_c0*0.92, smoothstep(0.0, 0.5, depth));
    col += u_c2 * 0.3 * exp(-depth*9.0) * exp(-abs(uv.x)*2.4);
    col += mix(u_c2, u_c3, 0.45) * grid * (0.2 + 0.8*exp(-depth*2.1)) * (0.75 + 0.45*u_intensity);
    float vig = 1.0 - 0.55*dot(uv*vec2(0.7, 0.95), uv*vec2(0.7, 0.95));
    col *= clamp(vig, 0.0, 1.0);
  }
  gl_FragColor = vec4(col, 1.0);
}`,
    'caustic-glass': `
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*u_res)/u_res.y;
  vec2 p = uv*1.4 + (u_mouse-0.5)*0.26;
  float t = u_time*0.9;
  vec2 q = vec2(fbm(p*1.15 + vec2(0.0, t*0.3)), fbm(p*1.15 + vec2(5.2, -t*0.26)));
  vec2 w = p + 0.46*(q - 0.5) + 0.12*vec2(sin(p.y*2.0 + t*0.8), cos(p.x*2.3 - t*0.6));
  float c1 = sin(w.x*3.5 + 1.5*sin(w.y*3.0 + t*0.7) + t*0.55);
  float c2 = sin(w.y*4.0 - 1.4*sin(w.x*3.2 - t*0.5) - t*0.45);
  float c3 = sin((w.x + w.y)*2.8 + 1.2*sin(w.x*2.1 - w.y*1.7 + t*0.35));
  float v = c1*0.36 + c2*0.34 + c3*0.30;
  vec3 col = mix(u_c0*0.85, u_c1, smoothstep(-0.72, 0.35, v));
  col = mix(col, u_c2, smoothstep(0.02, 0.85, v + 0.22*sin(w.x*3.0 + t*0.6)));
  col = mix(col, u_c3, smoothstep(0.42, 1.0, v*0.9 + 0.25*c3 + 0.1));
  float ridge = exp(-abs(v)*9.0);
  col += mix(u_c4, vec3(1.0), 0.55) * ridge * 0.72 * (0.55 + 0.55*u_intensity);
  col += vec3(1.0) * pow(ridge, 3.0) * 0.32;
  vec2 g = (uv + vec2(u_time*0.01, 0.0)) * 9.0;
  vec2 id = floor(g); vec2 fr = fract(g) - 0.5;
  float rnd = hash21(id);
  float spark = smoothstep(0.03, 0.0, length(fr - (vec2(hash21(id+1.7), hash21(id+4.1)) - 0.5)*0.6)) * step(0.86, rnd) * (0.65 + 0.35*sin(u_time*1.6 + rnd*30.0));
  col += vec3(1.0) * spark * 0.65;
  col *= 1.0 - 0.5*dot(uv*vec2(0.74, 0.94), uv*vec2(0.74, 0.94));
  col = col / (1.0 + col*0.16);
  gl_FragColor = vec4(col, 1.0);
}`,
    'silk-dunes': `
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*u_res)/u_res.y;
  vec2 p = uv*1.25 + (u_mouse-0.5)*0.22;
  float t = u_time*0.62;
  vec3 col = mix(u_c0*0.78, u_c1*0.55, smoothstep(0.9, -0.7, p.y));
  col += u_c1 * exp(-dot(p - vec2(0.0, 0.1), p - vec2(0.0, 0.1))*1.4) * 0.35;
  for(int i=0;i<5;i++){
    float fi = float(i);
    float base = -0.44 + fi*0.22;
    float wv = sin(p.x*(1.45 + fi*0.38) + t*(0.8 + fi*0.2) + fi*1.9)*0.12
             + sin(p.x*(3.0 + fi*0.35) - t*(0.55 + fi*0.13) + fi*0.7)*0.048
             + (fbm(vec2(p.x*1.15 + fi*2.7, t*0.22 + fi*0.6)) - 0.5)*0.1;
    float y = base + wv;
    float d = p.y - y;
    float band = smoothstep(0.18, 0.0, abs(d));
    float crest = exp(-abs(d)*85.0);
    vec3 cc = mix(u_c1, u_c2, clamp(fi*0.24 + 0.2*sin(p.x*1.3 + t*0.7 + fi), 0.0, 1.0));
    cc = mix(cc, u_c3, smoothstep(0.55, 1.0, fi*0.25 + 0.25*sin(p.x*1.1 - t*0.5 + fi*1.3)));
    float sheen = 0.5 + 0.5*sin(d*70.0 + p.x*2.0 - t*2.4);
    col = mix(col, cc, band*(0.34 + 0.1*fi));
    col += mix(cc, u_c4, 0.45) * sheen * band * 0.45;
    col += mix(u_c4, vec3(1.0), 0.4) * crest * (0.32 + 0.42*u_intensity);
  }
  col *= 1.0 - 0.5*dot(uv*vec2(0.74, 0.94), uv*vec2(0.74, 0.94));
  col = col / (1.0 + col*0.12);
  gl_FragColor = vec4(col, 1.0);
}`,
    'halo-vortex': `
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*u_res)/u_res.y;
  vec2 p = uv + (u_mouse-0.5)*0.16;
  float t = u_time*0.7;
  float r = length(p);
  float a = atan(p.y, p.x);
  float wob = 0.05*sin(a*3.0 + t*0.8) + 0.03*sin(a*5.0 - t*0.6) + (fbm(p*1.6 + vec2(t*0.15, -t*0.12)) - 0.5)*0.14;
  float rr = r + wob;
  float wave = 0.5 + 0.5*sin(rr*21.0 - t*2.4);
  float rings = pow(wave, 2.6);
  vec3 col = mix(u_c1*0.9, u_c0, smoothstep(0.0, 0.95, r));
  col = mix(col, u_c2, rings * smoothstep(1.0, 0.12, r) * 0.8);
  col = mix(col, u_c3, pow(wave, 5.0) * smoothstep(0.45, 1.0, r) * 0.55);
  float core = exp(-r*r*10.0);
  col += mix(u_c4, vec3(1.0), 0.45) * core * (0.55 + 0.5*u_intensity);
  float puls = smoothstep(0.78, 1.0, sin(rr*11.0 - t*3.2)) * exp(-r*2.2);
  col += u_c4 * puls * 0.4;
  vec2 sp = (uv + vec2(t*0.01, 0.0)) * 70.0;
  vec2 id = floor(sp); vec2 fr = fract(sp) - 0.5;
  float rnd = hash21(id);
  vec2 pos = (vec2(hash21(id + 2.3), hash21(id + 6.1)) - 0.5) * 0.6;
  float star = smoothstep(0.05, 0.0, length(fr - pos)) * step(0.9, rnd);
  col += vec3(0.9, 0.95, 1.0) * star * (0.5 + 0.5*sin(u_time*2.0 + rnd*50.0)) * smoothstep(0.2, 0.8, r);
  col *= 1.0 - 0.52*dot(uv*vec2(0.74, 0.94), uv*vec2(0.74, 0.94));
  gl_FragColor = vec4(col, 1.0);
}`,
    'liquid-glass': `
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*u_res)/u_res.y;
  vec2 p = uv*1.3 + (u_mouse-0.5)*0.26;
  float t = u_time*0.6;
  vec2 q = vec2(fbm(p*1.1 + vec2(t*0.16, -t*0.12)), fbm(p*1.1 + vec2(4.7, 2.3) + vec2(-t*0.14, t*0.1)));
  vec2 w = p + 0.5*(q - 0.5);
  vec3 col = mix(u_c0*0.8, u_c0*1.6, smoothstep(-0.75, 0.85, p.y + 0.3*(q.x - 0.5)));
  col = mix(col, u_c1, smoothstep(0.15, 0.9, 0.5 + 0.5*sin(p.x*1.5 + q.y*3.2 + t*0.5)) * 0.55);
  col += u_c4 * 0.18 * exp(-dot(p - vec2(-0.75, 0.5), p - vec2(-0.75, 0.5))*1.4);
  col += u_c3 * 0.14 * exp(-dot(p - vec2(0.8, -0.45), p - vec2(0.8, -0.45))*1.6);
  float rimAll = 0.0;
  for(int i=0;i<5;i++){
    float fi = float(i);
    vec2 c = vec2(sin(t*(0.62 + fi*0.11) + fi*2.3)*0.62 + cos(t*0.33 + fi*1.1)*0.14, cos(t*(0.48 + fi*0.09) + fi*1.9)*0.40 + sin(t*0.27 + fi*0.7)*0.08);
    float r = 0.16 + 0.045*sin(fi*2.1 + 0.6);
    vec2 d = w - c;
    float dist = length(d);
    float m = smoothstep(r, r*0.88, dist);
    vec3 lens = mix(u_c1, u_c2, smoothstep(-r, r, d.y*0.9 + 0.25*r*sin(t*0.7 + fi*1.3)));
    lens = mix(lens, u_c3, smoothstep(0.0, r, d.x - d.y*0.6 + 0.2*r*sin(t*0.9 + fi)));
    lens += mix(u_c4, vec3(1.0), 0.5) * exp(-pow((dist - r*0.78)/(r*0.22), 2.0)) * 0.5;
    col = mix(col, lens, m * 0.82);
    rimAll += exp(-abs(dist - r)*95.0);
    vec2 sp = d - vec2(-r*0.38, r*0.42);
    col += mix(u_c4, vec3(1.0), 0.6) * exp(-dot(sp, sp) * 260.0) * 0.85;
  }
  col += mix(u_c3, vec3(1.0), 0.6) * clamp(rimAll, 0.0, 1.6) * (0.35 + 0.4*u_intensity);
  col *= 1.0 - 0.5*dot(uv*vec2(0.74, 0.94), uv*vec2(0.74, 0.94));
  col = col / (1.0 + col*0.14);
  gl_FragColor = vec4(col, 1.0);
}`
  };

  const SCENES = [
    {
      id: 'liquid-aurora', name: 'Liquid Aurora', tag: 'Жидкое северное сияние',
      palettes: [
        { name: 'Iris', colors: ['#080820', '#5b4bff', '#b84dff', '#35d6ff', '#ff7ad9'] },
        { name: 'Sunset', colors: ['#180516', '#ff4d6d', '#ff9e4a', '#ffd166', '#b14dff'] },
        { name: 'Mint', colors: ['#03141c', '#0fbf9a', '#3fe0ff', '#a7ff6b', '#7c6bff'] },
        { name: 'Ember', colors: ['#120407', '#ff3d3d', '#ff8a00', '#ffd23f', '#8a2bff'] }
      ]
    },
    {
      id: 'ink-bloom', name: 'Ink Bloom', tag: 'Парящие чернила в стекле',
      palettes: [
        { name: 'Ultraviolet', colors: ['#07031a', '#6d4dff', '#c85cff', '#ff6fd8', '#7fe9ff'] },
        { name: 'Lava', colors: ['#0e0303', '#ff4d2e', '#ff9f1c', '#ffd166', '#ff5d8f'] },
        { name: 'Lagoon', colors: ['#021317', '#12a6b8', '#3fd9c5', '#3d7bff', '#c9ff6b'] },
        { name: 'Candy', colors: ['#190618', '#ff5fa2', '#ff9ecb', '#9d7bff', '#6fe0ff'] }
      ]
    },
    {
      id: 'nebula', name: 'Deep Nebula', tag: 'Туманность и звёздная пыль',
      palettes: [
        { name: 'Orion', colors: ['#03030d', '#2b1b6b', '#6f3dff', '#ff5fd2', '#9fe8ff'] },
        { name: 'Rose', colors: ['#0f030b', '#6a1550', '#ff4d8d', '#ffb86b', '#ffe3f0'] },
        { name: 'Emerald', colors: ['#020c0b', '#07403a', '#12b886', '#66e3ff', '#d4ff7a'] },
        { name: 'Amber', colors: ['#0d0702', '#5c2a06', '#ff8a1f', '#ffd166', '#ffeede'] }
      ]
    },
    {
      id: 'chrome-silk', name: 'Chrome Silk', tag: 'Переливающийся жидкий металл',
      palettes: [
        { name: 'Silver', colors: ['#070b18', '#5d6f9c', '#e2ecff', '#9db1d8', '#ffffff'] },
        { name: 'Rose Gold', colors: ['#170810', '#9c5a6b', '#ffe1d6', '#d99a8b', '#fff6f0'] },
        { name: 'Cyber', colors: ['#05081a', '#3d4bff', '#9fd0ff', '#7a3dff', '#ff6fe0'] },
        { name: 'Gold', colors: ['#120c03', '#8a5a1f', '#ffe29a', '#c89434', '#fff8e1'] }
      ]
    },
    {
      id: 'synth-horizon', name: 'Synth Horizon', tag: 'Ретро-закат и неоновая сетка',
      palettes: [
        { name: 'Miami', colors: ['#0d0221', '#5b1a8a', '#ff3d8b', '#ff8a3d', '#ffe66d'] },
        { name: 'Toxic', colors: ['#04120a', '#0b5c3a', '#b6ff3c', '#27e6a0', '#eaff9e'] },
        { name: 'Ice', colors: ['#031024', '#1d4ed8', '#67b8ff', '#8f9dff', '#eaf6ff'] },
        { name: 'Ember', colors: ['#1a0308', '#7a1438', '#ff5a3c', '#ff9e4a', '#ffe9b0'] }
      ]
    },
    {
      id: 'caustic-glass', name: 'Caustic Glass', tag: 'Преломление света в стекле',
      palettes: [
        { name: 'Prism', colors: ['#0b0722', '#6b4dff', '#36d6ff', '#ff7ad9', '#a7ff6b'] },
        { name: 'Ocean', colors: ['#021019', '#0b6e8a', '#4fe0d0', '#2f7bff', '#e8ffff'] },
        { name: 'Peach', colors: ['#1c0814', '#ff6f91', '#ffb86b', '#ffd6e0', '#9b7bff'] },
        { name: 'Aurora', colors: ['#03120f', '#0fb68a', '#58e6ff', '#b8ff6b', '#7a5cff'] }
      ]
    },
    {
      id: 'silk-dunes', name: 'Silk Dunes', tag: 'Шёлковые дюны жидкого света',
      palettes: [
        { name: 'Gold', colors: ['#0f0a04', '#a86a1f', '#ffc45c', '#ffe9a8', '#fff6de'] },
        { name: 'Rose', colors: ['#160611', '#a83a6b', '#ff7aa8', '#ffc2d4', '#fff0f5'] },
        { name: 'Ocean', colors: ['#03121c', '#0e6a8a', '#3fc8e6', '#9ff0ff', '#e8fbff'] },
        { name: 'Violet', colors: ['#0c0620', '#5b3bff', '#a56bff', '#ff8fe0', '#f0e6ff'] }
      ]
    },
    {
      id: 'halo-vortex', name: 'Halo Vortex', tag: 'Гипнотические кольца света',
      palettes: [
        { name: 'Neon', colors: ['#07031a', '#3b1bb8', '#ff3fd8', '#3fe0ff', '#f5f0ff'] },
        { name: 'Solar', colors: ['#1a0503', '#b8341b', '#ff7a2e', '#ffd45c', '#fff4d6'] },
        { name: 'Jade', colors: ['#02120e', '#0b6b55', '#1fe0a0', '#8fffd0', '#eafff7'] },
        { name: 'Mono', colors: ['#08080f', '#2d2d44', '#8f9dff', '#e6ebff', '#ffffff'] }
      ]
    },
    {
      id: 'liquid-glass', name: 'Liquid Glass', tag: 'Стеклянные линзы и блики',
      palettes: [
        { name: 'Iris', colors: ['#070a1e', '#5b4bff', '#b84dff', '#3fe0ff', '#ff7ad9'] },
        { name: 'Frost', colors: ['#060b16', '#3a5a9c', '#9fd0ff', '#e6f3ff', '#7a8cff'] },
        { name: 'Peach', colors: ['#160818', '#b03a7a', '#ff8f6b', '#ffd6a0', '#8b6bff'] },
        { name: 'Jade', colors: ['#03120e', '#0b7a66', '#2fe0a8', '#b8ffd9', '#3fe0ff'] }
      ]
    }
  ];
  const sceneById = {};
  SCENES.forEach((s) => { sceneById[s.id] = s; });

  function hexToRgb01(hex) {
    const h = String(hex || '#000000').replace('#', '');
    return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
  }

  const VS_SRC = 'attribute vec2 a_pos; void main(){ gl_Position = vec4(a_pos, 0.0, 1.0); }';

  function createEngine(canvas, opts) {
    opts = opts || {};
    const config = {
      scene: 'liquid-aurora', palette: 0, speed: 0.7, intensity: 0.85, reactToMouse: true, motion: 'ultra'
    };
    let gl = null, program = null, locs = {}, currentSceneKey = '', raf = 0, running = false, destroyed = false;
    let t = 2.5, lastNow = 0, lastPaint = 0, mouse = [0.5, 0.5], mouseTarget = [0.5, 0.5];
    let maxPixels = opts.maxPixels || 2300000;
    let maxHeight = typeof opts.maxHeight === 'number' ? opts.maxHeight : undefined;
    let fps = typeof opts.fps === 'number' && opts.fps > 0 ? opts.fps : 0;
    let fallbackCtx = null, fallbackColors = ['#0b0b2a', '#5b4bff', '#35d6ff'];

    try {
      gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
      if (gl) {
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      }
    } catch { gl = null; }
    if (!gl) {
      try { fallbackCtx = canvas.getContext('2d'); } catch {}
    }

    function compile(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error('shader compile: ' + log);
      }
      return sh;
    }

    function buildProgram(sceneId) {
      const body = SHADERS[sceneId] || SHADERS['liquid-aurora'];
      const vs = compile(gl.VERTEX_SHADER, VS_SRC);
      const fs = compile(gl.FRAGMENT_SHADER, PRELUDE + '\n' + body);
      const prog = gl.createProgram();
      gl.attachShader(prog, vs); gl.attachShader(prog, fs);
      gl.bindAttribLocation(prog, 0, 'a_pos');
      gl.linkProgram(prog);
      gl.deleteShader(vs); gl.deleteShader(fs);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('program link: ' + gl.getProgramInfoLog(prog));
      if (program) { try { gl.deleteProgram(program); } catch {} }
      program = prog;
      locs = {};
      for (const n of ['u_res', 'u_time', 'u_mouse', 'u_intensity', 'u_c0', 'u_c1', 'u_c2', 'u_c3', 'u_c4']) locs[n] = gl.getUniformLocation(program, n);
      currentSceneKey = sceneId;
    }

    function paletteFor() {
      const sc = sceneById[config.scene] || SCENES[0];
      return sc.palettes[Math.max(0, Math.min(sc.palettes.length - 1, config.palette | 0))];
    }

    function drawFallback() {
      if (!fallbackCtx) return;
      const w = canvas.width, h = canvas.height;
      const pal = paletteFor();
      const g = fallbackCtx.createRadialGradient(w * 0.25, h * 0.2, 0, w * 0.5, h * 0.5, Math.max(w, h));
      g.addColorStop(0, pal.colors[2]); g.addColorStop(0.42, pal.colors[1]); g.addColorStop(1, pal.colors[0]);
      fallbackCtx.fillStyle = g; fallbackCtx.fillRect(0, 0, w, h);
    }

    function renderFrame() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      let bw, bh;
      if (typeof maxHeight === 'number') {
        const dprFull = Math.min(window.devicePixelRatio || 1, 3);
        if (maxHeight > 0) {
          bh = Math.max(64, Math.min(Math.round(h * dprFull), maxHeight));
          bw = Math.max(64, Math.round(w * bh / h));
        } else {
          bw = Math.max(64, Math.round(w * dprFull));
          bh = Math.max(64, Math.round(h * dprFull));
        }
      } else {
        const area = w * h;
        const scale = Math.min(dpr, 1.25, Math.sqrt(maxPixels / Math.max(1, area)));
        bw = Math.max(64, Math.round(w * scale)); bh = Math.max(64, Math.round(h * scale));
      }
      if (canvas.width !== bw || canvas.height !== bh) { canvas.width = bw; canvas.height = bh; }
      if (!gl) { drawFallback(); return; }
      if (gl.isContextLost && gl.isContextLost()) return;
      const key = config.scene;
      if (key !== currentSceneKey || !program) {
        try { buildProgram(key); } catch (e) { console.warn('[scenes]', e.message); return; }
      }
      gl.viewport(0, 0, bw, bh);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.__lumenBuf || (gl.__lumenBuf = (function () { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); return b; })()));
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      const pal = paletteFor();
      const c = pal.colors.map(hexToRgb01);
      gl.uniform2f(locs.u_res, bw, bh);
      gl.uniform1f(locs.u_time, t);
      gl.uniform2f(locs.u_mouse, config.reactToMouse ? mouse[0] : 0.5, config.reactToMouse ? mouse[1] : 0.5);
      gl.uniform1f(locs.u_intensity, config.intensity);
      gl.uniform3fv(locs.u_c0, c[0]); gl.uniform3fv(locs.u_c1, c[1]); gl.uniform3fv(locs.u_c2, c[2]); gl.uniform3fv(locs.u_c3, c[3]); gl.uniform3fv(locs.u_c4, c[4]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function tick(now) {
      if (!running || destroyed) return;
      raf = requestAnimationFrame(tick);
      // Keep the phase of the frame clock: snapping to "now" every time would turn a 60 fps cap into 50 on a 100 Hz monitor.
      const step = fps > 0 ? 1000 / fps : 0;
      if (step && lastPaint && now - lastPaint < step - 1) return;
      const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0.016;
      lastNow = now;
      lastPaint = step && lastPaint && now - lastPaint < step * 2 ? lastPaint + step : now;
      if (config.motion !== 'off' && !opts.static) t += dt * config.speed;
      const k = 1 - Math.pow(0.0025, dt);
      mouse[0] += (mouseTarget[0] - mouse[0]) * k;
      mouse[1] += (mouseTarget[1] - mouse[1]) * k;
      renderFrame();
    }

    function onPointer(e) {
      if (!config.reactToMouse) return;
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      if (x < -0.2 || x > 1.2 || y < -0.2 || y > 1.2) return;
      mouseTarget[0] = Math.max(0, Math.min(1, x));
      mouseTarget[1] = Math.max(0, Math.min(1, 1 - y));
    }
    window.addEventListener('pointermove', onPointer, { passive: true });

    return {
      setConfig(patch) {
        if (!patch) return;
        Object.assign(config, patch);
        if (config.scene !== currentSceneKey) currentSceneKey = '';
        if (!running) renderFrame();
      },
      getConfig() { return Object.assign({}, config); },
      setMaxHeight(v) {
        maxHeight = typeof v === 'number' ? v : undefined;
        if (!running) renderFrame();
      },
      setMaxPixels(v) { maxPixels = v || maxPixels; },
      setPointer(x, y) { mouseTarget[0] = Math.max(0, Math.min(1, x)); mouseTarget[1] = Math.max(0, Math.min(1, 1 - y)); },
      setFps(v) { fps = typeof v === 'number' && v > 0 ? v : 0; },
      getFps() { return fps; },
      getBackingSize() { return { width: canvas.width, height: canvas.height }; },
      isRunning() { return running; },
      start() {
        if (running || destroyed) return;
        running = true; lastNow = 0; lastPaint = 0;
        if (opts.static) t = 3.2;
        raf = requestAnimationFrame(tick);
      },
      stop() { running = false; cancelAnimationFrame(raf); },
      renderOnce(time) { if (typeof time === 'number') t = time; renderFrame(); },
      destroy() { destroyed = true; running = false; cancelAnimationFrame(raf); window.removeEventListener('pointermove', onPointer); },
      config
    };
  }

  window.LumenScenes = { SCENES, sceneById, createEngine, hexToRgb01 };
})();
