const app = document.getElementById('app');
const centre = document.getElementById('centre');
const themeSel = document.getElementById('theme');

// ---------- Utilitaires ----------
const esc = s => String(s).replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const lire = (cle, defaut) => {
  try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; }
  catch (e) { return defaut; }
};
const ecrire = (cle, val) => { try { localStorage.setItem(cle, JSON.stringify(val)); } catch (e) {} };

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 1800);
}

// ---------- Thème et taille du texte ----------
document.documentElement.dataset.theme = lire('theme', 'clair');
themeSel.value = lire('theme', 'clair');
themeSel.onchange = () => {
  document.documentElement.dataset.theme = themeSel.value;
  ecrire('theme', themeSel.value);
};

let taille = lire('taille', 28);
const appliquerTaille = () => document.documentElement.style.setProperty('--ar-size', taille + 'px');
appliquerTaille();
document.getElementById('plus').onclick = () => { taille = Math.min(56, taille + 4); ecrire('taille', taille); appliquerTaille(); };
document.getElementById('moins').onclick = () => { taille = Math.max(20, taille - 4); ecrire('taille', taille); appliquerTaille(); };

// ---------- En-tête : titre ou bouton Retour au centre ----------
function setCentre(accueilActif) {
  if (accueilActif) {
    centre.className = '';
    centre.textContent = 'Le Coran';
    centre.onclick = null;
  } else {
    centre.className = 'btn';
    centre.textContent = '← Retour';
    centre.onclick = () => accueil();
  }
}

// ---------- Données du Coran (fichier inclus dans l'appli, donc 100 % hors ligne) ----------
let SOURATES = null;   // [{number, name, englishName, numberOfAyahs, v:[[arabe, français], ...]}]
let FLAT = null;       // tous les versets à plat, pour la recherche

async function charger() {
  if (SOURATES) return SOURATES;
  const r = await fetch('quran-data.json');
  if (!r.ok) throw new Error('données introuvables');
  SOURATES = (await r.json()).s;
  FLAT = [];
  SOURATES.forEach(s => s.v.forEach((x, i) =>
    FLAT.push({ n: s.number, v: i + 1, nom: s.englishName, ar: x[0], fr: x[1] })));
  return SOURATES;
}

// ---------- Favoris et dernier verset lu ----------
const getDernier = () => lire('dernier', null);
const setDernier = (sourate, verset, nom) => ecrire('dernier', { sourate, verset, nom });
const getFavoris = () => lire('favoris', []);
const estFavori = (s, v) => getFavoris().some(f => f.sourate === s && f.verset === v);

function basculerFavori(s, v, nom, fr, ar) {
  let fav = getFavoris();
  if (estFavori(s, v)) fav = fav.filter(f => !(f.sourate === s && f.verset === v));
  else fav.push({ sourate: s, verset: v, nom, fr, ar });
  ecrire('favoris', fav);
}

