const API = 'https://api.alquran.cloud/v1';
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

// ---------- Données : derniers versets, favoris ----------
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

// ---------- Réseau + cache hors ligne (Cache Storage) ----------
async function getJSON(url) {
  const c = ('caches' in window) ? await caches.open('coran-data') : null;
  const cacheable = !url.includes('/search/');
  try {
    const r = await fetch(url);
    if (!r.ok && r.status !== 404) throw new Error('http ' + r.status);
    if (c && r.ok && cacheable) c.put(url, r.clone());
    return await r.json();
  } catch (e) {
    if (c && cacheable) {
      const m = await c.match(url);
      if (m) return m.json();
    }
    throw e;
  }
}

let listeSourates = null;
async function getSourates() {
  if (!listeSourates) listeSourates = (await getJSON(API + '/surah')).data;
  return listeSourates;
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

// ---------- Recherche : surlignage ----------
function surligner(texte, mot) {
  if (!mot) return esc(texte);
  const re = new RegExp(mot.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
  let out = '', last = 0, m;
  while ((m = re.exec(texte))) {
    if (m[0].length === 0) { re.lastIndex++; continue; }
    out += esc(texte.slice(last, m.index)) + '<mark>' + esc(m[0]) + '</mark>';
    last = m.index + m[0].length;
  }
  return out + esc(texte.slice(last));
}

// ---------- Accueil ----------
const etat = { mode: 'sourates', q: '', res: null, shown: 30 };

async function accueil() {
  setCentre(true);
  if (observateur) observateur.disconnect();
  app.innerHTML = '<p class="info">Chargement...</p>';
  let data;
  try { data = await getSourates(); }
  catch (e) {
    app.innerHTML = '<p class="info">Connexion impossible. Ouvre l\'appli une première fois avec internet pour charger la liste.</p>';
    return;
  }
  const dernier = getDernier();
  const nbFav = getFavoris().length;
  const horsLigne = lire('horsligne', false);

  let h = '';
  if (dernier) {
    h += '<div class="reprise" id="reprise"><div class="num">Reprendre la lecture</div>' +
      '<div>' + esc(dernier.nom) + ', verset ' + dernier.verset + '</div></div>';
  }
  h += '<button class="grosbtn" id="btnFav">★ Mes versets favoris (' + nbFav + ')</button>';
  h += '<div class="barre"><input id="recherche" type="search" enterkeyhint="search" autocomplete="off" value="' + esc(etat.q) + '">' +
    '<button id="btnChercher">Chercher</button></div>';
  h += '<div class="chips">' +
    '<button class="chip" data-m="sourates">Sourates</button>' +
    '<button class="chip" data-m="fr">Mot en français</button>' +
    '<button class="chip" data-m="ar">Mot en arabe</button></div>';
  h += '<div id="zone"></div>';
  h += '<button class="grosbtn" id="btnHL">' + (horsLigne ? '✓ Coran disponible hors ligne' : '⬇ Télécharger tout le Coran pour lire hors ligne') + '</button>';
  app.innerHTML = h;

  if (dernier) document.getElementById('reprise').onclick = () => ouvrir(dernier.sourate, dernier.verset);
  document.getElementById('btnFav').onclick = pageFavoris;
  document.getElementById('btnHL').onclick = telechargerTout;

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
    if (etat.chargement) { zone.innerHTML = '<p class="info">Recherche...</p>'; return; }
    if (etat.erreur) { zone.innerHTML = '<p class="info">' + esc(etat.erreur) + '</p>'; return; }
    if (!etat.res) { zone.innerHTML = '<p class="info">Tape un mot puis touche « Chercher ».</p>'; return; }
    if (!etat.res.length) { zone.innerHTML = '<p class="info">Aucun verset trouvé pour « ' + esc(etat.qRes) + ' ».</p>'; return; }

    let z = '<p class="info">' + etat.res.length + ' verset' + (etat.res.length > 1 ? 's' : '') +
      ' trouvé' + (etat.res.length > 1 ? 's' : '') + ' pour « ' + esc(etat.qRes) + ' »</p>';
    etat.res.slice(0, etat.shown).forEach((m, i) => {
      z += '<div class="verset favori" data-i="' + i + '"><div class="entete"><span class="num">' +
        esc(m.surah.englishName) + ' · ' + m.surah.number + ':' + m.numberInSurah + '</span></div>' +
        '<div class="' + (etat.modeRes === 'ar' ? 'ar' : 'fr') + '" style="' + (etat.modeRes === 'ar' ? '' : 'color:var(--txt)') + '">' +
        surligner(m.text, etat.qRes) + '</div></div>';
    });
    if (etat.shown < etat.res.length) z += '<button class="grosbtn" id="plusRes">Afficher plus de résultats</button>';
    zone.innerHTML = z;
    zone.querySelectorAll('.verset').forEach(el => {
      el.onclick = () => {
        const m = etat.res[Number(el.dataset.i)];
        ouvrir(m.surah.number, m.numberInSurah);
      };
    });
    const plus = document.getElementById('plusRes');
    if (plus) plus.onclick = () => { etat.shown += 30; rendreZone(); };
  }

  async function chercher() {
    const q = input.value.trim();
    etat.q = q;
    if (q.length < 2) { toast('Tape au moins 2 lettres'); return; }
    etat.chargement = true; etat.erreur = null; rendreZone();
    const edition = etat.mode === 'ar' ? 'quran-simple' : 'fr.hamidullah';
    try {
      const j = await getJSON(API + '/search/' + encodeURIComponent(q) + '/all/' + edition);
      etat.res = (j.data && j.data.matches) ? j.data.matches : [];
      etat.qRes = q; etat.modeRes = etat.mode; etat.shown = 30;
    } catch (e) {
      etat.res = null;
      etat.erreur = 'Recherche impossible : vérifie ta connexion internet.';
    }
    etat.chargement = false;
    rendreZone();
  }

  app.querySelectorAll('.chip').forEach(c => {
    c.onclick = () => {
      if (etat.mode !== c.dataset.m) { etat.mode = c.dataset.m; etat.res = null; etat.erreur = null; }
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

// ---------- Téléchargement complet pour le hors ligne ----------
let telechargement = false;
async function telechargerTout() {
  if (telechargement || lire('horsligne', false)) return;
  telechargement = true;
  const b = document.getElementById('btnHL');
  let fait = 0;
  try {
    for (let n = 1; n <= 114; n += 4) {
      const lot = [];
      for (let k = n; k < n + 4 && k <= 114; k++) {
        lot.push(getJSON(API + '/surah/' + k + '/editions/quran-uthmani,fr.hamidullah').then(() => {
          fait++;
          if (b) b.textContent = 'Téléchargement... ' + fait + '/114';
        }));
      }
      await Promise.all(lot);
    }
    ecrire('horsligne', true);
    if (b) b.textContent = '✓ Coran disponible hors ligne';
    toast('Le Coran est disponible hors ligne');
  } catch (e) {
    if (b) b.textContent = '⬇ Réessayer le téléchargement hors ligne';
    toast('Téléchargement interrompu');
  }
  telechargement = false;
}

// ---------- Lecture d'une sourate ----------
let observateur = null;

const norm = s => s.replace(/[ً-ٰٟـۖ-ۭ]/g, '').replace(/ٱ/g, 'ا');
const BISM = 'بسم الله الرحمن الرحيم';
function sansBismillah(texte) {
  const mots = texte.split(' ');
  if (mots.length > 4 && norm(mots.slice(0, 4).join(' ')) === BISM) return mots.slice(4).join(' ');
  return texte;
}

async function ouvrir(n, versetCible) {
  setCentre(false);
  if (observateur) observateur.disconnect();
  app.innerHTML = '<p class="info">Chargement...</p>';
  window.scrollTo(0, 0);
  let j, liste;
  try {
    [j, liste] = await Promise.all([
      getJSON(API + '/surah/' + n + '/editions/quran-uthmani,fr.hamidullah'),
      getSourates()
    ]);
  } catch (e) {
    app.innerHTML = '<p class="info">Impossible de charger cette sourate. Vérifie ta connexion ou télécharge le Coran hors ligne depuis l\'accueil.</p>';
    return;
  }
  const [ar, fr] = j.data;
  const nom = ar.englishName + ' (' + ar.name + ')';
  const suiv = liste.find(s => s.number === n + 1);
  const prec = liste.find(s => s.number === n - 1);

  const versets = ar.ayahs.map((a, i) => ({
    v: a.numberInSurah,
    ar: (a.numberInSurah === 1 && n !== 1) ? sansBismillah(a.text) : a.text,
    fr: fr.ayahs[i].text
  }));

  let h = '<h2 class="nomsourate">' + esc(ar.name) + '</h2>';
  h += '<div class="info" style="text-align:center">' + esc(ar.englishName) + ' · ' + ar.numberOfAyahs + ' versets</div>';
  if (n !== 1 && n !== 9) h += '<div class="bismillah">بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ</div>';
  versets.forEach(o => {
    h += '<div class="verset" id="v' + o.v + '" data-v="' + o.v + '">' +
      '<div class="entete"><span class="num">' + n + ':' + o.v + '</span><span class="actions">' +
      '<button class="partage" data-v="' + o.v + '" aria-label="Partager">📤</button>' +
      '<button class="fav" data-v="' + o.v + '" aria-label="Favori">' + (estFavori(n, o.v) ? '★' : '☆') + '</button>' +
      '</span></div>' +
      '<div class="ar">' + esc(o.ar) + '</div>' +
      '<div class="fr">' + esc(o.fr) + '</div></div>';
  });

  h += suiv
    ? '<button class="grosbtn suivante" id="suiv">Lire la sourate suivante<br>' + suiv.number + ' · ' + esc(suiv.englishName) + ' (' + esc(suiv.name) + ')</button>'
    : '<button class="grosbtn suivante" id="suiv">Fin du Coran, retour à l\'accueil</button>';
  if (prec) h += '<button class="grosbtn" id="prec">← Sourate précédente : ' + prec.number + ' · ' + esc(prec.englishName) + '</button>';
  app.innerHTML = h;

  document.getElementById('suiv').onclick = () => suiv ? ouvrir(suiv.number) : accueil();
  if (prec) document.getElementById('prec').onclick = () => ouvrir(prec.number);

  const parV = v => versets.find(o => o.v === v);
  app.querySelectorAll('.fav').forEach(b => {
    b.onclick = e => {
      e.stopPropagation();
      const o = parV(Number(b.dataset.v));
      basculerFavori(n, o.v, nom, o.fr, o.ar);
      b.textContent = estFavori(n, o.v) ? '★' : '☆';
      toast(estFavori(n, o.v) ? 'Ajouté aux favoris' : 'Retiré des favoris');
    };
  });
  app.querySelectorAll('.partage').forEach(b => {
    b.onclick = e => {
      e.stopPropagation();
      const o = parV(Number(b.dataset.v));
      partager({ sourate: n, verset: o.v, nom: ar.englishName, ar: o.ar, fr: o.fr });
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
      '<button class="partage" data-i="' + i + '" aria-label="Partager">📤</button>' +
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
