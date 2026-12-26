import type { SchoolSubject } from "./subjects";

// Years 9 and 10, as listed by a student in December 2026. Everyone has the first group. Geography is the compulsory HSIE subject in
// Year 9 and history in Year 10, and each is also an elective. Everyone chooses three electives, for one year or two.
// Not enough people wanted elective geography for it to run.
// Colours are the nearest to the portal's, for the subjects we've seen there.

const BOTH = [9, 10];

export const sghsSubjects: SchoolSubject[] = [
  { name: "English", everyone: BOTH, colour: 1 },
  { name: "Mathematics", everyone: BOTH, colour: 0 },
  { name: "Science", everyone: BOTH, colour: 6 },
  { name: "Geography", everyone: [9], faculty: "HSIE", elective: true, notRunning: true, colour: 3 },
  { name: "History", everyone: [10], faculty: "HSIE", elective: true },
  { name: "PDHPE", also: ["PD/H/PE", "Personal Development, Health and Physical Education"], everyone: BOTH, colour: 4 },
  { name: "Sport", everyone: BOTH, colour: 8 },
  { name: "Assembly", everyone: BOTH, colour: 7 },

  { name: "Visual Arts", also: ["Visual Art", "Art"], elective: true, colour: 11 },
  { name: "Visual Design", elective: true },
  { name: "Photography & Digital Media", also: ["Photography", "Photo and Digital Media"], elective: true },
  { name: "Design & Technology", also: ["D&T", "DT"], elective: true, colour: 9 },
  { name: "Textiles Technology", also: ["Textiles", "Textiles and Design", "Textile Technology"], elective: true, colour: 10 },
  { name: "Food Technology", elective: true },
  { name: "Computing Technology", also: ["Computing", "Information and Software Technology", "IST"], elective: true },
  { name: "Commerce", elective: true },
  { name: "PASS", also: ["Physical Activity and Sports Studies", "Physical Activity and Sport Science"], elective: true },
  { name: "Drama", elective: true },
  { name: "Music", elective: true },
  { name: "Chinese", elective: true },
  { name: "French", elective: true },
  { name: "Japanese", elective: true },
  { name: "Latin", elective: true },
];