// ---------- Partage ----------
async function partager(o) {
  const parties = [];
  if (o.ar) parties.push('﴿ ' + o.ar + ' ﴾');
  parties.push(o.fr);
  parties.push('— Sourate ' + o.nom + ', verset ' + o.verset + ' (' + o.sourate + ':' + o.verset + ')');
  const texte = parties.join('\n\n');
  if (navigator.share) {
    try { await navigator.share({ text: texte }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(texte); toast('Verset copié'); }
  catch (e) { toast('Partage impossible'); }
}

// ---------- Recherche locale (sans accents ni voyelles arabes) ----------
const DIACRITIQUES_AR = /[ؐ-ًؚ-ٰٟـۖ-ۭ]/;

function normChar(c, ar) {
  if (ar) {
    if (DIACRITIQUES_AR.test(c)) return '';
    if ('ٱأإآ'.includes(c)) return 'ا';
    if (c === 'ى' || c === 'ئ') return 'ي';
    if (c === 'ؤ') return 'و';
    if (c === 'ة') return 'ه';
    return c;
  }
  return c.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[’‘]/g, "'").replace('œ', 'oe').replace('æ', 'ae');
}

function normaliser(texte, ar) {
  let s = '';
  const map = [];
  for (let i = 0; i < texte.length; i++) {
    const nc = normChar(texte[i], ar);
    for (let k = 0; k < nc.length; k++) { s += nc[k]; map.push(i); }
  }
  return { s, map };
}

const INDEX = { fr: null, ar: null };
function getIndex(ar) {
  const cle = ar ? 'ar' : 'fr';
  if (!INDEX[cle]) INDEX[cle] = FLAT.map(e => normaliser(ar ? e.ar : e.fr, ar));
  return INDEX[cle];
}

function chercherVersets(q, ar) {
  const mots = normaliser(q.trim(), ar).s.split(/\s+/).filter(Boolean);
  if (!mots.length || mots.join('').length < 2) return null;
  const idx = getIndex(ar);
  const out = [];
  FLAT.forEach((e, i) => {
    const ix = idx[i];
    const texte = ar ? e.ar : e.fr;
    const ranges = [];
    for (const m of mots) {
      let pos = ix.s.indexOf(m), trouve = false;
      while (pos !== -1) {
        let fin = ix.map[pos + m.length - 1] + 1;
        if (ar) while (fin < texte.length && DIACRITIQUES_AR.test(texte[fin])) fin++;
        ranges.push([ix.map[pos], fin]);
        trouve = true;
        pos = ix.s.indexOf(m, pos + m.length);
      }
      if (!trouve) return;
    }
    out.push({ e, ranges });
  });
  return out;
}

function surligner(texte, ranges) {
  const tri = ranges.slice().sort((a, b) => a[0] - b[0]);
  let out = '', pos = 0;
  for (const [d, f] of tri) {
    if (f <= pos) continue;
    const debut = Math.max(d, pos);
    out += esc(texte.slice(pos, debut)) + '<mark>' + esc(texte.slice(debut, f)) + '</mark>';
    pos = f;
  }
  return out + esc(texte.slice(pos));
}

// ---------- Installation de l'application ----------
let invite = null;   // proposition d'installation native (Android, Chrome, Edge)
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); invite = e; });
window.addEventListener('appinstalled', () => {
  invite = null;
  const b = document.getElementById('btnInstall');
  if (b) b.remove();
  toast('Application installée');
});

const dejaInstallee = () =>
  window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const estIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

async function installer() {
  if (invite) {
    invite.prompt();
    try { await invite.userChoice; } catch (e) {}
    invite = null;
    return;
  }
  afficherGuide();
}

function afficherGuide() {
  const ios = estIOS();
  const etapes = ios
    ? ['Ouvre cette page dans <b>Safari</b> (l\'installation ne marche pas depuis un autre navigateur).',
       'Touche le bouton <b>Partager</b> (le carré avec une flèche vers le haut) en bas de l\'écran.',
       'Choisis <b>« Sur l\'écran d\'accueil »</b>, puis touche <b>Ajouter</b>.']
    : ['Ouvre le menu de ton navigateur (les trois points en haut à droite).',
       'Choisis <b>« Installer l\'application »</b> ou <b>« Ajouter à l\'écran d\'accueil »</b>.',
       'Confirme avec <b>Installer</b> ou <b>Ajouter</b>.'];
  const fond = document.createElement('div');
  fond.className = 'fond-guide';
  fond.innerHTML = '<div class="guide"><h3>Installer l\'application</h3><ol>' +
    etapes.map(x => '<li>' + x + '</li>').join('') +
    '</ol><p class="info">Une fois installée, l\'appli s\'ouvre en plein écran et fonctionne sans connexion.</p>' +
    '<button class="grosbtn suivante" id="fermerGuide" style="text-align:center">J\'ai compris</button></div>';
  document.body.appendChild(fond);
  const fermer = () => fond.remove();
  fond.onclick = e => { if (e.target === fond) fermer(); };
  document.getElementById('fermerGuide').onclick = fermer;
}

