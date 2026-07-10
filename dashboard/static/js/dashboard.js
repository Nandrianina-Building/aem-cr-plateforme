/* ==========================================================================
   Dashboard admin maison — tout tient dans cette page, chaque onglet
   charge ses données en fetch() vers /gestion/api/... sans rechargement.
   ========================================================================== */

function getCookie(name) {
  return document.cookie
    .split('; ')
    .find(row => row.startsWith(name + '='))
    ?.split('=')[1];
}
const csrftoken = getCookie('csrftoken');

function api(url, options = {}) {
  const opts = {
    headers: {},
    ...options,
  };
  // Pour les corps JSON, on fixe le content-type ; les uploads (FormData)
  // laissent le navigateur définir le boundary multipart lui-même.
  if (opts.body && !(opts.body instanceof FormData)) {
    opts.headers['Content-Type'] = 'application/json';
  }
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes((opts.method || 'GET').toUpperCase())) {
    opts.headers['X-CSRFToken'] = csrftoken;
  }
  return fetch(url, opts).then(async (res) => {
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) {
      const message = (data && data.error) || `Erreur ${res.status}`;
      throw new Error(message);
    }
    return data;
  });
}

function toast(message, type = 'success') {
  const el = document.getElementById('db-toast');
  el.textContent = message;
  el.className = `db-toast show ${type}`;
  setTimeout(() => { el.className = 'db-toast'; }, 3000);
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) +
    ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function formatMontant(m) {
  return new Intl.NumberFormat('fr-FR').format(m) + ' Ar';
}

/* ── Navigation entre onglets ─────────────────────────────────────── */

const TABS = ['stats', 'etudiants', 'paiements', 'publications', 'fichiers', 'budget', 'utilisateurs'];

function showTab(tab) {
  TABS.forEach(t => {
    document.getElementById(`tab-${t}`).classList.toggle('active', t === tab);
    document.getElementById(`panel-${t}`).style.display = t === tab ? 'block' : 'none';
  });
  window.location.hash = tab;
  loadTab(tab);
}

function loadTab(tab) {
  switch (tab) {
    case 'stats': return loadStats();
    case 'etudiants': return loadEtudiants();
    case 'paiements': return loadPaiements();
    case 'publications': return loadPublications();
    case 'fichiers': return loadFichiers();
    case 'budget': return loadBudget();
    case 'utilisateurs': return loadUsers();
  }
}

document.addEventListener('DOMContentLoaded', () => {
  TABS.forEach(t => {
    document.getElementById(`tab-${t}`).addEventListener('click', () => showTab(t));
  });
  const initial = window.location.hash.replace('#', '') || 'stats';
  showTab(TABS.includes(initial) ? initial : 'stats');
});

/* ── STATISTIQUES ──────────────────────────────────────────────────── */

function loadStats() {
  const el = document.getElementById('panel-stats');
  api('/gestion/api/stats/').then(d => {
    el.innerHTML = `
      <div class="db-stats-grid">
        <div class="db-stat-card">
          <div class="db-stat-label">Étudiants inscrits</div>
          <div class="db-stat-value">${d.etudiants.total}</div>
        </div>
        <div class="db-stat-card">
          <div class="db-stat-label">Adhésions payées</div>
          <div class="db-stat-value accent">${d.etudiants.payes}</div>
        </div>
        <div class="db-stat-card">
          <div class="db-stat-label">En attente de paiement</div>
          <div class="db-stat-value">${d.etudiants.en_attente}</div>
        </div>
        <div class="db-stat-card">
          <div class="db-stat-label">Adhésions expirées</div>
          <div class="db-stat-value">${d.etudiants.expires}</div>
        </div>
        <div class="db-stat-card">
          <div class="db-stat-label">Total encaissé</div>
          <div class="db-stat-value accent">${formatMontant(d.paiements.montant_total)}</div>
        </div>
        <div class="db-stat-card">
          <div class="db-stat-label">Publications AESM</div>
          <div class="db-stat-value">${d.publications.aesm}</div>
        </div>
        <div class="db-stat-card">
          <div class="db-stat-label">Publications Centre de Réflexion</div>
          <div class="db-stat-value">${d.publications.cr}</div>
        </div>
        <div class="db-stat-card">
          <div class="db-stat-label">Brouillons en attente</div>
          <div class="db-stat-value">${d.publications.brouillons}</div>
        </div>
        <div class="db-stat-card">
          <div class="db-stat-label">Fichiers hébergés</div>
          <div class="db-stat-value">${d.fichiers.aesm + d.fichiers.cr}</div>
        </div>
        <div class="db-stat-card">
          <div class="db-stat-label">Solde budgétaire global</div>
          <div class="db-stat-value ${d.budget.solde_total >= 0 ? 'accent' : ''}">${formatMontant(d.budget.solde_total)}</div>
        </div>
      </div>
    `;
  }).catch(err => { el.innerHTML = `<div class="db-empty">${escapeHtml(err.message)}</div>`; });
}

