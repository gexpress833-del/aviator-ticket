export const EDUCATION_LEVELS = [
  { value: "primaire", label: "Primaire" },
  { value: "secondaire", label: "Secondaire" },
  { value: "diplome_etat", label: "Diplômé d’État" },
  { value: "graduat", label: "Graduat" },
  { value: "licence", label: "Licence" },
  { value: "master", label: "Master" },
  { value: "doctorat", label: "Doctorat" },
  { value: "autre", label: "Autre" },
] as const;

export type EducationLevel = (typeof EDUCATION_LEVELS)[number]["value"];

export const PROVINCES_DRC = [
  "Bas-Uélé",
  "Équateur",
  "Haut-Katanga",
  "Haut-Lomami",
  "Haut-Uélé",
  "Ituri",
  "Kasaï",
  "Kasaï-Central",
  "Kasaï-Oriental",
  "Kinshasa",
  "Kongo-Central",
  "Kwango",
  "Kwilu",
  "Lomami",
  "Lualaba",
  "Mai-Ndombe",
  "Maniema",
  "Mongala",
  "Nord-Kivu",
  "Nord-Ubangi",
  "Sankuru",
  "Sud-Kivu",
  "Sud-Ubangi",
  "Tanganyika",
  "Tshopo",
  "Tshuapa",
] as const;

export type ProvinceDrc = (typeof PROVINCES_DRC)[number];

export const DOCUMENT_TYPES = [
  "elector_card_front",
  "elector_card_back",
  "passport_photo",
] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const DOCUMENT_LABELS: Record<DocumentType, string> = {
  elector_card_front: "Carte d’électeur — recto",
  elector_card_back: "Carte d’électeur — verso",
  passport_photo: "Photo passeport actuelle",
};

export const DOCUMENT_HELPERS: Record<DocumentType, string> = {
  elector_card_front:
    "Place le recto de ta carte d’électeur bien à plat, entièrement visible et lisible.",
  elector_card_back:
    "Retourne ta carte d’électeur et capture le verso entièrement visible.",
  passport_photo:
    "Place ton visage au centre, sur un fond clair, sans masque ni filtre. Cette photo servira aussi de photo de profil à ton compte vendeur.",
};

export const APPLICATION_STATUSES = [
  "submitted",
  "in_review",
  "accepted",
  "rejected",
  "promoted",
] as const;

export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICATION_STATUS_LABELS: Record<ApplicationStatus, string> = {
  submitted: "Candidature reçue",
  in_review: "En cours d’examen",
  accepted: "Candidature acceptée",
  rejected: "Candidature non retenue",
  promoted: "Compte vendeur créé",
};

export const EDITABLE_APPLICATION_STATUSES = [
  "submitted",
  "in_review",
  "accepted",
  "rejected",
] as const;

export const RECRUITMENT_CHARTER_VERSION = "2027-01";
export const RECRUITMENT_CHARTER_TITLE =
  "Charte des Ambassadeurs Aviator Music";

export const RECRUITMENT_CHARTER_SECTIONS = [
  {
    title: "1. Rôle de l’Ambassadeur",
    body: "L’Ambassadeur Aviator Music représente officiellement la billetterie de l’organisation pour les événements qui lui sont communiqués. Il promeut les billets auprès du public, accompagne les acheteurs dans la réservation et veille à ce que chaque vente soit enregistrée dans les outils officiels Aviator Music.",
  },
  {
    title: "2. Ventes et représentation",
    body: "L’Ambassadeur s’engage à ne jamais modifier, majorer ou détourner les tarifs officiels, à ne pas encaisser de paiement en dehors des procédures autorisées et à toujours orienter les clients vers la billetterie officielle. Il lui est interdit de se présenter comme propriétaire ou dirigeant d’Aviator Music, ou de promettre des avantages non validés par l’organisation.",
  },
  {
    title: "3. Commissions et retraits",
    body: "Les commissions applicables sont celles configurées par Aviator Music selon les catégories de billets et les modalités en vigueur. L’Ambassadeur consulte ses gains dans son espace vendeur et demande ses retraits uniquement vers les moyens de paiement proposés par la plateforme. Toute tentative de fraude, de vente fictive ou de contournement des règles de commission entraîne la suspension des gains concernés.",
  },
  {
    title: "4. Confidentialité et données",
    body: "L’Ambassadeur traite les données des acheteurs (nom, téléphone) uniquement pour la vente et le suivi des billets. Il ne les diffuse pas, ne les revend pas et ne les utilise pas à d’autres fins. Les documents d’identité transmis au recrutement sont conservés de façon privée et supprimés après 30 jours en cas de rejet de la candidature.",
  },
  {
    title: "5. Sécurité des billets",
    body: "L’Ambassadeur ne doit jamais partager ses identifiants, ni revendre ou céder son compte vendeur. Chaque billet émis est nominatif et vérifiable via les canaux officiels Aviator Music. Toute perte ou suspicion d’accès non autorisé doit être signalée immédiatement à l’équipe.",
  },
  {
    title: "6. Suspension et retrait du titre",
    body: "Aviator Music peut suspendre ou retirer le titre d’Ambassadeur en cas de non-respect de la présente charte, de fraude, de comportement portant atteinte à l’image de l’organisation ou de fermeture du recrutement. La suspension du compte vendeur ne prive pas l’Ambassadeur des sommes légitimement acquises avant la mesure, sous réserve de vérification.",
  },
] as const;

export const RECRUITMENT_INVITE_TTL_HOURS = 72;
export const REJECTED_DOCUMENTS_RETENTION_DAYS = 30;
export const MAX_DOCUMENT_BYTES = 2_500_000;
export const MAX_APPLICATION_BODY_BYTES = 12_000_000;
