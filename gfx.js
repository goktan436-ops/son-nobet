// Gelişmiş grafik: prosedürel gürültü, normal haritası, clearcoat yansıması, ortam gölgesi (AO), bloom, hareket bulanıklığı
window.GFX = (function () {
  // döşenebilen değer gürültüsü (fBm)
  function gurultu(N, tekrar, tohum) {
    const h = (x, y, p) => { x = (x % p + p) % p; y = (y % p + p) % p; const s = Math.sin(x * 127.1 + y * 311.7 + tohum * 74.7) * 43758.5453; return s - Math.floor(s); };
    const yum = t => t * t * (3 - 2 * t), v = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let t = 0, g = .5;
      for (let o = 0, p = tekrar; o < 4; o++, p *= 2, g *= .5) {
        const x = i / N * p, y = j / N * p, x0 = x | 0, y0 = y | 0, a = yum(x - x0), b = yum(y - y0);
        t += g * ((h(x0, y0, p) * (1 - a) + h(x0 + 1, y0, p) * a) * (1 - b) + (h(x0, y0 + 1, p) * (1 - a) + h(x0 + 1, y0 + 1, p) * a) * b);
      }
      v[j * N + i] = t;
    }
    return v;
  }
  function normalHarita(T, guc, tekrar, tohum) {
    const N = 256, v = gurultu(N, tekrar, tohum), d = new Uint8Array(N * N * 4), a = (i, j) => v[((j + N) % N) * N + (i + N) % N];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = (a(i - 1, j) - a(i + 1, j)) * guc, y = (a(i, j - 1) - a(i, j + 1)) * guc, l = Math.hypot(x, y, 1);
      d.set([(x / l * .5 + .5) * 255, (y / l * .5 + .5) * 255, (1 / l * .5 + .5) * 255, 255], (j * N + i) * 4);
    }
    const t = new T.DataTexture(d, N, N, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter;
    t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }
  // gürültüyle pürüzlendirilmiş yüksek poligonlu kaya
  function kaya(T) {
    const g = new T.IcosahedronGeometry(1, matchMedia('(pointer:coarse)').matches ? 2 : 4), p = g.attributes.position, v = new T.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = 1 + .16 * Math.sin(v.x * 3.1 + v.y * 1.7) * Math.sin(v.z * 2.9 - v.x) + .08 * Math.sin(v.x * 8 + v.z * 5) * Math.sin(v.y * 9 + v.z * 3) + .03 * Math.sin(v.x * 21 + v.y * 17 + v.z * 19);
      p.setXYZ(i, v.x * k, v.y * k, v.z * k);
    }
    g.computeVertexNormals(); return g;
  }
  // clearcoat ve metal yansımaları için gökyüzü ortam haritası
  function ortam(T, R) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, '#5d8fd6'); g.addColorStop(.48, '#dbeaf5'); g.addColorStop(.52, '#7d8a55'); g.addColorStop(1, '#2c3020'); x.fillStyle = g; x.fillRect(0, 0, 256, 128);
    x.fillStyle = '#fffbe8'; x.beginPath(); x.arc(60, 25, 7, 0, 7); x.fill();
    const pm = new T.PMREMGenerator(R), tx = new T.CanvasTexture(c), s = pm.fromEquirectangular(tx).texture; tx.dispose(); pm.dispose(); return s;
  }
  // ---- son işlem ----
  function kur(T, R, kam, acikMi, yavasKapat) {
    const ciz = R.render.bind(R), gl2 = R.capabilities.isWebGL2, dokuVar = gl2 || R.extensions.has('WEBGL_depth_texture'), derinlikVar = dokuVar && !matchMedia('(pointer:coarse)').matches;
    const hedef = (w, h, derin) => {
      const t = new T.WebGLRenderTarget(w, h, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, format: T.RGBAFormat, depthBuffer: !!derin, stencilBuffer: false });
      if (derin && dokuVar) { t.depthTexture = new T.DepthTexture(w, h); t.depthTexture.type = gl2 ? T.UnsignedIntType : T.UnsignedShortType; }
      return t;
    };
    const vs = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
    const mat = (fs, u, def) => new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: u, defines: def || {}, depthTest: false, depthWrite: false });
    // yalnızca parlak VE canlı renkler (ateş, egzoz, ışıklar) parlar; gökyüzü ve bulutlar değil
    const parlak = mat(`uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
      vec3 al(vec2 u){ vec3 c=texture2D(t,u).rgb; float m=max(c.r,max(c.g,c.b)), s=m-min(c.r,min(c.g,c.b)); return c*smoothstep(.82,.98,m)*smoothstep(.38,.62,s); }
      void main(){ gl_FragColor=vec4((al(vUv+px)+al(vUv-px)+al(vUv+vec2(px.x,-px.y))+al(vUv-vec2(px.x,-px.y)))*.25,1.0); }`, { t: { value: null }, px: { value: new T.Vector2() } });
    const bulanik = mat(`uniform sampler2D t; uniform vec2 yon; varying vec2 vUv;
      void main(){ vec3 c=texture2D(t,vUv).rgb*.227;
        c+=(texture2D(t,vUv+yon*1.385).rgb+texture2D(t,vUv-yon*1.385).rgb)*.316; c+=(texture2D(t,vUv+yon*3.23).rgb+texture2D(t,vUv-yon*3.23).rgb)*.07;
        gl_FragColor=vec4(c,1.0); }`, { t: { value: null }, yon: { value: new T.Vector2() } });
    const son = mat(`uniform sampler2D t,b,d; uniform vec2 px,hiz; uniform float yakin,uzak,oran; varying vec2 vUv;
      float Z(vec2 u){ float z=texture2D(d,u).x; return yakin*uzak/(uzak-z*(uzak-yakin)); }
      float luma(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
      vec3 fxaa(vec2 u){
        vec3 m=texture2D(t,u).rgb, a=texture2D(t,u+vec2(-px.x,-px.y)*.5).rgb, b_=texture2D(t,u+vec2(px.x,-px.y)*.5).rgb, c=texture2D(t,u+vec2(-px.x,px.y)*.5).rgb, e=texture2D(t,u+px*.5).rgb;
        float la=luma(a), lb=luma(b_), lc=luma(c), le=luma(e), lm=luma(m), mn=min(lm,min(min(la,lb),min(lc,le))), mx=max(lm,max(max(la,lb),max(lc,le)));
        if(mx-mn<.08) return m;
        vec2 y=normalize(vec2(-((la+lb)-(lc+le)), (la+lc)-(lb+le))+1e-5)*px;
        return (texture2D(t,u+y*.5).rgb+texture2D(t,u-y*.5).rgb)*.3+m*.4;
      }
      void main(){
        vec3 c=fxaa(vUv);
        #ifdef DERIN
        float z=Z(vUv);
        // hareket bulanıklığı: hızlı dönerken; eldeki silah net kalır
        if(z>1.8 && dot(hiz,hiz)>0.000004){ vec3 s=c; float n=1.0; for(int i=-2;i<=2;i++){ if(i==0) continue; vec2 u=vUv+hiz*float(i)*.25; if(Z(u)>1.8){ s+=texture2D(t,u).rgb; n+=1.0; } } c=s/n; }
        // ortam gölgesi: karşılıklı örnek çiftleri düz yüzeyi gölgelemez
        if(z>1.2 && z<90.0){
          float r=clamp(.55/z,.004,.05), ao=0.0;
          for(int i=0;i<4;i++){ float a=float(i)*.785398+.4; vec2 o=vec2(cos(a)/oran,sin(a))*r*(mod(float(i),2.0)<.5?1.0:.55);
            float f=z-(Z(vUv+o)+Z(vUv-o))*.5; ao+=smoothstep(.015+z*.002,.25,f)*(1.0-smoothstep(1.0,2.5,f)); }
          c*=1.0-ao*.17*(1.0-smoothstep(45.0,90.0,z));
        }
        #endif
        c+=texture2D(b,vUv).rgb*1.15;
        gl_FragColor=vec4(c,1.0);
      }`, { t: { value: null }, b: { value: null }, d: { value: null }, px: { value: new T.Vector2() }, hiz: { value: new T.Vector2() }, yakin: { value: kam.near }, uzak: { value: kam.far }, oran: { value: 1 } }, derinlikVar ? { DERIN: 1 } : {});
    const sah = new T.Scene(), cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), dortgen = new T.Mesh(new T.PlaneGeometry(2, 2), son); dortgen.frustumCulled = false; sah.add(dortgen);
    const gec = (m, t) => { dortgen.material = m; R.setRenderTarget(t); ciz(sah, cam); };
    const boyut = new T.Vector2(), oncekiYon = new T.Vector3(0, 0, -1), yon = new T.Vector3(), q = new T.Quaternion(), v = new T.Vector3();
    let W = 0, H = 0, asil, k1, k2, onceki = 0, yavas = 0, say = 0;
    R.render = (sh, k) => {
      if (k !== kam || !acikMi()) return ciz(sh, k);
      R.getDrawingBufferSize(boyut);
      if (boyut.x !== W || boyut.y !== H) {
        W = boyut.x; H = boyut.y; [asil, k1, k2].forEach(t => t && t.dispose());
        asil = hedef(W, H, true); k1 = hedef(Math.max(1, W >> 2), Math.max(1, H >> 2)); k2 = hedef(k1.width, k1.height);
      }
      R.setRenderTarget(asil); ciz(sh, k);
      parlak.uniforms.t.value = asil.texture; parlak.uniforms.px.value.set(1 / W, 1 / H); gec(parlak, k1);
      for (const g of derinlikVar ? [1, 2] : [1.5]) {
        bulanik.uniforms.t.value = k1.texture; bulanik.uniforms.yon.value.set(g / k1.width, 0); gec(bulanik, k2);
        bulanik.uniforms.t.value = k2.texture; bulanik.uniforms.yon.value.set(0, g / k1.height); gec(bulanik, k1);
      }
      // kamera dönüş hızı (ekran koordinatında)
      kam.getWorldDirection(yon); kam.getWorldQuaternion(q).invert(); v.copy(oncekiYon).applyQuaternion(q); oncekiYon.copy(yon);
      const tn = Math.tan(kam.fov * Math.PI / 360), u = son.uniforms;
      if (v.z < -.5) u.hiz.value.set(v.x / -v.z / (tn * kam.aspect), v.y / -v.z / tn).multiplyScalar(.3).clampLength(0, .03); else u.hiz.value.set(0, 0);
      u.t.value = asil.texture; u.b.value = k1.texture; u.d.value = asil.depthTexture || null; u.px.value.set(1 / W, 1 / H); u.oran.value = kam.aspect;
      gec(son, null);
      // zayıf telefonda uzun süre yavaşsa kendini kapat
      const t = performance.now(), dt = t - onceki; onceki = t;
      if (dt < 500) { say += dt; yavas += dt > 45 ? dt : 0; if (say > 8000) { if (yavas > say * .4) yavasKapat(); say = yavas = 0; } }
    };
  }
  return { normalHarita, kaya, ortam, kur };
})();
