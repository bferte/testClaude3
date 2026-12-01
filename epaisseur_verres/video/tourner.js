/*
 * Tournage automatique de la vidéo de présentation de la V2 (Playwright).
 * Usage : node epaisseur_verres/video/tourner.js <dossier_sortie> [<dossier_libs>]
 *   <dossier_libs> : copies locales de three.js r147, RoomEnvironment, qrcode-generator et des polices
 *   (utile hors connexion ; sinon les CDN de la page sont utilisés).
 * Produit <sortie>/brut.webm et <sortie>/chapitres.json (temps en secondes depuis le début).
 */
const path = require("path");
const fs = require("fs");
const { chromium } = require("playwright");

const SORTIE = path.resolve(process.argv[2] || "video_sortie");
const LIBS = process.argv[3] ? path.resolve(process.argv[3]) : null;
const PAGE = "file://" + path.resolve(__dirname, "..", "v2.html");
fs.mkdirSync(SORTIE, { recursive: true });

// Habillage injecté dans la page : sous-titres, surlignage, carton titre, curseur visible.
const HABILLAGE = `
(() => {
  const css = document.createElement('style');
  css.textContent = \`
  #vidCap{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:9999;max-width:880px;
    background:rgba(10,29,55,.94);color:#fff;border-radius:16px;padding:14px 22px;box-shadow:0 12px 30px rgba(10,29,55,.35);
    font:600 21px/1.35 "Plus Jakarta Sans",Inter,sans-serif;text-align:center;opacity:0;transition:opacity .35s, transform .35s;pointer-events:none}
  #vidCap small{display:block;font:500 15px/1.4 Inter,sans-serif;color:#bfdbfe;margin-top:4px}
  #vidCap.on{opacity:1}
  #vidHl{position:fixed;z-index:9998;border:3px solid #2563eb;border-radius:16px;box-shadow:0 0 0 9999px rgba(10,29,55,.18);
    pointer-events:none;opacity:0;transition:all .4s ease}
  #vidHl.on{opacity:1}
  #vidCarton{position:fixed;inset:0;z-index:10000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;
    background:linear-gradient(135deg,#0a1d37,#183b66);color:#fff;text-align:center;opacity:0;transition:opacity .5s;pointer-events:none;padding:40px}
  #vidCarton.on{opacity:1}
  #vidCarton .pastille{width:84px;height:84px;border-radius:50%;background:#fff;color:#0f294a;display:grid;place-items:center;
    font:800 30px "Plus Jakarta Sans",sans-serif;box-shadow:0 0 0 10px rgba(255,255,255,.12)}
  #vidCarton h1{margin:0;font:800 56px/1.05 "Plus Jakarta Sans",sans-serif;letter-spacing:-.02em}
  #vidCarton p{margin:0;font:500 24px/1.4 Inter,sans-serif;color:#bfdbfe;max-width:820px}
  #vidCurseur{position:fixed;z-index:10001;width:22px;height:22px;margin:-3px 0 0 -3px;pointer-events:none;
    background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M3 2l7 19 2.5-7.5L20 11z' fill='%23fff' stroke='%230a1d37' stroke-width='1.6' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat;}
  .vidClic{position:fixed;z-index:10000;width:40px;height:40px;margin:-20px 0 0 -20px;border-radius:50%;border:3px solid #2563eb;
    pointer-events:none;animation:vidClic .5s ease-out forwards}
  @keyframes vidClic{from{transform:scale(.3);opacity:1}to{transform:scale(1.4);opacity:0}}\`;
  document.head.appendChild(css);
  const el = (id) => { const d = document.createElement('div'); d.id = id; document.body.appendChild(d); return d; };
  const cap = el('vidCap'), hl = el('vidHl'), carton = el('vidCarton'), cur = el('vidCurseur');
  cur.style.left = '800px'; cur.style.top = '450px';
  document.addEventListener('mousemove', (e) => { cur.style.left = e.clientX + 'px'; cur.style.top = e.clientY + 'px'; }, true);
  document.addEventListener('mousedown', (e) => {
    const r = document.createElement('div'); r.className = 'vidClic'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px';
    document.body.appendChild(r); setTimeout(() => r.remove(), 600);
  }, true);
  let cible = null;
  const suivre = () => {
    if (cible) { const b = cible.getBoundingClientRect(); Object.assign(hl.style, { left: b.left - 8 + 'px', top: b.top - 8 + 'px', width: b.width + 16 + 'px', height: b.height + 16 + 'px' }); }
    requestAnimationFrame(suivre);
  };
  suivre();
  window.__vid = {
    cap(t, s) { cap.innerHTML = t + (s ? '<small>' + s + '</small>' : ''); cap.classList.toggle('on', !!t); },
    hl(sel) { cible = sel ? document.querySelector(sel) : null; hl.classList.toggle('on', !!cible); },
    carton(h) { carton.innerHTML = h || ''; carton.classList.toggle('on', !!h); },
  };
})();`;

