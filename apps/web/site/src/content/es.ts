export const es = {
  // Texto provisional de lanzamiento: el encabezado, el pie y la portada usan lo que precede a `architecture`.
  nav: {
    blog: 'Blog',
    home: 'Presentación',
    architecture: 'Arquitectura',
    docs: 'Documentación',
    ui: 'Componentes',
    foundations: 'Fundamentos de diseño',
  },
  start: 'Guía de instalación',
  play: 'Jugar',
  language: 'Idioma',
  theme: 'Apariencia',
  themeToggle: 'Tema oscuro',
  system: 'Sistema',
  light: 'Claro',
  dark: 'Oscuro',
  skip: 'Saltar al contenido',
  source: 'Código fuente',
  backTop: 'Volver arriba',
  footerBody: 'Un juego de expediciones en una torre de 100 pisos. Prototipo temprano, de código abierto.',
  footerProject: 'Proyecto',
  repoDocs: 'Guías del repositorio',
  apiGuide: 'Guía de la API y de autenticación',
  home: {
    title: 'Void Layer: RPG narrativo de combate por turnos',
    description:
      'RPG narrativo para navegador. Elige la ruta, prepara a tu grupo y pelea por turnos o deja que pelee por ti. Juega la primera escena, sin descargas ni registro.',
    sectionsLabel: 'Secciones',
    sections: ['El juego', 'Razas', 'Qué sigue'],
    headline: 'Renaces frente a una torre de cien pisos',
    intro:
      'Void Layer es un RPG narrativo para tu navegador. Elige la ruta, prepara a tu grupo y pelea turno a turno, o deja que pelee por ti.',
    cta: 'Jugar la primera escena',
    note: 'Prototipo temprano, por ahora en texto. Sin descargas ni registro.',
    ideaTitle: 'Como leer una novela, contigo adentro',
    ideaBody:
      'Lees un capítulo y llega una decisión que es tuya. De ella dependen el peligro que encuentras, lo que traes de vuelta y lo que la historia te cuenta después.',
    combatTitle: ['Tú decides.', 'Tu grupo pelea.'],
    steps: [
      [
        'Elige la ruta',
        'Cada camino tiene su propio peligro y su propia recompensa. Sabes cuál es más riesgoso antes de entrar.',
      ],
      ['Prepara a tu grupo', 'Aguantar más, pegar más fuerte o cubrirse mejor. Solo hay tiempo para una cosa.'],
      [
        'Entra al combate',
        'Tu grupo pelea solo, por turnos, y puedes tomar el control cuando quieras. Si resiste, trae un objeto, una pista y otra decisión. Si te vas, la expedición sigue hasta que vuelvas.',
      ],
    ],
    racesTitle: ['Llegas como un alma.', 'Tú eliges quién ser.'],
    racesBody: 'Vas a crear a tu personaje y escoger su raza. Estas son las primeras, y vendrán más.',
    racesLabel: 'Razas',
    races: [
      [
        'soul',
        'Alma',
        'Así llegas. Lo demás lo decides tú.',
        'Alma de cabello y túnica turquesa, con los ojos cerrados y los brazos abiertos.',
      ],
      [
        'human',
        'Humano',
        'Espada al cinto, capa al hombro y un farol para ir por delante.',
        'Humano de capa roja y peto de acero, con un farol encendido.',
      ],
      [
        'elf',
        'Elfa',
        'Un arco a la espalda y la mirada siempre en el camino.',
        'Elfa de trenza larga y manto verde, con un arco a la espalda.',
      ],
      [
        'goblin',
        'Duende',
        'Lleva el martillo donde otros llevan la espada.',
        'Duende de orejas grandes y barba gris, con mandil de cuero y herramientas.',
      ],
    ],
    racesNote: 'La creación de personajes todavía no se puede jugar. Hoy sales con un grupo ya formado.',
    worldTitle: 'Un mundo para vivir a tu ritmo',
    worldBody: 'Dicen que hay grandes recompensas para quien llegue al último piso. Nadie te obliga a subir hoy.',
    promises: [
      ['El dinero no da ventaja', 'No hay ni habrá pagos para ganar.'],
      ['Sin tarea diaria', 'Sin rachas, sin energía que se acaba y sin premios que se pierden por no entrar.'],
      ['Descansar no se castiga', 'Vete una semana si quieres y vuelve sin penalización.'],
    ],
    progressTitle: 'La torre apenas empieza',
    nowTitle: 'Ya se puede jugar',
    now: [
      'La primera escena, con dos rutas',
      'Una preparación a elegir antes de salir',
      'Expediciones que siguen cuando cierras el juego',
      'Combate por turnos, automático o manual',
      'Tu partida, guardada en tu navegador',
    ],
    laterTitle: 'Viene después',
    later: [
      'El arte de esta página, dentro del juego',
      'Tu propio personaje y su raza',
      'Seguidores que se unen en el camino',
      'Otros jugadores en el mismo mundo',
    ],
    progressBody: 'El código es público. Puedes leerlo, seguir cada cambio y proponer los tuyos.',
    codeLink: 'Ver el código en GitHub',
    code: 'Código',
    privacy: 'Privacidad',
    questionsTitle: 'Antes de entrar',
    questions: [
      ['¿Tengo que descargar algo?', 'No. Se abre en el navegador, en teléfono o en computadora.'],
      [
        '¿Cuesta algo?',
        'Jugar la primera escena no cuesta nada. Todavía no se decide cómo se sostendrá el juego, pero pagar nunca dará ventaja.',
      ],
      ['¿Se juega con otras personas?', 'Todavía no. Jugar con otros es parte del plan.'],
      ['¿Cuándo sale completo?', 'No hay fecha. Es un prototipo y se actualiza conforme avanza.'],
    ],
    closingTitle: 'La puerta está abierta',
    closingBody: 'La primera escena te espera en el navegador, en tu teléfono o en tu computadora.',
  },
  // Texto de la plantilla Visomi Stack para las páginas de arquitectura e instalación, cuyas rutas no se generan.
  architecture: {
    title: 'Cómo funciona Visomi Stack',
    description: 'Consulta cómo se ejecutan juntos el sitio, la app y la API, y qué funciones están previstas.',
    eyebrow: 'ARQUITECTURA',
    intro:
      'El gateway de Express sirve el sitio, la app y la API. Las reglas de negocio viven en la parte del código que las usa.',
    diagramTitle: 'Cómo se distribuyen las solicitudes',
    current: 'Disponible hoy',
    direction: 'Trabajo previsto',
    gatewayNote: 'Sirve el sitio, la app en Angular y la API. Inicia y cierra los servicios compartidos.',
    map: [
      ['Sitio web', 'Astro SSR', '/en/ · /es/'],
      ['API', 'Express', '/api/'],
      ['Aplicación', 'Angular SSR', '/en/ · /es/'],
    ],
    implementedTitle: 'Qué puedes usar hoy',
    implemented: [
      [
        'Sitio web público',
        'Astro renderiza el sitio a través del gateway Express, con rutas localizadas, recursos públicos y el catálogo de componentes.',
      ],
      [
        'Base de aplicación',
        'El gateway sirve la app en Angular junto con el sitio y la API. La app incluye versiones en ambos idiomas, ejemplos de Signal Forms y navegación adaptable.',
      ],
      [
        'Backend de identidad',
        'La API admite claves de acceso, verificación y recuperación de cuentas. Las pantallas de inicio de sesión usan las sesiones que guarda PostgreSQL.',
      ],
      [
        'Componentes compartidos',
        'Angular y Astro usan las mismas clases tipadas para sus controles nativos. Cada uno se encarga de sus interacciones.',
      ],
    ],
    directionTitle: 'Qué está previsto',
    directionIntro: 'Estos planes describen trabajo futuro.',
    future: [
      [
        'Ejecución en segundo plano',
        'Ejecutar tareas programadas y largas en un proceso independiente. Cada dominio de negocio se encarga de sus tareas.',
      ],
      [
        'Entrega en tiempo real',
        'Separar la autorización de conexiones y la entrega de eventos de las solicitudes HTTP y la ejecución en segundo plano.',
      ],
      [
        'Datos protegidos desde el cliente',
        'Explorar claves gestionadas desde el cliente y paquetes de datos cifrados. Los supuestos de seguridad, la recuperación y las garantías de producción necesitan diseño y revisión explícitos.',
      ],
    ],
    principlesTitle: 'Cómo se organiza el código',
    principles: [
      [
        'Organización por dominio',
        'Organiza el código por función de negocio y comparte el código que usan varias funciones.',
      ],
      [
        'El ejecutable se encarga del arranque',
        'Importar una aplicación no abre un puerto. El ejecutable responsable inicia y cierra los recursos del proceso.',
      ],
      [
        'Pruebas con Nx',
        'Usa Nx para ejecutar las pruebas unitarias y de navegador junto con el código que verifican.',
      ],
    ],
    nextTitle: 'Consulta el código y las guías',
    nextBody: 'Ejecuta el stack en tu equipo. Las guías del repositorio explican cómo se conectan las partes.',
  },
  docs: {
    title: 'Ejecuta Visomi Stack en tu equipo',
    description:
      'Ejecuta Visomi Stack con Node, pnpm y Nx. Explora el sitio en Astro, la app en Angular, los componentes compartidos y el gateway en Express.',
    eyebrow: 'GUÍA DE INSTALACIÓN',
    intro:
      'Ejecuta el sitio o la app en tu equipo. Puedes explorar las páginas públicas antes de configurar el inicio de sesión.',
    requirements: 'Antes de empezar',
    requirementsBody: 'Usa las versiones indicadas en el repositorio. Necesitas acceso para clonarlo.',
    stepOne: 'Clona el repositorio',
    stepOneBody: 'Clona el repositorio, abre su carpeta e instala las dependencias con las versiones fijadas.',
    stepTwo: 'Elige qué quieres ejecutar',
    stepTwoBody: 'Ejecuta un comando en la terminal y usa pnpm ports para consultar el puerto de su dirección local.',
    entries: [
      [
        'Sitio web público',
        'Servidor de desarrollo Astro. Empieza aquí para explorar el sitio y el catálogo UI.',
        'pnpm nx serve web-site',
        'http://127.0.0.1:<site>/en/',
      ],
      [
        'App en Angular',
        'Servidor de desarrollo Angular SSR, ejecutado de forma independiente.',
        'pnpm nx serve web-app --configuration=development-es',
        'http://localhost:<app>/en/',
      ],
      [
        'Gateway en Express',
        'Construye y monta el sitio Astro compilado y la API Express.',
        'pnpm nx serve web-gateway',
        'http://localhost:<gateway>/en/',
      ],
    ],
    authNoteTitle: 'Configura el inicio de sesión',
    authNoteBody:
      'Para habilitar el inicio de sesión, configura PostgreSQL, los secretos y los proveedores. El sitio público funciona sin esa configuración.',
    stepThree: 'Ubica los archivos del repositorio',
    stepThreeBody:
      'Cada app tiene su propio punto de entrada. Las bibliotecas compartidas reúnen el código que usa más de una app.',
    structure:
      'apps/web/site/        Sitio web Astro\napps/web/app/         Aplicación Angular\napps/web/api/         API Express\napps/web/gateway/     Composición HTTP\nlibs/web/frontend/ui/ Clases visuales compartidas',
    checksTitle: 'Ejecuta las pruebas',
    checksBody:
      'Usa los comandos de Nx para revisar la parte que cambiaste. Las pruebas de navegador usan el sitio compilado a través de Express.',
    nextTitle: 'Guías relacionadas',
    nextItems: [
      ['architecture', 'Entiende la arquitectura', 'Cómo se ejecutan juntas las partes y qué está previsto.'],
      ['ui', 'Explora el catálogo de componentes', 'Ejemplos reales con uso en Angular, Astro y clases compartidas.'],
      ['foundations', 'Revisa los fundamentos visuales', 'Tipografía, superficies, colores y temas claro y oscuro.'],
    ],
  },
} as const;
