"""
Couche d'abstraction pour les paiements d'adhésion.

Objectif : permettre de basculer plus tard vers TokiPay (paiement réel
Mvola / Orange Money) sans toucher aux vues, en changeant simplement
`PAYMENT_PROVIDER` dans les variables d'environnement.

Pour le moment (développement local), seul le provider `simulation`
est actif : le paiement est instantanément marqué comme validé, comme
demandé, en attendant l'intégration TokiPay.
"""
import uuid

from django.conf import settings


class PaymentResult:
    """Résultat normalisé d'une tentative de paiement, quel que soit le provider."""

    def __init__(self, success, transaction_id, statut, redirect_url=None, message=''):
        self.success = success
        self.transaction_id = transaction_id
        self.statut = statut
        self.redirect_url = redirect_url  # utile pour un provider externe (Tokipay)
        self.message = message


class SimulationProvider:
    """
    Paiement simulé pour le développement local : validé immédiatement,
    sans appel réseau ni argent réel. C'est le comportement utilisé
    aujourd'hui en attendant le branchement de TokiPay.
    """

    name = 'simulation'

    def initier_paiement(self, inscription, montant):
        transaction_id = str(uuid.uuid4())
        return PaymentResult(
            success=True,
            transaction_id=transaction_id,
            statut='succes',
            redirect_url=None,
            message='Paiement simulé validé instantanément (mode local).'
        )


class TokipayProvider:
    """
    Emplacement réservé pour la future intégration TokiPay.
    Non implémenté pour le moment : basculer PAYMENT_PROVIDER=tokipay
    lèvera une erreur explicite tant que ce provider n'est pas complété
    (création de la demande de paiement TokiPay, redirection de
    l'utilisateur, puis validation via webhook sur /aesm/tokipay/webhook/).
    """

    name = 'tokipay'

    def initier_paiement(self, inscription, montant):
        raise NotImplementedError(
            "L'intégration TokiPay n'est pas encore implémentée. "
            "Utilisez PAYMENT_PROVIDER=simulation pour le développement local."
        )


def get_payment_provider():
    provider = getattr(settings, 'PAYMENT_PROVIDER', 'simulation')
    if provider == 'tokipay':
        return TokipayProvider()
    return SimulationProvider()
