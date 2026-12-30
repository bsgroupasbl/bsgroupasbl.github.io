# Supabase BS GROUP

## Migration du projet existant

Le projet actuel a deja execute `setup.sql` et possede des profils et articles. Dans Supabase **SQL Editor**, executer `upgrade-companies-sales.sql`. Cette migration elargit les entreprises a `print`, `cafe`, `pharma` et `tech`, ajoute les noms et prix manquants, cree l'historique de vente et les fonctions transactionnelles de gestion du stock et des ventes. Elle ne supprime pas les articles existants et peut etre relancee pour installer ses mises a jour.

Apres la migration, attribuer le nom et le postnom au profil admin deja cree. Remplacer les exemples et l'UUID par les vraies valeurs dans le SQL Editor :

```sql
update public.profiles
set first_name = 'TON_PRENOM', last_name = 'TON_NOM'
where user_id = 'UUID_DE_TON_COMPTE_ADMIN';
```

Le couple prenom + nom doit etre unique. La connexion utilise prenom + nom + mot de passe; l'adresse e-mail reste utilisee pour recevoir l'invitation et recuperer le compte. Pour securiser le compte administrateur, chaque nouvelle ouverture de l'espace entreprise ferme sa session admin precedente et demande de ressaisir les identifiants. Chaque session active est aussi verrouillee apres 30 minutes sans activite. Le bouton de renouvellement demande les identifiants du meme compte et restaure l'espace en cours. Le parcours de creation ou de recuperation du mot de passe conserve sa session temporaire.

La migration mise a jour configure deja les fonctions de vente pour les roles `admin`, `manager` et `viewer`; il n'est donc pas necessaire d'executer `allow-consultant-sales.sql` apres celle-ci. Ce script reste pour les anciennes installations qui n'ont pas encore mis a jour leur fonction de vente. Le prix unitaire reel est conserve dans l'historique; le prix de reference reste fixe dans l'inventaire. Le panier est valide en une transaction, avec un horodatage, l'ordre des articles et le nom du validant conserves pour chaque ligne. L'ajout et la modification des articles restent reserves aux administrateurs et gestionnaires.

Dans l'espace entreprise, l'entree d'un article existant augmente sa quantite sans modifier ses autres informations. Le journal des ventes affiche d'abord le jour courant. Le bouton « Choisir les dates » permet ensuite de filtrer entre une date de debut et une date de fin; les dates de vente et d'expiration sont affichees comme « 14 Décembre 2026 ». Le montant de la periode est calcule et une facture peut etre imprimee pour chaque vente groupee.

## Numerotation et impression des factures

Apres `upgrade-companies-sales.sql`, executer `invoice-numbering.sql` dans le SQL Editor Supabase. Cette migration attribue aux ventes existantes un numero chronologique par entreprise, mois et annee, puis reserve le numero au moment de chaque nouvelle vente. La fonction de facture verifie aussi l'entreprise du compte avant de retourner un numero. La nouvelle maquette d'impression utilise le logo BS GROUP, l'activite de l'entreprise, les montants en CDF, le total en toutes lettres, la date de vente, le nom de la personne connectee qui imprime et un QR code vers le site public.

La page peut continuer a enregistrer des ventes avant cette migration, mais l'impression de la nouvelle facture exige que `invoice-numbering.sql` soit execute.

## Alertes de stock et d'expiration

Executer `expiry-alerts.sql` dans le SQL Editor Supabase. Cette migration ajoute le delai d'alerte d'expiration aux produits, avec une valeur par defaut d'un mois pour les produits existants. Dans l'espace entreprise, les alertes s'affichent apres la connexion : les produits dont l'expiration approche selon le delai choisi (1 a 4 mois), les produits deja expires et ceux dont la quantite est inferieure ou egale au seuil d'alerte.

## Corbeille des articles

Apres `expiry-alerts.sql`, executer `inventory-trash.sql` dans le SQL Editor Supabase **avant de publier la nouvelle version du site**. Une suppression demande un motif, puis archive l'article avec le nom de la personne et la date. Les articles et leur historique ne sont pas effaces physiquement. Le bouton Corbeille est dans le menu lateral et seul le compte administrateur peut l'ouvrir et restaurer un article; les responsables gestionnaires peuvent uniquement envoyer les articles de leur entreprise dans la corbeille.

## Gestion des ventes, factures et corbeille unifiée

Apres `inventory-trash.sql` et `invoice-numbering.sql`, executer `sales-invoices-management.sql` dans le SQL Editor Supabase **avant de publier la nouvelle version du site**. Les administrateurs peuvent retirer une ligne de vente ou une facture avec un motif obligatoire; le retrait d'une ligne remet sa quantite en stock. Ces retraits sont conserves dans l'historique et peuvent etre restaures uniquement par l'administrateur. La corbeille regroupe les articles, lignes de vente et factures par provenance et entreprise. La gestion des factures liste toutes les factures numerotees, meme celles dont les lignes de vente ont ete retirees; les gestionnaires et consultants ne voient que celles de leur entreprise.

