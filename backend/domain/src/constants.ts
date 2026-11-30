/**
 * Catálogos y constantes de negocio. Los códigos internos van en inglés (estables para la base de
 * datos y la API); las etiquetas en español son las que ve el usuario.
 */

export const CURRENCIES = ['COP', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];

export const COMPLEXITIES = ['low', 'medium', 'high'] as const;
export type Complexity = (typeof COMPLEXITIES)[number];
export const COMPLEXITY_LABELS: Record<Complexity, string> = {
  low: 'Baja',
  medium: 'Media',
  high: 'Alta',
};

export const QUOTE_STATUSES = ['sent', 'negotiating', 'won', 'lost', 'replaced'] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];
export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  sent: 'Enviada',
  negotiating: 'En negociación',
  won: 'Adjudicada',
  lost: 'Perdida',
  replaced: 'Sustituida',
};

/** Estados con auditoría (comparativo de lo cotizado contra lo pagado): En negociación y Adjudicada. */
export const AUDIT_STATUSES: ReadonlyArray<QuoteStatus> = ['negotiating', 'won'];
export const hasAudit = (status: QuoteStatus) => AUDIT_STATUSES.includes(status);

export const BUSINESS_UNITS = ['cctv', 'fire', 'access_control', 'anti_theft', 'solt'] as const;
export type BusinessUnit = (typeof BUSINESS_UNITS)[number];
export const BUSINESS_UNIT_LABELS: Record<BusinessUnit, string> = {
  cctv: 'CCTV',
  fire: 'Incendios',
  access_control: 'Control acceso',
  anti_theft: 'Antihurto',
  solt: 'SOLT',
};

/**
 * Nivel de oferta (etapa del seguimiento comercial) con su probabilidad de cierre: la
 * parametrización del Excel "CRM Ventas". Repetido y Reemplazado no tienen porcentaje.
 */
export const FOLLOW_UP_STAGES = [
  { value: 'vendido', label: 'Vendido', pct: 100 },
  { value: 'cierre-mes', label: 'Cierre este mes', pct: 80 },
  { value: 'cierre-otro', label: 'Cierre otro mes', pct: 60 },
  { value: 'sin-avance', label: 'Sin avance', pct: 40 },
  { value: 'buscando', label: 'Buscando contacto', pct: 10 },
  { value: 'descartado', label: 'Descartado', pct: 0 },
  { value: 'repetido', label: 'Repetido', pct: null },
  { value: 'reemplazado', label: 'Reemplazado', pct: null },
] as const satisfies ReadonlyArray<{ value: string; label: string; pct: number | null }>;
export type FollowUpStage = (typeof FOLLOW_UP_STAGES)[number]['value'];

/** Etapa del catálogo (o undefined si es un texto que no está en la parametrización). */
export function findStage(value: string | null | undefined) {
  return FOLLOW_UP_STAGES.find((s) => s.value === value);
}

/** Temperatura del cliente frente a la oferta. */
export const TEMPERATURES = ['caliente', 'tibio', 'vendido', 'descartado', 'reemplazado'] as const;
export type Temperature = (typeof TEMPERATURES)[number];
export const TEMPERATURE_LABELS: Record<Temperature, string> = {
  caliente: 'Caliente',
  tibio: 'Tibio',
  vendido: 'Vendido',
  descartado: 'Descartado',
  reemplazado: 'Reemplazado',
};

/** Estado del envío de la oferta al cliente. */
export const SEND_STATUSES = ['unsent', 'sent', 'outlook', 'read'] as const;
export type SendStatus = (typeof SEND_STATUSES)[number];
export const SEND_STATUS_LABELS: Record<SendStatus, string> = {
  unsent: 'No enviada',
  sent: 'Enviada',
  outlook: 'Enviada por Outlook',
  read: 'Leída',
};

/** Tipo de transacción (como en SIIGO). */
export const TRANSACTION_TYPES = ['quote', 'work_order'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];
export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  quote: 'Cotización',
  work_order: 'Orden de trabajo',
};

/** Tipo de instalación del cliente (elige la imagen alusiva de la biblioteca G&G). */
export const FACILITY_KINDS = [
  'warehouse',
  'retail',
  'hotel',
  'industrial',
  'office',
  'education',
  'health',
  'residential',
  'fuel',
  'other',
] as const;
export type FacilityKind = (typeof FACILITY_KINDS)[number];
export const FACILITY_KIND_LABELS: Record<FacilityKind, string> = {
  warehouse: 'Bodega / centro logístico',
  retail: 'Tienda / comercio',
  hotel: 'Hotel',
  industrial: 'Planta industrial',
  office: 'Oficinas',
  education: 'Colegio / universidad',
  health: 'Clínica / hospital',
  residential: 'Conjunto residencial',
  fuel: 'Estación de servicio',
  other: 'Otro',
};

