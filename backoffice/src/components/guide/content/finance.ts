import type { GuideStep, GuideTour } from "../types";
import { action, filters, form, header, help, submit, table } from "./shared";

type Match = (pathname: string) => boolean;

const step = (id: string, target: string, title: string, text: string, details: string[], placement: GuideStep["placement"] = "auto"): GuideStep => ({
  id, target, title, text, details, placement,
});

const makeTour = (id: string, title: string, summary: string, path: string, match: Match, steps: GuideStep[], permission = "finance:read"): GuideTour => ({
  id, title, summary, path, match, permission, steps: [...steps, help],
});

function listTour(
  id: string,
  title: string,
  summary: string,
  path: string,
  match: Match,
  introText: string,
  tableText: string,
  details: string[],
  options: { hasFilters?: boolean; hasPages?: boolean; actionText?: string } = {},
): GuideTour {
  return makeTour(id, title, summary, path, match, [
    header(introText, title),
    ...(options.actionText ? [action(title, options.actionText)] : []),
    ...(options.hasFilters ? [filters("Combinez les filtres disponibles ; « Réinitialiser » retire les critères actifs. Les paramètres restent présents lorsque vous parcourez les résultats.")] : []),
    { ...table(title, tableText), details },
    ...(options.hasPages ? [step("pagination", "pagination", "Parcourir les résultats", "La liste est paginée : utilisez les commandes de navigation pour atteindre les autres lignes.", [
      "Les filtres restent utiles pour réduire une liste longue avant de parcourir ses pages.",
      "Les totaux éventuels décrivent la sélection complète, pas seulement les lignes visibles.",
    ], "top")] : []),
  ]);
}

function editorTour(id: string, title: string, summary: string, path: string, match: Match, text: string, details: string[], permission = "finance:write"): GuideTour {
  return makeTour(id, title, summary, path, match, [
    header("Avant toute modification, prenez connaissance des règles de cette section.", title),
    { id: "details", title: "Points à vérifier", text, details },
    form("Saisir les informations", "La zone mise en évidence contient les champs disponibles pour votre rôle. Les champs obligatoires sont indiqués."),
    submit("Relisez les champs avant d'enregistrer. Les validations de la page et les permissions restent applicables."),
  ], permission);
}

const exact = (path: string): Match => (p) => p === path;
const itemOrNew = (base: string, excluded: string[] = []): Match => {
  const reserved = excluded.length ? `|${excluded.join("|")}` : "";
  return (p) => p === `${base}/new` || new RegExp(`^${base}/(?!(?:new${reserved})$)[^/]+$`).test(p);
};

const overview: GuideTour = makeTour("finance-overview", "Vue d'ensemble Finance", "Comprendre l'état de la comptabilité et les étapes de mise en place.", "/finance", exact("/finance"), [
  header("Les indicateurs viennent des données comptables réelles. Aucun chiffre d'exemple ni indicateur estimé n'est affiché ici.", "Vue d'ensemble Finance"),
  step("setup", "finance-setup", "Mettre la comptabilité en place", "Si la configuration est incomplète, suivez les étapes dans l'ordre avant de saisir des écritures.", [
    "Importez ou créez le plan comptable convenu avec votre expert-comptable.",
    "Créez les journaux qui classent les écritures.",
    "Ouvrez un exercice : ses périodes mensuelles conditionnent les dates acceptées.",
    "Les actions de configuration exigent le droit d'administration Finance.",
  ], "bottom"),
  step("kpis", "finance-kpis", "Suivre les éléments à traiter", "Les cartes ouvrent directement la liste correspondante.", [
    "Une écriture en brouillon n'entre pas dans les rapports comme une écriture validée.",
    "La validation peut exiger une autre personne selon le réglage de double contrôle.",
    "Les écritures validées sont définitives ; une correction passe par une contre-passation.",
  ]),
  step("period", "finance-period", "Vérifier la période en cours", "La date du jour doit appartenir à un exercice et à une période ouverte pour permettre une nouvelle saisie.", [
    "Une période clôturée refuse toute nouvelle écriture.",
    "La réouverture est une demande qui doit être approuvée séparément.",
  ]),
  step("controls", "finance-controls", "Contrôles comptables", "Ces règles indiquent ce qui est garanti par l'application et ce qui reste à faire par l'équipe.", [
    "La validation par une autre personne est une séparation des tâches, pas un simple changement de statut.",
    "Les soldes des rapports ne sont calculés qu'à partir des écritures validées.",
  ]),
]);