// ---------- Accueil ----------
const etat = { mode: 'sourates', q: '', res: null, qRes: '', modeRes: 'fr', shown: 30 };

async function accueil() {
  setCentre(true);
  if (observateur) observateur.disconnect();
  app.innerHTML = '<p class="info">Chargement...</p>';
  let data;
  try { data = await charger(); }
  catch (e) {
    app.innerHTML = '<p class="info">Impossible de charger le Coran. Ouvre l\'appli une première fois avec internet, puis recharge la page.</p>';
    return;
  }
  const dernier = getDernier();
  const nbFav = getFavoris().length;

  let h = '';
  if (dernier) {
    h += '<div class="reprise" id="reprise"><div class="num">Reprendre la lecture</div>' +
      '<div>' + esc(dernier.nom) + ', verset ' + dernier.verset + '</div></div>';
  }
  if (!dejaInstallee()) h += '<button class="grosbtn installer" id="btnInstall">⬇ Installer l\'application sur mon téléphone</button>';
  h += '<button class="grosbtn" id="btnFav">★ Mes versets favoris (' + nbFav + ')</button>';
  h += '<div class="barre"><input id="recherche" type="search" enterkeyhint="search" autocomplete="off" value="' + esc(etat.q) + '">' +
    '<button id="btnChercher">Chercher</button></div>';
  h += '<div class="chips">' +
    '<button class="chip" data-m="sourates">Sourates</button>' +
    '<button class="chip" data-m="fr">Mot en français</button>' +
    '<button class="chip" data-m="ar">Mot en arabe</button></div>';
  h += '<div id="zone"></div>';
  h += '<p class="info" id="statut"></p>';
  h += '<p class="info">Texte arabe : Noble Coran Encyclopédie. Traduction française : Muhammad Hamidullah (via Tanzil.net). Données issues du projet quran-json (licence Creative Commons).</p>';
  app.innerHTML = h;

  if ('caches' in window) {
    caches.match('quran-data.json').then(r => {
      const st = document.getElementById('statut');
      if (st && r) st.textContent = '✓ Les 114 sourates et leur traduction sont enregistrées sur ton téléphone : lecture possible sans connexion.';
    });
  }

  if (dernier) document.getElementById('reprise').onclick = () => ouvrir(dernier.sourate, dernier.verset);
  document.getElementById('btnFav').onclick = pageFavoris;
  const bi = document.getElementById('btnInstall');
  if (bi) bi.onclick = installer;

  const input = document.getElementById('recherche');
  const btn = document.getElementById('btnChercher');

  function majMode() {
    app.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.dataset.m === etat.mode));
    btn.style.display = etat.mode === 'sourates' ? 'none' : '';
    input.placeholder = etat.mode === 'sourates' ? 'Nom ou numéro de sourate'
      : etat.mode === 'fr' ? 'Mot à chercher dans les versets (français)'
      : 'Mot à chercher dans les versets (arabe)';
  }

  function rendreZone() {
    const zone = document.getElementById('zone');
    if (etat.mode === 'sourates') {
      const f = etat.q.trim().toLowerCase();
      zone.innerHTML = '';
      data.filter(s => !f || String(s.number) === f ||
        s.englishName.toLowerCase().includes(f) || s.name.includes(f)).forEach(s => {
        const d = document.createElement('div');
        d.className = 'sourate';
        d.innerHTML = '<span><span class="num">' + s.number + '</span> ' + esc(s.englishName) +
          ' <small>(' + s.numberOfAyahs + ')</small></span><span class="ar">' + esc(s.name) + '</span>';
        d.onclick = () => ouvrir(s.number);
        zone.appendChild(d);
      });
      return;
    }
    if (!etat.res) { zone.innerHTML = '<p class="info">Tape un mot puis touche « Chercher ».</p>'; return; }
    if (!etat.res.length) { zone.innerHTML = '<p class="info">Aucun verset trouvé pour « ' + esc(etat.qRes) + ' ».</p>'; return; }

    const ar = etat.modeRes === 'ar';
    let z = '<p class="info">' + etat.res.length + ' verset' + (etat.res.length > 1 ? 's' : '') +
      ' trouvé' + (etat.res.length > 1 ? 's' : '') + ' pour « ' + esc(etat.qRes) + ' »</p>';
    etat.res.slice(0, etat.shown).forEach((m, i) => {
      z += '<div class="verset favori" data-i="' + i + '"><div class="entete"><span class="num">' +
        esc(m.e.nom) + ' · ' + m.e.n + ':' + m.e.v + '</span></div>' +
        '<div class="' + (ar ? 'ar' : 'fr') + '"' + (ar ? '' : ' style="color:var(--txt)"') + '>' +
        surligner(ar ? m.e.ar : m.e.fr, m.ranges) + '</div></div>';
    });
    if (etat.shown < etat.res.length) z += '<button class="grosbtn" id="plusRes">Afficher plus de résultats</button>';
    zone.innerHTML = z;
    zone.querySelectorAll('.verset').forEach(el => {
      el.onclick = () => { const m = etat.res[Number(el.dataset.i)]; ouvrir(m.e.n, m.e.v); };
    });
    const plus = document.getElementById('plusRes');
    if (plus) plus.onclick = () => { etat.shown += 30; rendreZone(); };
  }

  function chercher() {
    const q = input.value.trim();
    etat.q = q;
    const res = chercherVersets(q, etat.mode === 'ar');
    if (res === null) { toast('Tape au moins 2 lettres'); return; }
    etat.res = res; etat.qRes = q; etat.modeRes = etat.mode; etat.shown = 30;
    rendreZone();
  }

  app.querySelectorAll('.chip').forEach(c => {
    c.onclick = () => {
      if (etat.mode !== c.dataset.m) { etat.mode = c.dataset.m; etat.res = null; }
      majMode(); rendreZone();
      if (etat.mode !== 'sourates' && input.value.trim().length >= 2 && !etat.res) chercher();
    };
  });
  input.oninput = () => { etat.q = input.value; if (etat.mode === 'sourates') rendreZone(); };
  input.onkeydown = e => { if (e.key === 'Enter' && etat.mode !== 'sourates') { input.blur(); chercher(); } };
  btn.onclick = chercher;

  majMode();
  rendreZone();
  window.scrollTo(0, 0);
}

