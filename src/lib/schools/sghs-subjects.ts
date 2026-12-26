import type { SchoolSubject } from "./subjects";

// What Sydney Girls High teaches, from the learning pages on its website (sydneygirl-h.schools.nsw.gov.au, read in December 2026).
// Visual Design, Photography & Digital Media and PASS in Years 9 and 10, and geography being Year 9's HSIE and history Year 10's, come
// from a student. Colours are the nearest to the portal's, for the subjects we've seen there.

const JUNIOR = [7, 8];
const MIDDLE = [9, 10];
const SENIOR = [11, 12];

export const sghsSubjects: SchoolSubject[] = [
  // Years 7 to 10
  { name: "English", everyone: [...JUNIOR, ...MIDDLE], colour: 1 },
  { name: "Mathematics", everyone: [...JUNIOR, ...MIDDLE], colour: 0 },
  { name: "Science", everyone: [...JUNIOR, ...MIDDLE], colour: 6 },
  // Not enough people wanted elective geography for it to run. It's also an HSC course.
  { name: "Geography", everyone: [...JUNIOR, 9], chosen: SENIOR, faculty: "HSIE", colour: 3 },
  { name: "History", everyone: [...JUNIOR, 10], chosen: MIDDLE, faculty: "HSIE" },
  { name: "PDHPE", also: ["PD/H/PE", "Personal Development, Health and Physical Education"], everyone: [...JUNIOR, ...MIDDLE], colour: 4 },
  { name: "Technology", also: ["Technology Mandatory", "Technological and Applied Studies", "TAS"], everyone: JUNIOR },
  { name: "Sport", everyone: [...JUNIOR, ...MIDDLE], colour: 8 },
  { name: "Assembly", everyone: [...JUNIOR, ...MIDDLE, ...SENIOR], colour: 7 },
  { name: "SRE", also: ["Scripture", "Special Religious Education"] },

  // Electives, some of which everyone starts in the junior years and some can keep going to the HSC
  { name: "Visual Arts", also: ["Visual Art", "Art"], everyone: JUNIOR, chosen: [...MIDDLE, ...SENIOR], colour: 11 },
  { name: "Music", everyone: JUNIOR, chosen: MIDDLE },
  { name: "Drama", everyone: [8], chosen: [...MIDDLE, ...SENIOR] },
  { name: "Commerce", chosen: MIDDLE },
  { name: "Computing Technology", also: ["Computing", "Information and Software Technology", "IST"], chosen: MIDDLE },
  { name: "Design & Technology", also: ["D&T", "DT"], chosen: MIDDLE, colour: 9 },
  { name: "Food Technology", chosen: MIDDLE },
  { name: "Textiles Technology", also: ["Textiles", "Textiles and Design", "Textile Technology"], chosen: MIDDLE, colour: 10 },
  { name: "Photography & Digital Media", also: ["Photography", "Photo and Digital Media"], chosen: MIDDLE },
  { name: "Visual Design", chosen: [...MIDDLE, 11] },
  { name: "PASS", also: ["Physical Activity and Sports Studies", "Physical Activity and Sport Science"], chosen: MIDDLE },
  { name: "Chinese", also: ["Chinese Continuers"], chosen: [...JUNIOR, ...MIDDLE, ...SENIOR] },
  { name: "French", also: ["French Continuers"], chosen: [...JUNIOR, ...MIDDLE, ...SENIOR] },
  { name: "Japanese", also: ["Japanese Continuers"], chosen: [...JUNIOR, ...MIDDLE, ...SENIOR] },
  { name: "Latin", also: ["Latin Continuers"], chosen: [...JUNIOR, ...MIDDLE, ...SENIOR] },

  // Years 11 and 12
  { name: "English Advanced", everyone: SENIOR },
  { name: "English Extension", chosen: [11] },
  { name: "English Extension 1", chosen: [12] },
  { name: "English Extension 2", chosen: [12] },
  { name: "Mathematics Advanced", chosen: SENIOR },
  { name: "Mathematics Extension 1", chosen: SENIOR },
  { name: "Mathematics Extension 2", chosen: [12] },
  { name: "Biology", chosen: SENIOR },
  { name: "Chemistry", chosen: SENIOR },
  { name: "Physics", chosen: SENIOR },
  { name: "Science Extension", chosen: [12] },
  { name: "Ancient History", chosen: SENIOR },
  { name: "Modern History", chosen: SENIOR },
  { name: "History Extension", also: ["Extension History"], chosen: [12] },
  { name: "Economics", chosen: SENIOR },
  { name: "Legal Studies", chosen: SENIOR },
  { name: "Music 1", chosen: SENIOR },
  { name: "Music 2", chosen: SENIOR },
  { name: "Music Extension", chosen: [12] },
  { name: "Textiles & Design", also: ["Textiles"], chosen: SENIOR },
  { name: "Engineering Studies", chosen: SENIOR },
  { name: "Chinese Extension", chosen: [12] },
  { name: "French Extension", chosen: [12] },
  { name: "Japanese Extension", chosen: [12] },
  { name: "Latin Extension", chosen: [12] },
];
