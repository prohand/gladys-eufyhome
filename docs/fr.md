# EufyHome

Pilotez vos ampoules Lumos et prises connectées EufyHome (Anker) depuis Gladys, **sur votre réseau local** : marche/arrêt, luminosité, température de couleur et couleur. Les mêmes appareils que l'intégration `eufy` de Home Assistant, avec le même protocole local.

## Appareils pris en charge

| Modèle | Appareil                     | Fonctions dans Gladys                            |
| ------ | ---------------------------- | ------------------------------------------------ |
| T1011  | Ampoule Lumos blanche        | Marche/arrêt, luminosité                         |
| T1012  | Ampoule Lumos blanc réglable | Marche/arrêt, luminosité, température de couleur |
| T1013  | Ampoule Lumos couleur        | Marche/arrêt, luminosité, température, couleur   |
| T1201  | Prise connectée              | Marche/arrêt                                     |
| T1202  | Prise connectée mini         | Marche/arrêt                                     |
| T1203  | Prise connectée              | Marche/arrêt                                     |
| T1211  | Interrupteur connecté        | Marche/arrêt                                     |

Les appareils Eufy plus récents qui ne fonctionnent que par le cloud (et les caméras Eufy Security) ne sont pas pris en charge.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **EufyHome** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

Chaque appareil est piloté directement sur votre réseau (port TCP 55556) avec son **code local**, un jeton d'accès propre à l'appareil que l'application EufyHome n'affiche pas. Deux façons de le donner à l'intégration, cumulables :

- **Compte EufyHome** (le plus simple) : renseignez l'e-mail et le mot de passe de votre application EufyHome. L'intégration lit une fois la liste de vos appareils (nom, modèle, adresse IP, code local) et la garde dans `/data` : elle continue de fonctionner si le cloud Eufy est indisponible. Les ampoules et prises ne sont jamais pilotées par le cloud.
- **Liste manuelle des appareils** : une entrée par appareil, entrées séparées par `;`, sous la forme `modèle,adresse IP,code local,nom`. Par exemple : `T1013,192.168.1.20,0123456789abcdef,Salon;T1201,192.168.1.30,fedcba9876543210,Cafetière`. Une entrée manuelle l'emporte sur celle du compte pour le même appareil (pratique pour imposer une adresse).

Ensuite :

1. Donnez une **adresse IP fixe** à vos appareils (réservation DHCP) dans votre box : l'intégration les joint par leur adresse.
2. Enregistrez la configuration, puis utilisez **Vérifier les appareils** : le message indique combien d'appareils ont répondu.
3. Ouvrez l'onglet **Découverte** et ajoutez vos appareils.

L'**intervalle de rafraîchissement** (30 secondes par défaut) règle la fréquence de lecture de chaque appareil, pour suivre les changements faits depuis l'application EufyHome ou un interrupteur.

## Utilisation

Les ampoules apparaissent comme des lumières (marche/arrêt, curseur de luminosité, température de couleur et sélecteur de couleur selon le modèle), les prises comme des interrupteurs. Un appareil qui ne répond plus est signalé **injoignable** sur sa carte.

**Identifier une ampoule** (onglet Configuration) fait clignoter trois fois l'ampoule choisie, puis la remet comme avant.

## Scènes et tableaux de bord

### Déclencheurs de scène

- **Appareil EufyHome hors ligne** : une ampoule ou une prise ne répond plus sur le réseau local (débranchée, Wi-Fi perdu, coupure de courant). Filtre : l'appareil. Variables : `device_name`, `address`.
- **Appareil EufyHome de retour** : l'appareil répond de nouveau. Mêmes filtre et variables.
- **Allumé ou éteint hors de Gladys** : une ampoule ou une prise a été allumée ou éteinte depuis l'application EufyHome, un assistant vocal ou un interrupteur, pas depuis Gladys. Filtres : l'appareil, le nouvel état (allumé/éteint). Variables : `device_name`, `power` (`on` ou `off`).

Ces événements sont détectés par les lectures périodiques : ils arrivent dans l'intervalle de rafraîchissement.

### Actions de scène

- **Faire clignoter une ampoule EufyHome** : alerte visuelle. Fait clignoter une ampoule 1 à 5 fois, en couleur sur la T1013 (rouge, orange, vert, bleu, violet, blanc ou sa couleur actuelle), puis la remet comme avant. Sortie : `flashed` (faux pour une prise).
- **Éteindre tous les appareils EufyHome** : tous les appareils, les ampoules seulement ou les prises seulement. Sorties : `turned_off`, `failed` (appareils sans réponse).
- **Actualiser les appareils EufyHome** : lit tous les appareils maintenant. Sorties : `reachable`, `unreachable`.

Allumer une ampoule, changer sa luminosité ou sa couleur se fait avec l'action standard de Gladys « Contrôler un appareil ».

### Widget de tableau de bord

**Aperçu EufyHome** : nombre de lampes allumées, nombre d'appareils joignables, état de chaque appareil (allumé avec sa luminosité, éteint, injoignable), et deux boutons : **Actualiser** et **Tout éteindre** (avec confirmation).

## Dépannage

- **Aucun appareil** : renseignez le compte ou la liste manuelle, puis cliquez sur **Vérifier les appareils**.
- **Compte EufyHome illisible** : vérifiez l'e-mail et le mot de passe de l'application. Les appareils déjà lus restent utilisables.
- **Appareil injoignable** : vérifiez qu'il est alimenté et sur le même réseau que Gladys, et que son adresse IP n'a pas changé (fixez-la dans votre box, puis relancez une recherche).
- **Entrées manuelles invalides** : le message donne leur position dans la liste ; vérifiez le modèle, l'adresse et le code.

## Confidentialité

Le mot de passe du compte et les codes locaux ne sont jamais écrits dans les logs. Les codes locaux restent dans l'intégration : Gladys n'en garde qu'une empreinte comme identifiant de l'appareil.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-eufyhome/issues).