/* ── ÉTUDIANTS / INSCRIPTIONS ─────────────────────────────────────── */

const STATUT_LABELS = {
  paye: { label: 'Payé', cls: 'db-badge-success' },
  en_attente: { label: 'En attente', cls: 'db-badge-warning' },
  expire: { label: 'Expiré', cls: 'db-badge-danger' },
};

function loadEtudiants(search = '') {
  const body = document.getElementById('etudiants-tbody');
  body.innerHTML = `<tr><td colspan="6" class="db-empty">Chargement…</td></tr>`;

  api(`/gestion/api/etudiants/?search=${encodeURIComponent(search)}`).then(d => {
    if (!d.results.length) {
      body.innerHTML = `<tr><td colspan="6" class="db-empty">Aucun étudiant trouvé.</td></tr>`;
      return;
    }
    body.innerHTML = d.results.map(e => {
      const statutInfo = STATUT_LABELS[e.statut] || { label: '—', cls: 'db-badge-muted' };
      const options = Object.keys(STATUT_LABELS).map(key =>
        `<option value="${key}" ${e.statut === key ? 'selected' : ''}>${STATUT_LABELS[key].label}</option>`
      ).join('');
      return `
        <tr>
          <td>${escapeHtml(e.matricule)}</td>
          <td>${escapeHtml(e.nom_complet || e.username)}</td>
          <td>${escapeHtml(e.email)}</td>
          <td>${formatDate(e.date_inscription)}</td>
          <td><span class="db-badge ${statutInfo.cls}">${statutInfo.label}</span></td>
          <td>
            ${e.inscription_id ? `
              <select class="db-select db-btn-sm statut-select" data-inscription-id="${e.inscription_id}">
                ${options}
              </select>
            ` : '—'}
          </td>
        </tr>
      `;
    }).join('');

    body.querySelectorAll('.statut-select').forEach(sel => {
      sel.addEventListener('change', () => {
        const id = sel.dataset.inscriptionId;
        api(`/gestion/api/inscriptions/${id}/statut/`, {
          method: 'POST',
          body: JSON.stringify({ statut: sel.value }),
        }).then(() => {
          toast('Statut mis à jour.');
          loadStats();
        }).catch(err => toast(err.message, 'error'));
      });
    });
  }).catch(err => {
    body.innerHTML = `<tr><td colspan="6" class="db-empty">${escapeHtml(err.message)}</td></tr>`;
  });
}

document.getElementById('etudiants-search').addEventListener('input', debounce(function () {
  loadEtudiants(this.value);
}, 350));

/* ── PAIEMENTS ─────────────────────────────────────────────────────── */

function loadPaiements() {
  const search = document.getElementById('paiements-search').value;
  const statut = document.getElementById('paiements-filter-statut').value;
  const body = document.getElementById('paiements-tbody');
  body.innerHTML = `<tr><td colspan="6" class="db-empty">Chargement…</td></tr>`;

  const params = new URLSearchParams({ search, statut });
  api(`/gestion/api/paiements/?${params}`).then(d => {
    if (!d.results.length) {
      body.innerHTML = `<tr><td colspan="6" class="db-empty">Aucun paiement trouvé.</td></tr>`;
      return;
    }
    const badgeFor = { succes: 'db-badge-success', pending: 'db-badge-warning', echec: 'db-badge-danger' };
    body.innerHTML = d.results.map(p => `
      <tr>
        <td>${escapeHtml(p.matricule)} — ${escapeHtml(p.etudiant)}</td>
        <td>${formatMontant(p.montant)}</td>
        <td><span class="db-badge ${badgeFor[p.statut] || 'db-badge-muted'}">${escapeHtml(p.statut)}</span></td>
        <td><code style="font-size:11.5px;">${escapeHtml(p.transaction_id)}</code></td>
        <td>${formatDate(p.date_payement)}</td>
        <td>${p.has_quitus ? '<span class="db-badge db-badge-success">Oui</span>' : '<span class="db-badge db-badge-muted">Non</span>'}</td>
      </tr>
    `).join('');
  }).catch(err => {
    body.innerHTML = `<tr><td colspan="6" class="db-empty">${escapeHtml(err.message)}</td></tr>`;
  });
}