/** Tipo de servicio de la cotización, independiente de la unidad de negocio. */
export const SERVICE_TYPES = [
  'supply',
  'supply_install',
  'install_only',
  'preventive',
  'corrective',
  'supply_only',
] as const;
export type ServiceType = (typeof SERVICE_TYPES)[number];
export const SERVICE_TYPE_LABELS: Record<ServiceType, string> = {
  supply: 'Suministro',
  supply_install: 'Suministro + instalación',
  install_only: 'Solo instalación',
  preventive: 'Mantenimiento preventivo',
  corrective: 'Mantenimiento correctivo',
  supply_only: 'Solo suministro',
};
/**
 * Servicios que se ofrecen al elegir. «Suministro» (supply) se retiró porque repetía «Solo
 * suministro»; sigue siendo válido para que las cotizaciones antiguas que lo tienen se abran igual.
 */
export const SELECTABLE_SERVICE_TYPES: readonly ServiceType[] = SERVICE_TYPES.filter((t) => t !== 'supply');
/** Opciones de servicio para un selector: las vigentes y, si ya está puesto, el valor retirado. */
export function serviceTypeChoices(current?: ServiceType | '' | null): ServiceType[] {
  return current && !SELECTABLE_SERVICE_TYPES.includes(current)
    ? [current, ...SELECTABLE_SERVICE_TYPES]
    : [...SELECTABLE_SERVICE_TYPES];
}
/** Complejidad que se sugiere al elegir la unidad de negocio. */
export const DEFAULT_COMPLEXITY_BY_UNIT: Record<BusinessUnit, Complexity> = {
  fire: 'high',
  access_control: 'medium',
  cctv: 'medium',
  anti_theft: 'low',
  solt: 'low',
};

export const LOSS_REASONS = [
  'price',
  'delivery_time',
  'competition',
  'client_budget',
  'project_cancelled',
  'no_response',
  'other',
] as const;
export type LossReason = (typeof LOSS_REASONS)[number];
export const LOSS_REASON_LABELS: Record<LossReason, string> = {
  price: 'Precio muy alto',
  delivery_time: 'Tiempo de entrega',
  competition: 'Se la dieron a otro proveedor',
  client_budget: 'El cliente no tenía presupuesto',
  project_cancelled: 'El proyecto se canceló',
  no_response: 'El cliente no volvió a responder',
  other: 'Otro',
};

export const PRICING_METHODS = ['simple', 'aiu'] as const;
export type PricingMethod = (typeof PRICING_METHODS)[number];
export const PRICING_METHOD_LABELS: Record<PricingMethod, string> = {
  simple: 'Subtotal + IVA',
  aiu: 'AIU',
};

export const PAYMENT_MODES = [
  'prepaid',
  'advance_balance',
  'advance_financing',
  'cash_on_delivery',
  'credit',
] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];
export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  prepaid: 'Pago anticipado (100% antes de iniciar)',
  advance_balance: 'Anticipo + saldo contra entrega',
  advance_financing: 'Anticipo + saldo financiado a X días',
  cash_on_delivery: 'Contado contra entrega',
  credit: 'Crédito total a X días',
};

export const SOLUTIONS = [
  'cctv',
  'fire_detection',
  'fire_suppression',
  'access_control',
  'anti_theft',
  'solt',
  'custom',
] as const;
export type Solution = (typeof SOLUTIONS)[number];

