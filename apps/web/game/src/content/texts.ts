// PROVISIONAL TEXT. Every sentence here is a placeholder for the first playable scene and
// will be rewritten by the author. Entries are keyed by the stable ids of ./first-scene.

import type { OutcomeReason } from '../expedition';
import type { Locale } from '../messages';

type Named = { readonly name: string; readonly description: string };

export type Texts = {
  readonly ui: Readonly<Record<UiKey, string>>;
  readonly chapters: Readonly<
    Record<string, { readonly title: string; readonly intro: readonly string[]; readonly objective: string }>
  >;
  /** `risk` states the danger of the route in words. */
  readonly routes: Readonly<Record<string, Named & { readonly risk: string }>>;
  readonly preparations: Readonly<Record<string, Named>>;
  /** PROVISIONAL: mechanical names, and descriptions that only state the effect. */
  readonly skills: Readonly<Record<string, Named>>;
  readonly equipment: Readonly<Record<string, Named>>;
  readonly encounters: Readonly<Record<string, string>>;
  readonly combatants: Readonly<Record<string, string>>;
  readonly items: Readonly<Record<string, Named>>;
  /** `fragment` is the story fragment the clue unlocks. */
  readonly clues: Readonly<Record<string, { readonly name: string; readonly fragment: string }>>;
  readonly reasons: Readonly<Record<OutcomeReason, string>>;
};

export type UiKey =
  // PROVISIONAL labels of the four views; the author may rename them.
  | 'viewsLabel'
  | 'viewExpeditions'
  | 'viewParty'
  | 'viewResults'
  | 'viewStory'
  | 'statHealth'
  | 'statAttack'
  | 'statDefense'
  | 'statSpeed'
  | 'path'
  | 'resultsEmpty'
  | 'finalPending'
  | 'finalWon'
  | 'begin'
  | 'routesHeading'
  | 'routesHint'
  | 'routesLegend'
  | 'risk'
  | 'explored'
  | 'chooseRoute'
  | 'clues'
  | 'preparationHeading'
  | 'preparationHint'
  | 'preparationLegend'
  | 'noPreparation'
  | 'noPreparationDescription'
  | 'equipmentLegend'
  | 'skillsLegend'
  | 'loadoutHint'
  | 'nobody'
  | 'tooManySkills'
  | 'tooManyEquipment'
  | 'depart'
  | 'back'
  | 'combatHeading'
  | 'combatHint'
  // PROVISIONAL labels of the two ways to fight and of what a turn offers.
  | 'takeControl'
  | 'automatic'
  | 'turnHeading'
  | 'turnWaiting'
  | 'attackTarget'
  | 'skip'
  | 'party'
  | 'enemies'
  | 'health'
  | 'fallen'
  | 'encounter'
  | 'ambush'
  | 'encounterWon'
  | 'encounterLost'
  | 'attack'
  | 'criticalAttack'
  | 'skillUsed'
  | 'healed'
  | 'warded'
  | 'victory'
  | 'defeat'
  | 'resultHeading'
  | 'loadoutHeading'
  | 'effectStrike'
  | 'effectHeal'
  | 'effectGuard'
  | 'effectSkillUnused'
  | 'effectWarded'
  | 'effectWardUnused'
  | 'effectCarried'
  | 'loadoutDecisive'
  | 'loadoutSpare'
  | 'loadoutNotEnough'
  | 'loadoutCostly'
  | 'item'
  | 'clue'
  | 'fragmentHeading'
  | 'nothingGained'
  | 'decisionHeading'
  | 'takeOther'
  | 'returnToCrossing'
  | 'saveRejected'
  | 'saveNotErased'
  | 'startOver'
  | 'startOverHeading'
  | 'startOverWarning'
  | 'startOverCancel'
  | 'startOverConfirm';