const accountsList = listTour("finance-accounts", "Plan comptable", "Rechercher ou préparer les comptes utilisés par les écritures.", "/finance/accounts", exact("/finance/accounts"),
  "Le plan comptable n'est pas préinstallé : il doit refléter celui défini avec votre expert-comptable.",
  "Chaque ligne présente le code, le libellé, la nature et l'état d'utilisation du compte.",
  ["Le code et la nature déterminent comment le compte est classé dans les états.", "Un compte inactif ne peut plus recevoir de nouvelles écritures ; un compte portant des écritures ne se supprime pas simplement.", "Importez un fichier CSV ou ajoutez les comptes un par un."],
  { hasFilters: true, hasPages: true, actionText: "Les actions permettent d'importer un plan ou d'ajouter un compte, si votre rôle a le droit d'administration." });
const accountsImport = makeTour("finance-accounts-import", "Importer le plan comptable", "Simuler et contrôler un import de comptes avant de l'appliquer.", "/finance/accounts/import", exact("/finance/accounts/import"), [
  header("Collez les lignes du plan comptable fourni par votre expert-comptable. Aucun compte n'est créé par la simulation.", "Importer un plan"),
  step("import-format", "account-import-input", "Préparer le fichier", "Collez les lignes du plan comptable dans cette zone avant de lancer une simulation.", [
    "La nature attend une valeur reconnue comme asset, liability, equity, income, expense ou other.",
    "Séparez le code, le libellé et la nature par un point-virgule ou une virgule.",
    "Les codes déjà présents sont ignorés, jamais remplacés.",
  ], "bottom"),
  step("import-simulate", "account-import-simulate", "Simuler sans enregistrer", "La simulation vérifie les lignes et présente le résultat sans écrire de données.", [
    "Examinez le rapport de simulation et corrigez le contenu du fichier si nécessaire.",
    "Une erreur de format ou de nature doit être corrigée avant de continuer.",
  ], "top"),
  step("import-apply", "account-import-submit", "Appliquer l'import", "N'utilisez « Importer » qu'après avoir examiné la simulation.", [
    "L'import n'écrase aucun compte existant.",
    "L'action exige la permission d'administration Finance.",
    "Après l'import, revenez au plan comptable pour vérifier les comptes créés.",
  ], "top"),
]);

const accountEditor = editorTour("finance-account-editor", "Compte comptable", "Créer ou modifier un compte du plan.", "/finance/accounts", itemOrNew("/finance/accounts", ["import"]),
  "Le compte relie les catégories et les écritures aux états financiers.",
  ["Le code est unique et devient immuable après création.", "Choisissez une nature cohérente avec le plan comptable ; elle ne peut plus changer une fois le compte utilisé.", "Décochez « Compte actif » pour empêcher de nouvelles écritures sans effacer l'historique.", "Un compte bancaire lié peut avoir des contraintes supplémentaires après l'import d'un relevé."],
  "finance:admin");

const approvals = listTour("finance-approvals", "Approbations Finance", "Décider les demandes sensibles émises par un autre membre.", "/finance/approvals", exact("/finance/approvals"),
  "Cette file contient les décisions qui requièrent une personne différente de celle qui a fait la demande.",
  "Chaque ligne donne le sujet, le motif, la date de demande et son état.",
  ["Une demande de réouverture de période doit être approuvée ou rejetée avec le droit de clôture.", "Le demandeur ne peut pas approuver sa propre demande, même s'il est administrateur.", "La réouverture approuvée ne supprime pas l'historique de clôture."],
  { hasPages: true });

const bankList = listTour("finance-bank", "Comptes bancaires", "Suivre les soldes comptables et ceux des relevés importés.", "/finance/bank", exact("/finance/bank"),
  "Chaque compte bancaire est relié à un compte du plan comptable pour comparer le relevé à la comptabilité.",
  "Les soldes et l'écart sont affichés séparément ; l'écart n'est jamais masqué par un ajustement automatique.",
  ["Ajoutez le compte et son solde d'ouverture avant d'importer le premier relevé.", "Le rapprochement explique les différences par des opérations identifiables.", "Un compte sans relevé n'a pas encore de solde de relevé à comparer."],
  { actionText: "Ajouter un compte bancaire, si vous avez le droit de gérer la trésorerie." });
