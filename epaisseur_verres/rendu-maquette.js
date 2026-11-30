/*
 * Rendu « maquette » des verres (canvas 2D, perspective légère), repris du prototype UX/UI
 * opticien : face arrière translucide, tranche bleu ciel ombrée, cercle de monture par
 * facettes, face avant vitrée, cote d'épaisseur au bord le plus épais, ombre et légende.
 * Les données viennent du moteur calcul.js (contour réel, épaisseurs réelles, biseau).
 *
 * Repère du dessin (comme la maquette) : x > 0 côté temporal, y vers le haut, z > 0 vers
 * l'arrière (côté œil).
 */
(function (racine) {
  "use strict";
  const E = racine.Epaisseur;
  const fmt = (v, d = 1) => Number(v).toFixed(d).replace(".", ",");

  const CAMERAS = { "34": [0.28, -0.62], profile: [0.05, -1.48], top: [1.32, -0.15], heatmap: [0, 0] };

  function creer(canvas, options = {}) {
    const ctx = canvas.getContext("2d");
    const etat = { rotX: CAMERAS["34"][0], rotY: CAMERAS["34"][1], zoom: 1, camera: "34" };
    let scene = null; // { panneaux, opts }

    function dimensionner() {
      const dpr = racine.devicePixelRatio || 1;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return false;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return true;
    }

    function projeter(x, y, z, cx, cy, echelle) {
      const rotX = etat.camera === "heatmap" ? 0 : etat.rotX, rotY = etat.camera === "heatmap" ? 0 : etat.rotY;
      const cY = Math.cos(rotY), sY = Math.sin(rotY);
      const x1 = x * cY + z * sY, z1 = -x * sY + z * cY;
      const cX = Math.cos(rotX), sX = Math.sin(rotX);
      const y2 = y * cX - z1 * sX, z2 = y * sX + z1 * cX;
      const persp = 420 / (420 + z2 * 1.35);
      return { sx: cx + x1 * echelle * persp, sy: cy - y2 * echelle * persp, z: z2 };
    }

    /** Échantillons du contour (72 points) dans le repère du dessin, avec les épaisseurs réelles. */
    function echantillons(r, exag, cercl) {
      const n = 72, c = r._contour, pas = c.length / n, res = [];
      for (let k = 0; k < n; k++) {
        const i = Math.floor(k * pas);
        const [u, v] = c[i];
        const [X, Y] = r._versOC([u, v]);
        const f = r._geo.faces(X, Y);
        const e = r.bords[i];
        const b = cercl ? E.positionBiseau(e, cercl) : e / 2;
        const x = -u, y = v; // temporal à droite, comme la maquette
        res.push({ i, x, y, rad: Math.atan2(y, x), e, zFront: f.avant, zBack: f.avant + exag * e, zGroove: f.avant + exag * b });
      }
      return res;
    }

    function pastille(x, y, texte, vert) {
      ctx.save();
      ctx.font = '700 12px "Plus Jakarta Sans", Inter, sans-serif';
      const w = ctx.measureText(texte).width + 16, h = 24;
      ctx.fillStyle = vert ? "#059669" : "#0F294A";
      rectArrondi(x - w / 2, y - h / 2, w, h, 8); ctx.fill();
      ctx.fillStyle = "#FFFFFF"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(texte, x, y + 0.5);
      ctx.restore();
      return w;
    }

    function badgeFlottant(x, y, texte, principal) {
      ctx.save();
      ctx.font = "600 12px Inter, sans-serif";
      const w = ctx.measureText(texte).width + 22, h = 26;
      ctx.fillStyle = principal ? "#EFF6FF" : "#FFFFFF";
      ctx.strokeStyle = principal ? "#93C5FD" : "#CBD5E1";
      ctx.lineWidth = 1.2;
      rectArrondi(x - w / 2, y - h / 2, w, h, 13); ctx.fill(); ctx.stroke();
      ctx.fillStyle = principal ? "#0F294A" : "#475569"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(texte, x, y + 0.5);
      ctx.restore();
    }

    function rectArrondi(x, y, w, h, r) {
      ctx.beginPath();
      if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
      r = Math.min(r, h / 2, w / 2);
      ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    }

    /** Vue de face : épaisseur réelle en couleurs (même échelle pour tous les verres). */
    function dessinerCarte(p, cx, cy, echelle, ech, W) {
      const r = p.r, m = p.monture, cercle = p.cercle;
      const c = r._contour;
      const pasMm = Math.max(0.6, 2 / echelle);
      const b = E.boite(c);
      const couleur = (t) => {
        const k = Math.min(1, Math.max(0, (t - ech.tMin) / Math.max(0.01, ech.tMax - ech.tMin)));
        const stops = [[248, 250, 252], [186, 230, 253], [56, 189, 248], [29, 78, 216]];
        const pos = k * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(pos)), f = pos - i;
        return `rgb(${stops[i].map((v, j) => Math.round(v + (stops[i + 1][j] - v) * f)).join(",")})`;
      };
      for (let u = b.minU; u < b.maxU; u += pasMm)
        for (let v = b.minV; v < b.maxV; v += pasMm) {
          const um = u + pasMm / 2, vm = v + pasMm / 2;
          if (!E.dansPolygone(um, vm, c)) continue;
          ctx.fillStyle = couleur(E.epaisseurEn(r, um, vm));
          ctx.fillRect(cx - (u + pasMm) * echelle, cy - (v + pasMm) * echelle, pasMm * echelle + 0.7, pasMm * echelle + 0.7);
        }
      ctx.beginPath();
      c.forEach(([u, v], k) => { const x = cx - u * echelle, y = cy - v * echelle; k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.closePath();
      ctx.lineWidth = cercle ? (m.cercle === "acetate" ? 6 : 3) : 1.8;
      ctx.strokeStyle = cercle ? "#0F294A" : "#64748B";
      ctx.stroke();
      const ox = cx - r.decentrement.horizontal * echelle, oy = cy - r.decentrement.vertical * echelle;
      ctx.strokeStyle = "#0F294A"; ctx.lineWidth = 1.5; ctx.beginPath();
      ctx.moveTo(ox - 6, oy); ctx.lineTo(ox + 6, oy); ctx.moveTo(ox, oy - 6); ctx.lineTo(ox, oy + 6); ctx.stroke();
      badgeFlottant(cx, Math.min(cy + (m.B / 2) * echelle + 28, canvas.clientHeight - 16), `${p.legende} · max ${fmt(r.bordMax.e)} mm`, p.evidence);
    }

    function dessinerVerre(p, cx, cy, echelle, exag, voirCercle, W) {
      const r = p.r, m = p.monture;
      const cercl = voirCercle ? p.cercle : null;
      const D = cercl ? cercl.profondeur : 0;
      const metal = m.cercle === "metal";
      const ech = echantillons(r, exag, p.cercle);
      const pts = ech.map((s) => ({
        s,
        pFront: projeter(s.x, s.y, s.zFront, cx, cy, echelle),
        pBack: projeter(s.x, s.y, s.zBack, cx, cy, echelle),
        pRimFront: projeter(s.x * 1.045, s.y * 1.045, s.zGroove - (exag * D) / 2, cx, cy, echelle),
        pRimBack: projeter(s.x * 1.045, s.y * 1.045, s.zGroove + (exag * D) / 2, cx, cy, echelle),
      }));
      const n = pts.length;

      // Ombre portée douce
      ctx.save(); ctx.beginPath();
      ctx.ellipse(cx, cy + m.B * 0.56 * echelle + 18, m.A * 0.46 * echelle, 10, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(15, 41, 74, 0.08)"; ctx.fill(); ctx.restore();

      // Face arrière translucide
      ctx.save(); ctx.beginPath();
      pts.forEach((pt, k) => (k ? ctx.lineTo(pt.pBack.sx, pt.pBack.sy) : ctx.moveTo(pt.pBack.sx, pt.pBack.sy)));
      ctx.closePath();
      const gArr = ctx.createLinearGradient(cx - 80, cy - 60, cx + 80, cy + 70);
      gArr.addColorStop(0, "rgba(186, 230, 253, 0.42)"); gArr.addColorStop(0.5, "rgba(240, 249, 255, 0.25)"); gArr.addColorStop(1, "rgba(125, 211, 252, 0.50)");
      ctx.fillStyle = gArr; ctx.fill(); ctx.restore();

      // Tranche et cercle, facettes triées de la plus éloignée à la plus proche
      const quads = [];
      for (let k = 0; k < n; k++) {
        const a = pts[k], b = pts[(k + 1) % n];
        quads.push({ a, b, z: (a.pFront.z + a.pBack.z + b.pFront.z + b.pBack.z) / 4 });
      }
      quads.sort((q1, q2) => q2.z - q1.z);
      for (const { a, b } of quads) {
        ctx.beginPath();
        ctx.moveTo(a.pFront.sx, a.pFront.sy); ctx.lineTo(b.pFront.sx, b.pFront.sy);
        ctx.lineTo(b.pBack.sx, b.pBack.sy); ctx.lineTo(a.pBack.sx, a.pBack.sy); ctx.closePath();
        const ombre = 0.5 + 0.5 * Math.cos(a.s.rad - 0.7);
        ctx.fillStyle = `rgba(${Math.round(115 + 55 * ombre)}, ${Math.round(190 + 45 * ombre)}, 250, ${0.68 + 0.18 * ombre})`;
        ctx.fill();
        ctx.strokeStyle = "rgba(147, 197, 253, 0.35)"; ctx.lineWidth = 0.6; ctx.stroke();
        if (cercl) {
          ctx.beginPath();
          ctx.moveTo(a.pRimFront.sx, a.pRimFront.sy); ctx.lineTo(b.pRimFront.sx, b.pRimFront.sy);
          ctx.lineTo(b.pRimBack.sx, b.pRimBack.sy); ctx.lineTo(a.pRimBack.sx, a.pRimBack.sy); ctx.closePath();
          const lum = metal ? Math.round(120 + 75 * ombre) : Math.round(18 + 26 * ombre);
          ctx.fillStyle = metal ? `rgb(${lum}, ${lum + 8}, ${lum + 18})` : `rgb(${lum}, ${lum + 22}, ${lum + 52})`;
          ctx.fill();
        }
      }

      // Face avant vitrée
      ctx.save(); ctx.beginPath();
      pts.forEach((pt, k) => (k ? ctx.lineTo(pt.pFront.sx, pt.pFront.sy) : ctx.moveTo(pt.pFront.sx, pt.pFront.sy)));
      ctx.closePath();
      const gAv = ctx.createLinearGradient(cx - 75, cy - 75, cx + 65, cy + 65);
      gAv.addColorStop(0, "rgba(255, 255, 255, 0.52)"); gAv.addColorStop(0.35, "rgba(224, 242, 254, 0.22)");
      gAv.addColorStop(0.7, "rgba(186, 230, 253, 0.18)"); gAv.addColorStop(1, "rgba(255, 255, 255, 0.42)");
      ctx.fillStyle = gAv; ctx.fill();
      if (cercl) {
        ctx.beginPath();
        pts.forEach((pt, k) => (k ? ctx.lineTo(pt.pRimFront.sx, pt.pRimFront.sy) : ctx.moveTo(pt.pRimFront.sx, pt.pRimFront.sy)));
        ctx.closePath();
        ctx.lineWidth = metal ? 1.8 : 3.2; ctx.strokeStyle = metal ? "#64748B" : "#0F294A";
      } else { ctx.lineWidth = 1.6; ctx.strokeStyle = "#38BDF8"; }
      ctx.stroke(); ctx.restore();

      // Cote d'épaisseur au bord le plus épais
      const iMax = pts.reduce((m2, pt, k) => (pt.s.e > pts[m2].s.e ? k : m2), 0);
      const pm = pts[iMax];
      const mx = (pm.pFront.sx + pm.pBack.sx) / 2, my = (pm.pFront.sy + pm.pBack.sy) / 2;
      const vert = p.evidence;
      ctx.save();
      ctx.strokeStyle = vert ? "#10B981" : "#0F294A"; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(pm.pFront.sx, pm.pFront.sy); ctx.lineTo(pm.pBack.sx, pm.pBack.sy); ctx.stroke();
      const texte = `${fmt(r.bordMax.e)} mm`;
      ctx.font = '700 12px "Plus Jakarta Sans", Inter, sans-serif';
      const lw = ctx.measureText(texte).width + 16;
      const versGauche = mx + 42 + lw / 2 > W - 4;
      const lx = versGauche ? mx - 42 : mx + 42, ly = my - 14;
      ctx.strokeStyle = vert ? "#10B981" : "#64748B"; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(versGauche ? lx + lw / 2 : lx - lw / 2, ly); ctx.stroke();
      ctx.restore();
      pastille(lx, ly, texte, vert);

      // Légende sous le verre
      badgeFlottant(cx, Math.min(cy + m.B * 0.56 * echelle + 36, canvas.clientHeight - 16), `${p.legende} · ${fmt(r.poids)} g`, p.evidence);
    }

    function dessiner() {
      if (!scene || !dimensionner()) return;
      const W = canvas.clientWidth, H = canvas.clientHeight;
      ctx.clearRect(0, 0, W, H);
      const { panneaux, opts } = scene, n = panneaux.length;
      const largeurMax = Math.max(...panneaux.map((p) => p.monture.A));
      const hauteurMax = Math.max(...panneaux.map((p) => p.monture.B));
      // Même échelle pour tous les verres : la comparaison reste juste.
      const echelle = Math.min(W / (n * (largeurMax + 28)), H / (hauteurMax + 78)) * etat.zoom;
      const cy = H * 0.46;
      panneaux.forEach((p, k) => {
        const cx = (W * (2 * k + 1)) / (2 * n);
        if (p.erreur) {
          ctx.save(); ctx.font = "600 12px Inter, sans-serif"; ctx.fillStyle = "#B45309"; ctx.textAlign = "center";
          ctx.fillText(p.erreur.slice(0, 60), cx, cy); ctx.restore();
          return;
        }
        if (etat.camera === "heatmap") dessinerCarte(p, cx, cy, echelle, opts.echelle, W);
        else dessinerVerre(p, cx, cy, echelle, opts.exag || 1, opts.voirCercle, W);
      });
    }

    // Interactions : glisser pour tourner, molette / pincement pour zoomer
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
        etat.zoom = Math.max(0.68, Math.min(1.45, (zoom0 * Math.hypot(a[0] - b[0], a[1] - b[1])) / ecart0));
      }
      requestAnimationFrame(dessiner);
    });
    const fin = (e) => pointeurs.delete(e.pointerId);
    canvas.addEventListener("pointerup", fin);
    canvas.addEventListener("pointercancel", fin);
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      etat.zoom = Math.max(0.68, Math.min(1.45, etat.zoom * (e.deltaY > 0 ? 0.94 : 1.06)));
      requestAnimationFrame(dessiner);
    }, { passive: false });

    function camera(nom) {
      etat.camera = nom;
      if (nom === "heatmap") { dessiner(); return; }
      const [tx, ty] = CAMERAS[nom] || CAMERAS["34"];
      const x0 = etat.rotX, y0 = etat.rotY, t0 = performance.now();
      const reduit = racine.matchMedia && racine.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduit) { etat.rotX = tx; etat.rotY = ty; dessiner(); return; }
      const pas = (t) => {
        const k = Math.min(1, (t - t0) / 320), ease = 1 - Math.pow(1 - k, 3);
        etat.rotX = x0 + (tx - x0) * ease; etat.rotY = y0 + (ty - y0) * ease;
        dessiner();
        if (k < 1) requestAnimationFrame(pas);
      };
      requestAnimationFrame(pas);
    }

    /**
     * panneaux : [{ r (résultat calculerVerre), monture {A, B, cercle}, cercle (opts cerclage ou null),
     *               legende, evidence (sélection mise en avant), erreur? }]
     * opts : { exag, voirCercle, echelle {tMin, tMax} pour la vue de face }
     */
    function maj(panneaux, opts) { scene = { panneaux, opts }; dessiner(); }

    return { maj, camera, redessiner: dessiner, get camera_() { return etat.camera; } };
  }

  racine.RenduMaquette = { creer, CAMERAS };
})(typeof self !== "undefined" ? self : this);
