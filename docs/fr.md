# Zimi

Pilotez vos appareils [Zimi](https://zimi.life/) depuis Gladys, **en local** : l'intégration dialogue avec le Zimi Cloud Connect sur le réseau de la maison, sans passer par le cloud. Les changements d'état (interrupteur mural, application Zimi, Gladys) remontent instantanément.

## Prérequis

- Un **Zimi Cloud Connect**, déjà configuré avec vos appareils dans l'application Zimi.
- Gladys sur le même réseau local que le Cloud Connect.
- Gladys 5.3 ou plus récent.

Le Zimi Matter Connect n'est pas pris en charge.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Zimi** et cliquez sur **Installer**. L'écran d'installation demande d'autoriser Gladys à diffuser la requête de découverte Zimi sur votre réseau (ports UDP 5001 et 5002) : acceptez pour trouver le Cloud Connect automatiquement.
3. Attendez le démarrage du conteneur : l'intégration apparaît dans la liste.

## Configuration

Ouvrez l'onglet **Configuration** de l'intégration :

- **Adresse IP du Cloud Connect** : laissez vide pour trouver le Cloud Connect automatiquement sur votre réseau. S'il n'est pas trouvé (plusieurs réseaux, VLAN…), saisissez son adresse IP : votre box la liste parmi les appareils connectés. Réservez-lui une adresse IP fixe dans votre box pour qu'elle ne change pas.
- **Port** : gardez **5003**, le port de l'API locale du Cloud Connect.

Enregistrez : l'intégration se connecte et affiche son état. Deux boutons aident :

- **Rechercher les Cloud Connect du réseau** liste les contrôleurs qui ont répondu, avec leur adresse.
- **Tester la connexion** se connecte tout de suite et indique combien d'appareils ont été trouvés.

Ouvrez ensuite l'onglet **Découverte** et ajoutez les appareils voulus.

## Appareils pris en charge

| Produit Zimi             | Appareils dans Gladys                                                                                                               |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| Light Dimmer Switch      | 1 lumière : marche/arrêt et luminosité                                                                                              |
| Multi Dimmer Switch      | 1 lumière (2 boutons) ou 2 lumières (4 boutons) : marche/arrêt et luminosité                                                        |
| Multi-Purpose Switch     | 1 à 4 interrupteurs : marche/arrêt                                                                                                  |
| Power Point              | 2 prises : marche/arrêt                                                                                                             |
| Fan and Light Controller | 1 ventilateur (marche/arrêt, vitesse 1 à 7) et 1 interrupteur                                                                       |
| Blind Controller         | 1 volet : ouvrir, fermer, arrêter, position                                                                                         |
| Garage Door Controller   | 1 volet (ouvrir, fermer, position) et ses capteurs : température et humidité du garage, température extérieure, batterie du capteur |

Un interrupteur générique apparaît comme un interrupteur, pas comme une lumière : choisissez sa pièce et utilisez-le comme n'importe quel interrupteur.

## Utilisation

Les appareils fonctionnent comme tous les appareils Gladys : tableaux de bord, scènes, assistant vocal. Le nom d'un appareil est son nom Zimi suivi de sa pièce Zimi. Un appareil qui quitte le réseau Zimi (coupure, panne) affiche un badge « injoignable ».

## Scènes et tableaux de bord

**Déclencheurs**

- **Appareil Zimi hors ligne ou de retour** : un appareil a quitté le réseau maillé Zimi, ou y est revenu. Filtrez par appareil et par état ; la scène reçoit le nom de l'appareil, sa pièce Zimi et l'état (`offline` / `online`).
- **Connexion au Cloud Connect perdue ou rétablie** : Gladys a perdu la liaison avec le Cloud Connect, ou l'a retrouvée. La scène reçoit l'état (`disconnected` / `connected`) et l'adresse.

**Actions**

- **Commander un groupe d'appareils Zimi** : allume ou éteint toutes les lumières, prises ou ventilateurs (volets et portes de garage : ouvre ou ferme), dans une pièce Zimi ou partout. Renvoie le nombre d'appareils commandés.
- **Varier progressivement un variateur Zimi** : le variateur glisse seul vers la luminosité sur la durée choisie (réveil lumineux). Renvoie la luminosité visée.
- **Actualiser les états Zimi** : relit tous les états et renvoie le nombre d'appareils et d'appareils hors ligne.

**Widget de tableau de bord**

- **Aperçu Zimi** : la liaison avec le Cloud Connect, le nombre d'appareils, d'appareils allumés, hors ligne et de volets ouverts, avec deux boutons : **Tout éteindre** (avec confirmation) et **Actualiser**.

## Dépannage

- **« Le Cloud Connect a refusé la connexion »** : le Cloud Connect limite le nombre de connexions en quelques minutes. Attendez 5 minutes, puis réenregistrez la configuration.
- **Cloud Connect introuvable** : saisissez son adresse IP à la main.
- **Appareil renommé dans l'application Zimi ?** Gladys garde le nom que vous lui avez donné : renommez-le aussi dans Gladys. Un appareil ajouté dans l'application Zimi apparaît dans l'onglet Découverte dès que l'intégration se reconnecte au Cloud Connect : sinon, redémarrez l'intégration.

## Aide

Une question ou un problème ? Demandez sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-zimi/issues).
