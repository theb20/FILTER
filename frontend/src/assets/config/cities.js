// @ts-check
// Villes de Côte d'Ivoire proposées à la saisie d'une adresse. Donnée de RÉFÉRENCE géographique
// (découpage administratif : 2 districts autonomes, 31 chefs-lieux de région et les principales
// communes), au même titre que la liste des devises — ce n'est pas une donnée commerciale.
// Elle n'est pas fermée : la liste déroulante propose toujours « Autre ville » avec saisie libre,
// pour qu'une localité absente n'empêche jamais une commande.

/** @type {Record<string, string[]>} Villes par code pays ISO 3166-1 alpha-2. */
export const CITIES_BY_COUNTRY = {
  CI: [
    "Abengourou", "Abidjan", "Aboisso", "Adiaké", "Adzopé", "Agboville", "Agnibilékrou", "Akoupé",
    "Alépé", "Anyama", "Arrah", "Bangolo", "Béoumi", "Biankouma", "Bingerville", "Bocanda",
    "Bondoukou", "Bongouanou", "Bonoua", "Bouaflé", "Bouaké", "Bouna", "Boundiali", "Dabakala",
    "Dabou", "Daloa", "Danané", "Daoukro", "Dimbokro", "Divo", "Duékoué", "Ferkessédougou",
    "Fresco", "Gagnoa", "Grand-Bassam", "Grand-Lahou", "Guiglo", "Issia", "Jacqueville", "Katiola",
    "Korhogo", "Kouibly", "Lakota", "Man", "Mankono", "Minignan", "M'Bahiakro", "Niakaramandougou",
    "Odienné", "Oumé", "Prikro", "Sakassou", "San-Pédro", "Sassandra", "Séguéla", "Sinfra",
    "Soubré", "Tabou", "Tanda", "Tengréla", "Tiassalé", "Tiébissou", "Touba", "Toulépleu",
    "Toumodi", "Vavoua", "Yamoussoukro", "Zuénoula",
  ],
};

/** Villes proposées pour un pays (liste vide si le pays n'en a pas encore). @param {string} country */
export const citiesOf = (country) => CITIES_BY_COUNTRY[country] ?? [];

/** La ville saisie figure-t-elle dans la liste du pays ? @param {string} country @param {string} city */
export const isListedCity = (country, city) => citiesOf(country).includes((city ?? "").trim());