const en: Texts = {
  ui: {
    viewsLabel: 'Views',
    viewExpeditions: 'Expeditions',
    viewParty: 'Party',
    viewResults: 'Results',
    viewStory: 'Story',
    statHealth: 'Health',
    statAttack: 'Attack',
    statDefense: 'Defense',
    statSpeed: 'Speed',
    path: 'Path',
    resultsEmpty: 'Nothing earned yet.',
    finalPending: 'Final encounter: not won yet.',
    finalWon: 'Final encounter: won.',
    begin: 'Go to the crossing',
    routesHeading: 'Choose a path',
    routesHint: 'Each path meets a different danger and brings back something different.',
    routesLegend: 'Paths',
    risk: 'Risk',
    explored: 'Already walked',
    chooseRoute: 'Take this path',
    clues: 'Clues so far',
    preparationHeading: 'Prepare',
    preparationHint: 'You have time for one preparation before the party sets out.',
    preparationLegend: 'Preparations',
    noPreparation: 'Leave as you are',
    noPreparationDescription: 'No time lost. Nothing gained.',
    equipmentLegend: 'Equipment',
    skillsLegend: 'Skills',
    loadoutHint:
      'Give each one to a member of the party, or to nobody. A member takes at most {skills} skills and {equipment} items.',
    nobody: 'Nobody',
    tooManySkills: '{member} can take at most {max} skills.',
    tooManyEquipment: '{member} can carry at most {max} items.',
    depart: 'Set out',
    back: 'Back to the paths',
    combatHeading: 'The expedition',
    combatHint:
      'The party fights by itself until you take control. You can switch at any turn, or skip to the outcome.',
    takeControl: 'Take control',
    automatic: 'Automatic',
    turnHeading: '{actor}: choose an action',
    turnWaiting: 'The others act.',
    attackTarget: 'Attack {target}',
    skip: 'Skip to the outcome',
    party: 'Your party',
    enemies: 'Against you',
    health: '{health} of {max} health',
    fallen: 'fallen',
    encounter: 'Ahead: {encounter}.',
    ambush: 'They have not seen you. You strike first.',
    encounterWon: 'The way is clear.',
    encounterLost: 'The party falls back.',
    attack: '{actor} strikes {target} for {damage}.',
    criticalAttack: '{actor} strikes {target} hard, for {damage}.',
    skillUsed: '{actor} uses {skill} on {target}.',
    healed: '{target} recovers {amount} health.',
    warded: '{item} leaves {target} at 1 health.',
    victory: 'The party returns with what it found.',
    defeat: 'The party is driven back down.',
    resultHeading: 'Aftermath',
    loadoutHeading: 'What you took',
    effectStrike: '{skill}: {member} used it {uses}× and dealt {damage} damage in total.',
    effectHeal: '{skill}: {member} used it {uses}× and restored {amount} health in total.',
    effectGuard: '{skill}: {member} used it {uses}×. Guarded hits taken: {hits}, for {damage} damage in total.',
    effectSkillUnused: '{skill}: {member} never used it.',
    effectWarded: '{item}: it left {member} standing at 1 health after a hit that would have been the last.',
    effectWardUnused: '{item}: {member} never needed it.',
    effectCarried: '{item}: {member} carried it for the whole expedition.',
    loadoutDecisive: 'Without any of this, the same expedition would have been lost.',
    loadoutSpare: 'The party would have won this expedition without any of this as well.',
    loadoutNotEnough: 'Without any of this, the party would have been driven back just the same.',
    loadoutCostly: 'Without any of this, the party would have won this expedition.',
    item: 'Item',
    clue: 'Clue',
    fragmentHeading: 'What it tells you',
    nothingGained: 'You carry nothing back but the way down.',
    decisionHeading: 'What now?',
    takeOther: 'Take the other path: {route}',
    returnToCrossing: 'Return to the crossing',
    saveRejected: 'Your saved game could not be restored. A new game has started.',
    saveNotErased: 'Your saved game could not be erased from this device. It may come back when you reopen the game.',
    startOver: 'Start over',
    startOverHeading: 'Start over?',
    startOverWarning: 'Your progress and the clues you gathered will be erased from this device.',
    startOverCancel: 'Keep playing',
    startOverConfirm: 'Erase and start over',
  },
  chapters: {
    arrival: {
      title: 'Arrival',
      intro: [
        'You wake without a body. This is where souls gather when no new one would take them.',
        'Above the crowd hangs a tower of a hundred floors, touching nothing. Somewhere on its first floor a bell is rung, and with each toll someone here forgets a name.',
      ],
      objective: 'Climb to the bell, learn who rings it, and come back with what you find.',
    },
  },
  routes: {
    'ash-stair': {
      name: 'The Ash Stair',
      description: 'The outer stair, open to the void. Only strays wander it. There is little up there worth taking.',
      risk: 'Low. You will often strike first.',
    },
    'bell-gallery': {
      name: 'The Bell Gallery',
      description: 'Straight through the gallery to the bell itself. A sentry first, then the one who rings it.',
      risk: 'High. Every blow lands harder, and you will be heard coming.',
    },
  },
  preparations: {
    'bind-wounds': { name: 'Bind what is left of you', description: 'The party endures more before it falls.' },
    'whet-blades': { name: 'Whet the blades', description: 'Every strike of the party cuts deeper.' },
    'wax-ears': { name: 'Stop your ears with wax', description: 'Every blow against the party lands softer.' },
  },
  skills: {
    'steady-guard': {
      name: 'Steady guard',
      description: 'Instead of attacking, covers the ally with the least health: the next hit on them deals 1 damage.',
    },
    mend: {
      name: 'Mend',
      description: 'Instead of attacking, restores health to the wounded ally with the least health.',
    },
    'heavy-strike': {
      name: 'Heavy strike',
      description: 'From time to time, a harder hit on the enemy with the least health.',
    },
  },
  equipment: {
    shield: { name: 'Shield', description: 'The carrier takes less damage from every hit.' },
    charm: {
      name: 'Charm',
      description: 'Once per expedition, a hit that would defeat the carrier leaves them at 1 health instead.',
    },
  },
  encounters: {
    'stair-strays': 'strays on the stair',
    'gallery-sentry': 'a sentry in the gallery',
    'bell-ringer': 'the Bell-ringer',
  },
  combatants: {
    traveller: 'The Traveller',
    elf: 'The Elf',
    'stray-soul': 'Stray soul',
    'stair-goblin': 'Stair goblin',
    'gallery-goblin': 'Gallery sentry',
    'bell-ringer': 'The Bell-ringer',
  },
  items: {
    'dull-lantern': { name: 'Dull lantern', description: 'It lights very little, but it lights hands.' },
    'cracked-clapper': { name: 'Cracked clapper', description: 'Heavy, cold, and never made of metal.' },
  },
  clues: {
    'rope-burns': {
      name: 'Rope burns',
      fragment:
        'By the lantern you see the same burn across every palm in the crowd. Each of them has rung the bell. None remembers being asked to stop.',
    },
    'first-toll': {
      name: 'The first toll',
      fragment:
        'A number is cut into the clapper: one of one hundred. The Bell-ringer was not guarding the bell. He was guarding the stair behind it.',
    },
  },
  reasons: {
    'ambush-succeeded': 'They never saw you coming, and the first blows were yours.',
    'preparation-held': 'What you prepared before leaving held when it mattered.',
    'party-outlasted': 'Nothing clever. You simply stayed standing longer than they did.',
    'route-too-dangerous': 'This path hits harder than the party could take.',
    'party-overwhelmed': 'There was more against you than you had to give.',
    unprepared: 'You left with nothing prepared, and it showed.',
  },
};

