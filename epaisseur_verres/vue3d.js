/*
 * Vue 3D des deux verres taillés (et du cercle de la monture) avec three.js.
 * Repère en mm : X vers la droite de l'observateur, Y vers le haut, Z vers l'observateur
 * (la face avant des verres regarde vers +Z). Rotation à la souris / au doigt, zoom molette / pincement.
 */
(function (racine) {
  "use strict";
  const E = racine.Epaisseur;

  /**
   * Groupe de vues synchronisées : même orientation et même zoom pour toutes ses vues
   * (comparaison côte à côte). Une vue créée sans groupe a le sien.
   */
  function groupe() {
    return { etat: { rx: 0.35, ry: -0.6, dist: 300 }, membres: [] };
  }

  function creer(canvas, grp) {
    grp = grp || groupe();
    const THREE = racine.THREE;
    if (!THREE) throw new Error("La bibliothèque 3D n'a pas pu être chargée (connexion internet requise).");
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, racine.devicePixelRatio || 1));
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(28, 2, 1, 2000);
    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const l1 = new THREE.DirectionalLight(0xffffff, 0.75); l1.position.set(-60, 80, 120); scene.add(l1);
    const l2 = new THREE.DirectionalLight(0xffffff, 0.35); l2.position.set(80, -40, -100); scene.add(l2);
    const pivot = new THREE.Group();
    scene.add(pivot);

    const etat = grp.etat;
    const cadre = { largeur: 150, hauteur: 60 };
    const toutes = () => grp.membres.forEach((m) => m.redimensionner());
    // Étiquettes HTML accrochées à un point 3D (ex. « 8,4 mm » au bord le plus épais).
    let reperes = [];
    const calque = canvas.parentElement;
    function viderEtiquettes() {
      reperes.forEach((r) => r.el && r.el.remove());
      reperes = [];
    }
    function placerEtiquettes() {
      const w = canvas.clientWidth, h = canvas.clientHeight, v = new THREE.Vector3();
      for (const r of reperes) {
        if (!r.el) {
          r.el = document.createElement("div");
          r.el.className = "etiquette3d";
          r.el.innerHTML = `<i></i><b></b>`;
          r.el.querySelector("b").textContent = r.texte;
          r.el.dataset.ton = r.ton || "marine";
          calque.appendChild(r.el);
        }
        r.objet.getWorldPosition(v).project(camera);
        const x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
        const gauche = x > w - 90; // près du bord droit : l'étiquette part vers la gauche
        r.el.classList.toggle("vers-gauche", gauche);
        r.el.style.left = `${x}px`;
        r.el.style.top = `${y}px`;
        r.el.hidden = v.z > 1;
      }
    }
    function cadrer() {
      if (!canvas.clientWidth || !canvas.clientHeight) return; // vue masquée
      const w = canvas.clientWidth, h = canvas.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const t = 2 * Math.tan((camera.fov * Math.PI) / 360);
      const ajust = Math.max(cadre.largeur / (t * camera.aspect), cadre.hauteur / t);
      camera.position.set(0, 0, ajust * 1.4 * (etat.dist / 300));
      camera.lookAt(0, 0, 0);
      pivot.rotation.set(etat.rx, etat.ry, 0);
      renderer.render(scene, camera);
      placerEtiquettes();
    }

    // Interaction : glisser pour tourner, molette ou pincement pour zoomer.
    const pointeurs = new Map();
    let ecart0 = 0, dist0 = 300;
    canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointeurs.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointeurs.size === 2) {
        const [a, b] = [...pointeurs.values()];
        ecart0 = Math.hypot(a[0] - b[0], a[1] - b[1]); dist0 = etat.dist;
      }
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!pointeurs.has(e.pointerId)) return;
      const [x0, y0] = pointeurs.get(e.pointerId);
      pointeurs.set(e.pointerId, [e.clientX, e.clientY]);
      if (pointeurs.size === 1) {
        etat.ry += (e.clientX - x0) * 0.01;
        etat.rx = Math.max(-1.5, Math.min(1.5, etat.rx + (e.clientY - y0) * 0.01));
      } else if (pointeurs.size === 2) {
        const [a, b] = [...pointeurs.values()];
        const ecart = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (ecart0 > 0) etat.dist = Math.max(60, Math.min(600, (dist0 * ecart0) / ecart));
      }
      toutes();
    });
    const fin = (e) => pointeurs.delete(e.pointerId);
    canvas.addEventListener("pointerup", fin);
    canvas.addEventListener("pointercancel", fin);
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      etat.dist = Math.max(60, Math.min(600, etat.dist * (1 + Math.sign(e.deltaY) * 0.1)));
      toutes();
    }, { passive: false });

    function vider() {
      while (pivot.children.length) {
        const o = pivot.children.pop();
        o.traverse((x) => { x.geometry?.dispose(); x.material?.dispose(); });
      }
    }

    /**
     * res : résultat du calcul ({ od, og, p: {A, B, DBL}, cercl }).
     * opts : { rampe(t) -> "rgb(...)", cadre (couleur CSS), exag, voirCercle,
     *          oeil ('OD' | 'OG' pour un seul verre centré), echelle ({ tMin, tMax } commune
     *          à plusieurs vues), fixeZ (true : pas de recentrage, verres comparables) }
     */
    function maj(res, opts) {
      vider();
      viderEtiquettes();
      const exag = opts.exag || 1;
      const { A, DBL } = res.p;
      const verres = [res.od, res.og].filter((r) => !opts.oeil || r.oeil === opts.oeil);
      const tMin = opts.echelle ? opts.echelle.tMin : Math.min(...verres.map((r) => Math.min(r.centre, r.bordMin.e)));
      const tMax = opts.echelle ? opts.echelle.tMax : Math.max(...verres.map((r) => Math.max(r.centre, r.bordMax.e)));
      const couleur = (t) => new THREE.Color(opts.rampe((t - tMin) / Math.max(0.01, tMax - tMin)));
      const maquette = opts.style === "maquette";
      const cercl = res.cercl && opts.voirCercle ? res.cercl : null;
      for (const r of verres) {
        const xc = opts.oeil ? 0 : ((A + DBL) / 2) * (r.oeil === "OD" ? -1 : 1);
        const sens = r.oeil === "OD" ? 1 : -1; // u (nasal > 0) -> X monde
        if (maquette) verreMaquette(THREE, r, xc, sens, exag, cercl).forEach((o) => pivot.add(o));
        else pivot.add(verre(THREE, r, xc, sens, exag, couleur));
        if (cercl) cercle(THREE, r, cercl, xc, sens, exag, opts.cadre, maquette).forEach((o) => pivot.add(o));
        if (opts.etiquette) {
          // Repère au point le plus épais du bord, à mi-épaisseur, juste à l'extérieur du verre.
          const i = r.bords.indexOf(Math.max(...r.bords));
          const [u, v] = r._contour[i];
          const [X, Y] = r._versOC([u, v]);
          const f = r._geo.faces(X, Y), e = r.centre + f.arriere - f.avant;
          const o = new THREE.Object3D();
          o.position.set(xc + sens * u * 1.02, v * 1.02, -f.avant - (exag * e) / 2);
          pivot.add(o);
          reperes.push({ objet: o, ...opts.etiquette });
        }
      }
      // Recentrage en profondeur sur le milieu des verres.
      if (!opts.fixeZ) {
        const boite = new THREE.Box3().setFromObject(pivot);
        const centreZ = (boite.min.z + boite.max.z) / 2;
        pivot.children.forEach((o) => { o.position.z -= centreZ; });
      } else {
        pivot.children.forEach((o) => { o.position.z += 3; }); // pivot à peu près au milieu du verre
      }
      // opts.cadrage : même cadrage pour plusieurs vues (ex. comparer deux montures de tailles différentes)
      cadre.largeur = opts.cadrage ? opts.cadrage.largeur : (opts.oeil ? A + 10 : 2 * A + DBL + 10);
      cadre.hauteur = opts.cadrage ? opts.cadrage.hauteur : res.p.B + 16;
      cadrer();
    }

    /** Oriente toutes les vues du groupe : nom de vue ou [rx, ry] ; anim = transition douce. */
    function vue(nom, anim) {
      const vues = { face: [0, 0], profil: [0, -Math.PI / 2], dessus: [Math.PI / 2, 0], troisQuarts: [0.35, -0.6], arriere: [0, Math.PI] };
      const [cx, cy] = Array.isArray(nom) ? nom : vues[nom] || vues.troisQuarts;
      const reduit = racine.matchMedia && racine.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!anim || reduit || !racine.requestAnimationFrame) { etat.rx = cx; etat.ry = cy; toutes(); return; }
      const x0 = etat.rx, y0 = etat.ry, t0 = performance.now();
      const pas = (t) => {
        const k = Math.min(1, (t - t0) / 320), e = 1 - Math.pow(1 - k, 3);
        etat.rx = x0 + (cx - x0) * e; etat.ry = y0 + (cy - y0) * e;
        toutes();
        if (k < 1) racine.requestAnimationFrame(pas);
      };
      racine.requestAnimationFrame(pas);
    }

    const instance = { maj, vue, redimensionner: cadrer };
    grp.membres.push(instance);
    return instance;
  }

  // Sous-échantillonne le contour pour un maillage léger.
  function echantillon(contour, n) {
    const pas = contour.length / n;
    return Array.from({ length: n }, (_, i) => contour[Math.floor(i * pas)]);
  }

  function verre(THREE, r, xc, sens, exag, couleur) {
    const N = 144, R = 22;
    const contour = echantillon(r._contour, N);
    const pos = [], col = [], idx = [];
    const ajout = (u, v, avant) => {
      const [X, Y] = r._versOC([u, v]);
      const f = r._geo.faces(X, Y);
      const t = r.centre + f.arriere - f.avant;
      const zAvant = -f.avant;
      pos.push(xc + sens * u, v, avant ? zAvant : zAvant - exag * t);
      const c = couleur(t);
      col.push(c.r, c.g, c.b);
      return pos.length / 3 - 1;
    };
    for (const face of [true, false]) {
      const centre = ajout(0, 0, face);
      const anneaux = [];
      for (let j = 1; j <= R; j++) anneaux.push(contour.map(([u, v]) => ajout((u * j) / R, (v * j) / R, face)));
      for (let i = 0; i < N; i++) {
        const i2 = (i + 1) % N;
        tri(idx, face, centre, anneaux[0][i], anneaux[0][i2]);
        for (let j = 1; j < R; j++) {
          const a = anneaux[j - 1][i], b = anneaux[j - 1][i2], c = anneaux[j][i], d = anneaux[j][i2];
          tri(idx, face, a, c, d); tri(idx, face, a, d, b);
        }
      }
    }
    // Tranche : quadrilatères entre le dernier anneau avant et arrière.
    const debutArriere = 1 + N * R;
    for (let i = 0; i < N; i++) {
      const i2 = (i + 1) % N;
      const a = 1 + N * (R - 1) + i, b = 1 + N * (R - 1) + i2;
      const c = debutArriere + 1 + N * (R - 1) + i, d = debutArriere + 1 + N * (R - 1) + i2;
      tri(idx, true, a, c, d); tri(idx, true, a, d, b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.MeshPhongMaterial({
      vertexColors: true, transparent: true, opacity: 0.82, shininess: 90,
      specular: 0x333333, side: THREE.DoubleSide, depthWrite: false,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = 2;
    return mesh;
  }

  /**
   * Rendu « maquette » : faces bleu très clair translucides, tranche bleu ciel, parties de la
   * tranche hors du cercle en ambre (débord devant / derrière).
   */
  function verreMaquette(THREE, r, xc, sens, exag, cercl) {
    const N = 144, R = 18;
    const contour = echantillon(r._contour, N);
    const point = (u, v) => {
      const [X, Y] = r._versOC([u, v]);
      const f = r._geo.faces(X, Y);
      const t = r.centre + f.arriere - f.avant;
      return { x: xc + sens * u, y: v, zAv: -f.avant, zAr: -f.avant - exag * t, e: t };
    };
    // Faces avant et arrière
    const pos = [], idx = [];
    for (const avant of [true, false]) {
      const base = pos.length / 3;
      const p0 = point(0, 0); pos.push(p0.x, p0.y, avant ? p0.zAv : p0.zAr);
      for (let j = 1; j <= R; j++) for (const [u, v] of contour) {
        const p = point((u * j) / R, (v * j) / R); pos.push(p.x, p.y, avant ? p.zAv : p.zAr);
      }
      const id = (j, i) => base + 1 + (j - 1) * N + i;
      for (let i = 0; i < N; i++) {
        const i2 = (i + 1) % N;
        tri(idx, avant, base, id(1, i), id(1, i2));
        for (let j = 2; j <= R; j++) { tri(idx, avant, id(j - 1, i), id(j, i), id(j, i2)); tri(idx, avant, id(j - 1, i), id(j, i2), id(j - 1, i2)); }
      }
    }
    const gF = new THREE.BufferGeometry();
    gF.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    gF.setIndex(idx); gF.computeVertexNormals();
    const faces = new THREE.Mesh(gF, new THREE.MeshPhongMaterial({
      color: 0xbfe3fb, transparent: true, opacity: 0.62, shininess: 120, specular: 0x9ec5ff, side: THREE.DoubleSide, depthWrite: false,
    }));
    faces.renderOrder = 3;

    // Tranche en trois bandes : devant le cercle, dans le cercle, derrière le cercle.
    const pT = [], cT = [], iT = [];
    const ciel = new THREE.Color(0x7dd3fc), ambre = new THREE.Color(0xf59e0b);
    const bords = contour.map(([u, v]) => {
      const p = point(u, v);
      let z1 = p.zAv, z2 = p.zAr;
      if (cercl) {
        const b = E.positionBiseau(p.e, cercl), zB = p.zAv - exag * b, D = exag * cercl.profondeur;
        z1 = Math.min(p.zAv, Math.max(p.zAr, zB + D / 2));
        z2 = Math.max(p.zAr, Math.min(p.zAv, zB - D / 2));
      }
      return { p, z: [p.zAv, z1, z2, p.zAr] };
    });
    for (let bande = 0; bande < 3; bande++) {
      const c = bande === 1 ? ciel : ambre;
      for (let i = 0; i < N; i++) {
        const a = bords[i], b = bords[(i + 1) % N], n0 = pT.length / 3;
        pT.push(a.p.x, a.p.y, a.z[bande], a.p.x, a.p.y, a.z[bande + 1], b.p.x, b.p.y, b.z[bande], b.p.x, b.p.y, b.z[bande + 1]);
        for (let k = 0; k < 4; k++) cT.push(c.r, c.g, c.b);
        iT.push(n0, n0 + 1, n0 + 3, n0, n0 + 3, n0 + 2);
      }
    }
    const gT = new THREE.BufferGeometry();
    gT.setAttribute("position", new THREE.Float32BufferAttribute(pT, 3));
    gT.setAttribute("color", new THREE.Float32BufferAttribute(cT, 3));
    gT.setIndex(iT); gT.computeVertexNormals();
    const tranche = new THREE.Mesh(gT, new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 60, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }));
    tranche.renderOrder = 2;
    return [tranche, faces];
  }

  function tri(idx, direct, a, b, c) {
    if (direct) idx.push(a, b, c); else idx.push(a, c, b);
  }

  // Cercle de la monture : tube à section rectangulaire centré sur le biseau du verre.
  function cercle(THREE, r, cercl, xc, sens, exag, couleurCadre, nervures) {
    const N = 144, larg = 2.2, recouvrement = 0.6;
    const contour = echantillon(r._contour, N);
    const D = cercl.profondeur;
    const pos = [], idx = [];
    contour.forEach(([u, v], i) => {
      const [up, vp] = contour[(i + N - 1) % N], [un, vn] = contour[(i + 1) % N];
      let nx = vn - vp, ny = -(un - up); // normale sortante (contour parcouru dans le sens trigo)
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const [X, Y] = r._versOC([u, v]);
      const f = r._geo.faces(X, Y);
      const e = r.centre + f.arriere - f.avant;
      const b = E.positionBiseau(e, cercl);
      const zB = -f.avant - exag * b;
      const zAv = zB + (exag * D) / 2, zAr = zB - (exag * D) / 2;
      for (const [d, z] of [[-recouvrement, zAv], [larg, zAv], [larg, zAr], [-recouvrement, zAr]])
        pos.push(xc + sens * (u + nx * d), v + ny * d, z);
    });
    for (let i = 0; i < N; i++) {
      const i2 = (i + 1) % N;
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4;
        const a = i * 4 + k, b = i * 4 + k2, c = i2 * 4 + k, d = i2 * 4 + k2;
        idx.push(a, c, d, a, d, b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    // polygonOffset : le cercle recule d'un cheveu pour que les nervures restent visibles dessus
    const m = new THREE.MeshPhongMaterial({ color: new THREE.Color(couleurCadre), shininess: 40, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = 1;
    if (!nervures) return [mesh];
    // Nervures claires sur l'extérieur du cercle (lecture de la profondeur, comme sur la maquette).
    const lp = [];
    const pt = (k) => [pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]];
    for (let i = 0; i < N; i += 3) {
      const o1 = pt(i * 4 + 1), o2 = pt(i * 4 + 2); // arête extérieure avant -> arrière
      lp.push(...o1, ...o2);
    }
    const gl = new THREE.BufferGeometry();
    gl.setAttribute("position", new THREE.Float32BufferAttribute(lp, 3));
    const lignes = new THREE.LineSegments(gl, new THREE.LineBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.75 }));
    lignes.renderOrder = 1;
    return [mesh, lignes];
  }

  racine.Vue3D = { creer, groupe };
})(typeof self !== "undefined" ? self : this);
