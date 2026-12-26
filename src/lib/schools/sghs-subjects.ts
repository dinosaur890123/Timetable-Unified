import type { SchoolSubject } from "./subjects";

// What Sydney Girls High teaches, from the learning pages on its website (sydneygirl-h.schools.nsw.gov.au, read in December 2026).
// Visual Design, Photography & Digital Media and PASS in Years 9 and 10, and geography being Year 9's HSIE and history Year 10's, come
// from a student. Only "Ma" has been seen as a class code here: the other codes are the common ones, and one that could be two subjects is
// left for the student to say. Colours are the nearest to the portal's, for the subjects we've seen there.

const JUNIOR = [7, 8];
const MIDDLE = [9, 10];
const SENIOR = [11, 12];

export const sghsSubjects: SchoolSubject[] = [
  // Years 7 to 10
  { name: "English", codes: ["EN", "ENG"], everyone: [...JUNIOR, ...MIDDLE], colour: 1 },
  { name: "Mathematics", codes: ["MA", "MAT", "MATH", "MTH"], everyone: [...JUNIOR, ...MIDDLE], colour: 0 },
  { name: "Science", codes: ["SC", "SCI"], everyone: [...JUNIOR, ...MIDDLE], colour: 6 },
  // Not enough people wanted elective geography for it to run. It's also an HSC course.
  { name: "Geography", codes: ["GE", "GEO", "GEOG", "GG"], everyone: [...JUNIOR, 9], chosen: SENIOR, faculty: "HSIE", colour: 3 },
  { name: "History", codes: ["HI", "HIS", "HIST"], everyone: [...JUNIOR, 10], chosen: MIDDLE, faculty: "HSIE" },
  { name: "PDHPE", codes: ["PD", "PDH", "PE", "HPE", "PHE"], also: ["PD/H/PE", "Personal Development, Health and Physical Education"], everyone: [...JUNIOR, ...MIDDLE], colour: 4 },
  { name: "Technology", codes: ["TE", "TEC", "TECH", "TM"], also: ["Technology Mandatory", "Technological and Applied Studies", "TAS"], everyone: JUNIOR },
  { name: "Sport", codes: ["SP", "SPO", "SPT"], everyone: [...JUNIOR, ...MIDDLE], colour: 8 },
  { name: "Assembly", codes: ["ASM", "ASSEM"], everyone: [...JUNIOR, ...MIDDLE, ...SENIOR], colour: 7 },
  { name: "SRE", also: ["Scripture", "Special Religious Education"] },

  // Electives, some of which everyone starts in the junior years and some can keep going to the HSC
  { name: "Visual Arts", codes: ["VA", "AR", "ART", "VAR"], also: ["Visual Art", "Art"], everyone: JUNIOR, chosen: [...MIDDLE, ...SENIOR], colour: 11 },
  { name: "Music", codes: ["MU", "MUS"], everyone: JUNIOR, chosen: MIDDLE },
  { name: "Drama", codes: ["DR", "DRA"], everyone: [8], chosen: [...MIDDLE, ...SENIOR] },
  { name: "Commerce", codes: ["CO", "COM", "COMM", "CM"], chosen: MIDDLE },
  { name: "Computing Technology", codes: ["CO", "COM", "COMP", "CT", "CPT"], also: ["Computing", "Information and Software Technology", "IST"], chosen: MIDDLE },
  { name: "Design & Technology", codes: ["DT", "D&T", "DAT", "DES"], also: ["D&T", "DT"], chosen: MIDDLE, colour: 9 },
  { name: "Food Technology", codes: ["FO", "FT", "FOO", "FOOD"], chosen: MIDDLE },
  { name: "Textiles Technology", codes: ["TE", "TX", "TT", "TEX", "TXT"], also: ["Textiles", "Textiles and Design", "Textile Technology"], chosen: MIDDLE, colour: 10 },
  { name: "Photography & Digital Media", codes: ["PH", "PHO", "PHOT", "PDM"], also: ["Photography", "Photo and Digital Media"], chosen: MIDDLE },
  { name: "Visual Design", codes: ["VD", "VDE", "VDS"], chosen: [...MIDDLE, 11] },
  { name: "PASS", codes: ["PA", "PAS"], also: ["Physical Activity and Sports Studies", "Physical Activity and Sport Science"], chosen: MIDDLE },
  { name: "Chinese", codes: ["CH", "CHI", "CN", "CHN"], also: ["Chinese Continuers"], chosen: [...JUNIOR, ...MIDDLE, ...SENIOR] },
  { name: "French", codes: ["FR", "FRE", "FRN"], also: ["French Continuers"], chosen: [...JUNIOR, ...MIDDLE, ...SENIOR] },
  { name: "Japanese", codes: ["JA", "JAP", "JP", "JPN"], also: ["Japanese Continuers"], chosen: [...JUNIOR, ...MIDDLE, ...SENIOR] },
  { name: "Latin", codes: ["LA", "LAT"], also: ["Latin Continuers"], chosen: [...JUNIOR, ...MIDDLE, ...SENIOR] },

  // Years 11 and 12
  { name: "English Advanced", codes: ["EN", "ENG"], everyone: SENIOR },
  { name: "English Extension", chosen: [11] },
  { name: "English Extension 1", chosen: [12] },
  { name: "English Extension 2", chosen: [12] },
  { name: "Mathematics Advanced", chosen: SENIOR },
  { name: "Mathematics Extension 1", chosen: SENIOR },
  { name: "Mathematics Extension 2", chosen: [12] },
  { name: "Biology", codes: ["BI", "BIO"], chosen: SENIOR },
  { name: "Chemistry", codes: ["CH", "CHE", "CHEM"], chosen: SENIOR },
  { name: "Physics", codes: ["PH", "PHY"], chosen: SENIOR },
  { name: "Science Extension", chosen: [12] },
  { name: "Ancient History", codes: ["AH", "ANC"], chosen: SENIOR },
  { name: "Modern History", codes: ["MH", "MOD"], chosen: SENIOR },
  { name: "History Extension", also: ["Extension History"], chosen: [12] },
  { name: "Economics", codes: ["EC", "ECO"], chosen: SENIOR },
  { name: "Legal Studies", codes: ["LS", "LEG"], chosen: SENIOR },
  { name: "Music 1", chosen: SENIOR },
  { name: "Music 2", chosen: SENIOR },
  { name: "Music Extension", chosen: [12] },
  { name: "Textiles & Design", codes: ["TX", "TEX", "TXT"], also: ["Textiles"], chosen: SENIOR },
  { name: "Engineering Studies", codes: ["EN", "ENG", "ES"], chosen: SENIOR },
  { name: "Chinese Extension", chosen: [12] },
  { name: "French Extension", chosen: [12] },
  { name: "Japanese Extension", chosen: [12] },
  { name: "Latin Extension", chosen: [12] },
];
