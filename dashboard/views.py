"""
Dashboard admin maison (remplace django.contrib.admin pour la gestion
courante). Une seule page HTML (dashboard.html) qui communique avec ces
endpoints via fetch() ; aucune de ces vues ne fait de rendu de template
à part `admin_dashboard`, tout le reste répond en JSON.
"""
from django.contrib.auth.models import User
from django.contrib.auth.decorators import login_required
from django.db.models import Q, Sum
from django.http import JsonResponse
from django.shortcuts import render, get_object_or_404
from django.views.decorators.http import require_http_methods

from accounts.models import Etudiant
from aesm.models import (
    Inscription, Paiement, Quitus, Rapport, CategorieBudget, LigneBudget
)
from cr.models import Category, Publication, FileCategory, Files

from .utils import staff_required, parse_json_body

def parse_request_body(request):
    """Parse JSON body or multipart form data for publication endpoints."""
    content_type = request.content_type or ''
    if content_type.startswith('multipart/form-data'):
        return request.POST.dict()
    return parse_json_body(request)


@login_required
def admin_dashboard(request):
    """
    Page unique du back-office. Le contenu de chaque onglet est chargé
    dynamiquement en JS via fetch() vers les endpoints /dashboard/api/...
    — cette vue ne fait que vérifier les droits et servir le squelette.
    """
    if not request.user.is_staff:
        return render(request, 'dashboard/forbidden.html', status=403)
    return render(request, 'dashboard/dashboard.html')


# ──────────────────────────────────────────────────────────────────
# STATISTIQUES GÉNÉRALES
# ──────────────────────────────────────────────────────────────────

@staff_required
def api_stats(request):
    total_etudiants = Etudiant.objects.count()
    payes = Inscription.objects.filter(statut='paye').count()
    en_attente = Inscription.objects.filter(statut='en_attente').count()
    expires = Inscription.objects.filter(statut='expire').count()

    montant_total = Paiement.objects.filter(statut='succes').aggregate(
        total=Sum('montant')
    )['total'] or 0

    pubs_aesm = Publication.objects.filter(section='AESM').count()
    pubs_cr = Publication.objects.filter(section='CR').count()
    pubs_brouillon = Publication.objects.filter(statut='brouillon').count()

    fichiers_aesm = Files.objects.filter(section='AESM').count()
    fichiers_cr = Files.objects.filter(section='CR').count()

    solde_budget = 0
    for rapport in Rapport.objects.all():
        solde_budget += rapport.solde

    return JsonResponse({
        'etudiants': {
            'total': total_etudiants,
            'payes': payes,
            'en_attente': en_attente,
            'expires': expires,
        },
        'paiements': {
            'montant_total': montant_total,
        },
        'publications': {
            'aesm': pubs_aesm,
            'cr': pubs_cr,
            'brouillons': pubs_brouillon,
        },
        'fichiers': {
            'aesm': fichiers_aesm,
            'cr': fichiers_cr,
        },
        'budget': {
            'solde_total': float(solde_budget),
        },
    })


# ──────────────────────────────────────────────────────────────────
# ÉTUDIANTS / INSCRIPTIONS
# ──────────────────────────────────────────────────────────────────

@staff_required
def api_etudiants_list(request):
    search = request.GET.get('search', '').strip()

    qs = Etudiant.objects.select_related('user', 'inscription').all()
    if search:
        qs = qs.filter(
            Q(matricule__icontains=search) |
            Q(user__username__icontains=search) |
            Q(user__email__icontains=search) |
            Q(user__first_name__icontains=search) |
            Q(user__last_name__icontains=search)
        )

    data = []
    for etudiant in qs.order_by('-id')[:200]:
        inscription = getattr(etudiant, 'inscription', None)
        data.append({
            'id': etudiant.id,
            'matricule': etudiant.matricule,
            'username': etudiant.user.username,
            'email': etudiant.user.email,
            'nom_complet': (etudiant.user.get_full_name() or '').strip(),
            'is_active': etudiant.user.is_active,
            'inscription_id': inscription.id if inscription else None,
            'statut': inscription.statut if inscription else None,
            'date_inscription': inscription.date_inscription.isoformat() if inscription else None,
        })

    return JsonResponse({'results': data, 'count': qs.count()})