document.getElementById('paiements-search').addEventListener('input', debounce(loadPaiements, 350));
document.getElementById('paiements-filter-statut').addEventListener('change', loadPaiements);

/* ── PUBLICATIONS ──────────────────────────────────────────────────── */

let currentPubSection = '';
let publicationCategories = [];

function loadCategoriesForSelect(section, selectEl, selectedId) {
  api(`/gestion/api/categories/?section=${section}`).then(d => {
    publicationCategories = d.results;
    selectEl.innerHTML = '<option value="">— Sans catégorie —</option>' +
      d.results.map(c => `<option value="${c.id}" ${c.id === selectedId ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('');
  });
}

function loadPublications() {
  const search = document.getElementById('publications-search').value;
  const section = document.getElementById('publications-filter-section').value;
  currentPubSection = section;
  const body = document.getElementById('publications-tbody');
  body.innerHTML = `<tr><td colspan="7" class="db-empty">Chargement…</td></tr>`;

  const params = new URLSearchParams({ search, section });
  api(`/gestion/api/publications/?${params}`).then(d => {
    if (!d.results.length) {
      body.innerHTML = `<tr><td colspan="7" class="db-empty">Aucune publication trouvée.</td></tr>`;
      return;
    }
    body.innerHTML = d.results.map(p => `
      <tr>
        <td>${escapeHtml(p.titre)}</td>
        <td>${p.section}</td>
        <td>${escapeHtml(p.categorie || '—')}</td>
        <td>
          <span class="db-badge ${p.statut === 'publie' ? 'db-badge-success' : 'db-badge-muted'}">
            ${p.statut === 'publie' ? 'Publié' : 'Brouillon'}
          </span>
        </td>
        <td>${p.count_view} vues · ${p.likes} j'aime</td>
        <td>${formatDate(p.date_publication)}</td>
        <td class="db-table-actions">
          <button class="db-btn db-btn-outline db-btn-sm" onclick="openPublicationModal(${p.id})"><i class="fa fa-pen"></i></button>
          <button class="db-btn db-btn-danger db-btn-sm" onclick="deletePublication(${p.id})"><i class="fa fa-trash"></i></button>
        </td>
      </tr>
    `).join('');
  }).catch(err => {
    body.innerHTML = `<tr><td colspan="7" class="db-empty">${escapeHtml(err.message)}</td></tr>`;
  });
}

document.getElementById('publications-search').addEventListener('input', debounce(loadPublications, 350));
document.getElementById('publications-filter-section').addEventListener('change', loadPublications);

let editingPublicationId = null;

function openPublicationModal(id = null) {
  editingPublicationId = id;
  document.getElementById('pub-modal-title').textContent = id ? 'Modifier la publication' : 'Nouvelle publication';
  document.getElementById('pub-form-error').classList.remove('show');
  const section = document.getElementById('pub-section').value = currentPubSection || 'AESM';
  loadCategoriesForSelect(section, document.getElementById('pub-categorie'), null);

  if (id) {
    api(`/gestion/api/publications/${id}/`).then(pub => {
      document.getElementById('pub-titre').value = pub.titre;
      document.getElementById('pub-contenu').value = pub.contenu;
      document.getElementById('pub-contenu').placeholder = '';
      document.getElementById('pub-section').value = pub.section;
      document.getElementById('pub-statut').value = pub.statut;
      loadCategoriesForSelect(pub.section, document.getElementById('pub-categorie'), pub.categorie_id);
      const preview = document.getElementById('pub-image-preview');
      const currentImage = document.getElementById('pub-current-image');
      if (pub.image_url) {
        currentImage.src = pub.image_url;
        preview.style.display = 'block';
      } else {
        currentImage.src = '';
        preview.style.display = 'none';
      }
    });
  } else {
    document.getElementById('pub-titre').value = '';
    document.getElementById('pub-contenu').value = '';
    document.getElementById('pub-contenu').placeholder = '';
    document.getElementById('pub-statut').value = 'brouillon';
    document.getElementById('pub-image-preview').style.display = 'none';
    document.getElementById('pub-current-image').src = '';
  }
  document.getElementById('pub-modal').classList.add('open');
}

function closePublicationModal() {
  document.getElementById('pub-modal').classList.remove('open');
}

document.getElementById('pub-section').addEventListener('change', function () {
  loadCategoriesForSelect(this.value, document.getElementById('pub-categorie'), null);
});

document.getElementById('pub-form').addEventListener('submit', function (e) {
  e.preventDefault();
  const errorEl = document.getElementById('pub-form-error');
  errorEl.classList.remove('show');

  const imageInput = document.getElementById('pub-image');
  const payload = {
    titre: document.getElementById('pub-titre').value,
    contenu: document.getElementById('pub-contenu').value,
    section: document.getElementById('pub-section').value,
    statut: document.getElementById('pub-statut').value,
    categorie_id: document.getElementById('pub-categorie').value || null,
  };

  const imageFile = imageInput.files[0];
  let request;
  if (imageFile) {
    const formData = new FormData();
    formData.append('titre', payload.titre);
    formData.append('contenu', payload.contenu);
    formData.append('section', payload.section);
    formData.append('statut', payload.statut);
    if (payload.categorie_id) {
      formData.append('categorie_id', payload.categorie_id);
    }
    formData.append('image', imageFile);
    request = editingPublicationId
      ? api(`/gestion/api/publications/${editingPublicationId}/`, { method: 'PATCH', body: formData })
      : api('/gestion/api/publications/', { method: 'POST', body: formData });
  } else {
    request = editingPublicationId
      ? api(`/gestion/api/publications/${editingPublicationId}/`, { method: 'PATCH', body: JSON.stringify(payload) })
      : api('/gestion/api/publications/', { method: 'POST', body: JSON.stringify(payload) });
  }

  request.then(() => {
    closePublicationModal();
    toast(editingPublicationId ? 'Publication modifiée.' : 'Publication créée.');
    loadPublications();
    loadStats();
  }).catch(err => {
    errorEl.textContent = err.message;
    errorEl.classList.add('show');
  });
});

function deletePublication(id) {
  if (!confirm('Supprimer définitivement cette publication ?')) return;
  api(`/gestion/api/publications/${id}/`, { method: 'DELETE' }).then(() => {
    toast('Publication supprimée.');
    loadPublications();
    loadStats();
  }).catch(err => toast(err.message, 'error'));
}

/* ── CATÉGORIES DE PUBLICATION (gérées depuis une petite modale dédiée) */

function openCategoriesModal() {
  document.getElementById('cat-modal').classList.add('open');
  refreshCategoriesModalList();
}
function closeCategoriesModal() {
  document.getElementById('cat-modal').classList.remove('open');
}
function refreshCategoriesModalList() {
  const list = document.getElementById('cat-modal-list');
  list.innerHTML = 'Chargement…';
  api('/gestion/api/categories/').then(d => {
    if (!d.results.length) { list.innerHTML = '<div class="db-empty">Aucune catégorie.</div>'; return; }
    list.innerHTML = d.results.map(c => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #f0f0f0;">
        <span>${escapeHtml(c.name)} <span class="db-badge db-badge-muted">${c.section}</span></span>
        <button class="db-btn db-btn-danger db-btn-sm" onclick="deleteCategory(${c.id})"><i class="fa fa-trash"></i></button>
      </div>
    `).join('');
  });
}
function deleteCategory(id) {
  if (!confirm('Supprimer cette catégorie ?')) return;
  api(`/gestion/api/categories/${id}/`, { method: 'DELETE' }).then(() => {
    refreshCategoriesModalList();
    toast('Catégorie supprimée.');
  }).catch(err => toast(err.message, 'error'));
}
document.getElementById('cat-form').addEventListener('submit', function (e) {
  e.preventDefault();
  const name = document.getElementById('cat-name').value;
  const section = document.getElementById('cat-section').value;
  api('/gestion/api/categories/', { method: 'POST', body: JSON.stringify({ name, section }) }).then(() => {
    document.getElementById('cat-name').value = '';
    refreshCategoriesModalList();
    toast('Catégorie ajoutée.');
  }).catch(err => toast(err.message, 'error'));
});