bankList.permission = "treasury:read";
const bankEditor = editorTour("finance-bank-editor", "Nouveau compte bancaire", "Créer le compte de trésorerie qui servira au rapprochement.", "/finance/bank/new", exact("/finance/bank/new"),
  "Reliez un compte bancaire à son compte comptable et indiquez le solde d'ouverture à une date précise.",
  ["Un compte comptable ne peut être relié qu'à un seul compte bancaire.", "Après l'import d'un relevé, le compte comptable lié ne peut plus être remplacé.", "Le numéro de compte est chiffré et n'est jamais réaffiché ; seuls ses quatre derniers caractères peuvent être visibles.", "L'ouverture et le solde doivent correspondre à un point de départ réel du relevé."],
  "treasury:write");
const bankDetail = makeTour("finance-bank-detail", "Fiche bancaire", "Importer les relevés et analyser l'écart entre banque et comptabilité.", "/finance/bank", (p) => /^\/finance\/bank\/(?!new$)[^/]+$/.test(p), [
  header("Cette fiche compare le solde des écritures validées au dernier solde de relevé importé.", "Compte bancaire"),
  step("balances", "bank-balances", "Soldes et éléments non rapprochés", "Le nombre de lignes non rapprochées porte sur les mouvements du relevé et les lignes comptables.", [
    "L'écart doit être expliqué par les lignes en attente, l'écart d'ouverture ou une anomalie visible.",
    "Le contrôle de cohérence doit rester à zéro ; un autre résultat signale un problème de données à remonter.",
    "Les raccourcis ouvrent les mouvements du relevé ou l'écran de rapprochement.",
  ]),
  step("import", "bank-import", "Importer un relevé", "Importez un CSV après vérification de son format et de sa période.", [
    "La simulation ne modifie rien ; elle indique les lignes reconnues avant l'import.",
    "Les colonnes sont date, libellé, référence et montant signé ; une sortie d'argent est négative.",
    "Les lignes déjà importées dans des périodes qui se recouvrent sont ignorées ; une ligne invalide refuse l'import complet.",
    "Un relevé importé est immuable : vérifiez le fichier avant de confirmer.",
  ], "bottom"),
  step("statements", "table", "Historique des relevés", "Retrouvez la période, le nombre de lignes ajoutées ou ignorées et le solde de clôture annoncé.", [
    "Ouvrez « Mouvements du relevé » pour filtrer les lignes et leur état.",
    "Les soldes du relevé et du grand livre restent consultables séparément.",
  ], "top"),
  step("account-edit", "form", "Modifier les coordonnées", "Le formulaire de modification n'est visible qu'avec le droit de gestion de trésorerie.", [
    "Un compte comptable ne peut être relié qu'à un seul compte bancaire ; après le premier relevé, ce lien ne peut plus changer.",
    "Le numéro de compte est chiffré et n'est jamais réaffiché ; seuls ses quatre derniers caractères peuvent être visibles.",
    "Un compte inactif ne reçoit plus de nouveau relevé.",
    "Le lien vers le grand livre ouvre les écritures validées du compte comptable associé.",
  ]),
]);
bankDetail.permission = "treasury:read";
const bankLines = listTour("finance-bank-lines", "Mouvements du relevé", "Filtrer les opérations importées avant rapprochement.", "/finance/bank", (p) => /^\/finance\/bank\/[^/]+\/lines$/.test(p),
  "Cette liste contient les mouvements issus des relevés bancaires importés.",
  "Le montant signé, la part déjà rapprochée, le reste et l'état sont affichés pour chaque ligne.",
  ["Filtrez par libellé, état ou période pour isoler les mouvements à traiter.", "Une ligne peut être rapprochée partiellement si plusieurs écritures la composent.", "Le lien « Rapprocher » ouvre la sélection de candidats pour cette ligne."],
  { hasFilters: true, hasPages: true });