(async () => {
  const navigateur = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const contexte = await navigateur.newContext({
    viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1,
    recordVideo: { dir: SORTIE, size: { width: 1600, height: 900 } },
  });
  const p = await contexte.newPage();
  const t0 = Date.now();
  const chapitres = [];
  const chapitre = (titre) => chapitres.push({ titre, t: (Date.now() - t0) / 1000 });

  if (LIBS) {
    const sert = (motif, fichier, type) => p.route(motif, (r) => r.fulfill({ path: path.join(LIBS, fichier), contentType: type }));
    await sert("**/three@0.147.0/build/three.min.js", "three.min.js", "application/javascript");
    await sert("**/RoomEnvironment.js", "RoomEnvironment.js", "application/javascript");
    await sert("**/qrcode.min.js", "qrcode.js", "application/javascript");
    await p.route("https://fonts.googleapis.com/**", (r) => r.fulfill({ path: path.join(LIBS, "polices.css"), contentType: "text/css" }));
  }

  const attendre = (ms) => p.waitForTimeout(ms);
  const vid = (fn, ...a) => p.evaluate(([f, args]) => window.__vid[f](...args), [fn, a]);
  const sousTitre = async (t, s, ms = 2600) => { await vid("cap", t, s || ""); await attendre(ms); };
  const enHaut = async (sel) => {
    await p.evaluate((s) => {
      const h = document.querySelector("header").getBoundingClientRect().height;
      const y = document.querySelector(s).getBoundingClientRect().top + window.scrollY - h - 10;
      window.scrollTo({ top: y, behavior: "smooth" });
    }, sel);
    await attendre(900);
  };
  const centrer = async (sel) => { await p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "center", behavior: "smooth" }), sel); await attendre(700); };
  const viser = async (sel) => {
    const loc = p.locator(sel).first();
    await loc.scrollIntoViewIfNeeded();
    await attendre(250);
    const b = await loc.boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await p.mouse.move(x, y, { steps: 22 });
    await attendre(250);
    return [x, y];
  };
  const cliquer = async (sel, pause = 700) => { await viser(sel); await p.locator(sel).first().click(); await attendre(pause); };
  const choisir = async (sel, val, pause = 900) => { await viser(sel); await p.selectOption(sel, val); await attendre(pause); };
  const tourner = async (sel, dx, dy = 0) => {
    const b = await p.locator(sel).first().boundingBox();
    const x = b.x + b.width * 0.5, y = b.y + b.height * 0.5;
    await p.mouse.move(x, y, { steps: 15 }); await p.mouse.down();
    await p.mouse.move(x + dx, y + dy, { steps: 45 }); await p.mouse.move(x, y, { steps: 45 }); await p.mouse.up();
    await attendre(500);
  };

  await p.goto(PAGE);
  await p.evaluate(HABILLAGE);
  await vid("carton", `<div class="pastille">CE</div><h1>Calibre &amp; Épaisseur</h1><p>Montrer au client l'épaisseur réelle de ses verres, dans sa monture, avant de commander.</p>`);
  await attendre(1500);
  chapitre("Introduction");
  await attendre(3200);
  await vid("carton", "");
  await attendre(600);

  chapitre("L'écran en un coup d'œil");
  await vid("hl", "aside");
  await sousTitre("À gauche : ordonnance, verre, monture et mesures", "À droite : les résultats, recalculés à chaque changement", 3400);
  await vid("hl", "#lignesRx");
  await sousTitre("Saisie rapide de l'ordonnance", "Boutons ± par pas de 0,25, copie OD → OG", 600);
  await cliquer('[data-action="pas"][data-oeil="od"][data-champ="sph"][data-val="-0.25"]', 500);
  await cliquer('[data-action="pas"][data-oeil="od"][data-champ="sph"][data-val="-0.25"]', 900);
  await cliquer('[data-action="pas"][data-oeil="od"][data-champ="sph"][data-val="0.25"]', 400);
  await cliquer('[data-action="pas"][data-oeil="od"][data-champ="sph"][data-val="0.25"]', 900);

  chapitre("Indicateurs clés");
  await vid("hl", 'section[aria-label="Indicateurs clés"]');
  await sousTitre("Épaisseur maximale, gain de finesse, poids des verres", "Comparés en direct au 1.50 standard", 3000);
  await vid("hl", "#selectIndex");
  await sousTitre("On passe en 1.67…", "", 300);
  await choisir("#selectIndex", "1.67", 600);
  await vid("hl", 'section[aria-label="Indicateurs clés"]');
  await sousTitre("… et tout se recalcule", "−30 % d'épaisseur et plusieurs grammes de moins sur le nez", 3200);
  await choisir("#selectIndex", "1.60", 600);
  await vid("hl", null);

  chapitre("Rendu 3D illustration");
  await enHaut("#tabPanel3d");
  await vid("hl", "#scene3d");
  await sousTitre("Le rendu 3D côte à côte", "1.50 standard à gauche, la sélection à droite, avec l'épaisseur réelle au bord", 2600);
  await tourner("#scene3d", 260, 40);
  await sousTitre("On fait tourner les verres au doigt ou à la souris", "", 1200);
  await cliquer('[data-action="camera"][data-val="profile"]', 1200);
  await sousTitre("Vue de profil : la tranche qui dépasse du cercle", "Argument très parlant pour un myope fort", 2400);
  await cliquer('[data-action="camera"][data-val="34"]', 600);

  chapitre("Comparer montures et indices");
  await cliquer('[data-action="comparer"][data-val="frame"]', 600);
  await sousTitre("Monture A contre monture B", "Même ordonnance : la monture plus petite et mieux centrée amincit le verre", 3000);
  await cliquer('[data-action="comparer"][data-val="choix"]', 600);
  await sousTitre("Ou 2 à 3 indices au choix", "Même échelle, mêmes vues synchronisées", 2800);

  chapitre("Rendu réaliste");
  await cliquer('[data-action="rendu"][data-val="realiste"]', 3500);
  await sousTitre("Rendu réaliste", "Verre qui réfracte selon l'indice, reflets antireflet, monture opaque", 1800);
  await tourner("#scene3d", -220, 30);
  await choisir("#fondReel", "damier", 1600);
  await sousTitre("Fond au choix pour voir la réfraction", "Mire, texte, damier, paysage… ou une photo du magasin", 1800);
  await choisir("#fondReel", "paysage", 2200);

  chapitre("Rendu épaisseurs");
  await cliquer('[data-action="rendu"][data-val="epaisseurs"]', 2500);
  await sousTitre("Rendu « Épaisseurs »", "Du plus fin (clair) au plus épais (foncé), sur la même échelle", 2600);
  await cliquer('[data-action="comparer"][data-val="index"]', 600);
  await cliquer('[data-action="rendu"][data-val="illustration"]', 600);
  await vid("hl", null);

  chapitre("Comparatif des indices");
  await cliquer("#tabBtnCompare", 300);
  await enHaut("#tabBtnCompare");
  await vid("hl", "#tabPanelCompare");
  await sousTitre("Le comparatif de tous les indices", "Pour cette monture et cette correction, avec l'indice recommandé", 2800);
  await cliquer('#indicesTableBody tr[data-val="1.67"]', 900);
  await sousTitre("Un clic sur une ligne applique l'indice", "", 1800);
  await cliquer('#indicesTableBody tr[data-val="1.60"]', 500);

  chapitre("Mode Expert et atelier");
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  await attendre(600);
  await vid("hl", "#btnModeExpert");
  await cliquer("#btnModeExpert", 900);
  await sousTitre("Mode Expert", "Base, centre mini, précalibrage, diamètre de palet, constringence (Abbe)", 2600);
  await cliquer("#tabBtnBevel", 600);
  await enHaut("#tabPanelBevel");
  await vid("hl", "#tabPanelBevel");
  await sousTitre("Analyse monture & biseau", "Position du biseau dans la rainure, débord devant et derrière le cercle", 1500);
  {
    const b = await p.locator("#bevelSliderTab").boundingBox();
    const y = b.y + b.height / 2;
    await p.mouse.move(b.x + b.width * 0.33, y, { steps: 8 }); await p.mouse.down();
    await p.mouse.move(b.x + b.width * 0.6, y, { steps: 6 }); await attendre(300);
    await p.mouse.move(b.x + b.width * 0.15, y, { steps: 8 }); await p.mouse.up();
  }
  await cliquer('#bevelTopBox [data-action="biseauOptimal"]', 900);
  await sousTitre("« Biseau optimal » : rien ne dépasse devant", "Zooms haut, bas, nasal, temporal, découpes et synthèse atelier", 2600);
  await p.evaluate(() => document.querySelector("#bevelCardsOD").scrollIntoView({ block: "center", behavior: "smooth" }));
  await attendre(2200);

  chapitre("Monture et tracé");
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  await cliquer("#tabBtn3d", 300);
  await p.evaluate(() => document.querySelector("#shapeGrid").scrollIntoView({ block: "center" }));
  await attendre(500);
  await vid("hl", "#shapeGrid");
  await sousTitre("Formes de monture, montage, calibre", "ou le tracé exact importé du traceur (OMA / VCA)", 600);
  await cliquer('#shapeGrid [data-val="pantos"]', 900);
  await cliquer('#shapeGrid [data-val="aviateur"]', 900);
  await cliquer('#shapeGrid [data-val="rectangle"]', 900);
  await vid("hl", null);

  chapitre("Fiche conseil");
  await p.evaluate(() => window.scrollTo({ top: 0, behavior: "smooth" }));
  await attendre(500);
  await cliquer('[data-action="devis"]', 1000);
  await sousTitre("La fiche conseil pour le client", "Résumé chiffré et QR code à scanner pour le garder", 3600);
  await cliquer('[data-action="fermerDevis"]', 500);
  await vid("cap", "");

  chapitre("Conclusion");
  await vid("carton", `<div class="pastille">CE</div><h1>Calibre &amp; Épaisseur</h1><p>Ordonnance, indice, monture, mesures : l'épaisseur réelle, en 3D, pour conseiller et vendre le bon verre.</p>`);
  await attendre(4200);

  const duree = (Date.now() - t0) / 1000;
  await p.close();
  const video = await p.video().path();
  await contexte.close();
  await navigateur.close();
  fs.renameSync(video, path.join(SORTIE, "brut.webm"));
  fs.writeFileSync(path.join(SORTIE, "chapitres.json"), JSON.stringify({ duree, chapitres }, null, 2));
  console.log("Vidéo :", path.join(SORTIE, "brut.webm"), "durée", duree.toFixed(1), "s");
})();