Si `sales-invoices-management.sql` a deja ete execute et que la gestion des factures affiche `column reference "company" is ambiguous`, executer `fix-invoice-management-company-ambiguity.sql`. Ce correctif remplace uniquement la fonction de lecture des factures.

## Entreprises dynamiques et acces par fonction

Apres toutes les migrations precedentes, executer `dynamic-companies-permissions.sql` dans le SQL Editor Supabase. Cette migration cree le registre `public.companies`, synchronise les entreprises deja presentes, retire les contraintes qui limitaient les entreprises a `print`, `cafe`, `pharma` et `tech`, et ajoute `public.user_permissions`. Les entreprises creees dans « Gestion entreprise » apparaissent ensuite dans les listes de connexion, d'attribution et de changement d'entreprise. Les accents et les apostrophes sont acceptes; l'identifiant technique de l'entreprise est genere automatiquement.

Dans le formulaire d'invitation et la modification d'un utilisateur, cocher les acces a attribuer. Un administrateur conserve toujours tous les acces. Les autres comptes utilisent leurs choix enregistres, avec un defaut pour `Administrateur gestionnaire` et `Consultant`. Les boutons et les fonctions stock/ventes verifient ces acces cote serveur; redployer les trois Edge Functions apres modification.

## Blocage des entreprises desactivees

Apres `dynamic-companies-permissions.sql` et les scripts de facturation utilises (`currency-usd.sql`, `fix-invoice-management-company-ambiguity.sql`), executer `enforce-company-active.sql` dans le SQL Editor Supabase. Cette migration est relancable. Des qu'une entreprise passe `actif = false`, les comptes non administrateurs de cette entreprise perdent l'acces au stock, aux ventes, aux factures, a la corbeille et aux sous-compagnies, y compris avec une session deja ouverte ou une application PWA deja installee. Les administrateurs conservent l'acces pour reactiver l'entreprise dans « Gestion entreprise ».

Redeployer ensuite `login-by-name`, `invite-user` et `manage-users` : les entreprises desactivees sont refusees a la connexion, a l'invitation et au changement d'emplacement, sans contournement pour les entreprises integrees.

## Reparation de l'isolation des entreprises

Ne plus relancer `dynamic-companies-permissions.sql` sur une base deja mise a jour : ce script plus ancien ecrase les fonctions et les policies installees par `enforce-company-active.sql` et `credit-partial-payments.sql`. Pour reparer une base qui a ete ecrasee ou dont les donnees BS TEAM utilisent encore `company = 'team'`, executer `repair-company-isolation.sql` en dernier. Ce script est relancable et non destructif : il rapproche `companies` et `sous_compagnies`, rattache chaque compte, article, vente et credit a la bonne `company_key`, restaure les verifications d'entreprise active, propage `sous_compagnie_id` dans `sales` et preserve les acces personnalises lors des changements de role. Redeployer ensuite les trois Edge Functions. Un compte invite qui n'a pas confirme son adresse peut etre active par un administrateur via « Definir le mot de passe », qui confirme aussi l'e-mail.

## Paiement partiel des ventes a credit

Executer `credit-partial-payments.sql` dans le SQL Editor Supabase apres `dynamic-companies-permissions.sql` et `enforce-company-active.sql`. Cette migration est relancable et cree `public.credit_sales` (une ligne par vente a credit, avec `total_amount` et `paid_amount`) et `public.credit_payments` (historique des paiements avec date, montant, devise et auteur), ainsi que les fonctions `register_credit_sale` et `record_credit_payment`. Elle ne touche ni `public.sales` ni le stock : seul le montant paye de la vente existante est mis a jour, avec verification des droits `credit_sales` et de l'entreprise active. Les paiements sont aussi enregistres dans le stockage local et IndexedDB, puis synchronises automatiquement au retour de la connexion.

Dans « Ventes à crédit validées », chaque vente non soldee propose « Payer tout » (vert) et « Paiement partiel » (orange). Le formulaire impose un montant strictement positif et inferieur ou egal au reste a payer, en USD. A remaining = 0, la vente passe « Payé » (badge vert) et quitte la liste des credits (cocher « Afficher les ventes payées » pour la retrouver) ; sinon elle reste dans la liste en « Partiellement payé » (badge orange) avec le nouveau reste et l'historique des paiements visible en cliquant sur la vente.

## Deploiement des fonctions

Dans le tableau de bord Supabase, **Edge Functions**, deployer les fonctions depuis leurs fichiers. Regler la validation JWT selon `config.toml` :

- `functions/login-by-name/index.ts`, nom `login-by-name`, avec **Verify JWT** desactive. La fonction est publique pour permettre la connexion avant authentification; elle retrouve l'e-mail cote serveur et verifie le mot de passe avec Supabase Auth.
- `functions/invite-user/index.ts`, nom `invite-user`, avec **Verify JWT** active. Elle verifie que l'appelant a le role `admin` avant d'inviter et d'attribuer un profil.
- `functions/manage-users/index.ts`, nom `manage-users`, avec **Verify JWT** active. Elle exige le role `admin` et gere la liste des comptes, les profils, les roles, les emplacements, les blocages, les mots de passe et les e-mails de recuperation.

