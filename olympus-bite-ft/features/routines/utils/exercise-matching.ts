import type { ExerciseDict } from "../services/exercise-dictionary.service";

/**
 * Exact and reliable Spanish -> English exercise name mapping.
 * Connects standard Spanish fitness exercise terms to the exact
 * names present in the 1,318 exercise dictionary database.
 */
const SPANISH_TO_DICT_NAME: Record<string, string> = {
  // ─── PESO MUERTO / DEADLIFT ───
  "peso muerto convencional (deadlift)": "barbell deadlift",
  "peso muerto convencional": "barbell deadlift",
  "peso muerto con barra": "barbell deadlift",
  "peso muerto": "barbell deadlift",
  "deadlift": "barbell deadlift",
  "peso muerto rumano con barra": "barbell romanian deadlift",
  "peso muerto rumano con mancuernas": "dumbbell romanian deadlift",
  "peso muerto rumano": "barbell romanian deadlift",
  "peso muerto rumano deficit": "barbell romanian deadlift",
  "peso muerto con mancuerna": "dumbbell deadlift",
  "peso muerto con mancuernas": "dumbbell deadlift",
  "peso muerto mancuerna": "dumbbell deadlift",
  "romanian deadlift": "barbell romanian deadlift",

  // ─── PECHO / PECTORAL ───
  "press de banca plano con barra": "barbell bench press",
  "press de banca plano": "barbell bench press",
  "press de banca": "barbell bench press",
  "press banca con mancuernas": "dumbbell bench press",
  "press de banca con mancuernas": "dumbbell bench press",
  "press banca mancuernas": "dumbbell bench press",
  "press banca": "barbell bench press",
  "press plano con mancuerna": "dumbbell bench press",
  "press plano con mancuernas": "dumbbell bench press",
  "press plano": "barbell bench press",
  "press inclinado con mancuernas": "dumbbell incline bench press",
  "press inclinado con barra o smith": "smith incline bench press",
  "press inclinado con barra": "barbell incline bench press",
  "press inclinado mancuerna": "dumbbell incline bench press",
  "press inclinado mancuernas": "dumbbell incline bench press",
  "press inclinado": "barbell incline bench press",
  "press declinado con barra": "barbell decline bench press",
  "press declinado": "barbell decline bench press",
  "aperturas con mancuernas en banco plano": "dumbbell fly",
  "aperturas con mancuernas": "dumbbell fly",
  "aperturas en banco plano": "dumbbell fly",
  "aperturas": "dumbbell fly",
  "cruces en polea (cruces)": "cable cross-over variation",
  "cruces en polea media": "cable middle fly",
  "cruces en polea": "cable cross-over variation",
  "aperturas en polea (cruces)": "cable cross-over variation",
  "aperturas en polea": "cable cross-over variation",
  "pullover con mancuerna en banco": "dumbbell pullover",
  "pullover con mancuerna": "dumbbell pullover",
  "pullover": "dumbbell pullover",
  "pull-over en polea alta con cuerda": "barbell bent arm pullover",
  "pullover en polea": "barbell bent arm pullover",
  "press en maquina con agarre neutro": "lever chest press",
  "press con agarre neutro en maquina": "lever chest press",
  "crossover de polea alto a bajo": "cable cross-over variation",
  "crossover de polea medio": "cable middle fly",
  "crossover en poleas": "cable cross-over variation",
  "fondos en paralelas (dips)": "chest dip",
  "fondos en paralelas": "chest dip",
  "fondos asistidos": "assisted chest dip (kneeling)",
  "fondos asisitidos": "assisted chest dip (kneeling)",
  "fondos en maquina asistida": "assisted chest dip (kneeling)",
  "fondos": "chest dip",
  "flexiones": "wide hand push up",
  "push ups": "incline push-up",
  "push-ups": "incline push-up",
  "pseudo planche push-ups": "full planche push-up",

  // ─── ESPALDA / BACK ───
  "dominadas o jalon al pecho": "cable pulldown",
  "dominadas agarre neutro": "twin handle parallel grip lat pulldown",
  "dominadas libres": "pull-up",
  "dominadas lastradas": "pull-up",
  "dominadas asistidas": "assisted pull-up",
  "dominadas negativas": "assisted pull-up",
  "dominadas excentricas": "assisted pull-up",
  "dominadas": "pull-up",
  "pull-up": "pull-up",
  "pull-ups": "pull-up",
  "chin-up": "chin-up",
  "jalon al pecho agarre supino cerrado": "cable pulldown",
  "jalon al pecho agarre neutro": "cable pulldown (pro lat bar)",
  "jalon al pecho agarre abierto": "cable pulldown",
  "jalon al pecho en polea": "cable pulldown",
  "jalon al pecho": "cable pulldown",
  "jalon unilateral": "cable one arm pulldown",
  "polea al pecho": "cable pulldown",
  "remo con barra prono": "barbell bent over row",
  "remo con barra pendlay": "barbell pendlay row",
  "remo con barra": "barbell bent over row",
  "remo pendlay": "barbell pendlay row",
  "remo unilateral con mancuerna": "dumbbell one arm bent-over row",
  "remo con mancuerna a una mano": "dumbbell one arm bent-over row",
  "remo a una mano con mancuerna": "dumbbell one arm bent-over row",
  "remo con mancuerna a un brazo": "dumbbell one arm bent-over row",
  "remo con mancuerna": "dumbbell one arm bent-over row",
  "remo con apoyo en el pecho": "dumbbell incline row",
  "remo con apoyo en pecho": "dumbbell incline row",
  "remo apoyado en banco": "dumbbell incline row",
  "remo gironda en polea baja": "cable seated row",
  "remo gironda al estomago": "cable seated row",
  "remo gironda": "cable seated row",
  "remo en polea baja": "cable seated row",
  "remo en polea con agarre estrecho": "cable seated wide-grip row",
  "remo en polea": "cable seated row",
  "remo unilateral en polea": "cable one arm pulldown",
  "remo en maquina o polea": "cable seated row",
  "remo en maquina sentado": "cable seated row",
  "remo en maquina con apoyo de pecho": "dumbbell incline row",
  "remo maquina": "cable seated row",
  "remo sentado": "cable seated row",
  "australianas en anillas": "inverted row",
  "remo horizontal en anillas": "inverted row",
  "australian rows": "inverted row",
  "australian pull-ups": "inverted row",
  "extension toracica con foam roller": "lever back extension",
  "hiperextensiones 45": "lever back extension",
  "hiperextensiones 45 lastre": "lever back extension",
  "hiperextensiones a 45": "lever back extension",
  "hiperextensiones": "lever back extension",

  // ─── PIERNAS & GLÚTEOS / LEGS & GLUTES ───
  "sentadilla con barra trasera": "barbell bench squat",
  "sentadilla trasera profunda": "barbell bench squat",
  "sentadilla frontal o trasera": "barbell front squat",
  "sentadilla con barra frontal o trasera": "barbell front squat",
  "sentadilla libre con barra": "barbell bench squat",
  "sentadilla con barra libre": "barbell bench squat",
  "sentadilla con barra": "barbell front squat",
  "sentadilla hacka": "sled hack squat",
  "sentadilla hack": "sled hack squat",
  "hack squat": "sled hack squat",
  "sentadilla goblet o con barra": "dumbbell goblet squat",
  "sentadilla goblet": "dumbbell goblet squat",
  "goblet squat": "dumbbell goblet squat",
  "sentadilla bulgara con mancuernas": "dumbbell single leg split squat",
  "sentadilla bulgara enfasis gluteo": "dumbbell single leg split squat",
  "sentadilla bulgara en deficit": "dumbbell single leg split squat",
  "sentadilla bulgara deficit": "dumbbell single leg split squat",
  "sentadilla bulgara": "dumbbell single leg split squat",
  "tijera bulgara": "dumbbell single leg split squat",
  "bulgara": "dumbbell single leg split squat",
  "sentadilla pistola": "single leg squat (pistol) male",
  "sentadilla isometrica en pared": "barbell bench squat",
  "prensa de piernas 45 grados": "sled 45в° leg press",
  "prensa inclinada de piernas": "sled 45в° leg press",
  "prensa de piernas pies bajos": "sled 45в° leg press",
  "prensa de piernas inclina": "sled 45в° leg press",
  "prensa de piernas": "sled 45в° leg press",
  "prensa 45": "sled 45в° leg press",
  "prensa": "sled 45в° leg press",
  "extensiones de cuadriceps": "lever leg extension",
  "extension de cuadriceps": "lever leg extension",
  "extension de rodillas": "lever leg extension",
  "extension de pierna": "lever leg extension",
  "leg extension": "lever leg extension",
  "curl femoral tumbado": "lever lying leg curl",
  "curl de pierna tumbado femoral": "lever lying leg curl",
  "curl de pierna tumbado": "lever lying leg curl",
  "curl femoral acostado": "lever lying leg curl",
  "curl femoral sentado": "lever seated leg curl",
  "curl femoral deslizante": "lever lying leg curl",
  "curl nordico": "glute-ham raise",
  "curl de femoral": "lever lying leg curl",
  "curl de pierna": "lever lying leg curl",
  "hip thrust con barra": "barbell glute bridge",
  "hip thrust pesado con barra": "barbell glute bridge",
  "hip thrust": "barbell glute bridge",
  "hip trusht": "barbell glute bridge",
  "elevacion de cadera": "barbell glute bridge",
  "kas glute bridge": "barbell glute bridge",
  "puente de gluteo con barra": "glute bridge march",
  "puente de gluteo": "barbell glute bridge",
  "puentes de gluteo": "barbell glute bridge",
  "elevacion de gemelos en maquina": "lever standing calf raise",
  "elevacion de gemelos en prensa": "sled 45в° calf press",
  "elevacion de gemelos a una pierna": "single leg calf raise (on a dumbbell)",
  "elevacion de talones en maquina gemelos": "lever standing calf raise",
  "elevacion de talones en maquina": "lever standing calf raise",
  "elevacion de talones de pie": "lever standing calf raise",
  "elevacion de talones sentado": "lever seated calf raise",
  "elevacion de talones": "lever standing calf raise",
  "elevacion de talon": "lever standing calf raise",
  "gemelos sentado en maquina": "lever seated calf raise",
  "gemelos de pie": "lever standing calf raise",
  "gemelos en maquina": "lever standing calf raise",
  "pantorrilla": "lever standing calf raise",
  "zancadas caminando con mancuernas": "dumbbell lunge",
  "zancadas": "dumbbell lunge",
  "zancada en cajon": "dumbbell step-up",
  "subida al cajon": "dumbbell step-up",
  "step up": "dumbbell step-up",
  "desplantes": "dumbbell lunge",
  "patada de gluteo polea": "cable pull through (with rope)",
  "patada de gluteo": "cable pull through (with rope)",
  "patada gluteo 45": "cable pull through (with rope)",
  "patada gluteo": "cable pull through (with rope)",
  "patada polea": "cable pull through (with rope)",
  "abducciones en maquina drop set": "lever seated hip abduction",
  "abducciones en maquina": "lever seated hip abduction",
  "abduccion en maquina": "lever seated hip abduction",
  "abduccion de cadera en maquina": "lever seated hip abduction",
  "abduccion de cadera con banda": "resistance band seated hip abduction",
  "abductores en maquina inclinado": "lever seated hip abduction",
  "abductores en maquina": "lever seated hip abduction",
  "abductores": "lever seated hip abduction",
  "aductores en maquina": "lever seated hip adduction",
  "aduccion de cadera en maquina": "lever seated hip adduction",
  "aductor en maquina": "lever seated hip adduction",
  "aductores": "lever seated hip adduction",
  "paso de cangrejo con banda elastica": "monster walk",

  // ─── HOMBROS / SHOULDERS ───
  "press militar con barra de pie": "barbell standing close grip military press",
  "press militar con barra": "barbell standing close grip military press",
  "press militar con mancuernas sentado": "dumbbell seated shoulder press",
  "press militar con mancuernas": "dumbbell seated shoulder press",
  "pres militar con mancuernas": "dumbbell seated shoulder press",
  "press militar en maquina": "lever shoulder press",
  "pres militar en maquina": "lever shoulder press",
  "press de hombros en maquina": "lever shoulder press",
  "press arnold": "dumbbell arnold press",
  "press militar mancuerna": "dumbbell seated shoulder press",
  "press militar sentada manc": "dumbbell seated shoulder press",
  "press militar sentada": "dumbbell seated shoulder press",
  "press militar": "dumbbell seated shoulder press",
  "elevaciones laterales con mancuerna": "dumbbell lateral raise",
  "elevaciones laterales con mancuernas": "dumbbell lateral raise",
  "elevacion lateral con mancuerna": "dumbbell lateral raise",
  "elevacion lateral en polea": "cable lateral raise",
  "elevaciones laterales en polea": "cable lateral raise",
  "elevaciones laterales mancuerna": "dumbbell lateral raise",
  "elevaciones laterales inclinadas": "dumbbell incline one arm lateral raise",
  "elevaciones laterales": "dumbbell lateral raise",
  "elevacion lateral": "dumbbell lateral raise",
  "vuelos laterales": "dumbbell lateral raise",
  "vuelos posteriores en polea": "cable rear delt row (with rope)",
  "pajaros con mancuernas deltoides posterior": "dumbbell rear lateral raise",
  "pajaros con mancuerna en banco": "dumbbell rear lateral raise",
  "pajaros con mancuerna": "dumbbell rear lateral raise",
  "pajaros con mancuernas": "dumbbell rear lateral raise",
  "pajaros": "dumbbell rear lateral raise",
  "face pulls con cuerda": "cable rear delt row (with rope)",
  "face pulls": "cable rear delt row (with rope)",
  "face pull": "cable rear delt row (with rope)",
  "facepull": "cable rear delt row (with rope)",
  "jalon a la cara": "cable rear delt row (with rope)",
  "flexiones en pica": "exercise ball pike push up",
  "pike push-ups": "exercise ball pike push up",
  "parada de manos": "handstand",
  "handstand": "handstand",
  "encogimientos con mancuernas": "dumbbell shrug",

  // ─── BÍCEPS & TRÍCEPS / ARMS ───
  "curl de biceps con barra z": "ez barbell curl",
  "curl con barra recta": "barbell curl",
  "curl con barra": "barbell curl",
  "curl concentrado": "cable concentration curl",
  "curl martillo con mancuernas": "dumbbell hammer curl",
  "curl martillo": "dumbbell hammer curl",
  "curl de biceps en banco inclinado": "dumbbell incline biceps curl",
  "curl inclinado con mancuernas": "dumbbell incline biceps curl",
  "curl de biceps alterno con mancuernas": "dumbbell alternate biceps curl",
  "curl de biceps en polea": "cable curl",
  "biceps en polea": "cable curl",
  "curl de biceps con mancuerna": "dumbbell biceps curl",
  "curl de biceps con mancuernas": "dumbbell biceps curl",
  "curl de biceps manc": "dumbbell biceps curl",
  "curl de biceps": "dumbbell biceps curl",
  "curl biceps": "dumbbell biceps curl",
  "biceps predicador": "dumbbell preacher curl",
  "curl de biceps en banco scott predicador": "dumbbell preacher curl",
  "curl de biceps en banco scott": "dumbbell preacher curl",
  "curl en banco scott": "dumbbell preacher curl",
  "curl predicador": "dumbbell preacher curl",
  "extension de triceps en polea alta": "cable pushdown (with rope attachment)",
  "extension de triceps en polea": "cable pushdown (with rope attachment)",
  "extension de triceps con cuerda en polea": "cable pushdown (with rope attachment)",
  "extension de triceps con cuerda": "cable pushdown (with rope attachment)",
  "extension de triceps trasnuca": "cable overhead triceps extension (rope attachment)",
  "extension de triceps": "cable pushdown (with rope attachment)",
  "pushdown con cuerda": "cable pushdown (with rope attachment)",
  "triceps en polea": "cable pushdown (with rope attachment)",
  "triceps extensiones": "cable pushdown (with rope attachment)",
  "triceps polea": "cable pushdown (with rope attachment)",
  "triceps copa": "cable high pulley overhead tricep extension",
  "patada triceps": "cable kickback",
  "press frances con barra z": "barbell lying triceps extension skull crusher",
  "press frances": "barbell lying triceps extension skull crusher",
  "fondos en banco para triceps": "bench dip (knees bent)",
  "fondos en paralelas dips con lastre": "triceps dip",
  "fondos en paralelas para triceps": "triceps dip",
  "dips en paralelas": "triceps dip",

  // ─── ABDOMEN & CARDIO / CORE & CARDIO ───
  "crunches abdominales en polea alta": "cable seated crunch",
  "crunches en polea alta": "cable seated crunch",
  "encogimientos abdominales en polea": "cable seated crunch",
  "ab crunch en maquina": "lever seated crunch",
  "crunch en polea": "cable seated crunch",
  "crunches": "cable seated crunch",
  "crunch": "cable seated crunch",
  "plancha abdominal frontal": "weighted front plank",
  "plancha abdominal": "weighted front plank",
  "plancha": "weighted front plank",
  "plank": "weighted front plank",
  "deadbug": "dead bug",
  "bicho muerto": "dead bug",
  "hollow body": "band v-up",
  "aguantada en posicion de ahuecado": "band v-up",
  "pallof press": "cable twist",
  "dragon flags": "hanging leg hip raise",
  "l-sit": "l-sit on floor",
  "abdomen": "cable seated crunch",
  "elevaciones de piernas colgado o suelo": "vertical leg raise (on parallel bars)",
  "elevacion de piernas colgado": "hanging straight leg raise",
  "elevaciones de piernas colgado": "hanging straight leg raise",
  "elevacion de piernas en suelo": "vertical leg raise (on parallel bars)",
  "elevaciones de piernas": "vertical leg raise (on parallel bars)",
  "rueda abdominal": "wheel rollerout",
  "trotadora": "walking on incline treadmill",
  "caminadora inclinada": "walking on incline treadmill",
  "caminadora": "walking on incline treadmill",
  "carrera": "walking on incline treadmill",
  "cardio liss": "walking on incline treadmill",
  "cardio": "walking on incline treadmill",
  "boxeo": "left hook. boxing",
  "lazos": "jump rope",
};