bankLines.permission = "treasury:read";
const reconcile = makeTour("finance-reconcile", "Rapprochement bancaire", "Associer manuellement les lignes d'un relevé aux écritures comptables.", "/finance/bank", (p) => /^\/finance\/bank\/[^/]+\/reconcile$/.test(p), [
  header("Le rapprochement explique les mouvements du relevé par des lignes du grand livre ; les suggestions ne sont jamais validées sans confirmation.", "Rapprochement bancaire"),
  step("statement-line", "bank-reconcile-lines", "Choisir une ligne du relevé", "La colonne de gauche liste les mouvements qui ne sont pas encore entièrement rapprochés.", [
    "Choisir une ligne charge son montant restant et les écritures compatibles.",
    "Les lignes entièrement rapprochées ne sont pas proposées comme tâches.",
    "Le lien peut ouvrir directement une ligne ciblée depuis la liste des mouvements.",
  ], "left"),
  step("selected-line", "bank-reconcile-selected", "Vérifier la ligne", "Confirmez le libellé, la date, le montant initial et le reste avant de rapprocher.", [
    "Les rapprochements existants restent listés et peuvent être retirés avec confirmation.",
    "Retirer un rapprochement fait réapparaître l'écart correspondant.",
  ]),
  step("suggestions", "bank-reconcile-suggestions", "Confirmer une correspondance", "Les suggestions tiennent compte du sens, du montant, de la date et des mots communs.", [
    "Vérifiez le numéro d'écriture, son libellé, sa référence et son montant restant.",
    "Saisissez un montant pour un rapprochement partiel ; vide signifie le maximum disponible.",
    "Une suggestion n'est jamais appliquée automatiquement : chaque rapprochement est une action explicite.",
  ], "left"),
]);
reconcile.permission = "treasury:reconcile";

const categories = listTour("finance-categories", "Catégories", "Relier les dépenses et revenus aux comptes du plan comptable.", "/finance/categories", exact("/finance/categories"),
  "Une catégorie détermine le compte de charge ou de produit utilisé lorsqu'une opération génère son écriture.",
  "Vérifiez le type, le compte associé, la nature et l'état de chaque catégorie.",
  ["Les catégories doivent être définies avec votre expert-comptable ; aucune correspondance n'est préinstallée.", "Une catégorie inactive n'est plus proposée pour une nouvelle opération.", "Modifier le compte affecte les prochaines écritures générées, pas celles déjà enregistrées."],
  { actionText: "Ajouter une catégorie exige le droit d'administration Finance." });
const categoryEditor = editorTour("finance-category-editor", "Catégorie comptable", "Créer ou modifier une catégorie d'opération.", "/finance/categories", itemOrNew("/finance/categories"),
  "Choisissez le type et le compte comptable qui seront utilisés pour les opérations de cette catégorie.",
  ["La nature fixe ou variable aide à classifier les dépenses.", "Le compte choisi doit correspondre au type dépense ou revenu.", "Modifier une catégorie ne réécrit pas les opérations déjà comptabilisées."],
  "finance:admin");

const entries = listTour("finance-entries", "Écritures", "Retrouver les brouillons, validations et écritures comptabilisées.", "/finance/entries", exact("/finance/entries"),
  "Le journal rassemble les écritures, qu'elles proviennent d'une saisie manuelle ou d'une opération.",
  "La liste permet d'ouvrir une écriture et de vérifier son journal, son total et son statut.",
  ["Un brouillon peut encore être modifié ou supprimé par un membre autorisé.", "Une écriture validée est définitive ; corrigez-la par une contre-passation, jamais en modifiant l'originale.", "Les filtres séparent notamment les brouillons des écritures validées."],
  { hasFilters: true, hasPages: true, actionText: "Créer une écriture manuelle est réservé aux membres ayant finance:write." });
const entryNew = editorTour("finance-entry-new", "Saisir une écriture", "Créer un brouillon équilibré, prêt à être validé.", "/finance/entries/new", exact("/finance/entries/new"),
  "La saisie manuelle enregistre un brouillon. Une personne habilitée le vérifiera et le validera ensuite.",
  ["Choisissez un journal et une date appartenant à une période ouverte.", "Ajoutez au moins deux lignes et choisissez un compte pour chacune.", "Renseignez le débit ou le crédit d'une ligne, pas les deux ; les totaux se calculent en entiers selon la précision de la devise.", "Un brouillon déséquilibré peut être enregistré pour être complété, mais il ne peut pas être validé.", "La référence sert à retrouver la pièce justificative associée."]);