@staff_required
@require_http_methods(['POST'])
def api_inscription_statut(request, inscription_id):
    inscription = get_object_or_404(Inscription, id=inscription_id)
    payload = parse_json_body(request)
    statut = payload.get('statut')

    valid_statuts = [c[0] for c in Inscription.STATUS_CHOICES]
    if statut not in valid_statuts:
        return JsonResponse(
            {'error': f"Statut invalide. Valeurs possibles : {', '.join(valid_statuts)}."},
            status=400
        )

    inscription.statut = statut
    inscription.save(update_fields=['statut'])
    return JsonResponse({'id': inscription.id, 'statut': inscription.statut})


# ──────────────────────────────────────────────────────────────────
# PAIEMENTS
# ──────────────────────────────────────────────────────────────────

@staff_required
def api_paiements_list(request):
    search = request.GET.get('search', '').strip()
    statut = request.GET.get('statut', '').strip()

    qs = Paiement.objects.select_related(
        'inscription__etudiant__user'
    ).all().order_by('-date_payement')

    if statut:
        qs = qs.filter(statut=statut)
    if search:
        qs = qs.filter(
            Q(transaction_id__icontains=search) |
            Q(inscription__etudiant__matricule__icontains=search) |
            Q(inscription__etudiant__user__username__icontains=search)
        )

    data = []
    for p in qs[:200]:
        has_quitus = Quitus.objects.filter(paiement=p).exists()
        data.append({
            'id': p.id,
            'transaction_id': p.transaction_id,
            'montant': p.montant,
            'statut': p.statut,
            'date_payement': p.date_payement.isoformat(),
            'etudiant': p.inscription.etudiant.user.username,
            'matricule': p.inscription.etudiant.matricule,
            'has_quitus': has_quitus,
        })

    return JsonResponse({'results': data, 'count': qs.count()})


# ──────────────────────────────────────────────────────────────────
# PUBLICATIONS (AESM & Centre de Réflexion)
# ──────────────────────────────────────────────────────────────────

@staff_required
def api_publications(request):
    if request.method == 'GET':
        section = request.GET.get('section', '').strip()
        search = request.GET.get('search', '').strip()

        qs = Publication.objects.select_related('categorie', 'admin').all()
        if section:
            qs = qs.filter(section=section)
        if search:
            qs = qs.filter(titre__icontains=search)

        data = [{
            'id': pub.id,
            'titre': pub.titre,
            'section': pub.section,
            'statut': pub.statut,
            'categorie': pub.categorie.name if pub.categorie else None,
            'categorie_id': pub.categorie_id,
            'count_view': pub.count_view,
            'likes': pub.like.count(),
            'comments': pub.comments.count(),
            'date_publication': pub.date_publication.isoformat(),
            'auteur': pub.admin.username,
        } for pub in qs.order_by('-date_publication')[:200]]

        return JsonResponse({'results': data, 'count': qs.count()})

    if request.method == 'POST':
        payload = parse_request_body(request)
        titre = (payload.get('titre') or '').strip()
        contenu = (payload.get('contenu') or '').strip()
        section = payload.get('section')
        statut = payload.get('statut', 'brouillon')
        categorie_id = payload.get('categorie_id') or None

        if not titre or not contenu:
            return JsonResponse({'error': 'Titre et contenu sont obligatoires.'}, status=400)
        if section not in ('AESM', 'CR'):
            return JsonResponse({'error': 'Section invalide.'}, status=400)

        pub = Publication.objects.create(
            titre=titre,
            contenu=contenu,
            section=section,
            statut=statut if statut in ('brouillon', 'publie') else 'brouillon',
            categorie_id=categorie_id,
            admin=request.user,
        )

        image = request.FILES.get('image')
        if image:
            pub.image = image
            pub.save(update_fields=['image'])

        return JsonResponse({'id': pub.id}, status=201)

    return JsonResponse({'error': 'Méthode non autorisée.'}, status=405)