Dans l'espace utilisateur, le bouton « Afficher les utilisateurs » charge les comptes existants; le champ de recherche filtre les noms, prenoms et adresses e-mail. Les comptes desactives sont bloques dans Supabase Auth; les nouvelles connexions et le renouvellement des sessions sont refuses. Un administrateur peut modifier le profil, le role et l'emplacement, attribuer un nouveau mot de passe d'au moins 8 caracteres ou envoyer un lien de recuperation a distance. Le formulaire « Mot de passe oublie » envoie uniquement une demande a l'administrateur; aucun lien n'est envoye directement a l'utilisateur par ce formulaire. Le dernier administrateur actif et le role administrateur du compte actuellement connecte ne peuvent pas etre retires.

Le formulaire public de contact envoie les messages a l'adresse Gmail de l'administrateur via le service EmailJS deja configure. Si l'envoi direct echoue, il propose un lien Gmail avec le message pre-rempli. Le bouton WhatsApp ouvre une conversation sans afficher le numero sur la page.

Deployer `manage-users` dans Supabase **Edge Functions** avant de publier le site. Les fonctions utilisent les secrets d'environnement Supabase `SUPABASE_URL`, `SUPABASE_ANON_KEY` et `SUPABASE_SERVICE_ROLE_KEY`. Ne jamais copier `SUPABASE_SERVICE_ROLE_KEY` dans les fichiers du site ou sur GitHub.

L'envoi d'invitations peut necessiter un service SMTP configure dans les parametres Auth. Supabase doit aussi autoriser `https://bsgroupasbl.github.io` dans les URL de redirection Auth.

## Mise en ligne du site

Publier sur la branche `main` les fichiers `index.html`, `stock.html`, `stock.js`, `stock.css` et `supabase-config.js`. Le lien unique **Espace entreprise** ouvre la connexion. L'administrateur peut choisir une entreprise active du registre; chaque autre compte reste limite a l'entreprise, au role et aux acces attribues dans `profiles` et `user_permissions`.

Ajouter un article avec son prix de vente en CDF. Les ventes sont enregistrees par `record_sale`, qui verifie les droits et la quantite disponible, met a jour le stock et conserve l'historique dans une transaction.

## Presentation publique des entreprises

Executer `public-companies.sql` dans le SQL Editor Supabase. Cette migration ajoute `visible_publiquement` (active par defaut pour les nouvelles entreprises, desactivee pour les existantes), `public_phone` et `product_images` sur `sous_compagnies`, et autorise la lecture `anon` uniquement des lignes `visible_publiquement = true`. Le detail public provient de `companies.invoice_description`; le logo et les photos produits sont compresses cote navigateur en data URLs base64 dans `sous_compagnies` (max 220 000 caracteres par image, 8 photos maximum).

Le workflow `.github/workflows/generate-public-companies.yml` regenere automatiquement les pages `entreprise/<slug>/index.html` et `sitemap.xml` toutes les 15 minutes et sur declenchement manuel (`workflow_dispatch`). Il utilise `scripts/generate-company-pages.mjs` avec la cle publique `SUPABASE_ANON_KEY`; aucune cle privee n'est necessaire.

## Messagerie interne

Executer `messaging.sql` dans le SQL Editor Supabase avant d'utiliser le menu « Messagerie ». Cette migration cree `messaging_conversations`, `messaging_participants`, `messaging_messages`, `messaging_typing` et `messaging_push_subscriptions`, avec RLS par entreprise active et par participant, les fonctions `messaging_join_group`, `messaging_start_private`, `messaging_mark_read`, `messaging_set_typing` et `messaging_company_users`, le trigger d'adhesion automatique au groupe general (plus le rattrapage initial des utilisateurs existants), et l'ajout des tables a la publication Realtime `supabase_realtime`.

Elle cree aussi le bucket Storage prive `messaging-private` (limite 5 Mo par fichier, images, documents et audio autorises uniquement) avec des policies limitees aux participants de la conversation. Les conversations privees restent strictement accessibles a leurs deux participants, y compris pour un administrateur qui n'y participe pas. Un compte desactive ou retire de l'entreprise perd immediatement l'acces aux messages et au groupe via RLS.

Pour activer les notifications push (meme application fermee) :
1. Generer une paire de cles VAPID (`npx web-push generate-vapid-keys`).
2. Renseigner `VAPID_PUBLIC_KEY` dans `supabase-config.js`.
3. Ajouter les secrets `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et `VAPID_SUBJECT` (ex. `mailto:contact@domaine.com`) dans Supabase Edge Functions.
4. Deployer la fonction `send-messaging-push` (`supabase functions deploy send-messaging-push`).