const entryDetail = makeTour("finance-entry-detail", "Détail d'une écriture", "Vérifier, valider ou contre-passer une écriture selon son statut.", "/finance/entries", (p) => /^\/finance\/entries\/(?!new$)[^/]+$/.test(p), [
  header("Le bandeau indique le numéro et le statut. Le journal, la date, la référence et l'origine permettent de vérifier la pièce.", "Fiche écriture"),
  step("overview", "entry-overview", "Métadonnées", "Vérifiez la période, le journal et la provenance avant de modifier ou valider.", [
    "Les brouillons sont modifiables par les membres autorisés.",
    "Un numéro définitif n'est attribué qu'à la validation.",
    "Une écriture issue d'une contre-passation conserve le lien vers l'original.",
  ]),
  step("lines", "entry-lines", "Lignes et équilibre", "Les lignes détaillent les comptes, notes, débits et crédits.", [
    "Le total débit et le total crédit doivent être identiques et supérieurs à zéro pour valider.",
    "Une écriture validée devient immuable et contribue aux rapports.",
  ], "top"),
  step("validation", "entry-validation", "Valider ou supprimer le brouillon", "La validation est une action définitive et demande la permission finance:approve.", [
    "Si la règle de double validation s'applique, l'auteur du brouillon ne peut pas le valider lui-même.",
    "Un brouillon non équilibré ne peut pas être validé.",
    "La suppression est réservée aux brouillons et nécessite finance:write.",
  ], "top"),
  step("reversal", "entry-reversal", "Corriger une écriture validée", "Une écriture validée ne se modifie pas : créez une contre-passation avec un motif explicite.", [
    "La contre-passation est un nouveau brouillon, qui doit être validé séparément.",
    "L'original et la correction restent liés dans l'historique.",
    "Une contre-passation existante ne se répète pas depuis la même écriture.",
  ], "top"),
]);

const journals = listTour("finance-journals", "Journaux", "Organiser les écritures par nature comptable.", "/finance/journals", exact("/finance/journals"),
  "Les journaux classent les écritures, par exemple ventes, achats ou banque.",
  "Le code, le libellé, la nature et l'état indiquent le rôle de chaque journal.",
  ["Définissez les journaux avec votre expert-comptable avant les premières écritures.", "Le code apparaît dans les numéros d'écriture et ne pourra plus être modifié après création.", "Un journal inactif n'est plus proposé pour de nouvelles saisies."],
  { actionText: "L'ajout ou la modification d'un journal demande le droit d'administration Finance." });
const journalEditor = editorTour("finance-journal-editor", "Journal comptable", "Créer ou modifier un journal.", "/finance/journals", itemOrNew("/finance/journals"),
  "Le code du journal participe à la numérotation des écritures.",
  ["Choisissez un code unique en majuscules et chiffres (10 caractères maximum).", "Le code est immuable après sa création ; relisez-le avant d'enregistrer.", "La nature et l'état déterminent à quelles saisies le journal est proposé."],
  "finance:admin");

const operations = listTour("finance-operations", "Dépenses et revenus", "Suivre les opérations et les écritures qu'elles génèrent.", "/finance/operations", exact("/finance/operations"),
  "Cette liste distingue les opérations métier de leurs écritures comptables.",
  "Les montants hors taxes, de taxe et toutes taxes comprises apparaissent avec la catégorie, le tiers et le statut.",
  ["Le total de la sélection inclut les brouillons sans écriture ; filtrez sur « Comptabilisée » pour isoler les montants validés.", "Utilisez les dates, le type, le statut, le libellé ou le tiers pour retrouver une opération.", "Ouvrez une ligne pour générer une écriture, suivre un règlement ou joindre une pièce."],
  { hasFilters: true, hasPages: true, actionText: "Vous pouvez créer une dépense ou un revenu si vous avez finance:write." });