/**
 * Clean a string by removing accents, normalizing common coach typos/plurals,
 * extra whitespace and lowercasing.
 */
function cleanText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // remove accents (á -> a, etc.)
    .replace(/°/g, " grados")
    .replace(/[|•·*#_/]/g, " ") // remove bullet markers
    .replace(/[^\w\s-]/g, "") // remove symbols & punctuation
    .replace(/\bsenrado\b/g, "sentado")
    .replace(/\bexencion\b/g, "extension")
    .replace(/\bautralianas\b/g, "australianas")
    .replace(/\bpres\b/g, "press")
    .replace(/\bextensiones\b/g, "extension")
    .replace(/\belevaciones\b/g, "elevacion")
    .replace(/\babducciones\b/g, "abduccion")
    .replace(/\baducciones\b/g, "aduccion")
    .replace(/\bmanc\b/g, "mancuerna")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Strips coach notes like (1.5), (déficit), (lastre), (manc), etc.
 */
function stripParentheses(text: string): string {
  return text
    .replace(/\(.*?\)/g, "")
    .replace(/\[.*?\]/g, "")
    .trim()
    .replace(/\s+/g, " ");
}

const STOPWORDS = new Set([
  "de",
  "en",
  "con",
  "la",
  "el",
  "los",
  "las",
  "para",
  "una",
  "un",
  "al",
  "a",
  "y",
  "o",
  "sin",
]);

function keyTokens(cleaned: string): string[] {
  return cleaned
    .split(/[\s-]+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
}

const SORTED_SPANISH_ENTRIES = Object.entries(SPANISH_TO_DICT_NAME).sort(
  (a, b) => b[0].length - a[0].length,
);

/**
 * Finds the exact or highly-confident ExerciseDict entry for an exercise name.
 */
export function findPreciseDictEntry(
  exerciseName: string,
  dictByName: Map<string, ExerciseDict>,
  dictionary: ExerciseDict[],
): ExerciseDict | null {
  if (!exerciseName) return null;

  const rawLower = exerciseName.toLowerCase().trim();
  const cleaned = cleanText(exerciseName);
  const withoutNotes = cleanText(stripParentheses(exerciseName));

  // 1. Direct match on raw lowercase name
  const directMatch = dictByName.get(rawLower);
  if (directMatch?.gifUrl) return directMatch;

  // 2. Direct match on cleaned name
  const cleanMatch = dictByName.get(cleaned);
  if (cleanMatch?.gifUrl) return cleanMatch;

  // 3. Direct match without coach notes (e.g. "Sentadilla Hacka" from "Sentadilla Hacka (1.5)")
  const noNotesMatch = dictByName.get(withoutNotes);
  if (noNotesMatch?.gifUrl) return noNotesMatch;

  // 4. Spanish dictionary mapping on cleaned name
  const targetFromClean = SPANISH_TO_DICT_NAME[cleaned];
  if (targetFromClean) {
    const found = dictByName.get(targetFromClean.toLowerCase());
    if (found?.gifUrl) return found;
  }

  // 5. Spanish dictionary mapping on name without notes
  const targetFromNoNotes = SPANISH_TO_DICT_NAME[withoutNotes];
  if (targetFromNoNotes) {
    const found = dictByName.get(targetFromNoNotes.toLowerCase());
    if (found?.gifUrl) return found;
  }

  // 6. Longest-first substring phrase match against known Spanish aliases
  for (const [spanishKey, englishTarget] of SORTED_SPANISH_ENTRIES) {
    if (
      spanishKey.length >= 4 &&
      (withoutNotes.includes(spanishKey) ||
        cleaned.includes(spanishKey) ||
        (withoutNotes.length >= 5 && spanishKey.includes(withoutNotes)))
    ) {
      const match = dictByName.get(englishTarget.toLowerCase());
      if (match?.gifUrl) return match;
    }
  }

  // 7. Token overlap matching against Spanish aliases (handles word-order differences)
  const queryTokens = keyTokens(withoutNotes || cleaned);
  if (queryTokens.length >= 2) {
    let bestTarget: string | null = null;
    let bestScore = 0;
    for (const [spanishKey, englishTarget] of SORTED_SPANISH_ENTRIES) {
      const kTokens = keyTokens(spanishKey);
      if (kTokens.length === 0) continue;
      const hits = kTokens.filter((t) => queryTokens.includes(t)).length;
      const coverage = hits / kTokens.length;
      if (coverage >= 0.75 && coverage > bestScore) {
        bestScore = coverage;
        bestTarget = englishTarget;
      }
    }
    if (bestTarget) {
      const match = dictByName.get(bestTarget.toLowerCase());
      if (match?.gifUrl) return match;
    }
  }

  // 8. Exact normalized comparison against English dictionary entries
  if (withoutNotes.length >= 4) {
    for (const d of dictionary) {
      if (!d.gifUrl) continue;
      const dClean = cleanText(d.name);
      if (dClean === withoutNotes || dClean === cleaned) return d;
    }
  }

  return null;
}

export interface PedagogicalStep {
  title: string;
  text: string;
}

const FILLER_SENTENCE_RE =
  /^(repite el n[uú]mero de repeticiones|contin[uú]a alternando|repite con el otro|deseado\.?$)/i;

const MUSCLE_FALLBACK_CUES: Record<string, PedagogicalStep[]> = {
  chest: [
    { title: "Posición inicial", text: "Alinea tus escápulas hacia atrás y mantén el pecho firme en el banco o polea." },
    { title: "Ejecución controlada", text: "Empuja de forma explosiva exhalando y controla la bajada en 2-3 segundos." },
    { title: "Clave técnica", text: "Evita que los hombros se suban hacia las orejas; siente la tensión en el pectoral." },
  ],
  back: [
    { title: "Posición inicial", text: "Mantén la espalda neutra, el pecho erguido y el abdomen firme antes de jalar." },
    { title: "Ejecución controlada", text: "Lleva los codos hacia atrás o hacia tus costillas apretando la espalda 1 segundo." },
    { title: "Clave técnica", text: "Extiende el brazo por completo al regresar sin encorvar la zona lumbar." },
  ],
  legs: [
    { title: "Posición inicial", text: "Apoya toda la planta del pie con estabilidad y alinea rodillas con puntas de pie." },
    { title: "Ejecución controlada", text: "Desciende lento controlando el peso y empuja fuerte desde el talón y medio pie." },
    { title: "Clave técnica", text: "Mantén el abdomen activado en todo el recorrido y evita bloquear las rodillas." },
  ],
  quads: [
    { title: "Posición inicial", text: "Apoya toda la planta del pie con firmeza y estabiliza la espalda." },
    { title: "Ejecución controlada", text: "Baja profundo bajo control y sube empujando el suelo sin despegar los talones." },
    { title: "Clave técnica", text: "Alinea las rodillas con la punta de los pies y controla la bajada en 2 segundos." },
  ],
  hamstrings: [
    { title: "Posición inicial", text: "Fija la cadera estable y mantén la columna neutra sin arquear la espalda baja." },
    { title: "Ejecución controlada", text: "Flexiona o lleva la cadera atrás sintiendo el estiramiento posterior y contrae con fuerza." },
    { title: "Clave técnica", text: "Evita impulsarte con la espalda baja; controla siempre el regreso del peso." },
  ],
  glutes: [
    { title: "Posición inicial", text: "Coloca los pies al ancho de cadera y activa el abdomen para proteger la zona lumbar." },
    { title: "Ejecución controlada", text: "Empuja desde los talones hasta extender la cadera y aprieta fuerte los glúteos 1 segundo arriba." },
    { title: "Clave técnica", text: "Mantén la mirada al frente y evita hiperextender la espalda al llegar arriba." },
  ],
  shoulders: [
    { title: "Posición inicial", text: "Aprieta abdomen y glúteos para no arquear la espalda y relaja el cuello." },
    { title: "Ejecución controlada", text: "Eleva o empuja con control hasta el rango pactado sin usar impulso del torso." },
    { title: "Clave técnica", text: "Controla la bajada en 2 segundos sintiendo el trabajo limpio en el hombro." },
  ],
  biceps: [
    { title: "Posición inicial", text: "Pega los codos a los costados del torso con las muñecas firmes y alineadas." },
    { title: "Ejecución controlada", text: "Sube contrayendo el bíceps sin balancear el cuerpo ni adelantar los codos." },
    { title: "Clave técnica", text: "Baja extendiendo el brazo con control para aprovechar todo el recorrido." },
  ],
  triceps: [
    { title: "Posición inicial", text: "Fija los codos cerca del cuerpo o apuntando estables sin mover los hombros." },
    { title: "Ejecución controlada", text: "Extiende el brazo por completo apretando el tríceps al final del movimiento." },
    { title: "Clave técnica", text: "Regresa despacio hasta flexionar el codo sin que las muñecas se doblen." },
  ],
  abs: [
    { title: "Posición inicial", text: "Activa el abdomen llevando el ombligo ligeramente hacia adentro y protege la zona lumbar." },
    { title: "Ejecución controlada", text: "Exhala al contraer el abdomen y sostén 1 segundo en el punto de máxima tensión." },
    { title: "Clave técnica", text: "Muévete desde el abdomen, nunca jalando del cuello ni arqueando la espalda baja." },
  ],
};

/**
 * Convierte explicaciones largas o técnicas del diccionario en 3 pasos
 * pedagógicos cortos, claros y fáciles de aplicar en el gimnasio.
 */
export function formatPedagogicalSteps(
  entry: Pick<ExerciseDict, "instructionStepsEs" | "instructionsEs"> | null,
  muscleGroup?: string,
): PedagogicalStep[] {
  const rawList =
    entry?.instructionStepsEs && entry.instructionStepsEs.length > 0
      ? entry.instructionStepsEs
      : (entry?.instructionsEs || "")
          .split(/(?<=[.!?])\s+/)
          .map((s) => s.trim())
          .filter(Boolean);

  const meaningful = rawList
    .map((s) => s.replace(/^\d+[.)]\s*/, "").trim())
    .filter((s) => s.length >= 12 && !FILLER_SENTENCE_RE.test(s));

  if (meaningful.length === 0) {
    const key = (muscleGroup || "chest").toLowerCase();
    return (
      MUSCLE_FALLBACK_CUES[key] ||
      MUSCLE_FALLBACK_CUES.chest
    );
  }

  const first = meaningful[0];
  const middle =
    meaningful.length >= 3
      ? meaningful.slice(1, -1).slice(0, 2).join(" ")
      : meaningful[1] || first;
  const last =
    meaningful.length >= 2
      ? meaningful[meaningful.length - 1]
      : "Controla la bajada en 2 segundos y exhala al empujar o jalar.";

  const trimCue = (text: string) =>
    text.length > 155 ? `${text.slice(0, 152).trim()}...` : text;

  const steps: PedagogicalStep[] = [
    { title: "1. Posición inicial", text: trimCue(first) },
  ];
  if (middle && middle !== first) {
    steps.push({ title: "2. Ejecución controlada", text: trimCue(middle) });
  }
  if (last && last !== middle && last !== first) {
    steps.push({ title: `${steps.length + 1}. Clave técnica`, text: trimCue(last) });
  }
  return steps;
}

const FITNESS_TERM_ES: Record<string, string> = {
  // Equipment
  "barbell": "Barra",
  "dumbbell": "Mancuernas",
  "cable": "Polea",
  "leverage machine": "Máquina",
  "sled machine": "Prensa / Trineo",
  "smith machine": "Máquina Smith",
  "body weight": "Peso corporal",
  "band": "Banda elástica",
  "resistance band": "Banda de resistencia",
  "kettlebell": "Pesa rusa",
  "ez barbell": "Barra Z",
  "olympic barbell": "Barra olímpica",
  "stability ball": "Fitball",
  "medicine ball": "Balón medicinal",
  "bosu ball": "Bosu",
  "rope": "Cuerda",
  "assisted": "Asistida",
  "weighted": "Con lastre",
  "wheel roller": "Rueda abdominal",
  // Target & Secondary Muscles
  "pectorals": "Pectorales",
  "chest": "Pecho",
  "lats": "Dorsales",
  "upper back": "Espalda alta",
  "lower back": "Zona lumbar",
  "back": "Espalda",
  "traps": "Trapecio",
  "delts": "Hombros",
  "shoulders": "Hombros",
  "biceps": "Bíceps",
  "triceps": "Tríceps",
  "forearms": "Antebrazos",
  "quads": "Cuádriceps",
  "quadriceps": "Cuádriceps",
  "hamstrings": "Isquiotibiales",
  "glutes": "Glúteos",
  "calves": "Gemelos",
  "adductors": "Aductores",
  "abductors": "Abductores",
  "abs": "Abdomen",
  "core": "Core",
  "spine": "Zona lumbar",
  "serratus anterior": "Serrato anterior",
  "levator scapulae": "Elevador de la escápula",
  "cardiovascular system": "Sistema cardiovascular",
  "hip flexors": "Flexores de cadera",
};

/**
 * Traduce términos técnicos de equipo o anatomía del diccionario al español natural.
 */
export function translateFitnessTerm(term: string | null | undefined): string {
  if (!term) return "";
  const key = term.toLowerCase().trim();
  return FITNESS_TERM_ES[key] || term;
}
