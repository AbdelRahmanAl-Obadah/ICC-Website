// These verified aliases use the same code and English name in the ICC backup.
const CALCULUS_NAMES = {
  MATH101: { en: "Calculus I", ar: "التفاضل والتكامل 1", alias: "تفاضل وتكامل 1" },
  MATH102: { en: "Calculus II", ar: "التفاضل والتكامل 2", alias: "تفاضل وتكامل 2" },
};

// Only the course identity is shared. Plans retain their own requirements,
// prerequisites, links, exam resources, visibility, and ordering.
export function courseDefinition(subject) {
  const { code, name, creditHours } = subject;
  if (
    typeof code !== "string" || !code.trim() ||
    typeof name?.en !== "string" || typeof name?.ar !== "string" ||
    (!name.en.trim() && !name.ar.trim()) ||
    !Number.isFinite(creditHours)
  ) return null;
  const calculus = Object.hasOwn(CALCULUS_NAMES, code) ? CALCULUS_NAMES[code] : null;
  const arabic = calculus?.en === name.en && calculus.alias === name.ar ? calculus.ar : name.ar;
  return { code, name: { en: name.en, ar: arabic }, creditHours };
}

export function courseIdentity(subject) {
  const definition = courseDefinition(subject);
  return definition ? JSON.stringify(definition) : null;
}

export async function catalogId(subject) {
  return hashIdentity(courseIdentity(subject));
}

export async function sharedFamilyId(subject) {
  const family = courseFamily(subject);
  return family ? hashIdentity(family) : null;
}

async function hashIdentity(identity) {
  const bytes = new TextEncoder().encode(identity);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}


// The original plans use different codes for these verified equivalents.
const COURSE_FAMILIES = {
  "Calculus I": {
    codes: ["MATH101", "HSS101MATH", "821011", "AI-TBD-03", "CGD-TBD-03"],
    names: ["التفاضل والتكامل 1", "تفاضل وتكامل 1", "تفاضل وتكامل (1)"],
  },
  "Calculus II": {
    codes: ["MATH102", "HSS102MATH", "821023", "AI-TBD-08"],
    names: ["التفاضل والتكامل 2", "تفاضل وتكامل 2", "تفاضل وتكامل (2)"],
  },
};

function courseFamily(subject) {
  const name = subject.name?.en;
  const family = Object.hasOwn(COURSE_FAMILIES, name) ? COURSE_FAMILIES[name] : null;
  return subject.creditHours === 3 && family?.codes.includes(subject.code) &&
    family.names.includes(subject.name.ar) ? `verified-family:${name}` : null;
}

// A shared edit changes the visible fields without changing plan references.
export function courseGroupKey(subject) {
  return subject.courseGroupKey ?? courseFamily(subject) ?? courseIdentity(subject) ?? subject.courseId ?? subject.id;
}
