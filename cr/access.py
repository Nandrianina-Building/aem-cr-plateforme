"""
Contrôle d'accès aux fichiers (utilisé par les vues de téléchargement
AESM et Centre de Réflexion, qui partagent le même modèle Files).

Avant ce correctif, n'importe quel fichier marqué 'membre' ou 'admin'
pouvait être téléchargé par n'importe qui connaissant son ID, car les
vues de téléchargement ne vérifiaient jamais le champ `access`.
"""


def can_access_file(request, fichier):
    """Retourne True si l'utilisateur courant peut télécharger ce fichier."""

    if fichier.access == 'public':
        return True

    if not request.user.is_authenticated:
        return False

    if request.user.is_staff:
        return True

    if fichier.access == 'admin':
        return False

    if fichier.access == 'membre':
        # Import local pour éviter tout risque d'import circulaire au
        # chargement du module (accounts/aesm ne dépendent pas de cr).
        from accounts.models import Etudiant
        from aesm.models import Inscription

        etudiant = Etudiant.objects.filter(user=request.user).first()
        if not etudiant:
            return False

        inscription = Inscription.objects.filter(etudiant=etudiant).first()
        return bool(inscription and inscription.statut == 'paye')

    return False