const operationNew = editorTour("finance-operation-new", "Nouvelle dépense ou nouveau revenu", "Enregistrer une opération avant sa comptabilisation.", "/finance/operations/new", exact("/finance/operations/new"),
  "L'opération est d'abord enregistrée sans écriture ; vous générez ensuite un brouillon comptable à contrôler.",
  ["Choisissez une catégorie et un tiers facultatif, puis indiquez la date, l'échéance et la référence de la pièce.", "Aucun taux de taxe n'est supposé : saisissez le montant de taxe et son compte avec les règles convenues avec votre expert-comptable.", "Choisissez règlement immédiat ou en compte et le compte de contrepartie adapté.", "La détection de doublon ne doit être confirmée que si vous avez vérifié qu'il s'agit bien d'une nouvelle opération.", "La page peut être ouverte en mode dépense ou revenu ; vérifiez le titre avant de saisir."]);
const operationDetail = makeTour("finance-operation-detail", "Fiche opération", "Comptabiliser, régler et documenter une opération.", "/finance/operations", (p) => /^\/finance\/operations\/(?!new$)[^/]+$/.test(p), [
  header("La fiche rassemble les montants, la catégorie, le tiers, l'échéance et l'état de comptabilisation.", "Détail d'opération"),
  step("summary", "operation-summary", "Détail et montants", "Vérifiez la base hors taxes, la taxe saisie et le total avant de générer l'écriture.", [
    "La catégorie détermine le compte de charge ou de produit.",
    "Le compte de contrepartie est affiché pour contrôler le sens de l'opération.",
    "Une opération gelée par une écriture générée ne peut plus être modifiée.",
  ]),
  step("bookkeeping", "operation-bookkeeping", "Comptabilisation", "La génération crée un brouillon et ne rend pas encore l'opération visible dans les rapports validés.", [
    "Choisissez un journal actif ; une autre personne valide ensuite l'écriture.",
    "Annuler un brouillon généré rend l'opération modifiable à nouveau.",
    "Après validation, toute correction passe par une contre-passation.",
  ]),
  step("settlements", "operation-settlements", "Règlements en compte", "Pour une dette ou une créance, les règlements sont suivis séparément du montant de l'opération.", [
    "Un règlement n'est possible qu'après validation de l'écriture de l'opération.",
    "Chaque règlement enregistré crée lui aussi un brouillon à faire valider.",
    "Le reste à régler est calculé à partir des montants déjà enregistrés.",
  ]),
  step("attachments", "operation-attachments", "Pièces justificatives", "Joignez les documents qui permettent de justifier l'opération.", [
    "Les formats acceptés sont PDF, PNG et JPEG, dans la limite de 5 Mo.",
    "Le contenu réel du fichier est contrôlé ; une extension seule ne suffit pas.",
    "Le retrait d'une pièce reste disponible uniquement tant que l'opération n'est pas verrouillée.",
  ]),
]);

const periods = listTour("finance-periods", "Exercices et périodes", "Configurer les exercices et comprendre les clôtures mensuelles.", "/finance/periods", exact("/finance/periods"),
  "Chaque exercice définit une plage de dates et contient une période par mois.",
  "Le nombre de périodes clôturées et l'état de l'exercice vous aident à repérer les périodes encore ouvertes.",
  ["Aucun exercice n'est créé par défaut ; ouvrez celui défini par votre organisation.", "Une période clôturée refuse de nouvelles écritures.", "La clôture échoue s'il reste des brouillons dans la période."],
  { actionText: "Ouvrir un exercice exige le droit d'administration Finance." });
const periodNew = editorTour("finance-period-new", "Ouvrir un exercice", "Créer une plage comptable découpée en mois.", "/finance/periods/new", exact("/finance/periods/new"),
  "Les dates de l'exercice viennent de votre organisation et sont à confirmer avec votre expert-comptable.",
  ["Vérifiez les bornes : le système construit les périodes mensuelles comprises entre ces deux dates.", "Un exercice doit couvrir les dates des écritures que vous souhaitez saisir.", "La création d'un nouvel exercice ne rouvre pas les périodes déjà clôturées d'un exercice précédent."],
  "finance:admin");
