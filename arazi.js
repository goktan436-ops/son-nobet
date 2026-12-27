// Arazi görünümü: oyun mantığı düz kalır, dünya ekrana çizilirken dağlara oturtulur
(function () {
  const S = 2000, N = 257, ENY = 90, V = window.ARAZI_VERI;
  const coz = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), H = coz(V.h), RK = coz(V.r);
  const sinir = (v, a, b) => Math.max(a, Math.min(b, v));
  function h(x, z) {
    const u = sinir((x + S) / (2 * S), 0, 1) * (N - 1), v = sinir((z + S) / (2 * S), 0, 1) * (N - 1), i = Math.min(N - 2, u | 0), j = Math.min(N - 2, v | 0), a = u - i, b = v - j, k = j * N + i;
    return ((H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + N] * (1 - a) + H[k + N + 1] * a) * b) / 255 * ENY;
  }
  // zemin rengi: İzlanda dokusu + eğime göre gölge
  function renk(x, z, c) {
    const i = Math.round(sinir((x + S) / (2 * S), 0, 1) * 128), j = Math.round(sinir((z + S) / (2 * S), 0, 1) * 128), k = (j * 129 + i) * 3;
    const golge = sinir(1 + (h(x - 12, z - 12) - h(x + 12, z + 12)) * .045, .6, 1.4), y = h(x, z) / ENY, kaya = sinir((y - .55) * 2.2, 0, 1);
    const r = RK[k] / 255 * 1.9, g = RK[k + 1] / 255 * 2.05, b = RK[k + 2] / 255 * 1.9;
    return c.setRGB((r + (.55 - r) * kaya) * golge, (g + (.53 - g) * kaya) * golge, (b + (.5 - b) * kaya) * golge);
  }
  function kur(T) {
    const doku = new T.DataTexture(H, N, N, T.LuminanceFormat);
    doku.magFilter = doku.minFilter = T.LinearFilter; doku.generateMipmaps = false; doku.unpackAlignment = 1; doku.needsUpdate = true;
    const acik = { value: 1 }, kamY = { value: 0 }; // kameranın altındaki yükseklik
    T.Material.prototype.onBeforeCompile = function (s) { s.uniforms.uYer = { value: doku }; s.uniforms.uYerAc = acik; s.uniforms.uYerKam = kamY; };
    T.ShaderChunk.common += `
uniform sampler2D uYer; uniform float uYerAc; uniform float uYerKam;
#ifdef RIJIT
uniform vec2 uMerkez;
#endif
float yerH(vec2 p){ return texture2D(uYer, clamp((p+2000.0)/4000.0,0.0,1.0)*(256.0/257.0)+0.5/257.0).r*90.0; }
`;
    T.ShaderChunk.project_vertex = `
vec4 mvPosition = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
#endif
#ifdef DUZ
  mvPosition = modelViewMatrix * mvPosition;
#elif defined(RIJIT)
  vec4 dw = modelMatrix * mvPosition;
  dw.y += (yerH(uMerkez) - uYerKam) * uYerAc;
  mvPosition = viewMatrix * dw;
#else
  vec4 dw = modelMatrix * mvPosition;
  dw.y += (yerH(dw.xz) - uYerKam) * uYerAc;
  mvPosition = viewMatrix * dw;
#endif
gl_Position = projectionMatrix * mvPosition;
`;
    const sp = T.ShaderLib.sprite;
    sp.vertexShader = sp.vertexShader.replace('vec4 mvPosition = modelViewMatrix * vec4( 0.0, 0.0, 0.0, 1.0 );',
      'vec4 dw = modelMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ); dw.y += (yerH(dw.xz) - uYerKam) * uYerAc; vec4 mvPosition = viewMatrix * dw;');
    // yükseltilen nesneler ekran kenarında kaybolmasın
    const eski = T.Frustum.prototype.intersectsSphere;
    T.Frustum.prototype.intersectsSphere = function (s) { s.radius += 70; const r = eski.call(this, s); s.radius -= 70; return r; };
    // yapıların altını düzle: büyük zemin parçaları ve sandıklar toprağa gömülmesin
    const asil = H.slice(), adim = 2 * S / (N - 1);
    function duzle(alanlar) {
      H.set(asil);
      for (const [x, z, r] of alanlar) {
        const y = Math.round(h(x, z) / ENY * 255), ic = r + adim * 1.45, dis = ic + 45;
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          const u = Math.hypot(i * adim - S - x, j * adim - S - z); if (u >= dis) continue;
          const k = j * N + i, t = u <= ic ? 1 : (dis - u) / (dis - ic); H[k] = Math.round(H[k] + (y - H[k]) * t);
        }
      }
      doku.needsUpdate = true;
    }
    return { acik, kamY, duzle };
  }
  window.ARAZI = { S, h, renk, kur };
})();