const es: Texts = {
  ui: {
    viewsLabel: 'Vistas',
    viewExpeditions: 'Expediciones',
    viewParty: 'Grupo',
    viewResults: 'Resultados',
    viewStory: 'Historia',
    statHealth: 'Salud',
    statAttack: 'Ataque',
    statDefense: 'Defensa',
    statSpeed: 'Velocidad',
    path: 'Camino',
    resultsEmpty: 'Todavía no has conseguido nada.',
    finalPending: 'Encuentro final: sin vencer todavía.',
    finalWon: 'Encuentro final: vencido.',
    begin: 'Ir al cruce',
    routesHeading: 'Elige un camino',
    routesHint: 'Cada camino encuentra un peligro distinto y trae de vuelta algo distinto.',
    routesLegend: 'Caminos',
    risk: 'Riesgo',
    explored: 'Ya recorrido',
    chooseRoute: 'Tomar este camino',
    clues: 'Pistas hasta ahora',
    preparationHeading: 'Prepárate',
    preparationHint: 'Tienes tiempo para una sola preparación antes de que el grupo parta.',
    preparationLegend: 'Preparaciones',
    noPreparation: 'Partir tal como estás',
    noPreparationDescription: 'No pierdes tiempo. No ganas nada.',
    equipmentLegend: 'Equipo',
    skillsLegend: 'Habilidades',
    loadoutHint:
      'Dale cada cosa a un miembro del grupo, o a nadie. Un miembro lleva como máximo {skills} habilidades y {equipment} objetos.',
    nobody: 'Nadie',
    tooManySkills: '{member} puede llevar como máximo {max} habilidades.',
    tooManyEquipment: '{member} puede llevar como máximo {max} objetos.',
    depart: 'Partir',
    back: 'Volver a los caminos',
    combatHeading: 'La expedición',
    combatHint:
      'El grupo pelea solo hasta que tomes el control. Puedes cambiar en cualquier turno, o saltar al desenlace.',
    takeControl: 'Tomar el control',
    automatic: 'Automático',
    turnHeading: '{actor}: elige una acción',
    turnWaiting: 'Actúan los demás.',
    attackTarget: 'Atacar: {target}',
    skip: 'Saltar al desenlace',
    party: 'Tu grupo',
    enemies: 'Contra ti',
    health: '{health} de {max} de salud',
    fallen: 'caído',
    encounter: 'Adelante: {encounter}.',
    ambush: 'No te han visto. Golpeas primero.',
    encounterWon: 'El paso queda libre.',
    encounterLost: 'El grupo retrocede.',
    attack: '{actor} golpea a {target} y le quita {damage}.',
    criticalAttack: '{actor} golpea con fuerza a {target} y le quita {damage}.',
    skillUsed: '{actor} usa {skill} sobre {target}.',
    healed: '{target} recupera {amount} de salud.',
    warded: '{item} deja a {target} con 1 de salud.',
    victory: 'El grupo regresa con lo que encontró.',
    defeat: 'El grupo es empujado de vuelta abajo.',
    resultHeading: 'Lo que queda',
    loadoutHeading: 'Lo que llevaste',
    effectStrike: '{skill}: {member} usó esta habilidad {uses}× e hizo {damage} de daño en total.',
    effectHeal: '{skill}: {member} usó esta habilidad {uses}× y devolvió {amount} de salud en total.',
    effectGuard:
      '{skill}: {member} usó esta habilidad {uses}×. Golpes recibidos con guardia: {hits}, con {damage} de daño en total.',
    effectSkillUnused: '{skill}: {member} no usó esta habilidad.',
    effectWarded: '{item}: dejó a {member} en pie con 1 de salud tras un golpe que habría sido el último.',
    effectWardUnused: '{item}: {member} no llegó a necesitar este objeto.',
    effectCarried: '{item}: {member} llevó este objeto durante toda la expedición.',
    loadoutDecisive: 'Sin nada de esto, la misma expedición se habría perdido.',
    loadoutSpare: 'El grupo habría ganado esta expedición también sin nada de esto.',
    loadoutNotEnough: 'Sin nada de esto, el grupo habría sido rechazado igual.',
    loadoutCostly: 'Sin nada de esto, el grupo habría ganado esta expedición.',
    item: 'Objeto',
    clue: 'Pista',
    fragmentHeading: 'Lo que te revela',
    nothingGained: 'No traes nada de vuelta, salvo el camino de bajada.',
    decisionHeading: '¿Y ahora?',
    takeOther: 'Tomar el otro camino: {route}',
    returnToCrossing: 'Volver al cruce',
    saveRejected: 'No se pudo recuperar tu partida guardada. Empezó una partida nueva.',
    saveNotErased:
      'No se pudo borrar tu partida guardada de este dispositivo. Podría volver cuando abras el juego de nuevo.',
    startOver: 'Empezar de nuevo',
    startOverHeading: '¿Empezar de nuevo?',
    startOverWarning: 'Tu avance y las pistas que reuniste se borrarán de este dispositivo.',
    startOverCancel: 'Seguir jugando',
    startOverConfirm: 'Borrar y empezar de nuevo',
  },
  chapters: {
    arrival: {
      title: 'Llegada',
      intro: [
        'Despiertas sin cuerpo. Aquí se reúnen las almas que ningún cuerpo nuevo quiso recibir.',
        'Sobre la multitud cuelga una torre de cien pisos que no toca nada. En algún lugar de su primer piso alguien tañe una campana, y con cada toque alguien aquí olvida un nombre.',
      ],
      objective: 'Sube hasta la campana, averigua quién la tañe y vuelve con lo que encuentres.',
    },
  },
  routes: {
    'ash-stair': {
      name: 'La Escalera de Ceniza',
      description:
        'La escalera exterior, abierta al vacío. Solo la recorren extraviados. Arriba hay poco que valga la pena.',
      risk: 'Bajo. A menudo golpearás primero.',
    },
    'bell-gallery': {
      name: 'La Galería de la Campana',
      description: 'Directo por la galería hasta la campana misma. Primero un centinela; después, quien la tañe.',
      risk: 'Alto. Cada golpe pega más fuerte, y te oirán llegar.',
    },
  },
  preparations: {
    'bind-wounds': { name: 'Venda lo que queda de ti', description: 'El grupo aguanta más antes de caer.' },
    'whet-blades': { name: 'Afila las hojas', description: 'Cada golpe del grupo corta más hondo.' },
    'wax-ears': { name: 'Tápate los oídos con cera', description: 'Cada golpe contra el grupo pega más suave.' },
  },
  skills: {
    'steady-guard': {
      name: 'Guardia firme',
      description: 'En vez de atacar, cubre al aliado con menos salud: el siguiente golpe que reciba le quita 1.',
    },
    mend: {
      name: 'Curar',
      description: 'En vez de atacar, devuelve salud al aliado herido con menos salud.',
    },
    'heavy-strike': {
      name: 'Golpe fuerte',
      description: 'De vez en cuando, un golpe más fuerte al enemigo con menos salud.',
    },
  },
  equipment: {
    shield: { name: 'Escudo', description: 'Quien lo lleva recibe menos daño de cada golpe.' },
    charm: {
      name: 'Amuleto',
      description: 'Una vez por expedición, un golpe que derribaría a quien lo lleva lo deja con 1 de salud.',
    },
  },
  encounters: {
    'stair-strays': 'extraviados en la escalera',
    'gallery-sentry': 'un centinela en la galería',
    'bell-ringer': 'el Campanero',
  },
  combatants: {
    traveller: 'El Viajero',
    elf: 'El Elfo',
    'stray-soul': 'Alma extraviada',
    'stair-goblin': 'Goblin de la escalera',
    'gallery-goblin': 'Centinela de la galería',
    'bell-ringer': 'El Campanero',
  },
  items: {
    'dull-lantern': { name: 'Farol opaco', description: 'Alumbra muy poco, pero alumbra manos.' },
    'cracked-clapper': { name: 'Badajo agrietado', description: 'Pesado, frío, y nunca fue de metal.' },
  },
  clues: {
    'rope-burns': {
      name: 'Quemaduras de cuerda',
      fragment:
        'A la luz del farol ves la misma quemadura en cada palma de la multitud. Todos han tañido la campana. Ninguno recuerda que le pidieran parar.',
    },
    'first-toll': {
      name: 'El primer toque',
      fragment:
        'El badajo lleva un número grabado: uno de cien. El Campanero no custodiaba la campana. Custodiaba la escalera que hay detrás.',
    },
  },
  reasons: {
    'ambush-succeeded': 'No te vieron llegar, y los primeros golpes fueron tuyos.',
    'preparation-held': 'Lo que preparaste antes de partir resistió cuando hizo falta.',
    'party-outlasted': 'Nada ingenioso. Simplemente seguiste en pie más tiempo que ellos.',
    'route-too-dangerous': 'Este camino golpea más fuerte de lo que el grupo podía soportar.',
    'party-overwhelmed': 'Había más en tu contra de lo que tenías para dar.',
    unprepared: 'Partiste sin preparar nada, y se notó.',
  },
};

export const texts: Readonly<Record<Locale, Texts>> = { en, es };

/** Replaces `{name}` placeholders in a text with the given values. */
export function fill(template: string, values: Readonly<Record<string, number | string>>): string {
  return template.replaceAll(/\{(\w+)\}/g, (placeholder, name: string) => String(values[name] ?? placeholder));
}