const periodDetail = makeTour("finance-period-detail", "Périodes d'un exercice", "Clôturer les mois terminés ou demander une réouverture.", "/finance/periods", (p) => /^\/finance\/periods\/(?!new$)[^/]+$/.test(p), [
  header("Chaque ligne correspond à une période mensuelle de l'exercice.", "Exercice comptable"),
  step("period-table", "table", "État des mois", "Contrôlez les dates et l'état avant de clôturer.", [
    "La clôture bloque la saisie de toute nouvelle écriture dans la période.",
    "La clôture est refusée tant que des brouillons y sont datés.",
    "Une période clôturée n'est pas rouverte directement depuis cette table.",
  ], "top"),
  step("period-actions", "period-actions", "Clôturer ou demander la réouverture", "Les actions visibles dépendent de votre permission de clôture.", [
    "Pour rouvrir, indiquez un motif ; la demande doit être approuvée par une autre personne.",
    "Le demandeur ne peut pas s'approuver lui-même ; suivez la décision dans Approbations.",
  ], "top"),
]);

const recurring = listTour("finance-recurring", "Opérations récurrentes", "Créer les opérations périodiques sans comptabilisation automatique.", "/finance/recurring", exact("/finance/recurring"),
  "Un modèle récurrent génère des opérations en brouillon, jamais une écriture comptable validée automatiquement.",
  "Chaque ligne montre le montant, le jour prévu, le mois généré en dernier et l'état du modèle.",
  ["Loyer, abonnements et charges répétitives peuvent être préparés dans un modèle.", "L'action de génération ignore les mois déjà traités pour éviter les doublons.", "Relisez les opérations créées et générez leurs écritures une à une selon votre procédure."],
  { actionText: "L'ajout et la génération demandent finance:write." });
const recurringEditor = editorTour("finance-recurring-editor", "Modèle récurrent", "Définir une opération qui pourra être générée chaque mois.", "/finance/recurring", itemOrNew("/finance/recurring"),
  "Le modèle prépare des opérations ; il ne comptabilise rien sans contrôle et validation ultérieurs.",
  ["Choisissez dépense ou revenu, catégorie, libellé, montant, taxe et contrepartie.", "Le jour est compris entre 1 et 28 pour éviter les dates inexistantes selon les mois.", "Le journal est requis pour l'écriture qui sera créée plus tard.", "La date de début d'un modèle existant est verrouillée ; la désactivation arrête les futures générations.", "Modifier le modèle n'altère pas les opérations déjà générées."]);

const ledger = listTour("finance-ledger", "Grand livre", "Lire les mouvements validés et leur solde cumulé.", "/finance/reports/ledger", exact("/finance/reports/ledger"),
  "Le grand livre affiche les écritures validées d'un compte sur une période donnée.",
  "Le solde d'ouverture, les mouvements débit/crédit et le solde courant permettent de suivre l'évolution du compte.",
  ["Choisissez un compte et une période ; sans compte, aucune ligne ne peut être affichée.", "Les brouillons sont exclus.", "Un numéro d'écriture ouvre sa fiche pour retrouver les autres lignes et l'origine.", "L'export CSV n'apparaît qu'avec le droit finance:export."],
  { hasFilters: true, hasPages: true, actionText: "L'export CSV dépend de finance:export." });
const trialBalance = listTour("finance-trial-balance", "Balance des comptes", "Contrôler les soldes débit et crédit sur une période.", "/finance/reports/trial-balance", exact("/finance/reports/trial-balance"),
  "La balance agrège uniquement les écritures validées sur la période choisie.",
  "Les lignes montrent le solde d'ouverture, les mouvements et le solde de clôture de chaque compte.",
  ["Les brouillons sont exclus ; ne comparez pas cette balance au total de toutes les opérations en attente.", "Les totaux débit et crédit doivent être équilibrés ; une anomalie doit être examinée immédiatement.", "Cliquez sur le code d'un compte pour ouvrir son grand livre sur la même période.", "L'export CSV nécessite finance:export."],
  { hasFilters: true, actionText: "L'export CSV apparaît uniquement avec la permission finance:export." });