/* ── FICHIERS ──────────────────────────────────────────────────────── */

function loadFichiers() {
  const search = document.getElementById('fichiers-search').value;
  const section = document.getElementById('fichiers-filter-section').value;
  const body = document.getElementById('fichiers-tbody');
  body.innerHTML = `<tr><td colspan="6" class="db-empty">Chargement…</td></tr>`;

  const params = new URLSearchParams({ search, section });
  api(`/gestion/api/fichiers/?${params}`).then(d => {
    if (!d.results.length) {
      body.innerHTML = `<tr><td colspan="6" class="db-empty">Aucun fichier trouvé.</td></tr>`;
      return;
    }
    const accessBadge = { public: 'db-badge-success', membre: 'db-badge-warning', admin: 'db-badge-danger' };
    body.innerHTML = d.results.map(f => `
      <tr>
        <td>${f.url ? `<a href="${f.url}" target="_blank" rel="noopener">${escapeHtml(f.nom_fichier)}</a>` : escapeHtml(f.nom_fichier)}</td>
        <td>${f.section}</td>
        <td>${escapeHtml(f.categorie || '—')}</td>
        <td><span class="db-badge ${accessBadge[f.access] || 'db-badge-muted'}">${f.access}</span></td>
        <td>${f.download_count}</td>
        <td class="db-table-actions">
          <button class="db-btn db-btn-danger db-btn-sm" onclick="deleteFichier(${f.id})"><i class="fa fa-trash"></i></button>
        </td>
      </tr>
    `).join('');
  }).catch(err => {
    body.innerHTML = `<tr><td colspan="6" class="db-empty">${escapeHtml(err.message)}</td></tr>`;
  });
}

