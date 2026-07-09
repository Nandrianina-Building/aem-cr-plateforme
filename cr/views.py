from django.shortcuts import render ,get_object_or_404 ,redirect
from django.contrib import messages
from .models import Publication , Files , FileCategory , Category
from .access import can_access_file
from django.core.paginator import Paginator
from django.contrib.auth.views import redirect_to_login
from django.db.models import F
from django.http import FileResponse, HttpResponseForbidden

def dashboardCrView(request):
    
    categories = Category.objects.filter(
        section='CR'
    )
    publications = Publication.objects.filter(
        section='CR',
        statut='publie'
    )[:2]
    
    return render(
        request,
        "cr/dashboard_cr.html",
        {
            'categories': categories,
            'publications': publications
        }
        
    )

def liste_publicationView(request):
    categories = Category.objects.filter(
        section='CR'
    )

    # Comme pour l'AESM, seules les publications au statut "publié"
    # doivent être visibles publiquement (les brouillons ne l'étaient
    # pas ici auparavant : incohérence corrigée).
    publications = Publication.objects.filter(
        section='CR',
        statut='publie'
    ).order_by('-date_publication')

    return render(
        request,
        "cr/publication.html",
        {
            'publications' : publications,
            'categories' : categories
        }
    )
    
def publication_detailView(request , pub_id):
    publication = get_object_or_404(
        Publication,
        id = pub_id,
        section = 'CR'
    )
    # F() évite une lecture-modification-écriture non atomique
    # (deux visites simultanées ne se marchent plus dessus).
    Publication.objects.filter(id=pub_id).update(count_view=F('count_view') + 1)

    publication.refresh_from_db()
    return render(
        request,
        'cr/publication_detail.html',
        {
            'publication' : publication
        }
    )

def liste_fichiersView(request):
    categories = FileCategory.objects.filter(
        section='CR'
    )

    # Fichiers publics visibles par tous. Les fichiers réservés aux
    # membres/admin sont filtrés côté affichage selon les droits réels
    # de l'utilisateur (peut_acceder), pas seulement les publics comme
    # auparavant — un membre actif voit désormais aussi les fichiers
    # qui lui sont réservés.
    fichiers_qs = Files.objects.filter(
        section='CR'
    ).order_by('-date_upload')

    fichiers = [f for f in fichiers_qs if can_access_file(request, f)]

    return render(
        request,
        'cr/fichiers.html',
        {
            'fichiers' : fichiers,
            'categories' : categories
        }
    )

def dowload_fichierView(request, fichier_id):
    fichier = get_object_or_404(
        Files,
        id=fichier_id
    )

    if not can_access_file(request, fichier):
        if not request.user.is_authenticated:
            return redirect_to_login(request.get_full_path())
        messages.error(request, "Vous n'avez pas accès à ce fichier.")
        return HttpResponseForbidden("Accès refusé à ce fichier.")

    fichier.download_count += 1
    fichier.save(update_fields=['download_count'])
    return FileResponse(fichier.fichier.open(), as_attachment=True)