/** Plantillas de ítems típicos por solución: [descripción, unidad]. */
export const SOLUTION_TEMPLATES: Record<Solution, { label: string; items: ReadonlyArray<[string, string]> }> =
  {
    cctv: {
      label: 'CCTV',
      items: [
        ['Cámara bala IP', 'UN'],
        ['Cámara domo IP', 'UN'],
        ['Grabador NVR', 'UN'],
        ['Switch PoE administrable', 'UN'],
        ['Cable UTP cat 6', 'ML'],
        ['Disco duro NVR', 'UN'],
        ['Gabinete / rack', 'UN'],
        ['Tubería EMT 3/4', 'ML'],
        ['Mano de obra instalación y configuración', 'UN'],
      ],
    },
    fire_detection: {
      label: 'Detección de incendios',
      items: [
        ['Panel de detección (FACP)', 'UN'],
        ['Detector de humo', 'UN'],
        ['Estación manual de alarma', 'UN'],
        ['Sirena / estrobo', 'UN'],
        ['Módulo de control', 'UN'],
        ['Baterías 12V', 'UN'],
        ['Tubería EMT 3/4', 'ML'],
        ['Cable FPLR', 'ML'],
        ['Instalación, configuración y puesta en marcha', 'UN'],
      ],
    },
    fire_suppression: {
      label: 'Extinción de incendios',
      items: [
        ['Tubería acero ranurada', 'ML'],
        ['Acople rígido', 'UN'],
        ['Codo ranurado', 'UN'],
        ['Gabinete tipo I', 'UN'],
        ['Soporte sísmico', 'UN'],
        ['Pintura anticorrosiva', 'ML'],
        ['Pruebas hidráulicas red contra incendios', 'UN'],
        ['Mano de obra instalación', 'UN'],
      ],
    },
    access_control: {
      label: 'Control de acceso',
      items: [
        ['Lector biométrico / tarjeta', 'UN'],
        ['Controladora de acceso', 'UN'],
        ['Cerradura eléctrica', 'UN'],
        ['Botón de salida', 'UN'],
        ['Fuente de poder', 'UN'],
        ['Cableado', 'ML'],
        ['Instalación y configuración', 'UN'],
      ],
    },
    anti_theft: {
      label: 'Antihurto (EAS)',
      items: [
        ['Antena EAS', 'UN'],
        ['Etiquetas de seguridad', 'UN'],
        ['Desactivador', 'UN'],
        ['Instalación y configuración', 'UN'],
      ],
    },
    solt: {
      label: 'SOLT (localización)',
      items: [
        ['Display', 'UN'],
        ['Botón de llamado', 'UN'],
        ['Localizador', 'UN'],
        ['Receptor', 'UN'],
        ['Amplificador', 'UN'],
        ['Sensor', 'UN'],
        ['Soporte', 'UN'],
      ],
    },
    custom: { label: 'Personalizada', items: [] },
  };

/** Unidad de negocio de cada solución (la personalizada no cambia la que ya tenga la cotización). */
export const SOLUTION_UNIT: Record<Solution, BusinessUnit | null> = {
  cctv: 'cctv',
  fire_detection: 'fire',
  fire_suppression: 'fire',
  access_control: 'access_control',
  anti_theft: 'anti_theft',
  solt: 'solt',
  custom: null,
};

/** Descripción inicial de las imágenes alusivas de la oferta para cada solución (editable). */
export const SOLUTION_IMAGE_PROMPTS: Record<Solution, { need: string; solution: string }> = {
  cctv: {
    need: 'Operación del cliente con zonas críticas que necesitan vigilancia: accesos, parqueaderos y áreas de alto flujo, sin logotipos ni texto.',
    solution:
      'Sistema de videovigilancia instalado: cámaras IP domo y bala, rack con NVR y switch PoE, y centro de monitoreo con pantallas, sin logotipos ni texto.',
  },
  fire_detection: {
    need: 'Instalación del cliente con alta ocupación donde un conato de incendio debe detectarse a tiempo, sin logotipos ni texto.',
    solution:
      'Sistema de detección y alarma de incendios: panel FACP, detectores de humo en cielo raso, estación manual y sirena/estrobo, tubería EMT y cable FPLR rojo, sin logotipos ni texto.',
  },
  fire_suppression: {
    need: 'Instalación del cliente que requiere protección contra incendios con agua: bodegas, cuartos técnicos o áreas comerciales, sin logotipos ni texto.',
    solution:
      'Red contra incendios instalada: tubería de acero ranurada pintada de rojo, rociadores, gabinete contra incendio tipo I con manguera, soportes sísmicos y cuarto de bombas, sin logotipos ni texto.',
  },
  access_control: {
    need: 'Accesos del cliente que necesitan control de quién entra y sale: porterías, puertas de oficinas y áreas restringidas, sin logotipos ni texto.',
    solution:
      'Control de acceso instalado: lectores biométricos y de tarjeta junto a puertas con cerradura electromagnética, botón de salida y controladora en gabinete, sin logotipos ni texto.',
  },
  anti_theft: {
    need: 'Tienda del cliente con mercancía expuesta y alto flujo de clientes en la salida, sin logotipos ni texto.',
    solution:
      'Sistema antihurto EAS instalado: antenas en la entrada de la tienda, etiquetas de seguridad en la mercancía y desactivador en la caja, sin logotipos ni texto.',
  },
  solt: {
    need: 'Operación del cliente donde se necesita ubicar y llamar al personal a tiempo, sin logotipos ni texto.',
    solution:
      'Sistema de localización y llamado instalado: displays, botones de llamado, receptores y localizadores portátiles del personal, sin logotipos ni texto.',
  },
  custom: { need: '', solution: '' },
};

/** Atajos de "Mano de obra por actividad". */
export const LABOR_ACTIVITY_PRESETS = [
  'Instalación y montaje de equipos',
  'Tendido de tubería y cableado',
  'Configuración y programación',
  'Pruebas y puesta en marcha',
  'Desmonte de equipos existentes',
  'Capacitación al personal del cliente',
] as const;

