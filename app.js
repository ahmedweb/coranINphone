const API = 'https://api.alquran.cloud/v1';
const app = document.getElementById('app');
const themeSel = document.getElementById('theme');

// ---------- Thème ----------
const t = localStorage.getItem('theme') || 'clair';
document.documentElement.dataset.theme = t;
themeSel.value = t;
themeSel.onchange = () => {
  document.documentElement.dataset.theme = themeSel.value;
  localStorage.setItem('theme', themeSel.value);
};

// ---------- Stockage ----------
const lire = (cle, defaut) => {
  try { return JSON.parse(localStorage.getItem(cle)) ?? defaut; }
  catch (e) { return defaut; }
};
const ecrire = (cle, val) => localStorage.setItem(cle, JSON.stringify(val));

const getDernier = () => lire('dernier', null);
const setDernier = (sourate, verset, nom) => ecrire('dernier', { sourate, verset, nom });
const getFavoris = () => lire('favoris', []);
const estFavori = (s, v) => getFavoris().some(f => f.sourate === s && f.verset === v);

function basculerFavori(s, v, nom, texteFr) {
  let fav = getFavoris();
  if (estFavori(s, v)) {
    fav = fav.filter(f => !(f.sourate === s && f.verset === v));
  } else {
    fav.push({ sourate: s, verset: v, nom, fr: texteFr });
  }
  ecrire('favoris', fav);
}

// ---------- Réseau avec cache ----------
async function getJSON(url) {
  const cle = 'cache:' + url;
  try {
    const r = await fetch(url);
    const j = await r.json();
    try { localStorage.setItem(cle, JSON.stringify(j)); } catch (e) {}
    return j;
  } catch (e) {
    const c = localStorage.getItem(cle);
    if (c) return JSON.parse(c);
    throw e;
  }
}

// ---------- Accueil ----------
async function accueil() {
  app.innerHTML = '<p>Chargement...</p>';
  const j = await getJSON(API + '/surah');
  const data = j.data;
  const dernier = getDernier();
  const nbFav = getFavoris().length;

  let h = '';
  if (dernier) {
    h += '<div class="reprise" id="reprise">' +
      '<div class="num">Reprendre la lecture</div>' +
      '<div>' + dernier.nom + ', verset ' + dernier.verset + '</div></div>';
  }
  h += '<button class="retour" id="btnFav">★ Mes versets favoris (' + nbFav + ')</button>';
  h += '<input id="recherche" placeholder="Rechercher une sourate (nom ou numéro)">';
  h += '<div id="liste"></div>';
  app.innerHTML = h;

  if (dernier) {
    document.getElementById('reprise').onclick = () => ouvrir(dernier.sourate, dernier.verset);
  }
  document.getElementById('btnFav').onclick = pageFavoris;

  const liste = document.getElementById('liste');
  const afficher = (filtre) => {
    const f = filtre.trim().toLowerCase();
    liste.innerHTML = '';
    data.filter(s => !f || String(s.number) === f ||
      s.englishName.toLowerCase().includes(f) ||
      s.name.includes(f)).forEach(s => {
      const d = document.createElement('div');
      d.className = 'sourate';
      d.innerHTML = '<span><span class="num">' + s.number + '</span> ' + s.englishName +
        ' <small>(' + s.numberOfAyahs + ')</small></span><span class="ar">' + s.name + '</span>';
      d.onclick = () => ouvrir(s.number);
      liste.appendChild(d);
    });
  };
  afficher('');
  document.getElementById('recherche').oninput = e => afficher(e.target.value);
  window.scrollTo(0, 0);
}

// ---------- Lecture d'une sourate ----------
let observateur = null;

async function ouvrir(n, versetCible) {
  app.innerHTML = '<p>Chargement...</p>';
  const j = await getJSON(API + '/surah/' + n + '/editions/quran-uthmani,fr.hamidullah');
  const [ar, fr] = j.data;
  const nom = ar.englishName + ' (' + ar.name + ')';

  let h = '<button class="retour" id="retour">← Accueil</button>';
  h += '<h2 class="ar" style="text-align:center;color:var(--accent)">' + ar.name + '</h2>';
  ar.ayahs.forEach((a, i) => {
    const v = a.numberInSurah;
    const etoile = estFavori(n, v) ? '★' : '☆';
    h += '<div class="verset" id="v' + v + '" data-v="' + v + '">' +
      '<div class="entete"><span class="num">' + n + ':' + v + '</span>' +
      '<button class="fav" data-v="' + v + '">' + etoile + '</button></div>' +
      '<div class="ar">' + a.text + '</div>' +
      '<div class="fr">' + fr.ayahs[i].text + '</div></div>';
  });
  app.innerHTML = h;
  document.getElementById('retour').onclick = accueil;

  // Boutons favoris
  app.querySelectorAll('.fav').forEach(b => {
    b.onclick = (e) => {
      e.stopPropagation();
      const v = Number(b.dataset.v);
      basculerFavori(n, v, nom, fr.ayahs[v - 1].text);
      b.textContent = estFavori(n, v) ? '★' : '☆';
    };
  });

  // Sauvegarde automatique du dernier verset lu
  if (observateur) observateur.disconnect();
  observateur = new IntersectionObserver((entrees) => {
    entrees.forEach(en => {
      if (en.isIntersecting) setDernier(n, Number(en.target.dataset.v), nom);
    });
  }, { rootMargin: '-30% 0px -60% 0px' });
  app.querySelectorAll('.verset').forEach(el => observateur.observe(el));

  // Aller directement au bon verset
  if (versetCible && versetCible > 1) {
    const cible = document.getElementById('v' + versetCible);
    if (cible) cible.scrollIntoView({ block: 'center' });
  } else {
    window.scrollTo(0, 0);
  }
}

// ---------- Favoris ----------
function pageFavoris() {
  const fav = getFavoris();
  let h = '<button class="retour" id="retour">← Accueil</button>';
  h += '<h2 style="color:var(--accent)">Mes versets favoris</h2>';
  if (!fav.length) {
    h += '<p>Aucun favori pour le moment. Touche l\'étoile ☆ sur un verset pour l\'ajouter.</p>';
  }
  fav.forEach((f, i) => {
    h += '<div class="verset favori" data-i="' + i + '">' +
      '<div class="entete"><span class="num">' + f.nom + ' : ' + f.verset + '</span>' +
      '<button class="suppr" data-i="' + i + '">Retirer</button></div>' +
      '<div class="fr">' + f.fr + '</div></div>';
  });
  app.innerHTML = h;
  document.getElementById('retour').onclick = accueil;

  app.querySelectorAll('.favori').forEach(el => {
    el.onclick = () => {
      const f = fav[Number(el.dataset.i)];
      ouvrir(f.sourate, f.verset);
    };
  });
  app.querySelectorAll('.suppr').forEach(b => {
    b.onclick = (e) => {
      e.stopPropagation();
      const f = fav[Number(b.dataset.i)];
      basculerFavori(f.sourate, f.verset, f.nom, f.fr);
      pageFavoris();
    };
  });
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
accueil();