document.getElementById('fichiers-search').addEventListener('input', debounce(loadFichiers, 350));
document.getElementById('fichiers-filter-section').addEventListener('change', loadFichiers);

function deleteFichier(id) {
  if (!confirm('Supprimer définitivement ce fichier ?')) return;
  api(`/gestion/api/fichiers/${id}/`, { method: 'DELETE' }).then(() => {
    toast('Fichier supprimé.');
    loadFichiers();
    loadStats();
  }).catch(err => toast(err.message, 'error'));
}

function openFichierModal() {
  document.getElementById('fichier-form-error').classList.remove('show');
  document.getElementById('fichier-form').reset();
  const section = document.getElementById('fichiers-filter-section').value || 'AESM';
  document.getElementById('fichier-section').value = section;
  loadFileCategoriesForSelect(section, document.getElementById('fichier-categorie'));
  document.getElementById('fichier-modal').classList.add('open');
}
function closeFichierModal() {
  document.getElementById('fichier-modal').classList.remove('open');
}
function loadFileCategoriesForSelect(section, selectEl) {
  api(`/gestion/api/file-categories/?section=${section}`).then(d => {
    selectEl.innerHTML = '<option value="">— Sans catégorie —</option>' +
      d.results.map(c => `<option value="${c.id}">${escapeHtml(c.nom)}</option>`).join('');
  });
}
document.getElementById('fichier-section').addEventListener('change', function () {
  loadFileCategoriesForSelect(this.value, document.getElementById('fichier-categorie'));
});

document.getElementById('fichier-form').addEventListener('submit', function (e) {
  e.preventDefault();
  const errorEl = document.getElementById('fichier-form-error');
  errorEl.classList.remove('show');

  const fileInput = document.getElementById('fichier-input');
  if (!fileInput.files.length) {
    errorEl.textContent = 'Veuillez sélectionner un fichier.';
    errorEl.classList.add('show');
    return;
  }

  const formData = new FormData();
  formData.append('nom_fichier', document.getElementById('fichier-nom').value);
  formData.append('section', document.getElementById('fichier-section').value);
  formData.append('access', document.getElementById('fichier-access').value);
  formData.append('categorie_id', document.getElementById('fichier-categorie').value);
  formData.append('fichier', fileInput.files[0]);

  api('/gestion/api/fichiers/', { method: 'POST', body: formData }).then(() => {
    closeFichierModal();
    toast('Fichier envoyé.');
    loadFichiers();
    loadStats();
  }).catch(err => {
    errorEl.textContent = err.message;
    errorEl.classList.add('show');
  });
});

