import type { SchoolData } from "@/lib/timetable/types";
import type { SchoolSubject } from "./subjects";

export type SchoolConfig = {
  id: string;
  name: string;
  shortName: string;
  /** Hostnames that belong to this school. */
  hosts: string[];
  /** What this school calls roll call. */
  homeSlotName: string;
  /** What it teaches, so names come out neat. */
  subjects: SchoolSubject[];
  /** Used until an admin saves something else. */
  defaults: SchoolData;
};
