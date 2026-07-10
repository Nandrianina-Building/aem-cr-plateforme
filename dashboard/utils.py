"""
Petits utilitaires partagés par toutes les vues API du dashboard admin
maison (aucun rapport avec django.contrib.admin, volontairement laissé
de côté comme demandé : ce dashboard est notre propre interface, servie
en une seule page qui communique avec ces endpoints via fetch()).
"""
import json
from functools import wraps

from django.http import JsonResponse


def staff_required(view_func):
    """
    Équivalent maison de @staff_member_required, mais qui renvoie du
    JSON (401/403) au lieu de rediriger vers /admin/login/ — utile
    puisque ces vues sont appelées en fetch(), pas navigées directement.
    """
    @wraps(view_func)
    def wrapper(request, *args, **kwargs):
        if not request.user.is_authenticated:
            return JsonResponse({'error': 'Authentification requise.'}, status=401)
        if not request.user.is_staff:
            return JsonResponse({'error': "Accès réservé à l'équipe administrative."}, status=403)
        return view_func(request, *args, **kwargs)
    return wrapper


def parse_json_body(request):
    """
    Lit le corps de la requête en JSON pour les méthodes PATCH/PUT/POST
    envoyées par fetch() avec Content-Type: application/json.
    Retourne un dict vide si le corps est absent ou invalide, plutôt
    que de lever une exception qui ferait planter la vue (le formulaire
    JS front-end valide déjà les champs obligatoires ; ici on protège
    seulement contre un corps malformé/vide).
    """
    if not request.body:
        return {}
    try:
        return json.loads(request.body.decode('utf-8'))
    except (json.JSONDecodeError, UnicodeDecodeError):
        return {}