/** Atajos de "Otros costos del proyecto". */
export const OTHER_COST_PRESETS = [
  'Herramienta menor y consumibles',
  'Alquiler de escalera / andamio',
  'Alquiler de elevador / plataforma',
  'Transporte interno de materiales',
  'Transporte a otra ciudad',
  'Viáticos y alojamiento del personal',
  'Licencia de app / software',
  'Diseño e ingeniería',
] as const;

// ---------------------------------------------------------------------------
// Parámetros laborales Colombia 2026
// ---------------------------------------------------------------------------

/** Salario mínimo 2026 (Decretos 1469/1470 de 2025, vigencia transitoria por Decreto 0159 de 2026). */
export const MINIMUM_WAGE_2026 = 1_750_905;
/** Auxilio de transporte 2026. */
export const TRANSPORT_ALLOWANCE_2026 = 249_095;
/** Jornada legal 42 h/semana → (42 h ÷ 6 días) × 30 = 210 h/mes (Ley 2101 de 2021). */
export const MONTHLY_HOURS_2026 = 210;
/** Factor prestacional por defecto (cesantías, prima, vacaciones, salud, pensión, caja). */
export const DEFAULT_BENEFITS_FACTOR = 1.58;
/**
 * Recargos (Art. 168 CST, Ley 2466 de 2025). Jornada nocturna desde las 7:00 p.m.
 * Dominical/festivo 90% desde jul. 2026 (sube a 100% en jul. 2027).
 */
export const SURCHARGES = {
  extraDay: 0.25,
  extraNight: 0.75,
  night: 0.35,
  holiday: 0.9,
} as const;

/** IVA que el proveedor puede traer incluido en el precio de compra. */
export const SUPPLIER_VAT_RATE = 0.19;

/** Multiplicador del margen objetivo de cada ítem según su complejidad (Baja 0,8× · Alta 1,25×). */
export const ITEM_COMPLEXITY_WEIGHT: Record<Complexity, number> = { low: 0.8, medium: 1, high: 1.25 };

/** Categorías por defecto de la bitácora de costos reales (mismas del Resumen). */
export const DEFAULT_CLOSURE_CATEGORIES: ReadonlyArray<{ id: string; name: string }> = [
  { id: 'materiales', name: 'Materiales' },
  { id: 'mano_obra', name: 'Mano de obra' },
  { id: 'otros', name: 'Otros costos del proyecto' },
  { id: 'polizas', name: 'Pólizas' },
  { id: 'impuestos', name: 'Impuestos' },
  { id: 'financiamiento', name: 'Financiamiento' },
  { id: 'administracion', name: 'Administración' },
  { id: 'imprevistos', name: 'Imprevistos' },
];

/** Umbrales usados en las alertas comerciales. */
export const THRESHOLDS = {
  /** Margen mínimo "sano" sobre la venta para el piso de negociación. */
  healthyFloorMarginPct: 15,
  /** Referencia de la industria: gasto administrativo ≈ 28% de la venta. */
  industryAdminReferencePct: 28,
  /** Tasa mensual mínima que debe cubrir el % de financiamiento. */
  minMonthlyFinancingRatePct: 1.2,
  /** Días sin seguimiento antes de marcar una oferta como pendiente. */
  followUpAfterDays: 7,
  /** AIU total por debajo de este valor se marca como bajo. */
  lowAiuTotalPct: 15,
} as const;

/* ------------------------------------------------------------------ Usuarios y roles */
/** Roles de acceso: el administrador puede todo (incluida la configuración y los respaldos). */
export const USER_ROLES = ['admin', 'comercial'] as const;
export type UserRole = (typeof USER_ROLES)[number];
export const USER_ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrador',
  comercial: 'Comercial',
};
/** Largo mínimo de una contraseña nueva. */
export const MIN_PASSWORD_LENGTH = 8;

/* ------------------------------------------------------------------ Historial (campana) */
/** Tipos de evento del historial de actividad. */
export const ACTIVITY_TYPES = [
  'quote_created',
  'quote_edited',
  'status_changed',
  'stage_changed',
  'send_status_changed',
  'follow_up_set',
  'quote_duplicated',
  'quote_superseded',
  'quote_deleted',
  'attachment_added',
  'attachment_removed',
  'offer_email_opened',
  'offer_email_sent',
  'offer_saved',
  'dropbox_package',
  'backup_imported',
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

/** Eventos que avisa la web (pasan en el navegador, no en el servidor). */
export const CLIENT_ACTIVITY_TYPES = ['offer_email_opened', 'dropbox_package'] as const;
export type ClientActivityType = (typeof CLIENT_ACTIVITY_TYPES)[number];

/** Días hacia adelante en que un seguimiento cuenta como «próximo». */
export const UPCOMING_FOLLOW_UP_DAYS = 7;