@staff_required
def api_publication_detail(request, pub_id):
    pub = get_object_or_404(Publication, id=pub_id)

    if request.method == 'GET':
        return JsonResponse({
            'id': pub.id,
            'titre': pub.titre,
            'contenu': pub.contenu,
            'section': pub.section,
            'statut': pub.statut,
            'categorie_id': pub.categorie_id,
            'image_url': pub.image.url if pub.image else None,
        })

    if request.method == 'PATCH':
        payload = parse_request_body(request)
        if 'titre' in payload:
            titre = (payload.get('titre') or '').strip()
            if not titre:
                return JsonResponse({'error': 'Le titre ne peut pas être vide.'}, status=400)
            pub.titre = titre
        if 'contenu' in payload:
            contenu = (payload.get('contenu') or '').strip()
            if not contenu:
                return JsonResponse({'error': 'Le contenu ne peut pas être vide.'}, status=400)
            pub.contenu = contenu
        if 'statut' in payload and payload['statut'] in ('brouillon', 'publie'):
            pub.statut = payload['statut']
        if 'categorie_id' in payload:
            pub.categorie_id = payload['categorie_id'] or None

        image = request.FILES.get('image')
        if image:
            pub.image = image

        pub.save()
        return JsonResponse({'id': pub.id, 'statut': pub.statut})

    if request.method == 'DELETE':
        pub.delete()
        return JsonResponse({'deleted': True})

    return JsonResponse({'error': 'Méthode non autorisée.'}, status=405)


# ──────────────────────────────────────────────────────────────────
# CATÉGORIES DE PUBLICATION
# ──────────────────────────────────────────────────────────────────

@staff_required
def api_categories(request):
    if request.method == 'GET':
        section = request.GET.get('section', '').strip()
        qs = Category.objects.all()
        if section:
            qs = qs.filter(section=section)
        data = [{'id': c.id, 'name': c.name, 'section': c.section} for c in qs.order_by('name')]
        return JsonResponse({'results': data})

    if request.method == 'POST':
        payload = parse_json_body(request)
        name = (payload.get('name') or '').strip()
        section = payload.get('section')
        if not name or section not in ('AESM', 'CR'):
            return JsonResponse({'error': 'Nom et section (AESM/CR) sont obligatoires.'}, status=400)
        if Category.objects.filter(name__iexact=name).exists():
            return JsonResponse({'error': 'Cette catégorie existe déjà.'}, status=400)
        cat = Category.objects.create(name=name, section=section)
        return JsonResponse({'id': cat.id, 'name': cat.name, 'section': cat.section}, status=201)

    return JsonResponse({'error': 'Méthode non autorisée.'}, status=405)


@staff_required
@require_http_methods(['DELETE'])
def api_category_delete(request, cat_id):
    cat = get_object_or_404(Category, id=cat_id)
    cat.delete()
    return JsonResponse({'deleted': True})


# ──────────────────────────────────────────────────────────────────
# FICHIERS (AESM & Centre de Réflexion)
# ──────────────────────────────────────────────────────────────────

@staff_required
def api_fichiers(request):
    if request.method == 'GET':
        section = request.GET.get('section', '').strip()
        search = request.GET.get('search', '').strip()

        qs = Files.objects.select_related('categorie', 'admin').all()
        if section:
            qs = qs.filter(section=section)
        if search:
            qs = qs.filter(nom_fichier__icontains=search)

        data = [{
            'id': f.id,
            'nom_fichier': f.nom_fichier,
            'section': f.section,
            'access': f.access,
            'categorie': f.categorie.nom if f.categorie else None,
            'categorie_id': f.categorie_id,
            'download_count': f.download_count,
            'date_upload': f.date_upload.isoformat(),
            'url': f.fichier.url if f.fichier else None,
        } for f in qs.order_by('-date_upload')[:200]]

        return JsonResponse({'results': data, 'count': qs.count()})

    if request.method == 'POST':
        nom_fichier = (request.POST.get('nom_fichier') or '').strip()
        section = request.POST.get('section')
        access = request.POST.get('access', 'public')
        categorie_id = request.POST.get('categorie_id') or None
        fichier = request.FILES.get('fichier')

        if not nom_fichier or not fichier:
            return JsonResponse({'error': 'Nom et fichier sont obligatoires.'}, status=400)
        if section not in ('AESM', 'CR'):
            return JsonResponse({'error': 'Section invalide.'}, status=400)
        if access not in ('public', 'membre', 'admin'):
            access = 'public'

        obj = Files.objects.create(
            nom_fichier=nom_fichier,
            section=section,
            access=access,
            categorie_id=categorie_id,
            fichier=fichier,
            admin=request.user,
        )
        return JsonResponse({'id': obj.id}, status=201)

    return JsonResponse({'error': 'Méthode non autorisée.'}, status=405)


