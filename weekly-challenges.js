/*
 * DPMB Chytač – katalog týdenních výzev.
 * Výzvy můžeš přidávat, upravovat nebo mazat přímo na GitHubu.
 * Každý hráč dostane v pondělí vlastní náhodné 3 výzvy.
 */
window.DPMB_WEEKLY_CHALLENGES = [
  { id: "tram-4", title: "Tramvajový lov", description: "Vyfoť 4 tramvaje.", kind: "type_count", type: "Tramvaj", target: 4 },
  { id: "trolley-3", title: "Trolejbusový lov", description: "Vyfoť 3 trolejbusy.", kind: "type_count", type: "Trolejbus", target: 3 },
  { id: "bus-5", title: "Autobusový lov", description: "Vyfoť 5 autobusů.", kind: "type_count", type: "Autobus", target: 5 },
  { id: "total-10", title: "Desítka", description: "Vyfoť celkem 10 vozidel.", kind: "total", target: 10 },
  { id: "total-15", title: "Velký lov", description: "Vyfoť celkem 15 vozidel.", kind: "total", target: 15 },
  { id: "tram3-bus2", title: "Kombinovaný lov I", description: "Vyfoť 3 tramvaje a 2 autobusy.", kind: "type_mix", requirements: { "Tramvaj": 3, "Autobus": 2 }, target: 5 },
  { id: "trolley2-bus2", title: "Kombinovaný lov II", description: "Vyfoť 2 trolejbusy a 2 autobusy.", kind: "type_mix", requirements: { "Trolejbus": 2, "Autobus": 2 }, target: 4 },
  { id: "tram-5", title: "Pět tramvají", description: "Vyfoť 5 tramvají.", kind: "type_count", type: "Tramvaj", target: 5 },
  { id: "bus-trolley-5", title: "Silniční výprava", description: "Vyfoť dohromady 5 autobusů a trolejbusů.", kind: "type_total", types: ["Autobus", "Trolejbus"], target: 5 },
  { id: "makers-2", title: "Různí výrobci", description: "Vyfoť vozidla alespoň 2 různých výrobců.", kind: "unique_manufacturers", target: 2 },
  { id: "tram-models-2", title: "Tramvajové varianty", description: "Vyfoť 2 různé modely tramvají.", kind: "unique_models_type", type: "Tramvaj", target: 2 },
  { id: "bus-models-2", title: "Autobusové varianty", description: "Vyfoť 2 různé modely autobusů.", kind: "unique_models_type", type: "Autobus", target: 2 },
  { id: "trolley-models-2", title: "Trolejbusové varianty", description: "Vyfoť 2 různé modely trolejbusů.", kind: "unique_models_type", type: "Trolejbus", target: 2 },
  { id: "models-5", title: "Pestrá sbírka", description: "Vyfoť 5 různých modelů vozidel.", kind: "unique_models", target: 5 },
  { id: "same-model-3", title: "Stejný typ, další vůz", description: "Vyfoť 3 vozidla stejného modelu.", kind: "same_model", target: 3 },
  { id: "tram2-bus2-models", title: "Dvě kategorie", description: "Vyfoť 2 různé modely tramvají a 2 různé modely autobusů.", kind: "model_mix", requirements: { "Tramvaj": 2, "Autobus": 2 }, target: 4 },
  { id: "places-2", title: "Nová místa", description: "Vyfoť vozidla na 2 různých místech.", kind: "unique_places", target: 2 },
  { id: "places-3", title: "Malý průzkumník", description: "Vyfoť vozidla na 3 různých místech.", kind: "unique_places", target: 3 },
  { id: "places-5", title: "Velký průzkumník", description: "Vyfoť vozidla na 5 různých místech.", kind: "unique_places", target: 5 },
  { id: "records-5", title: "Pět nových záznamů", description: "Přidej 5 vozidel do své sbírky.", kind: "total", target: 5 },
  { id: "records-10", title: "Deset nových záznamů", description: "Přidej 10 vozidel do své sbírky.", kind: "total", target: 10 },
  { id: "same-place-3", title: "Jedna zastávka", description: "Vyfoť 3 vozidla na jednom místě.", kind: "same_place", target: 3 }
];