const forecast = makeTour("finance-forecast", "Prévisions de trésorerie", "Visualiser les flux connus sans hypothèses statistiques.", "/finance/forecast", exact("/finance/forecast"), [
  header("Cette projection utilise uniquement les flux connus et datés ; elle ne prédit pas les revenus futurs.", "Prévision de trésorerie"),
  { ...filters("Choisissez une projection de 30, 60, 90 ou 180 jours. Le changement d'horizon recharge les semaines de cette période."), details: ["Le solde de départ est issu des comptes bancaires actifs du grand livre."] },
  step("forecast-table", "table", "Flux par semaine", "Chaque ligne présente les encaissements, les décaissements et le solde projeté.", [
    "Les encaissements et décaissements affichés dépendent des échéances connues.",
    "Les opérations en brouillon sont exclues et leur total est signalé séparément.",
    "Les montants en retard ou sans échéance sont isolés dans les indicateurs.",
  ], "top"),
  step("forecast-limits", "forecast-limits", "Hypothèses et exclusions", "Consultez les hypothèses explicites avant d'utiliser cette projection pour une décision.", [
    "Aucune hypothèse cachée ni moyenne historique ne complète les données.",
    "Un solde projeté reste une projection et ne remplace pas le rapprochement bancaire.",
  ]),
]);
forecast.permission = "treasury:read";
const payments = editorTour("finance-payment-settings", "Paiement des devis", "Configurer les moyens et leur inscription comptable.", "/finance/payments", exact("/finance/payments"),
  "Cette page contrôle ce que le client voit lorsqu'il règle un devis et les comptes utilisés après confirmation du paiement.",
  ["Le Mobile Money peut être activé ici seulement si ses clés sont configurées dans le coffre de secrets du serveur.", "Les coordonnées bancaires saisies sont communiquées au client avec le numéro du devis comme référence.", "Associez les catégories d'acompte et de paiement total, les comptes encaissants et le journal.", "Un paiement confirmé crée un revenu et une écriture en brouillon ; une autre personne doit valider l'écriture.", "Les changements sont disponibles uniquement avec payments:settings."],
  "payments:read");
const financeSettings = editorTour("finance-settings", "Réglages de la finance", "Vérifier la devise comptable et la règle de double validation.", "/finance/settings", exact("/finance/settings"),
  "Ces réglages s'appliquent aux opérations comptables et toute modification est inscrite au journal d'audit.",
  ["La devise est un code ISO à trois lettres et ne peut plus changer dès qu'une écriture existe.", "Le seuil détermine à partir de quel montant une autre personne que l'auteur doit valider.", "Une valeur vide ou zéro impose la double validation pour toutes les écritures.", "La permission finance:admin est nécessaire pour modifier ces valeurs."],
  "finance:read");
const thirdParties = listTour("finance-third-parties", "Tiers", "Gérer les fournisseurs et clients référencés par les opérations.", "/finance/third-parties", exact("/finance/third-parties"),
  "Les tiers sont des références opérationnelles ; aucune donnée personnelle n'est copiée depuis les comptes clients.",
  "Recherchez le nom ou la référence externe, puis distinguez fournisseurs et clients.",
  ["Un tiers inactif n'est plus proposé pour une nouvelle opération.", "Une référence externe permet de rapprocher le tiers d'un outil comptable ou commercial.", "Les modifications sont réservées aux membres disposant de finance:write."],
  { hasFilters: true, hasPages: true, actionText: "Ajouter un tiers est possible avec finance:write." });
const thirdPartyEditor = editorTour("finance-third-party-editor", "Fiche tiers", "Créer ou modifier un fournisseur ou un client comptable.", "/finance/third-parties", itemOrNew("/finance/third-parties"),
  "Un tiers sert à identifier un fournisseur ou un client sur les opérations et les règlements.",
  ["Choisissez le type correspondant à votre relation avec le tiers.", "Utilisez une référence externe stable si vous devez le retrouver dans un autre système.", "Désactivez un tiers plutôt que de l'effacer lorsqu'il apparaît déjà dans l'historique."]);

export const financeTours: GuideTour[] = [
  overview, accountsList, accountsImport, accountEditor, approvals, bankList, bankEditor, bankDetail, bankLines, reconcile,
  categories, categoryEditor, entries, entryNew, entryDetail, journals, journalEditor, operations, operationNew, operationDetail,
  periods, periodNew, periodDetail, recurring, recurringEditor, ledger, trialBalance, forecast, payments, financeSettings, thirdParties, thirdPartyEditor,
];