@staff_required
@require_http_methods(['DELETE'])
def api_fichier_delete(request, fichier_id):
    obj = get_object_or_404(Files, id=fichier_id)
    obj.fichier.delete(save=False)
    obj.delete()
    return JsonResponse({'deleted': True})


# ──────────────────────────────────────────────────────────────────
# CATÉGORIES DE FICHIERS
# ──────────────────────────────────────────────────────────────────

@staff_required
def api_file_categories(request):
    if request.method == 'GET':
        section = request.GET.get('section', '').strip()
        qs = FileCategory.objects.all()
        if section:
            qs = qs.filter(section=section)
        data = [{'id': c.id, 'nom': c.nom, 'section': c.section} for c in qs.order_by('nom')]
        return JsonResponse({'results': data})

    if request.method == 'POST':
        payload = parse_json_body(request)
        nom = (payload.get('nom') or '').strip()
        section = payload.get('section')
        if not nom or section not in ('AESM', 'CR'):
            return JsonResponse({'error': 'Nom et section (AESM/CR) sont obligatoires.'}, status=400)
        if FileCategory.objects.filter(nom__iexact=nom).exists():
            return JsonResponse({'error': 'Cette catégorie existe déjà.'}, status=400)
        cat = FileCategory.objects.create(nom=nom, section=section)
        return JsonResponse({'id': cat.id, 'nom': cat.nom, 'section': cat.section}, status=201)

    return JsonResponse({'error': 'Méthode non autorisée.'}, status=405)


@staff_required
@require_http_methods(['DELETE'])
def api_file_category_delete(request, cat_id):
    cat = get_object_or_404(FileCategory, id=cat_id)
    cat.delete()
    return JsonResponse({'deleted': True})


# ──────────────────────────────────────────────────────────────────
# BUDGET : RAPPORTS
# ──────────────────────────────────────────────────────────────────

@staff_required
def api_rapports(request):
    if request.method == 'GET':
        qs = Rapport.objects.select_related('admin').all().order_by('-date_creation')
        data = [{
            'id': r.id,
            'titre': r.titre,
            'description': r.description,
            'date_creation': r.date_creation.isoformat(),
            'auteur': r.admin.username,
            'total_recettes': float(r.total_recettes),
            'total_depenses': float(r.total_depenses),
            'solde': float(r.solde),
        } for r in qs]
        return JsonResponse({'results': data})

    if request.method == 'POST':
        payload = parse_json_body(request)
        titre = (payload.get('titre') or '').strip()
        description = (payload.get('description') or '').strip()
        if not titre:
            return JsonResponse({'error': 'Le titre est obligatoire.'}, status=400)
        rapport = Rapport.objects.create(titre=titre, description=description, admin=request.user)
        return JsonResponse({'id': rapport.id}, status=201)

    return JsonResponse({'error': 'Méthode non autorisée.'}, status=405)


@staff_required
@require_http_methods(['DELETE'])
def api_rapport_delete(request, rapport_id):
    rapport = get_object_or_404(Rapport, id=rapport_id)
    rapport.delete()
    return JsonResponse({'deleted': True})


# ──────────────────────────────────────────────────────────────────
# BUDGET : LIGNES
# ──────────────────────────────────────────────────────────────────