// ---------- Lecture d'une sourate ----------
let observateur = null;

async function ouvrir(n, versetCible) {
  setCentre(false);
  if (observateur) observateur.disconnect();
  window.scrollTo(0, 0);
  let liste;
  try { liste = await charger(); }
  catch (e) { app.innerHTML = '<p class="info">Impossible de charger le Coran.</p>'; return; }

  const s = liste[n - 1];
  const nom = s.englishName + ' (' + s.name + ')';
  const suiv = liste[n];       // sourate n + 1
  const prec = liste[n - 2];   // sourate n - 1

  let h = '<h2 class="nomsourate">' + esc(s.name) + '</h2>';
  h += '<div class="info" style="text-align:center">' + esc(s.englishName) + ' · ' + s.numberOfAyahs + ' versets</div>';
  if (n !== 1 && n !== 9) h += '<div class="bismillah">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</div>';
  s.v.forEach((x, i) => {
    const v = i + 1;
    h += '<div class="verset" id="v' + v + '" data-v="' + v + '">' +
      '<div class="entete"><span class="num">' + n + ':' + v + '</span><span class="actions">' +
      '<button class="partage" data-v="' + v + '">Partager</button>' +
      '<button class="fav" data-v="' + v + '" aria-label="Favori">' + (estFavori(n, v) ? '★' : '☆') + '</button>' +
      '</span></div>' +
      '<div class="ar">' + esc(x[0]) + '</div>' +
      '<div class="fr">' + esc(x[1]) + '</div></div>';
  });

  h += suiv
    ? '<button class="grosbtn suivante" id="suiv">Lire la sourate suivante<br>' + suiv.number + ' · ' + esc(suiv.englishName) + ' (' + esc(suiv.name) + ')</button>'
    : '<button class="grosbtn suivante" id="suiv">Fin du Coran, retour à l\'accueil</button>';
  if (prec) h += '<button class="grosbtn" id="prec">← Sourate précédente : ' + prec.number + ' · ' + esc(prec.englishName) + '</button>';
  app.innerHTML = h;

  document.getElementById('suiv').onclick = () => suiv ? ouvrir(suiv.number) : accueil();
  if (prec) document.getElementById('prec').onclick = () => ouvrir(prec.number);

  app.querySelectorAll('.fav').forEach(b => {
    b.onclick = e => {
      e.stopPropagation();
      const v = Number(b.dataset.v), x = s.v[v - 1];
      basculerFavori(n, v, nom, x[1], x[0]);
      b.textContent = estFavori(n, v) ? '★' : '☆';
      toast(estFavori(n, v) ? 'Ajouté aux favoris' : 'Retiré des favoris');
    };
  });
  app.querySelectorAll('.partage').forEach(b => {
    b.onclick = e => {
      e.stopPropagation();
      const v = Number(b.dataset.v), x = s.v[v - 1];
      partager({ sourate: n, verset: v, nom: s.englishName, ar: x[0], fr: x[1] });
    };
  });

  // Mémorisation automatique du dernier verset lu
  observateur = new IntersectionObserver(entrees => {
    entrees.forEach(en => {
      if (en.isIntersecting) setDernier(n, Number(en.target.dataset.v), nom);
    });
  }, { rootMargin: '-25% 0px -65% 0px' });
  app.querySelectorAll('.verset').forEach(el => observateur.observe(el));

  if (versetCible && versetCible > 1) {
    const cible = document.getElementById('v' + versetCible);
    if (cible) cible.scrollIntoView({ block: 'start' });
  }
}