function openFileCategoriesModal() {
  document.getElementById('filecat-modal').classList.add('open');
  refreshFileCategoriesModalList();
}
function closeFileCategoriesModal() {
  document.getElementById('filecat-modal').classList.remove('open');
}
function refreshFileCategoriesModalList() {
  const list = document.getElementById('filecat-modal-list');
  list.innerHTML = 'Chargement…';
  api('/gestion/api/file-categories/').then(d => {
    if (!d.results.length) { list.innerHTML = '<div class="db-empty">Aucune catégorie.</div>'; return; }
    list.innerHTML = d.results.map(c => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #f0f0f0;">
        <span>${escapeHtml(c.nom)} <span class="db-badge db-badge-muted">${c.section}</span></span>
        <button class="db-btn db-btn-danger db-btn-sm" onclick="deleteFileCategory(${c.id})"><i class="fa fa-trash"></i></button>
      </div>
    `).join('');
  });
}
function deleteFileCategory(id) {
  if (!confirm('Supprimer cette catégorie de fichiers ?')) return;
  api(`/gestion/api/file-categories/${id}/`, { method: 'DELETE' }).then(() => {
    refreshFileCategoriesModalList();
    toast('Catégorie supprimée.');
  }).catch(err => toast(err.message, 'error'));
}
document.getElementById('filecat-form').addEventListener('submit', function (e) {
  e.preventDefault();
  const nom = document.getElementById('filecat-name').value;
  const section = document.getElementById('filecat-section').value;
  api('/gestion/api/file-categories/', { method: 'POST', body: JSON.stringify({ nom, section }) }).then(() => {
    document.getElementById('filecat-name').value = '';
    refreshFileCategoriesModalList();
    toast('Catégorie ajoutée.');
  }).catch(err => toast(err.message, 'error'));
});

/* ── BUDGET ────────────────────────────────────────────────────────── */

let currentRapportId = null;

function loadBudget() {
  const list = document.getElementById('rapports-list');
  list.innerHTML = 'Chargement…';
  api('/gestion/api/budget/rapports/').then(d => {
    if (!d.results.length) {
      list.innerHTML = '<div class="db-empty">Aucun rapport budgétaire. Créez-en un pour commencer.</div>';
      document.getElementById('lignes-panel').style.display = 'none';
      return;
    }
    list.innerHTML = d.results.map(r => `
      <div class="db-stat-card" style="cursor:pointer;${currentRapportId === r.id ? 'outline:2px solid var(--db-accent);' : ''}" onclick="selectRapport(${r.id})">
        <div class="db-stat-label">${escapeHtml(r.titre)}</div>
        <div class="db-stat-value ${r.solde >= 0 ? 'accent' : ''}" style="font-size:20px;">${formatMontant(r.solde)}</div>
        <div style="font-size:11.5px;color:#888;margin-top:6px;">
          Recettes ${formatMontant(r.total_recettes)} · Dépenses ${formatMontant(r.total_depenses)}
        </div>
        <button class="db-btn db-btn-danger db-btn-sm" style="margin-top:10px;" onclick="event.stopPropagation(); deleteRapport(${r.id})">
          <i class="fa fa-trash"></i> Supprimer
        </button>
      </div>
    `).join('');

    if (!currentRapportId && d.results.length) {
      selectRapport(d.results[0].id);
    } else if (currentRapportId) {
      loadLignesBudget(currentRapportId);
    }
  }).catch(err => { list.innerHTML = `<div class="db-empty">${escapeHtml(err.message)}</div>`; });

  api('/gestion/api/budget/categories/').then(d => {
    const select = document.getElementById('ligne-categorie');
    select.innerHTML = '<option value="">— Sans catégorie —</option>' +
      d.results.map(c => `<option value="${c.id}">${escapeHtml(c.nom)}</option>`).join('');
  });
}

function selectRapport(id) {
  currentRapportId = id;
  document.getElementById('lignes-panel').style.display = 'block';
  loadBudget();
}

function loadLignesBudget(rapportId) {
  const body = document.getElementById('lignes-tbody');
  body.innerHTML = `<tr><td colspan="5" class="db-empty">Chargement…</td></tr>`;
  api(`/gestion/api/budget/lignes/?rapport=${rapportId}`).then(d => {
    if (!d.results.length) {
      body.innerHTML = `<tr><td colspan="5" class="db-empty">Aucune ligne pour ce rapport.</td></tr>`;
      return;
    }
    body.innerHTML = d.results.map(l => `
      <tr>
        <td><span class="db-badge ${l.type === 'recette' ? 'db-badge-success' : 'db-badge-danger'}">${l.type}</span></td>
        <td>${formatMontant(l.montant)}</td>
        <td>${escapeHtml(l.categorie || '—')}</td>
        <td>${escapeHtml(l.description || '—')}</td>
        <td class="db-table-actions">
          ${l.justificatif_url ? `<a class="db-btn db-btn-outline db-btn-sm" href="${l.justificatif_url}" target="_blank" rel="noopener"><i class="fa fa-file"></i></a>` : ''}
          <button class="db-btn db-btn-danger db-btn-sm" onclick="deleteLigneBudget(${l.id})"><i class="fa fa-trash"></i></button>
        </td>
      </tr>
    `).join('');
  }).catch(err => {
    body.innerHTML = `<tr><td colspan="5" class="db-empty">${escapeHtml(err.message)}</td></tr>`;
  });
}

function deleteRapport(id) {
  if (!confirm('Supprimer ce rapport et toutes ses lignes ?')) return;
  api(`/gestion/api/budget/rapports/${id}/`, { method: 'DELETE' }).then(() => {
    if (currentRapportId === id) currentRapportId = null;
    toast('Rapport supprimé.');
    loadBudget();
    loadStats();
  }).catch(err => toast(err.message, 'error'));
}

function deleteLigneBudget(id) {
  if (!confirm('Supprimer cette ligne budgétaire ?')) return;
  api(`/gestion/api/budget/lignes/${id}/`, { method: 'DELETE' }).then(() => {
    toast('Ligne supprimée.');
    loadLignesBudget(currentRapportId);
    loadBudget();
    loadStats();
  }).catch(err => toast(err.message, 'error'));
}

document.getElementById('rapport-form').addEventListener('submit', function (e) {
  e.preventDefault();
  const titre = document.getElementById('rapport-titre').value;
  const description = document.getElementById('rapport-description').value;
  api('/gestion/api/budget/rapports/', { method: 'POST', body: JSON.stringify({ titre, description }) }).then(() => {
    document.getElementById('rapport-form').reset();
    closeRapportModal();
    toast('Rapport créé.');
    loadBudget();
  }).catch(err => toast(err.message, 'error'));
});

function openRapportModal() { document.getElementById('rapport-modal').classList.add('open'); }
function closeRapportModal() { document.getElementById('rapport-modal').classList.remove('open'); }

document.getElementById('ligne-form').addEventListener('submit', function (e) {
  e.preventDefault();
  const errorEl = document.getElementById('ligne-form-error');
  errorEl.classList.remove('show');

  if (!currentRapportId) {
    errorEl.textContent = 'Sélectionnez un rapport avant d\'ajouter une ligne.';
    errorEl.classList.add('show');
    return;
  }

  const formData = new FormData();
  formData.append('rapport_id', currentRapportId);
  formData.append('type', document.getElementById('ligne-type').value);
  formData.append('montant', document.getElementById('ligne-montant').value);
  formData.append('description', document.getElementById('ligne-description').value);
  formData.append('categorie_id', document.getElementById('ligne-categorie').value);
  const justificatif = document.getElementById('ligne-justificatif').files[0];
  if (justificatif) formData.append('justificatif', justificatif);

  api('/gestion/api/budget/lignes/', { method: 'POST', body: formData }).then(() => {
    closeLigneModal();
    document.getElementById('ligne-form').reset();
    toast('Ligne ajoutée.');
    loadLignesBudget(currentRapportId);
    loadBudget();
    loadStats();
  }).catch(err => {
    errorEl.textContent = err.message;
    errorEl.classList.add('show');
  });
});

function openLigneModal() {
  if (!currentRapportId) { toast('Sélectionnez ou créez un rapport d\'abord.', 'error'); return; }
  document.getElementById('ligne-form-error').classList.remove('show');
  document.getElementById('ligne-modal').classList.add('open');
}
function closeLigneModal() { document.getElementById('ligne-modal').classList.remove('open'); }

function openBudgetCategoriesModal() {
  document.getElementById('budgetcat-modal').classList.add('open');
  refreshBudgetCategoriesModalList();
}
function closeBudgetCategoriesModal() { document.getElementById('budgetcat-modal').classList.remove('open'); }
function refreshBudgetCategoriesModalList() {
  const list = document.getElementById('budgetcat-modal-list');
  list.innerHTML = 'Chargement…';
  api('/gestion/api/budget/categories/').then(d => {
    if (!d.results.length) { list.innerHTML = '<div class="db-empty">Aucune catégorie.</div>'; return; }
    list.innerHTML = d.results.map(c => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #f0f0f0;">
        <span>${escapeHtml(c.nom)}</span>
        <button class="db-btn db-btn-danger db-btn-sm" onclick="deleteBudgetCategory(${c.id})"><i class="fa fa-trash"></i></button>
      </div>
    `).join('');
  });
}
function deleteBudgetCategory(id) {
  if (!confirm('Supprimer cette catégorie budgétaire ?')) return;
  api(`/gestion/api/budget/categories/${id}/`, { method: 'DELETE' }).then(() => {
    refreshBudgetCategoriesModalList();
    toast('Catégorie supprimée.');
  }).catch(err => toast(err.message, 'error'));
}
document.getElementById('budgetcat-form').addEventListener('submit', function (e) {
  e.preventDefault();
  const nom = document.getElementById('budgetcat-name').value;
  api('/gestion/api/budget/categories/', { method: 'POST', body: JSON.stringify({ nom }) }).then(() => {
    document.getElementById('budgetcat-name').value = '';
    refreshBudgetCategoriesModalList();
    loadBudget();
    toast('Catégorie ajoutée.');
  }).catch(err => toast(err.message, 'error'));
});