@staff_required
def api_lignes_budget(request):
    if request.method == 'GET':
        rapport_id = request.GET.get('rapport')
        qs = LigneBudget.objects.select_related('categorie', 'rapport').all()
        if rapport_id:
            qs = qs.filter(rapport_id=rapport_id)

        data = [{
            'id': l.id,
            'rapport_id': l.rapport_id,
            'type': l.type,
            'montant': float(l.montant),
            'description': l.description,
            'categorie': l.categorie.nom if l.categorie else None,
            'categorie_id': l.categorie_id,
            'date_operation': l.date_operation.isoformat(),
            'justificatif_url': l.justificatif.url if l.justificatif else None,
        } for l in qs.order_by('-date_operation')]

        return JsonResponse({'results': data})

    if request.method == 'POST':
        # Supporte à la fois form-data (avec justificatif) et JSON simple.
        if request.content_type and request.content_type.startswith('application/json'):
            payload = parse_json_body(request)
        else:
            payload = request.POST

        rapport_id = payload.get('rapport_id')
        type_ligne = payload.get('type')
        montant = payload.get('montant')
        description = (payload.get('description') or '').strip()
        categorie_id = payload.get('categorie_id') or None

        if not rapport_id or type_ligne not in ('recette', 'depense') or not montant:
            return JsonResponse(
                {'error': 'Rapport, type (recette/depense) et montant sont obligatoires.'},
                status=400
            )

        try:
            montant = float(montant)
        except (TypeError, ValueError):
            return JsonResponse({'error': 'Montant invalide.'}, status=400)

        ligne = LigneBudget.objects.create(
            rapport_id=rapport_id,
            type=type_ligne,
            montant=montant,
            description=description,
            categorie_id=categorie_id,
            justificatif=request.FILES.get('justificatif'),
        )
        return JsonResponse({'id': ligne.id}, status=201)

    return JsonResponse({'error': 'Méthode non autorisée.'}, status=405)


@staff_required
@require_http_methods(['DELETE'])
def api_ligne_budget_delete(request, ligne_id):
    ligne = get_object_or_404(LigneBudget, id=ligne_id)
    if ligne.justificatif:
        ligne.justificatif.delete(save=False)
    ligne.delete()
    return JsonResponse({'deleted': True})


# ──────────────────────────────────────────────────────────────────
# BUDGET : CATÉGORIES
# ──────────────────────────────────────────────────────────────────

@staff_required
def api_categories_budget(request):
    if request.method == 'GET':
        data = [{'id': c.id, 'nom': c.nom} for c in CategorieBudget.objects.order_by('nom')]
        return JsonResponse({'results': data})

    if request.method == 'POST':
        payload = parse_json_body(request)
        nom = (payload.get('nom') or '').strip()
        if not nom:
            return JsonResponse({'error': 'Le nom est obligatoire.'}, status=400)
        if CategorieBudget.objects.filter(nom__iexact=nom).exists():
            return JsonResponse({'error': 'Cette catégorie existe déjà.'}, status=400)
        cat = CategorieBudget.objects.create(nom=nom)
        return JsonResponse({'id': cat.id, 'nom': cat.nom}, status=201)

    return JsonResponse({'error': 'Méthode non autorisée.'}, status=405)


@staff_required
@require_http_methods(['DELETE'])
def api_categorie_budget_delete(request, cat_id):
    cat = get_object_or_404(CategorieBudget, id=cat_id)
    cat.delete()
    return JsonResponse({'deleted': True})


# ──────────────────────────────────────────────────────────────────
# UTILISATEURS
# ──────────────────────────────────────────────────────────────────

@staff_required
def api_users(request):
    search = request.GET.get('search', '').strip()
    qs = User.objects.all().order_by('-date_joined')
    if search:
        qs = qs.filter(
            Q(username__icontains=search) |
            Q(email__icontains=search)
        )
    data = [{
        'id': u.id,
        'username': u.username,
        'email': u.email,
        'is_staff': u.is_staff,
        'is_active': u.is_active,
        'date_joined': u.date_joined.isoformat(),
    } for u in qs[:200]]
    return JsonResponse({'results': data, 'count': qs.count()})


@staff_required
@require_http_methods(['PATCH'])
def api_user_detail(request, user_id):
    # Un admin ne doit jamais pouvoir se retirer lui-même ses propres
    # droits par erreur via cette interface (il perdrait l'accès au
    # dashboard sans possibilité de se le rendre).
    if user_id == request.user.id:
        return JsonResponse(
            {'error': "Vous ne pouvez pas modifier votre propre compte depuis cette interface."},
            status=400
        )

    user = get_object_or_404(User, id=user_id)
    payload = parse_json_body(request)

    if 'is_active' in payload:
        user.is_active = bool(payload['is_active'])
    if 'is_staff' in payload:
        user.is_staff = bool(payload['is_staff'])
    user.save()

    return JsonResponse({
        'id': user.id,
        'is_active': user.is_active,
        'is_staff': user.is_staff,
    })