// ---------- Favoris ----------
function pageFavoris() {
  setCentre(false);
  if (observateur) observateur.disconnect();
  const fav = getFavoris();
  let h = '<h2 class="titre">Mes versets favoris</h2>';
  if (!fav.length) h += '<p class="info">Aucun favori pour le moment. Touche l\'étoile ☆ sur un verset pour l\'ajouter.</p>';
  fav.forEach((f, i) => {
    h += '<div class="verset favori" data-i="' + i + '"><div class="entete"><span class="num">' +
      esc(f.nom) + ' : ' + f.verset + '</span><span class="actions">' +
      '<button class="partage" data-i="' + i + '">Partager</button>' +
      '<button class="suppr" data-i="' + i + '">Retirer</button></span></div>' +
      (f.ar ? '<div class="ar">' + esc(f.ar) + '</div>' : '') +
      '<div class="fr">' + esc(f.fr) + '</div></div>';
  });
  app.innerHTML = h;
  window.scrollTo(0, 0);

  app.querySelectorAll('.favori').forEach(el => {
    el.onclick = () => { const f = fav[Number(el.dataset.i)]; ouvrir(f.sourate, f.verset); };
  });
  app.querySelectorAll('.partage').forEach(b => {
    b.onclick = e => {
      e.stopPropagation();
      const f = fav[Number(b.dataset.i)];
      partager({ sourate: f.sourate, verset: f.verset, nom: f.nom.split(' (')[0], ar: f.ar, fr: f.fr });
    };
  });
  app.querySelectorAll('.suppr').forEach(b => {
    b.onclick = e => {
      e.stopPropagation();
      const f = fav[Number(b.dataset.i)];
      basculerFavori(f.sourate, f.verset, f.nom, f.fr, f.ar);
      pageFavoris();
    };
  });
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
accueil();