/* ── UTILISATEURS ──────────────────────────────────────────────────── */

function loadUsers() {
  const search = document.getElementById('users-search').value;
  const body = document.getElementById('users-tbody');
  body.innerHTML = `<tr><td colspan="5" class="db-empty">Chargement…</td></tr>`;

  api(`/gestion/api/users/?search=${encodeURIComponent(search)}`).then(d => {
    if (!d.results.length) {
      body.innerHTML = `<tr><td colspan="5" class="db-empty">Aucun utilisateur trouvé.</td></tr>`;
      return;
    }
    body.innerHTML = d.results.map(u => `
      <tr>
        <td>${escapeHtml(u.username)}</td>
        <td>${escapeHtml(u.email)}</td>
        <td>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" ${u.is_staff ? 'checked' : ''} onchange="toggleUserField(${u.id}, 'is_staff', this.checked)">
            Équipe
          </label>
        </td>
        <td>
          <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
            <input type="checkbox" ${u.is_active ? 'checked' : ''} onchange="toggleUserField(${u.id}, 'is_active', this.checked)">
            Actif
          </label>
        </td>
        <td>${formatDate(u.date_joined)}</td>
      </tr>
    `).join('');
  }).catch(err => {
    body.innerHTML = `<tr><td colspan="5" class="db-empty">${escapeHtml(err.message)}</td></tr>`;
  });
}

document.getElementById('users-search').addEventListener('input', debounce(loadUsers, 350));

function toggleUserField(id, field, value) {
  api(`/gestion/api/users/${id}/`, { method: 'PATCH', body: JSON.stringify({ [field]: value }) }).then(() => {
    toast('Utilisateur mis à jour.');
  }).catch(err => {
    toast(err.message, 'error');
    loadUsers();
  });
}

/* ── Utilitaire debounce (évite un fetch à chaque frappe clavier) ──── */
function debounce(fn, delay) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}
