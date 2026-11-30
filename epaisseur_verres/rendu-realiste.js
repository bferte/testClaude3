/*
 * Rendu « réaliste » des verres taillés (three.js r147, matériaux physiques) :
 * verre transparent qui réfracte selon l'indice réel, reflets de traitement antireflet
 * (irisation verte), tranche polie légèrement dépolie, monture acétate brillante ou métal,
 * éclairage de studio (environnement), mire de lecture en fond pour voir la réfraction,
 * ombre au sol. Même géométrie que le calcul (contour, faces, épaisseurs, biseau).
 *
 * Même interface que rendu-maquette.js : creer(canvas, { calque, surCamera }) -> { maj, camera, redessiner }.
 */
(function (racine) {
  "use strict";
  const E = racine.Epaisseur;
  const fmt = (v, d = 1) => Number(v).toFixed(d).replace(".", ",");
  const CAMERAS = { "34": [0.28, -0.62], profile: [0.05, -1.48], top: [1.32, -0.15], heatmap: [0, 0] };

  /** Charge three.js r147 et l'environnement de studio, une seule fois. */
  let chargement = null;
  function charger() {
    if (racine.THREE && racine.THREE.RoomEnvironment && racine.THREE.REVISION === "147") return Promise.resolve();
    if (chargement) return chargement;
    const script = (src) => new Promise((ok, ko) => {
      const s = document.createElement("script");
      s.src = src; s.onload = ok; s.onerror = () => ko(new Error("chargement impossible : " + src));
      document.head.appendChild(s);
    });
    const base = "https://cdn.jsdelivr.net/npm/three@0.147.0/";
    chargement = script(base + "build/three.min.js").then(() => script(base + "examples/js/environments/RoomEnvironment.js"));
    chargement.catch(() => { chargement = null; });
    return chargement;
  }

  /** Fonds disponibles (générés, sans image externe), plus l'image importée par l'utilisateur. */
  const FONDS = {
    mire: "Mire de lecture", texte: "Page de texte", damier: "Damier", rayures: "Rayures",
    studio: "Studio uni", paysage: "Paysage", image: "Votre image…",
  };

  /** Dessine un fond dans un canvas carré 1024 px et en fait une texture. */
  function textureFond(THREE, type, image) {
    const T = 1024, c = document.createElement("canvas");
    c.width = c.height = T;
    const g = c.getContext("2d");
    const quadrillage = (couleur) => {
      g.strokeStyle = couleur; g.lineWidth = 1;
      for (let k = 0; k <= T; k += 32) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, T); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(T, k); g.stroke(); }
    };
    if (type === "image" && image) {
      // image « couvrante » centrée
      const k = Math.max(T / image.width, T / image.height), w = image.width * k, h = image.height * k;
      g.drawImage(image, (T - w) / 2, (T - h) / 2, w, h);
    } else if (type === "texte") {
      g.fillStyle = "#fbfaf7"; g.fillRect(0, 0, T, T);
      g.fillStyle = "rgba(30,41,59,.75)"; g.textBaseline = "top";
      const phrase = "Le verre aminci réduit l'épaisseur au bord et le poids sur le nez. Plus l'indice est élevé, plus la courbure nécessaire est faible pour une même correction. ";
      g.font = '600 30px Georgia, "Times New Roman", serif';
      g.fillText("Calibre & Épaisseur", 90, 70);
      g.font = '20px Georgia, "Times New Roman", serif';
      let y = 130, texte = phrase.repeat(12).split(" "), ligne = "";
      for (const mot of texte) {
        const essai = ligne ? ligne + " " + mot : mot;
        if (g.measureText(essai).width > T - 180) { g.fillText(ligne, 90, y); y += 30; ligne = mot; if (y > T - 80) break; }
        else ligne = essai;
      }
    } else if (type === "damier") {
      for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) {
        g.fillStyle = (i + j) % 2 ? "#1e293b" : "#f1f5f9"; g.fillRect(i * 64, j * 64, 64, 64);
      }
    } else if (type === "rayures") {
      g.fillStyle = "#f1f5f9"; g.fillRect(0, 0, T, T);
      g.fillStyle = "#1e3a5f";
      for (let k = 0; k < T; k += 40) g.fillRect(k, 0, 14, T);
    } else if (type === "studio") {
      const grad = g.createRadialGradient(T / 2, T * 0.42, 40, T / 2, T / 2, T * 0.75);
      grad.addColorStop(0, "#ffffff"); grad.addColorStop(1, "#cfd8e3");
      g.fillStyle = grad; g.fillRect(0, 0, T, T);
    } else if (type === "paysage") {
      const ciel = g.createLinearGradient(0, 0, 0, T * 0.62);
      ciel.addColorStop(0, "#5aa9e6"); ciel.addColorStop(1, "#d8ecfa");
      g.fillStyle = ciel; g.fillRect(0, 0, T, T);
      g.fillStyle = "#fff6d6"; g.beginPath(); g.arc(T * 0.74, T * 0.2, 46, 0, 7); g.fill();
      const montagnes = [[0.62, "#8aa4bf", 0.35], [0.68, "#5f7f9d", 0.5], [0.74, "#3d6b4f", 0.8]];
      for (const [base, coul, amp] of montagnes) {
        g.fillStyle = coul; g.beginPath(); g.moveTo(0, T);
        for (let x = 0; x <= T; x += 16) g.lineTo(x, T * base - amp * 90 * (Math.sin(x / 97 + base * 9) * 0.6 + Math.sin(x / 41 + base * 4) * 0.4 + 1));
        g.lineTo(T, T); g.closePath(); g.fill();
      }
      g.fillStyle = "#4f7d3a"; g.fillRect(0, T * 0.8, T, T * 0.2);
    } else { // mire de lecture
      g.fillStyle = "#eef2f6"; g.fillRect(0, 0, T, T);
      quadrillage("rgba(100,116,139,.16)");
      g.fillStyle = "rgba(30,41,59,.22)"; g.textAlign = "center"; g.textBaseline = "middle";
      const lettres = ["E  F  P", "T  O  Z  L", "P  E  D  C  F", "E  D  F  C  Z  P", "F  E  L  O  P  Z  D", "D  E  F  P  O  T  E  C"];
      let y = 120;
      lettres.forEach((l, i) => {
        const t = 58 - i * 7;
        g.font = `700 ${t}px "Helvetica Neue", Arial, sans-serif`;
        g.fillText(l, 512, y);
        y += t + 46;
      });
      g.fillStyle = "rgba(30,41,59,.14)";
      for (let k = 0; k < 9; k++) g.fillRect(150, y + k * 22, 724 - (k % 3) * 90, 7);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    return tex;
  }

  function textureOmbre(THREE) {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(15,41,74,.38)"); grad.addColorStop(1, "rgba(15,41,74,0)");
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  }

  function echantillon(contour, n) {
    const pas = contour.length / n;
    return Array.from({ length: n }, (_, i) => contour[Math.floor(i * pas)]);
  }

  /** Géométries du verre : faces (avant + arrière) et tranche, repère x > 0 temporal, z > 0 vers l'observateur. */
  function geometriesVerre(THREE, r, exag, retrait = 0) {
    const N = 160, R = 26;
    // Avec un cercle, le verre s'arrête au bord intérieur du cercle (la partie logée dans la rainure
    // est cachée par la monture) : le cercle reste opaque, on ne le voit pas à travers le verre.
    const brut = echantillon(r._contour, N);
    const contour = brut.map(([u, v], i) => {
      if (!retrait) return [u, v];
      const [up, vp] = brut[(i + N - 1) % N], [un, vn] = brut[(i + 1) % N];
      let nx = vn - vp, ny = -(un - up);
      const l = Math.hypot(nx, ny) || 1;
      return [u - (nx / l) * retrait, v - (ny / l) * retrait];
    });
    const point = (u, v) => {
      const [X, Y] = r._versOC([u, v]);
      const f = r._geo.faces(X, Y);
      const t = r.centre + f.arriere - f.avant;
      return [-u, v, -f.avant, -f.avant - exag * t];
    };
    // décalage en profondeur : milieu de la tranche moyenne à z = 0
    let zMoy = 0;
    const bords = contour.map(([u, v]) => { const p = point(u, v); zMoy += (p[2] + p[3]) / 2; return p; });
    zMoy /= N;
    const pos = [], idx = [];
    for (const avant of [true, false]) {
      const base = pos.length / 3;
      const p0 = point(0, 0); pos.push(p0[0], p0[1], (avant ? p0[2] : p0[3]) - zMoy);
      for (let j = 1; j <= R; j++) for (const [u, v] of contour) {
        const p = point((u * j) / R, (v * j) / R); pos.push(p[0], p[1], (avant ? p[2] : p[3]) - zMoy);
      }
      const id = (j, i) => base + 1 + (j - 1) * N + i;
      const tri = (a, b, c) => (avant ? idx.push(a, c, b) : idx.push(a, b, c)); // normales vers l'extérieur
      for (let i = 0; i < N; i++) {
        const i2 = (i + 1) % N;
        tri(base, id(1, i), id(1, i2));
        for (let j = 2; j <= R; j++) { tri(id(j - 1, i), id(j, i), id(j, i2)); tri(id(j - 1, i), id(j, i2), id(j - 1, i2)); }
      }
    }
    const faces = new THREE.BufferGeometry();
    faces.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    faces.setIndex(idx); faces.computeVertexNormals();

    const pT = [], iT = [];
    bords.forEach((p) => { pT.push(p[0], p[1], p[2] - zMoy, p[0], p[1], p[3] - zMoy); });
    for (let i = 0; i < N; i++) {
      const a = 2 * i, b = 2 * ((i + 1) % N);
      iT.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const tranche = new THREE.BufferGeometry();
    tranche.setAttribute("position", new THREE.Float32BufferAttribute(pT, 3));
    tranche.setIndex(iT); tranche.computeVertexNormals();
    return { faces, tranche, zMoy, point };
  }

  /** Cercle de monture : tube à section arrondie centré sur le biseau. */
  function geometrieCercle(THREE, r, cercl, exag, zMoy, metal) {
    const N = 180, S = 16;
    const contour = echantillon(r._contour, N);
    const D = exag * cercl.profondeur, L = metal ? 1.5 : 3.4, rec = 0.55;
    const dc = (L - rec) / 2, dl = (L + rec) / 2;
    const pos = [], idx = [];
    contour.forEach(([u, v], i) => {
      const [up, vp] = contour[(i + N - 1) % N], [un, vn] = contour[(i + 1) % N];
      let nx = vn - vp, ny = -(un - up);
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const [X, Y] = r._versOC([u, v]);
      const f = r._geo.faces(X, Y);
      const e = r.centre + f.arriere - f.avant;
      const zG = -f.avant - exag * E.positionBiseau(e, cercl) - zMoy;
      for (let k = 0; k < S; k++) {
        const a = (2 * Math.PI * k) / S, c = Math.cos(a), s = Math.sin(a);
        const d = dc + dl * Math.sign(c) * Math.pow(Math.abs(c), 0.45);
        const h = (D / 2) * Math.sign(s) * Math.pow(Math.abs(s), 0.45);
        pos.push(-(u + nx * d), v + ny * d, zG + h);
      }
    });
    for (let i = 0; i < N; i++) for (let k = 0; k < S; k++) {
      const i2 = (i + 1) % N, k2 = (k + 1) % S;
      const a = i * S + k, b = i * S + k2, c = i2 * S + k, d = i2 * S + k2;
      idx.push(a, d, c, a, b, d); // faces orientées vers l'extérieur du tube (sinon le cercle paraît creux)
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  function creer(canvas, options = {}) {
    const THREE = racine.THREE;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(2, racine.devicePixelRatio || 1));
    renderer.outputEncoding = THREE.sRGBEncoding;
    // Pas de compression des tons : le fond vu à travers le verre garde la même blancheur que le fond direct.
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0xeef2f6, 1);
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
    const cam = new THREE.PerspectiveCamera(22, 2, 1, 5000);
    const cle = new THREE.DirectionalLight(0xffffff, 1.6); cle.position.set(-80, 140, 160); scene.add(cle);
    const contre = new THREE.DirectionalLight(0xdbeafe, 0.6); contre.position.set(120, -40, -120); scene.add(contre);

    // Fond : mire de lecture, fixe (on tient les verres devant)
    const fond = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: textureFond(THREE, "mire"), toneMapped: false }));
    fond.position.z = -70;
    scene.add(fond);
    const texOmbre = textureOmbre(THREE);

    const etat = { rotX: CAMERAS["34"][0], rotY: CAMERAS["34"][1], zoom: 1, camera: "34" };
    let objets = [], etiquettes = [], cadre = { largeur: 160, hauteur: 120, n: 2, pas: 80 };
    const calque = options.calque;

    function vider() {
      for (const o of objets) { scene.remove(o); o.traverse((x) => { x.geometry && x.geometry.dispose(); x.material && x.material.dispose && x.material.dispose(); }); }
      objets = [];
      etiquettes.forEach((e) => { e.pastille.remove(); e.legende.remove(); });
      etiquettes = [];
    }

    function dessiner() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
      const t = 2 * Math.tan((cam.fov * Math.PI) / 360);
      const dist = Math.max(cadre.largeur / (t * cam.aspect), cadre.hauteur / t) / etat.zoom;
      cam.position.set(0, 4, dist);
      cam.lookAt(0, 4, 0);
      // fond assez grand pour remplir la vue
      const hf = (dist + 70) * t * 1.15;
      fond.scale.set(hf * Math.max(1, cam.aspect), hf * Math.max(1, cam.aspect), 1);
      const face = etat.camera === "heatmap";
      for (const o of objets) if (o.userData.verre) o.rotation.set(face ? 0 : -etat.rotX, face ? 0 : -etat.rotY, 0, "XYZ");
      renderer.render(scene, cam);
      placerEtiquettes(w, h);
    }

    const v3 = () => new THREE.Vector3();
    function versEcran(obj, local, w, h) {
      const p = v3().copy(local);
      obj.localToWorld(p);
      p.project(cam);
      return [((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h];
    }
    function placerEtiquettes(w, h) {
      for (const e of etiquettes) {
        const [x, y] = versEcran(e.groupe, e.point, w, h);
        // vers l'extérieur de la scène : verres de gauche -> étiquette à gauche, sinon à droite (si la place le permet)
        const gauche = e.k < (e.n - 1) / 2 ? x - 120 > 0 : x + 120 > w;
        e.pastille.style.left = `${x}px`; e.pastille.style.top = `${y}px`;
        e.pastille.classList.toggle("vers-gauche", gauche);
        const [bx, by] = versEcran(e.sol, new THREE.Vector3(0, 0, 0), w, h);
        e.legende.style.left = `${bx}px`; e.legende.style.top = `${Math.min(by + 22, h - 18)}px`;
      }
    }

    /**
     * panneaux : [{ r, monture {A, B, cercle}, cercle (opts cerclage ou null), legende, evidence, erreur? }]
     * opts : { exag, voirCercle }
     */
    function maj(panneaux, opts) {
      vider();
      const n = panneaux.length;
      const largeurMax = Math.max(...panneaux.map((p) => p.monture.A));
      const hauteurMax = Math.max(...panneaux.map((p) => p.monture.B));
      const pas = largeurMax + 28;
      cadre = { largeur: n * pas, hauteur: hauteurMax + 78, n, pas };
      const exag = opts.exag || 1;
      panneaux.forEach((p, k) => {
        const x0 = (k - (n - 1) / 2) * pas;
        if (p.erreur || !p.r) return;
        const r = p.r, mat = r.materiau;
        const groupe = new THREE.Group();
        groupe.position.set(x0, 6, 0);
        groupe.userData.verre = true;
        const avecCercle = !!(opts.voirCercle && p.cercle);
        const geo = geometriesVerre(THREE, r, exag, avecCercle ? 0.7 : 0);
        const verre = new THREE.MeshPhysicalMaterial({
          color: 0xffffff, metalness: 0, roughness: 0, transmission: 1, ior: mat.n,
          thickness: Math.max(1, r.epMax), attenuationColor: new THREE.Color(0xe6f7ef), attenuationDistance: 80,
          specularIntensity: 0.35, clearcoat: 0.15, clearcoatRoughness: 0.02,
          iridescence: 0.7, iridescenceIOR: 1.55, iridescenceThicknessRange: [280, 420],
          envMapIntensity: 0.35, side: THREE.FrontSide,
        });
        const tranche = new THREE.MeshPhysicalMaterial({
          color: 0xeef8ff, metalness: 0, roughness: 0.35, transmission: 0.7, ior: mat.n, thickness: 3,
          attenuationColor: new THREE.Color(0xcfeadc), attenuationDistance: 25, envMapIntensity: 0.6, side: THREE.DoubleSide,
        });
        groupe.add(new THREE.Mesh(geo.faces, verre), new THREE.Mesh(geo.tranche, tranche));
        const metal = p.monture.cercle === "metal";
        if (avecCercle) {
          const mCercle = metal
            ? new THREE.MeshPhysicalMaterial({ color: 0xb9bec6, metalness: 1, roughness: 0.28, envMapIntensity: 1, side: THREE.DoubleSide })
            : new THREE.MeshPhysicalMaterial({ color: 0x0a1222, metalness: 0, roughness: 0.5, specularIntensity: 0.25,
                clearcoat: 0.3, clearcoatRoughness: 0.3, envMapIntensity: 0.25, side: THREE.DoubleSide });
          mCercle.transparent = false; mCercle.opacity = 1; // monture pleine
          groupe.add(new THREE.Mesh(geometrieCercle(THREE, r, p.cercle, exag, geo.zMoy, metal), mCercle));
        }
        scene.add(groupe); objets.push(groupe);
        // Ombre au sol (fixe)
        const sol = new THREE.Mesh(new THREE.PlaneGeometry(p.monture.A * 1.15, 18), new THREE.MeshBasicMaterial({ map: texOmbre, transparent: true, depthWrite: false }));
        sol.rotation.x = -Math.PI / 2;
        sol.position.set(x0, 6 - p.monture.B * 0.56 - 10, 0);
        scene.add(sol); objets.push(sol);
        // Étiquettes HTML : épaisseur au bord le plus épais + légende sous le verre
        if (calque) {
          const i = r.bords.indexOf(Math.max(...r.bords));
          const [u, v] = r._contour[i];
          const q = geo.point(u, v);
          const point = new THREE.Vector3(q[0] * 1.03, q[1] * 1.03, (q[2] + q[3]) / 2 - geo.zMoy);
          const pastille = document.createElement("div");
          pastille.className = "etiquette3d";
          pastille.dataset.ton = p.evidence ? "vert" : "marine";
          pastille.innerHTML = "<i></i><b></b>";
          pastille.querySelector("b").textContent = `${fmt(r.bordMax.e)} mm`;
          const legende = document.createElement("div");
          legende.className = "legende3d" + (p.evidence ? " evidence" : "");
          legende.textContent = `${p.legende} · ${fmt(r.poids)} g`;
          calque.append(pastille, legende);
          etiquettes.push({ groupe, point, pastille, legende, sol, k, n });
        }
      });
      dessiner();
    }

    // Interactions
    const pointeurs = new Map();
    let ecart0 = 0, zoom0 = 1;
    canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", (e) => {
      if (etat.camera === "heatmap") { etat.camera = "34"; options.surCamera && options.surCamera("34"); }
      canvas.setPointerCapture(e.pointerId);
      pointeurs.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointeurs.size === 2) { const [a, b] = [...pointeurs.values()]; ecart0 = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom0 = etat.zoom; }
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!pointeurs.has(e.pointerId)) return;
      const [x0, y0] = pointeurs.get(e.pointerId);
      pointeurs.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointeurs.size === 1) {
        etat.rotY += (e.clientX - x0) * 0.011;
        etat.rotX = Math.max(-1.35, Math.min(1.35, etat.rotX + (e.clientY - y0) * 0.011));
      } else if (pointeurs.size === 2 && ecart0) {
        const [a, b] = [...pointeurs.values()];
        etat.zoom = Math.max(0.68, Math.min(1.6, (zoom0 * Math.hypot(a[0] - b[0], a[1] - b[1])) / ecart0));
      }
      requestAnimationFrame(dessiner);
    });
    const fin = (e) => pointeurs.delete(e.pointerId);
    canvas.addEventListener("pointerup", fin);
    canvas.addEventListener("pointercancel", fin);
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      etat.zoom = Math.max(0.68, Math.min(1.6, etat.zoom * (e.deltaY > 0 ? 0.94 : 1.06)));
      requestAnimationFrame(dessiner);
    }, { passive: false });

    function camera(nom) {
      etat.camera = nom;
      if (nom === "heatmap") { dessiner(); return; }
      const [tx, ty] = CAMERAS[nom] || CAMERAS["34"];
      const reduit = racine.matchMedia && racine.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduit) { etat.rotX = tx; etat.rotY = ty; dessiner(); return; }
      const x0 = etat.rotX, y0 = etat.rotY, t0 = performance.now();
      const pasAnim = (t) => {
        const k = Math.min(1, (t - t0) / 320), e = 1 - Math.pow(1 - k, 3);
        etat.rotX = x0 + (tx - x0) * e; etat.rotY = y0 + (ty - y0) * e;
        dessiner();
        if (k < 1) requestAnimationFrame(pasAnim);
      };
      requestAnimationFrame(pasAnim);
    }

    /** Change le fond : type de FONDS ; pour « image », un HTMLImageElement chargé. */
    function changerFond(type, image) {
      const ancien = fond.material.map;
      fond.material.map = textureFond(THREE, type, image);
      fond.material.needsUpdate = true;
      if (ancien) ancien.dispose();
      dessiner();
    }

    return { maj, camera, redessiner: dessiner, fond: changerFond };
  }

  racine.RenduRealiste = { charger, creer, FONDS };
})(typeof self !== "undefined" ? self : this);
