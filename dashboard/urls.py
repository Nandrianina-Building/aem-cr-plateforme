from django.urls import path
from . import views

app_name = 'dashboard'

urlpatterns = [
    path('', views.admin_dashboard, name='home'),

    path('api/stats/', views.api_stats, name='api_stats'),

    path('api/etudiants/', views.api_etudiants_list, name='api_etudiants'),
    path('api/inscriptions/<int:inscription_id>/statut/', views.api_inscription_statut, name='api_inscription_statut'),

    path('api/paiements/', views.api_paiements_list, name='api_paiements'),

    path('api/publications/', views.api_publications, name='api_publications'),
    path('api/publications/<int:pub_id>/', views.api_publication_detail, name='api_publication_detail'),

    path('api/categories/', views.api_categories, name='api_categories'),
    path('api/categories/<int:cat_id>/', views.api_category_delete, name='api_category_delete'),

    path('api/fichiers/', views.api_fichiers, name='api_fichiers'),
    path('api/fichiers/<int:fichier_id>/', views.api_fichier_delete, name='api_fichier_delete'),

    path('api/file-categories/', views.api_file_categories, name='api_file_categories'),
    path('api/file-categories/<int:cat_id>/', views.api_file_category_delete, name='api_file_category_delete'),

    path('api/budget/rapports/', views.api_rapports, name='api_rapports'),
    path('api/budget/rapports/<int:rapport_id>/', views.api_rapport_delete, name='api_rapport_delete'),

    path('api/budget/lignes/', views.api_lignes_budget, name='api_lignes_budget'),
    path('api/budget/lignes/<int:ligne_id>/', views.api_ligne_budget_delete, name='api_ligne_budget_delete'),

    path('api/budget/categories/', views.api_categories_budget, name='api_categories_budget'),
    path('api/budget/categories/<int:cat_id>/', views.api_categorie_budget_delete, name='api_categorie_budget_delete'),

    path('api/users/', views.api_users, name='api_users'),
    path('api/users/<int:user_id>/', views.api_user_detail, name='api_user_detail'),
]
